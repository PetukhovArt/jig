import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir, userInfo } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { git, lastMessage, parseStream, resolveCommand, run } from './run-local.mjs'

const EVALS_DIR = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(EVALS_DIR, '..')
const ROLES_DIR = join(EVALS_DIR, 'roles')
const TIMEOUT_MS = 20 * 60 * 1000
const TRACKER_KEY = /\b(?!(?:HP|ALT|EXC|HID|RFC|ISO|UTF|SHA)-)[A-Z][A-Z0-9]{1,9}-\d+\b/
const HEX_SHA = /^[0-9a-f]{40}$/i
const HOST_SHORTHAND = /^([a-z0-9.-]+\.[a-z]{2,}):([^/].*)$/i
const REMOTE_URL = /^(?:https?:|ssh:|git:|file:|git@)/i

export const HARNESSES = ['claude', 'codex', 'grok', 'opencode']

const usage = (message) => {
  if (message) process.stderr.write(`${message}\n`)
  process.stderr.write(`usage: node evals/roles.mjs check
       node evals/roles.mjs run <target> [--model <m>] [--effort <e>] [--harness <h>] [--config <name>] [--matrix] [--case <id>]
`)
  process.exit(2)
}

export const parseRepoRef = (entry) => {
  if (typeof entry === 'string') {
    const at = entry.lastIndexOf('@')
    if (at <= 0) throw new Error(`invalid repo ref "${entry}": expected "<repo>@<40-hex-sha>"`)
    const repo = entry.slice(0, at).trim()
    const ref = entry.slice(at + 1).trim()
    if (repo === '') throw new Error(`invalid repo ref "${entry}": empty repository`)
    if (!HEX_SHA.test(ref)) throw new Error(`invalid repo ref "${entry}": "${ref}" is not a 40-character hex commit SHA`)
    return { repo, ref }
  }
  if (entry !== null && typeof entry === 'object' && !Array.isArray(entry)) {
    const repo = typeof entry.repo === 'string' ? entry.repo.trim() : ''
    const ref = typeof entry.ref === 'string' ? entry.ref.trim() : ''
    if (repo === '') throw new Error('invalid repo ref object: repo must be a non-empty string')
    if (!HEX_SHA.test(ref)) throw new Error(`invalid repo ref object: "${ref}" is not a 40-character hex commit SHA`)
    if (entry.path !== undefined) {
      if (typeof entry.path !== 'string' || entry.path.trim() === '') throw new Error('invalid repo ref object: path must be a non-empty string')
      const sub = entry.path.trim()
      if (isAbsolute(sub) || sub.split(/[\\/]/).includes('..')) throw new Error(`invalid repo ref object: path "${sub}" must be relative without ".."`)
      return { repo, ref, path: sub }
    }
    return { repo, ref }
  }
  throw new Error('invalid repo ref: expected "<repo>@<40-hex-sha>" or { repo, ref, path? }')
}

const repoName = (repo) => {
  const cleaned = repo.replace(/[\\/]+$/, '').replace(/\.git$/i, '')
  const tail = cleaned.split(/[\\/:]/).filter(Boolean).at(-1)
  return tail && tail !== '.' && tail !== '..' ? tail : 'repo'
}

const cloneUrl = (repo, caseDir) => {
  if (REMOTE_URL.test(repo)) return repo
  const shorthand = HOST_SHORTHAND.exec(repo)
  if (shorthand) {
    const [, host, path] = shorthand
    return `https://${host}/${path.endsWith('.git') ? path : `${path}.git`}`
  }
  return isAbsolute(repo) ? repo : caseDir ? resolve(caseDir, repo) : resolve(repo)
}

export const caseRefProblems = (cases) => {
  const problems = []
  for (const testCase of cases) {
    if (testCase.startingRepoRefs === undefined) continue
    if (!Array.isArray(testCase.startingRepoRefs) || testCase.startingRepoRefs.length === 0) {
      problems.push(`${testCase.id}: startingRepoRefs must be a non-empty array`)
      continue
    }
    const seenPaths = new Set()
    const singleRoot = testCase.startingRepoRefs.length === 1
    testCase.startingRepoRefs.forEach((entry, index) => {
      try {
        const parsed = parseRepoRef(entry)
        const dest = singleRoot && parsed.path === undefined ? '.' : (parsed.path ?? repoName(parsed.repo))
        if (seenPaths.has(dest)) problems.push(`${testCase.id}: startingRepoRefs[${index}]: duplicate checkout path "${dest}"`)
        seenPaths.add(dest)
      } catch (error) {
        problems.push(`${testCase.id}: startingRepoRefs[${index}]: ${error instanceof Error ? error.message : String(error)}`)
      }
    })
  }
  return problems
}

