import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const EVALS_DIR = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(EVALS_DIR, '..')
const PARTS_FILE = join(EVALS_DIR, 'parts.json')
const PROOFS_DIR = join(EVALS_DIR, 'proofs')
const RUNS_DIR = join(EVALS_DIR, 'proofs', 'results')
const EFFORT_ORDER = ['low', 'medium', 'high', 'xhigh', 'max']
const COST_GAIN = 0.9
const NEGATIVE_COST_LIMIT = 1.2
const NOT_COPIED = new Set(['.git', 'node_modules', '_toolchain', 'results', '.jig'])

const usage = (message) => {
  if (message) process.stderr.write(`${message}\n`)
  process.stderr.write(`usage: node evals/proof.mjs check [--enforce] [--json]
       node evals/proof.mjs run <part> [--efforts medium,high] [--runs 2] [--model <m>] [--max-usd <n>]
`)
  process.exit(2)
}

const mean = (values) => (values.length === 0 ? undefined : values.reduce((sum, value) => sum + value, 0) / values.length)

const filesUnder = (path) => {
  if (!existsSync(path)) return []
  if (!statSync(path).isDirectory()) return [path]
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => filesUnder(join(path, entry.name)))
}

export const loadParts = (root = ROOT) => JSON.parse(readFileSync(join(root, 'evals', 'parts.json'), 'utf8')).parts

export const partHash = (root, part) => {
  const hash = createHash('sha256')
  const files = part.files.flatMap((path) => filesUnder(join(root, path))).map((file) => relative(root, file).replaceAll('\\', '/')).sort()
  for (const file of files) {
    hash.update(file)
    hash.update('\0')
    hash.update(readFileSync(join(root, file), 'utf8').replaceAll('\r\n', '\n'))
    hash.update('\0')
  }
  return `sha256:${hash.digest('hex')}`
}

const caseScores = (aggregate, name) => Object.values(aggregate.cases.find((entry) => entry.name === name)?.arms ?? {}).flat().filter((run) => !run.error)

const runStats = (runs) => ({
  scores: runs.map((run) => run.score),
  cost: mean(runs.map((run) => run.costUsd).filter((value) => typeof value === 'number')),
  turns: mean(runs.map((run) => run.turns).filter((value) => typeof value === 'number')),
})

export const caseVerdict = (withRuns, withoutRuns) => {
  const withStats = runStats(withRuns)
  const withoutStats = runStats(withoutRuns)
  if (withStats.scores.length === 0 || withoutStats.scores.length === 0) return { verdict: 'not-proven', reason: 'a branch has no finished run', with: withStats, without: withoutStats }
  const worstWith = Math.min(...withStats.scores)
  const bestWithout = Math.max(...withoutStats.scores)
  const meanWith = mean(withStats.scores)
  const meanWithout = mean(withoutStats.scores)
  const base = { with: withStats, without: withoutStats }
  if (worstWith >= bestWithout && meanWith > meanWithout) return { ...base, verdict: 'gain', reason: `worst with ${worstWith.toFixed(2)} ≥ best without ${bestWithout.toFixed(2)}` }
  const ceiling = Math.min(...withoutStats.scores) === 1 && Math.min(...withStats.scores) === 1
  if (ceiling && withStats.cost !== undefined && withoutStats.cost !== undefined && withStats.cost <= withoutStats.cost * COST_GAIN) {
    return { ...base, verdict: 'gain', reason: `both at 1.00, with costs ${((withStats.cost / withoutStats.cost) * 100).toFixed(0)}% of without` }
  }
  if (ceiling) return { ...base, verdict: 'ceiling', reason: 'both branches at 1.00 and no cost gain: the case cannot show what the part adds' }
  if (meanWith < meanWithout && Math.max(...withStats.scores) < Math.min(...withoutStats.scores)) return { ...base, verdict: 'loss', reason: `best with ${Math.max(...withStats.scores).toFixed(2)} < worst without ${Math.min(...withoutStats.scores).toFixed(2)}` }
  return { ...base, verdict: 'not-proven', reason: 'the runs overlap: the spread is larger than the difference' }
}

