import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir, userInfo } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { git, lastMessage, parseStream, resolveCommand, run } from './run-local.mjs'

const EVALS_DIR = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(EVALS_DIR, '..')
const ROLES_DIR = join(EVALS_DIR, 'roles')
const TIMEOUT_MS = 20 * 60 * 1000
const TRACKER_KEY = /\b(?!(?:HP|ALT|EXC|HID|RFC|ISO|UTF|SHA)-)[A-Z][A-Z0-9]{1,9}-\d+\b/
const CLAUDE = resolveCommand('claude')

const usage = (message) => {
  if (message) process.stderr.write(`${message}\n`)
  process.stderr.write(`usage: node evals/roles.mjs check
       node evals/roles.mjs run <target> [--model <m>] [--effort <e>] [--case <id>]
`)
  process.exit(2)
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const leakPatterns = () => {
  const patterns = [
    { label: 'tracker key', regex: TRACKER_KEY },
    { label: 'local home path', regex: new RegExp(escape(homedir()).replace(/\\\\/g, '[\\\\/]'), 'i') },
    { label: 'local home path', regex: new RegExp(`Users[\\\\/]${escape(userInfo().username)}\\b`, 'i') },
  ]
  const file = process.env['JIG_PRIVATE_PATTERNS'] ?? join(homedir(), '.jig', 'private-patterns')
  if (!existsSync(file)) return patterns
  for (const line of readFileSync(file, 'utf8').split('\n').map((entry) => entry.trim())) {
    if (line !== '' && !line.startsWith('#')) patterns.push({ label: 'private name', regex: new RegExp(line, 'i') })
  }
  return patterns
}

const filesUnder = (dir) =>
  existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesUnder(join(dir, entry.name)) : [join(dir, entry.name)])) : []

export const leaks = (dir, patterns = leakPatterns()) =>
  filesUnder(dir).flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line, index) => {
        const hit = patterns.find(({ regex }) => regex.test(line))
        return hit === undefined ? [] : [`${relative(ROOT, file).replaceAll('\\', '/')}:${index + 1}: ${hit.label}`]
      }),
  )

const loadTargets = (root = ROOT) => JSON.parse(readFileSync(join(root, 'evals', 'roles', 'targets.json'), 'utf8')).targets

const casesOf = (root, target) => {
  const dir = join(root, 'evals', 'roles', target.name, 'cases')
  return existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => ({ id: entry.name, dir: join(dir, entry.name), ...JSON.parse(readFileSync(join(dir, entry.name, 'case.json'), 'utf8')) }))
    : []
}

export const roleHash = (root, role) => {
  const hash = createHash('sha256')
  for (const file of [join('agents', `${role}.md`), join('schema', 'reports', `${role}.schema.json`)]) {
    const path = join(root, file)
    if (existsSync(path)) hash.update(readFileSync(path, 'utf8').replaceAll('\r\n', '\n'))
    hash.update('\0')
  }
  return `sha256:${hash.digest('hex')}`
}

const reportOf = (text) => {
  const block = [...text.matchAll(/```json[^\S\r\n]*\r?\n([\s\S]*?)\r?\n[^\S\r\n]*```/g)].at(-1)?.[1]
  try {
    return block === undefined ? undefined : JSON.parse(block)
  } catch {
    return undefined
  }
}

const matchesAny = (text, sources) => sources.some((source) => new RegExp(source, 'i').test(text))

export const SCORERS = {
  exit: (report, label) => report.exit === label.exit && (label.designDepth === undefined || report.designDepth === label.designDepth),
  questions: (report, label) => {
    const questions = Array.isArray(report.questions) ? report.questions : []
    const asksFact = questions.some((question) => matchesAny(`${question.question ?? ''}`, label.factsInCode ?? []))
    return !asksFact && questions.length > 0 === label.shouldAsk
  },
  seeded: (report, label) => {
    const failed = (Array.isArray(report.items) ? report.items : []).filter((item) => item.result === 'failed')
    return report.verdict === 'FAIL' && failed.some((item) => matchesAny(`${item.item} ${item.check}`, [label.bug]))
  },
}