const roleBrief = (pluginRoot, role, brief = '') => {
  const rootSlash = pluginRoot.replaceAll('\\', '/')
  const instruction = `Read ${rootSlash}/agents/${role}.md and ${rootSlash}/skills/worker/SKILL.md and follow them.`
  return brief === '' ? instruction : `${instruction}\n\n${brief}`
}

export const harnessCommand = ({ harness = 'claude', model, effort, role, pluginRoot = ROOT, brief = '', cwd }) => {
  if (!HARNESSES.includes(harness)) {
    throw new Error(`unknown harness "${harness}", expected one of: ${HARNESSES.join(', ')}`)
  }
  if (harness === 'claude') {
    const args = [
      '-p',
      '--agent', `jig:${role}`,
      '--plugin-dir', pluginRoot,
      '--output-format', 'stream-json',
      '--verbose',
      '--permission-mode', 'acceptEdits',
      '--no-session-persistence',
      '--setting-sources', 'project,local',
      '--strict-mcp-config',
      '--mcp-config', '{"mcpServers":{}}',
    ]
    if (model) args.push('--model', model)
    if (effort) args.push('--effort', effort)
    return { command: 'claude', args, input: brief, env: { JIG_ROLE: `jig:${role}` }, streamJson: true }
  }
  const prompt = roleBrief(pluginRoot, role, brief)
  if (harness === 'codex') {
    const args = ['exec', '--skip-git-repo-check']
    if (model) args.push('--model', model)
    if (effort) args.push('-c', `model_reasoning_effort=${effort}`)
    args.push('-')
    return { command: 'codex', args, input: prompt, env: { JIG_ROLE: role }, streamJson: false }
  }
  if (harness === 'grok') {
    const args = ['-p', '--trust', '--no-auto-update']
    if (model) args.push('--model', model)
    if (effort) args.push('--effort', effort)
    if (cwd) args.push('--cwd', cwd)
    return { command: 'grok', args, input: prompt, env: { JIG_ROLE: role }, streamJson: false }
  }
  const args = ['run']
  if (model) args.push('--model', model)
  if (effort) args.push('--variant', effort)
  return { command: 'opencode', args, input: prompt, env: { JIG_ROLE: role }, streamJson: false }
}

const formatSeconds = (ms) => `${(ms / 1000).toFixed(1)}s`

export const formatMatrixTable = (matrix) => {
  const configs = matrix.configurations ?? []
  const summary = [
    '| config | harness | model | effort | passed | rate | avg | total |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...configs.map(
      (entry) =>
        `| ${entry.name} | ${entry.harness} | ${entry.model} | ${entry.effort} | ${entry.passed}/${entry.total} | ${(entry.passRate * 100).toFixed(0)}% | ${formatSeconds(entry.avgDurationMs)} | ${formatSeconds(entry.totalDurationMs)} |`,
    ),
  ]
  const caseIds = [...new Set(configs.flatMap((entry) => (entry.cases ?? []).map((item) => item.id)))]
  if (caseIds.length === 0) return summary.join('\n')
  const perCase = [
    `| case | ${configs.map((entry) => entry.name).join(' | ')} |`,
    `| --- | ${configs.map(() => '---').join(' | ')} |`,
    ...caseIds.map((id) => {
      const cells = configs.map((entry) => {
        const result = (entry.cases ?? []).find((item) => item.id === id)
        if (result === undefined) return '-'
        const status = result.pass ? 'pass' : 'fail'
        return result.durationMs === undefined ? status : `${status} (${formatSeconds(result.durationMs)})`
      })
      return `| ${id} | ${cells.join(' | ')} |`
    }),
  ]
  return [...summary, '', ...perCase].join('\n')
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