export const negativeVerdict = (withRuns, withoutRuns) => {
  const withStats = runStats(withRuns)
  const withoutStats = runStats(withoutRuns)
  const meanWith = mean(withStats.scores)
  const meanWithout = mean(withoutStats.scores)
  if (meanWith === undefined || meanWithout === undefined) return { verdict: 'not-proven', reason: 'a branch has no finished run', with: withStats, without: withoutStats }
  const base = { with: withStats, without: withoutStats }
  if (meanWith < meanWithout) return { ...base, verdict: 'loss', reason: `score fell from ${meanWithout.toFixed(2)} to ${meanWith.toFixed(2)} on a task the part does not cover` }
  if (withStats.cost !== undefined && withoutStats.cost !== undefined && withStats.cost > withoutStats.cost * NEGATIVE_COST_LIMIT) {
    return { ...base, verdict: 'loss', reason: `cost grew to ${((withStats.cost / withoutStats.cost) * 100).toFixed(0)}% on a task the part does not cover` }
  }
  return { ...base, verdict: 'clean', reason: 'no worse and no costlier' }
}

export const effortVerdict = (cases, negatives) => {
  const proven = cases.length > 0 && cases.every((entry) => entry.verdict === 'gain') && negatives.every((entry) => entry.verdict === 'clean')
  return proven ? 'proven' : 'not-proven'
}

export const pickEffort = (efforts) => {
  const proven = efforts.filter((entry) => entry.verdict === 'proven').sort((left, right) => EFFORT_ORDER.indexOf(left.effort) - EFFORT_ORDER.indexOf(right.effort))
  if (proven.length === 0) return undefined
  const [cheapest, ...higher] = proven
  const meanWith = (entry) => mean(entry.cases.flatMap((item) => item.with.scores)) ?? 0
  const better = higher.find((entry) => {
    const worst = Math.min(...entry.cases.flatMap((item) => item.with.scores))
    const best = Math.max(...cheapest.cases.flatMap((item) => item.with.scores))
    return worst > best && meanWith(entry) > meanWith(cheapest)
  })
  return (better ?? cheapest).effort
}

export const partStatus = (root, name, part) => {
  const file = join(root, 'evals', 'proofs', `${name}.json`)
  if (!existsSync(file)) return { part: name, status: 'missing' }
  const proof = JSON.parse(readFileSync(file, 'utf8'))
  if (proof.hash !== partHash(root, part)) return { part: name, status: 'stale', proof }
  if (proof.model !== part.model) return { part: name, status: 'stale', reason: `proven on ${proof.model}, declared ${part.model}`, proof }
  if (proof.verdict !== 'proven') return { part: name, status: 'not-proven', proof }
  if (part.effort !== undefined && proof.effort !== part.effort) return { part: name, status: 'stale', reason: `proven at ${proof.effort}, declared ${part.effort}`, proof }
  return { part: name, status: 'proven', proof }
}

const ablatedCopy = (root, part) => {
  const dir = mkdtempSync(join(tmpdir(), 'jig-ablate-'))
  cpSync(root, dir, { recursive: true, filter: (source) => !NOT_COPIED.has(source.split(/[\\/]/).pop() ?? '') })
  for (const path of part.files) rmSync(join(dir, path), { recursive: true, force: true })
  return dir
}

