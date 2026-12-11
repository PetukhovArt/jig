import { relative, resolve } from 'node:path'
import { resolvePluginRoot } from '../core/paths'
import { loadScorer, scorerProblems, shouldSample, toLearningNote } from './scorer'

type Command = (args: string[]) => number

const USAGE = [
  'usage: jig score check <dir-or-file>',
  '       jig score sample <rate> [--seed <id>]',
  '       jig score note <scorer-file> --label <value> --evidence <text> [--run <id>] [--stage <id>] [--role <name>] [--json]',
  '',
].join('\n')

const failUsage = (message?: string): number => {
  if (message) process.stderr.write(`score: ${message}\n`)
  process.stderr.write(USAGE)
  return 2
}

const runCheck = (args: string[]): number => {
  const [target, extra] = args
  if (target === undefined || target === '' || extra !== undefined) return failUsage()
  const pluginRoot = resolvePluginRoot()
  const resolved = resolve(target)
  const problems = scorerProblems(pluginRoot, resolved)
  const name = relative(process.cwd(), resolved).replaceAll('\\', '/') || '.'
  if (problems.length === 0) {
    process.stdout.write(`score: ${name} ok\n`)
    return 0
  }
  process.stderr.write(`${problems.join('\n')}\n`)
  return 1
}

const runSample = (args: string[]): number => {
  const [rawRate, ...rest] = args
  if (rawRate === undefined || rawRate === '') return failUsage()
  const rate = Number(rawRate)
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) return failUsage(`rate must be a number in 0..100, got "${rawRate}"`)
  let seed: string | undefined
  for (let index = 0; index < rest.length; index++) {
    const flag = rest[index]
    if (flag === '--seed') {
      const value = rest[++index]
      if (value === undefined) return failUsage('missing value for --seed')
      seed = value
    } else {
      return failUsage(`unknown option ${flag}`)
    }
  }
  const sampled = shouldSample(rate, seed)
  process.stdout.write(`${sampled ? 'sample' : 'skip'}\n`)
  return sampled ? 0 : 1
}

const runNote = (args: string[]): number => {
  const [fileArg, ...rest] = args
  if (fileArg === undefined || fileArg === '' || fileArg.startsWith('--')) return failUsage()
  let label: string | undefined
  let evidence: string | undefined
  let run: string | undefined
  let stage: string | undefined
  let role: string | undefined
  let asJson = false

  for (let index = 0; index < rest.length; index++) {
    const flag = rest[index]
    if (flag === '--json') {
      asJson = true
      continue
    }
    const next = rest[++index]
    if (next === undefined) return failUsage(`missing value for ${flag}`)
    if (flag === '--label') label = next
    else if (flag === '--evidence') evidence = next
    else if (flag === '--run') run = next
    else if (flag === '--stage') stage = next
    else if (flag === '--role') role = next
    else return failUsage(`unknown option ${flag}`)
  }

  if (label === undefined || label === '') return failUsage('--label is required')
  if (evidence === undefined || evidence.trim() === '') return failUsage('--evidence is required')

  const pluginRoot = resolvePluginRoot()
  let scorer
  try {
    scorer = loadScorer(pluginRoot, resolve(fileArg))
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    return 1
  }

  let result
  try {
    result = toLearningNote({ scorer, label, evidence, run, stage, role })
  } catch (error) {
    process.stderr.write(`score: ${error instanceof Error ? error.message : String(error)}\n`)
    return 1
  }

  if (asJson) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
    return 0
  }
  if (result.pass) {
    process.stdout.write(`score: ${scorer.name} passed (${label}, ${result.score} >= ${scorer.passingScore})\n`)
    return 0
  }
  process.stdout.write(`${result.note}\n`)
  return 0
}

export const runScore: Command = (args) => {
  const [sub, ...rest] = args
  if (sub === 'check') return runCheck(rest)
  if (sub === 'sample') return runSample(rest)
  if (sub === 'note') return runNote(rest)
  return failUsage()
}