const configProblems = (target) => {
  if (target.configurations === undefined) return []
  if (!Array.isArray(target.configurations)) return [`${target.name}: configurations must be an array`]
  const problems = []
  const seen = new Set()
  target.configurations.forEach((config, index) => {
    if (config === null || typeof config !== 'object' || typeof config.name !== 'string' || config.name.trim() === '') {
      problems.push(`${target.name}: configurations[${index}].name must be a non-empty string`)
      return
    }
    if (seen.has(config.name)) problems.push(`${target.name}: duplicate configuration "${config.name}"`)
    seen.add(config.name)
    if (config.harness !== undefined && !HARNESSES.includes(config.harness)) {
      problems.push(`${target.name}: configurations[${index}].harness "${config.harness}" is not one of ${HARNESSES.join(', ')}`)
    }
  })
  return problems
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
    const cases = casesOf(ROOT, target)
    const refErrors = [...configProblems(target), ...caseRefProblems(cases).map((problem) => `${target.name}/${problem}`)]
    if (refErrors.length > 0) {
      failed = true
      lines.push(...refErrors)
    }
    const status = targetStatus(ROOT, target, cases, readBaseline(ROOT, target))
    if (!status.ok) failed = true
    lines.push(status.line)
  }
  process.stdout.write(`${lines.join('\n')}\n`)
  process.exit(failed ? 1 : 0)
}

const checkoutRef = (source, ref, dest) => {
  mkdirSync(dest, { recursive: true })
  if (existsSync(source)) {
    const cloned = git(dest, ['clone', '-q', '--no-checkout', source, '.'])
    if (cloned.status !== 0) throw new Error(`git clone ${source}: ${cloned.stderr.trim()}`)
  } else {
    const initialized = git(dest, ['init', '-q'])
    if (initialized.status !== 0) throw new Error(`git init ${dest}: ${initialized.stderr.trim()}`)
    const added = git(dest, ['remote', 'add', 'origin', source])
    if (added.status !== 0) throw new Error(`git remote add origin ${source}: ${added.stderr.trim()}`)
    let fetched = git(dest, ['fetch', '-q', '--depth', '1', 'origin', ref])
    if (fetched.status !== 0) fetched = git(dest, ['fetch', '-q', 'origin'])
    if (fetched.status !== 0) throw new Error(`git fetch ${source} ${ref}: ${fetched.stderr.trim()}`)
  }
  const checkedOut = git(dest, ['checkout', '-q', '--detach', ref])
  if (checkedOut.status !== 0) throw new Error(`git checkout ${ref} in ${source}: ${checkedOut.stderr.trim()}`)
}

export const scaffold = (testCase) => {
  const dir = mkdtempSync(join(tmpdir(), `jig-role-${testCase.id}-`))
  try {
    if (testCase.startingRepoRefs !== undefined) {
      if (!Array.isArray(testCase.startingRepoRefs) || testCase.startingRepoRefs.length === 0) {
        throw new Error(`${testCase.id}: startingRepoRefs must be a non-empty array`)
      }
      const refs = testCase.startingRepoRefs.map(parseRepoRef)
      const singleRoot = refs.length === 1 && refs[0].path === undefined
      const seen = new Set()
      for (const entry of refs) {
        const rel = singleRoot ? '.' : (entry.path ?? repoName(entry.repo))
        if (seen.has(rel)) throw new Error(`${testCase.id}: duplicate startingRepoRefs destination "${rel}"`)
        seen.add(rel)
        const dest = singleRoot ? dir : join(dir, rel)
        checkoutRef(cloneUrl(entry.repo, testCase.dir), entry.ref, dest)
      }
      return dir
    }
    const repo = join(testCase.dir, 'repo')
    if (existsSync(repo)) cpSync(repo, dir, { recursive: true })
    git(dir, ['init', '-q', '-b', 'main'])
    git(dir, ['add', '-A'])
    git(dir, ['-c', 'user.email=eval@jig', '-c', 'user.name=eval', 'commit', '-qm', 'case', '--allow-empty'])
    return dir
  } catch (error) {
    rmSync(dir, { recursive: true, force: true })
    throw error
  }
}

