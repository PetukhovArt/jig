import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import type { UiConfig, UiCouncilReviewer } from '../../core/config-ui'
import { EXIT_FINDINGS, projectRootOf, requireReferences, requireUi, UsageError, type UiSubcommand } from '../command'
import { uiBranchDir } from '../dir'
import { recordPassed } from '../proof'
import { failureOf, fillTemplate, type CommandRunner } from '../run'
import { BRIEF_FILE, councilDir, DEFAULT_AXES, KEY_FILE, pack, PACK_DIR, SCORES_DIR, SUMMARY_FILE, type CouncilKey } from './pack'
import { formatVerdict, judge, parseReply, type Reply } from './verdict'

export const COUNCIL_USAGE = 'usage: jig ui council pack | score <reviewer> [--file <answer>] | run | summarize'
export const DEFAULT_REVIEWERS: UiCouncilReviewer[] = [{ name: 'host-1' }, { name: 'host-2' }]

const REVIEW_TIMEOUT_MS = 20 * 60_000
const MAX_BUFFER = 64 * 1024 * 1024

const reviewRunner: CommandRunner = (command, cwd) => {
  const result = spawnSync(command, { cwd, shell: true, encoding: 'utf8', timeout: REVIEW_TIMEOUT_MS, maxBuffer: MAX_BUFFER, windowsHide: true })
  return { code: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '', ...(result.error === undefined ? {} : { error: result.error.message }) }
}

const reviewersOf = (ui: UiConfig): UiCouncilReviewer[] => ui.council?.reviewers ?? DEFAULT_REVIEWERS

const readKey = (dir: string): CouncilKey => {
  const path = join(dir, KEY_FILE)
  if (!existsSync(path)) throw new UsageError('no council pack on this branch: capture before and after, then run jig ui council pack')
  return JSON.parse(readFileSync(path, 'utf8')) as CouncilKey
}

const scoreFile = (dir: string, name: string): string => join(dir, SCORES_DIR, `${name}.md`)

const saveScore = (dir: string, key: CouncilKey, name: string, text: string): string[] => {
  const { problems } = parseReply(text, key)
  if (problems.length > 0) return problems
  mkdirSync(join(dir, SCORES_DIR), { recursive: true })
  writeFileSync(scoreFile(dir, name), text)
  return []
}

const hostNames = (reviewers: readonly UiCouncilReviewer[]): string => reviewers.filter((reviewer) => reviewer.command === undefined).map((reviewer) => reviewer.name).join(', ')

const packStep: UiSubcommand = (args, ctx) => {
  if (args.length > 0) throw new UsageError(COUNCIL_USAGE)
  const root = projectRootOf(ctx.cwd)
  requireReferences(root)
  const ui = requireUi(root)
  uiBranchDir(root)
  const dir = councilDir(root)
  const result = pack(dir, ui.council?.axes ?? DEFAULT_AXES, ctx.cwd)
  if (result.missing.length > 0) {
    ctx.io.err(`jig: before and after must show the same scenes and poses:\n${result.missing.map((line) => `  ${line}`).join('\n')}\n`)
    return EXIT_FINDINGS
  }
  const reviewers = reviewersOf(ui)
  const hosts = hostNames(reviewers)
  ctx.io.out(
    [
      `pack: ${join(dir, PACK_DIR)} (${result.pairs.length} pairs, ${result.context.length} neighbor screens)`,
      `brief: ${join(dir, PACK_DIR, BRIEF_FILE)}`,
      ...(hosts === '' ? [] : [`host reviewers: ${hosts}: spawn agent jig:design-judge once per name, then jig ui council score <name>`]),
      ...(reviewers.some((reviewer) => reviewer.command !== undefined) ? ['command reviewers: jig ui council run'] : []),
      '',
    ].join('\n'),
  )
  return 0
}

const readAnswer = (file: string | undefined): string => readFileSync(file ?? 0, 'utf8')