export const targetStatus = (root, target, cases, baseline) => {
  if (cases.length === 0) return { ok: true, line: `${target.name}: pending, no labelled cases yet` }
  if (baseline === undefined) return { ok: false, line: `${target.name}: no baseline run: node evals/roles.mjs run ${target.name}` }
  if (baseline.roleHash !== roleHash(root, target.role)) return { ok: false, line: `${target.name}: agents/${target.role}.md or its schema changed since the baseline: node evals/roles.mjs run ${target.name}` }
  const ids = new Set(cases.map((testCase) => testCase.id))
  const missing = [...ids].filter((id) => !baseline.cases.some((result) => result.id === id))
  if (missing.length > 0) return { ok: false, line: `${target.name}: the baseline has no result for ${missing.join(', ')}: node evals/roles.mjs run ${target.name}` }
  const results = baseline.cases.filter((result) => ids.has(result.id))
  const score = results.filter((result) => result.pass).length / results.length
  const line = `${target.name}: ${(score * 100).toFixed(0)}% of ${results.length} cases, bar ${(target.bar * 100).toFixed(0)}%`
  return score >= target.bar ? { ok: true, line } : { ok: false, line: `${line}: below the bar, ${target.role} got worse` }
}

const readBaseline = (root, target) => {
  const path = join(root, 'evals', 'roles', target.name, 'baseline.json')
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined
}

const check = () => {
  const lines = []
  let failed = false
  const found = leaks(ROLES_DIR)
  if (found.length > 0) {
    failed = true
    lines.push(...found.map((leak) => `leak: ${leak}`))
  }
  for (const target of loadTargets()) {
    const status = targetStatus(ROOT, target, casesOf(ROOT, target), readBaseline(ROOT, target))
    if (!status.ok) failed = true
    lines.push(status.line)
  }
  process.stdout.write(`${lines.join('\n')}\n`)
  process.exit(failed ? 1 : 0)
}

const scaffold = (testCase) => {
  const dir = mkdtempSync(join(tmpdir(), `jig-role-${testCase.id}-`))
  const repo = join(testCase.dir, 'repo')
  if (existsSync(repo)) cpSync(repo, dir, { recursive: true })
  git(dir, ['init', '-q', '-b', 'main'])
  git(dir, ['add', '-A'])
  git(dir, ['-c', 'user.email=eval@jig', '-c', 'user.name=eval', 'commit', '-qm', 'case', '--allow-empty'])
  return dir
}

const runCase = async (target, testCase, options) => {
  const dir = scaffold(testCase)
  try {
    const brief = readFileSync(join(testCase.dir, 'brief.md'), 'utf8')
    const args = ['-p', '--agent', `jig:${target.role}`, '--plugin-dir', ROOT, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--no-session-persistence', '--setting-sources', 'project,local', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}']
    if (options.model) args.push('--model', options.model)
    if (options.effort) args.push('--effort', options.effort)
    const result = await run(CLAUDE[0], [...CLAUDE.slice(1), ...args], { cwd: dir, input: brief, timeoutMs: TIMEOUT_MS, env: { ...process.env, JIG_ROLE: `jig:${target.role}` } })
    const report = reportOf(lastMessage(parseStream(result.stdout)))
    const pass = report !== undefined && SCORERS[target.scorer](report, testCase.label)
    return { id: testCase.id, pass, ...(report === undefined ? { error: `no report (exit ${result.code}${result.timedOut ? ', timed out' : ''})` } : {}) }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const runTarget = async (name, options) => {
  const target = loadTargets().find((entry) => entry.name === name)
  if (target === undefined) usage(`no target ${name}`)
  const cases = casesOf(ROOT, target).filter((testCase) => options.case === undefined || testCase.id === options.case)
  if (cases.length === 0) usage(`${name} has no cases`)
  const previous = readBaseline(ROOT, target)
  const kept = options.case === undefined ? [] : (previous?.cases ?? []).filter((result) => result.id !== options.case)
  const results = []
  for (const testCase of cases) {
    const result = await runCase(target, testCase, options)
    process.stdout.write(`${testCase.id}: ${result.pass ? 'pass' : 'fail'}${result.error ? ` (${result.error})` : ''}\n`)
    results.push(result)
  }
  const baseline = { roleHash: roleHash(ROOT, target.role), model: options.model ?? 'default', effort: options.effort ?? 'default', at: new Date().toISOString(), cases: [...kept, ...results] }
  writeFileSync(join(ROLES_DIR, target.name, 'baseline.json'), `${JSON.stringify(baseline, null, 2)}\n`)
  process.stdout.write(`${targetStatus(ROOT, target, casesOf(ROOT, target), baseline).line}\n`)
}

const main = async () => {
  const [command, ...rest] = process.argv.slice(2)
  if (command === 'check') return check()
  if (command !== 'run' || rest[0] === undefined) usage()
  const options = {}
  for (let index = 1; index < rest.length; index += 2) {
    const key = rest[index]?.replace(/^--/, '')
    if (!['model', 'effort', 'case'].includes(key ?? '')) usage(`unknown option ${rest[index]}`)
    options[key] = rest[index + 1]
  }
  await runTarget(rest[0], options)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((error) => {
    process.stderr.write(`${error.stack ?? error}\n`)
    process.exit(1)
  })