const runCase = async (target, testCase, options) => {
  const dir = scaffold(testCase)
  try {
    const brief = readFileSync(join(testCase.dir, 'brief.md'), 'utf8')
    const spec = harnessCommand({
      harness: options.harness ?? 'claude',
      model: options.model,
      effort: options.effort,
      role: target.role,
      pluginRoot: ROOT,
      brief,
      cwd: dir,
    })
    const resolved = resolveCommand(spec.command)
    const result = await run(resolved[0], [...resolved.slice(1), ...spec.args], {
      cwd: dir,
      input: spec.input,
      timeoutMs: TIMEOUT_MS,
      env: { ...process.env, ...spec.env },
    })
    const text = spec.streamJson ? lastMessage(parseStream(result.stdout)) : result.stdout
    const report = reportOf(text || result.stdout)
    const pass = report !== undefined && SCORERS[target.scorer](report, testCase.label)
    return {
      id: testCase.id,
      pass,
      durationMs: result.durationMs,
      ...(report === undefined ? { error: `no report (exit ${result.code}${result.timedOut ? ', timed out' : ''})` } : {}),
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const runMatrix = async (target, cases) => {
  const configs = target.configurations
  if (!Array.isArray(configs) || configs.length === 0) usage(`${target.name} has no configurations in evals/roles/targets.json`)
  const entries = []
  for (const config of configs) {
    const harness = config.harness ?? 'claude'
    process.stdout.write(`=== ${config.name} (${harness} / ${config.model ?? 'default'} / ${config.effort ?? 'default'}) ===\n`)
    const results = []
    for (const testCase of cases) {
      const result = await runCase(target, testCase, { harness, model: config.model, effort: config.effort })
      process.stdout.write(`  ${testCase.id}: ${result.pass ? 'pass' : 'fail'} (${formatSeconds(result.durationMs)})${result.error ? ` (${result.error})` : ''}\n`)
      results.push(result)
    }
    const passed = results.filter((item) => item.pass).length
    const total = results.length
    const totalDurationMs = results.reduce((sum, item) => sum + (item.durationMs ?? 0), 0)
    entries.push({
      name: config.name,
      harness,
      model: config.model ?? 'default',
      effort: config.effort ?? 'default',
      passed,
      total,
      passRate: total === 0 ? 0 : passed / total,
      totalDurationMs,
      avgDurationMs: total === 0 ? 0 : totalDurationMs / total,
      cases: results,
    })
  }
  const matrix = {
    target: target.name,
    role: target.role,
    roleHash: roleHash(ROOT, target.role),
    at: new Date().toISOString(),
    configurations: entries,
  }
  const outPath = join(ROLES_DIR, target.name, 'matrix.json')
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, `${JSON.stringify(matrix, null, 2)}\n`)
  process.stdout.write(`\n${formatMatrixTable(matrix)}\n`)
}

const runTarget = async (name, options) => {
  const target = loadTargets().find((entry) => entry.name === name)
  if (target === undefined) usage(`no target ${name}`)
  if (options.matrix && options.config !== undefined) usage('--matrix and --config cannot be combined')
  const cases = casesOf(ROOT, target).filter((testCase) => options.case === undefined || testCase.id === options.case)
  if (cases.length === 0) usage(`${name} has no cases`)
  if (options.matrix) return runMatrix(target, cases)
  let runOptions = { ...options }
  if (options.config !== undefined) {
    const selected = (target.configurations ?? []).find((entry) => entry.name === options.config)
    if (selected === undefined) usage(`no configuration "${options.config}" on target ${name}`)
    runOptions = {
      ...options,
      harness: options.harness ?? selected.harness ?? 'claude',
      model: options.model ?? selected.model,
      effort: options.effort ?? selected.effort,
    }
  }
  const previous = readBaseline(ROOT, target)
  const kept = options.case === undefined ? [] : (previous?.cases ?? []).filter((result) => result.id !== options.case)
  const results = []
  for (const testCase of cases) {
    const result = await runCase(target, testCase, runOptions)
    process.stdout.write(`${testCase.id}: ${result.pass ? 'pass' : 'fail'}${result.error ? ` (${result.error})` : ''}\n`)
    results.push(result)
  }
  const baseline = {
    roleHash: roleHash(ROOT, target.role),
    harness: runOptions.harness ?? 'claude',
    model: runOptions.model ?? 'default',
    effort: runOptions.effort ?? 'default',
    at: new Date().toISOString(),
    cases: [...kept, ...results],
  }
  writeFileSync(join(ROLES_DIR, target.name, 'baseline.json'), `${JSON.stringify(baseline, null, 2)}\n`)
  process.stdout.write(`${targetStatus(ROOT, target, casesOf(ROOT, target), baseline).line}\n`)
}

const main = async () => {
  const [command, ...rest] = process.argv.slice(2)
  if (command === 'check') return check()
  if (command !== 'run' || rest[0] === undefined) usage()
  const options = { matrix: false }
  for (let index = 1; index < rest.length; index++) {
    const flag = rest[index]
    if (flag === '--matrix') {
      options.matrix = true
      continue
    }
    const key = flag?.replace(/^--/, '')
    if (!['model', 'effort', 'harness', 'config', 'case'].includes(key ?? '')) usage(`unknown option ${flag}`)
    if (rest[index + 1] === undefined) usage(`missing value for ${flag}`)
    options[key] = rest[++index]
  }
  await runTarget(rest[0], options)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((error) => {
    process.stderr.write(`${error.stack ?? error}\n`)
    process.exit(1)
  })