const scoreStep: UiSubcommand = (args, ctx) => {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, strict: true, options: { file: { type: 'string' } } })
  const [name] = positionals
  if (name === undefined || positionals.length > 1) throw new UsageError(COUNCIL_USAGE)
  const root = projectRootOf(ctx.cwd)
  const reviewers = reviewersOf(requireUi(root))
  if (!reviewers.some((reviewer) => reviewer.name === name)) throw new UsageError(`unknown reviewer ${name}: expected ${reviewers.map((reviewer) => reviewer.name).join(', ')}`)
  const dir = councilDir(root)
  const problems = saveScore(dir, readKey(dir), name, readAnswer(values.file))
  if (problems.length > 0) {
    ctx.io.err(`jig: the answer of ${name} is not usable; send it back with these:\n${problems.map((line) => `  ${line}`).join('\n')}\n`)
    return EXIT_FINDINGS
  }
  ctx.io.out(`jig: saved ${scoreFile(dir, name)}\n`)
  return 0
}

const runStep: UiSubcommand = (args, ctx) => {
  if (args.length > 0) throw new UsageError(COUNCIL_USAGE)
  const root = projectRootOf(ctx.cwd)
  const dir = councilDir(root)
  const key = readKey(dir)
  const commands = reviewersOf(requireUi(root)).filter((reviewer) => reviewer.command !== undefined)
  if (commands.length === 0) {
    ctx.io.out('no command reviewers in ui.council.reviewers\n')
    return 0
  }
  const packDir = join(dir, PACK_DIR)
  const run = ctx.run ?? reviewRunner
  let failed = 0
  for (const reviewer of commands) {
    const result = run(fillTemplate(reviewer.command ?? '', { brief: join(packDir, BRIEF_FILE), pack: packDir }), packDir)
    const problems = result.code === 0 ? saveScore(dir, key, reviewer.name, result.stdout) : [failureOf(result)]
    if (problems.length > 0) failed++
    ctx.io.out(problems.length === 0 ? `${reviewer.name}: saved\n` : `${reviewer.name}: ${problems.join('; ')}\n`)
  }
  return failed > 0 ? EXIT_FINDINGS : 0
}

const summarizeStep: UiSubcommand = (args, ctx) => {
  if (args.length > 0) throw new UsageError(COUNCIL_USAGE)
  const root = projectRootOf(ctx.cwd)
  const dir = councilDir(root)
  const key = readKey(dir)
  const reviewers = reviewersOf(requireUi(root))
  const missing = reviewers.filter((reviewer) => !existsSync(scoreFile(dir, reviewer.name))).map((reviewer) => reviewer.name)
  if (missing.length > 0) {
    ctx.io.err(`jig: no answer yet from ${missing.join(', ')}: a round counts only with every reviewer\n`)
    return EXIT_FINDINGS
  }
  const replies: Record<string, Reply> = {}
  for (const reviewer of reviewers) {
    const { reply, problems } = parseReply(readFileSync(scoreFile(dir, reviewer.name), 'utf8'), key)
    if (reply === undefined) throw new Error(`${scoreFile(dir, reviewer.name)}: ${problems.join('; ')}`)
    replies[reviewer.name] = reply
  }
  const verdict = judge(key, replies)
  const summary = formatVerdict(key, verdict, replies)
  writeFileSync(join(dir, SUMMARY_FILE), summary)
  ctx.io.out(summary)
  if (!verdict.passed) return EXIT_FINDINGS
  const votes = verdict.axes.map((axis) => `${axis.axis} ${axis.after}/${axis.before}`).join(', ')
  recordPassed(root, 'ui-council', `jig ui council: ${key.pairs.length} pairs, ${reviewers.length} reviewers, no axis worse (after/before: ${votes})`, ctx.io)
  return 0
}

const STEPS = new Map<string, UiSubcommand>([
  ['pack', packStep],
  ['score', scoreStep],
  ['run', runStep],
  ['summarize', summarizeStep],
])

export const council: UiSubcommand = (args, ctx) => {
  const [step, ...rest] = args
  const handler = step === undefined ? undefined : STEPS.get(step)
  if (handler === undefined) throw new UsageError(COUNCIL_USAGE)
  return handler(rest, ctx)
}