const runSuite = ({ plugin, evalDir, cases, effort, model, runs, out, maxUsd, arm = 'with' }) => {
  const args = [join(EVALS_DIR, 'run-local.mjs'), '--plugin', plugin, '--eval-dir', evalDir, '--case', cases.join(','), '--arms', arm, '--runs', String(runs), '-j', '1', '--effort', effort, '--model', model, '--out', out]
  if (maxUsd !== undefined) args.push('--max-usd', String(maxUsd))
  const result = spawnSync(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'] })
  if (result.status !== 0) throw new Error(`run-local exited ${result.status} for ${evalDir} at ${effort}`)
  return JSON.parse(readFileSync(join(out, 'aggregate-result.json'), 'utf8'))
}

const runPart = (name, options) => {
  const parts = loadParts()
  const part = parts[name]
  if (part === undefined) usage(`no part ${name} in evals/parts.json`)
  const efforts = options.efforts ?? part.efforts ?? [part.effort ?? 'high']
  const model = options.model ?? part.model
  const runs = options.runs ?? 2
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const ablated = part.compare === 'plugin' ? undefined : ablatedCopy(ROOT, part)
  const allCases = [...part.cases, ...(part.negative ?? [])]
  try {
    const results = efforts.map((effort) => {
      const base = join(RUNS_DIR, name, stamp, effort)
      const withAggregate = runSuite({ plugin: ROOT, evalDir: part.evalDir, cases: allCases, effort, model, runs, out: join(base, 'with'), maxUsd: options.maxUsd })
      const withoutAggregate = runSuite({
        plugin: ablated ?? ROOT,
        arm: ablated === undefined ? 'without' : 'with',
        evalDir: part.evalDir,
        cases: allCases,
        effort,
        model,
        runs,
        out: join(base, ablated === undefined ? 'without-plugin' : 'without-part'),
        maxUsd: options.maxUsd,
      })
      const cases = part.cases.map((caseName) => ({ case: caseName, ...caseVerdict(caseScores(withAggregate, caseName), caseScores(withoutAggregate, caseName)) }))
      const negatives = (part.negative ?? []).map((caseName) => ({ case: caseName, ...negativeVerdict(caseScores(withAggregate, caseName), caseScores(withoutAggregate, caseName)) }))
      return { effort, verdict: effortVerdict(cases, negatives), cases, negatives, cost: withAggregate.totalCostUsd + withoutAggregate.totalCostUsd }
    })
    const chosen = pickEffort(results)
    const proof = {
      part: name,
      hash: partHash(ROOT, part),
      model,
      effort: chosen ?? null,
      verdict: chosen === undefined ? 'not-proven' : 'proven',
      runs,
      head: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim(),
      ts: new Date().toISOString(),
      efforts: results,
    }
    mkdirSync(PROOFS_DIR, { recursive: true })
    writeFileSync(join(PROOFS_DIR, `${name}.json`), `${JSON.stringify(proof, null, 2)}\n`)
    process.stdout.write(`${name}: ${proof.verdict}${chosen ? ` at ${model}/${chosen}` : ''}\n`)
    for (const entry of results) {
      process.stdout.write(`  ${entry.effort}: ${entry.verdict} ($${entry.cost.toFixed(2)})\n`)
      for (const item of [...entry.cases, ...entry.negatives]) process.stdout.write(`    ${item.case}: ${item.verdict}, ${item.reason}\n`)
    }
    return proof.verdict === 'proven' ? 0 : 1
  } finally {
    if (ablated !== undefined) rmSync(ablated, { recursive: true, force: true })
  }
}

const check = (options) => {
  const parts = loadParts()
  const statuses = Object.entries(parts).map(([name, part]) => partStatus(ROOT, name, part))
  if (options.json) process.stdout.write(`${JSON.stringify(statuses.map(({ part, status, reason }) => ({ part, status, reason })))}\n`)
  else {
    const counts = statuses.reduce((acc, entry) => ({ ...acc, [entry.status]: (acc[entry.status] ?? 0) + 1 }), {})
    process.stdout.write(`proofs: ${Object.entries(counts).map(([status, count]) => `${count} ${status}`).join(', ')}\n`)
    for (const entry of statuses.filter((item) => item.status !== 'proven')) process.stdout.write(`  ${entry.part}: ${entry.status}${entry.reason ? ` (${entry.reason})` : ''}\n`)
  }
  return options.enforce && statuses.some((entry) => entry.status !== 'proven') ? 1 : 0
}

const parseArgs = (argv) => {
  const [command, ...rest] = argv
  const options = {}
  const positionals = []
  for (let index = 0; index < rest.length; index++) {
    const flag = rest[index]
    const take = () => {
      if (rest[index + 1] === undefined) usage(`missing value for ${flag}`)
      return rest[++index]
    }
    if (flag === '--enforce') options.enforce = true
    else if (flag === '--json') options.json = true
    else if (flag === '--efforts') options.efforts = take().split(',').map((value) => value.trim()).filter(Boolean)
    else if (flag === '--runs') options.runs = Number(take())
    else if (flag === '--model') options.model = take()
    else if (flag === '--max-usd') options.maxUsd = Number(take())
    else if (flag.startsWith('-')) usage(`unknown argument ${flag}`)
    else positionals.push(flag)
  }
  for (const effort of options.efforts ?? []) if (!EFFORT_ORDER.includes(effort)) usage(`unknown effort ${effort}`)
  return { command, options, positionals }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { command, options, positionals } = parseArgs(process.argv.slice(2))
  if (command === 'check') process.exit(check(options))
  else if (command === 'run' && positionals.length === 1) process.exit(runPart(positionals[0], options))
  else usage()
}
