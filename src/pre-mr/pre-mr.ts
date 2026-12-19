import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { loadConfig, type JigConfig } from '../core/config'
import { git, gitStatus, gitToplevel } from '../core/git'
import { appendJournal, readJournal, type JournalEntry, type JournalRecord } from '../core/journal'
import { ensureJigDir, resolvePluginRoot } from '../core/paths'
import { isObject } from '../core/validator'
import { SchemaChecker } from '../core/json-schema'
import { reportSchemaFile } from '../hook/agent-report'
import { factoryEvidenceProblems } from '../blueprint/evidence'
import { MAIN_AGENT } from '../core/state'
import { requireScopedChanges, resolveBase, splitPathspec, toRootPaths, type FileStat } from '../review/review-plan'
import { logToActiveJournal } from '../task-status/task-status'
import { listWorktrees } from '../worktree/list'
import { councilRosterStamp } from '../ui/council/roster'
import { formatRisk, isRiskLevel, RISK_HINT, riskFloor, riskJson, riskVerdict, type RiskVerdict } from './risk'
import { type Evidence, verdictEvidence, verifierEvidence, verifierNotChecked } from './evidence'
import { liteWorktreeCoordinator } from '../review/factory-worktree'
import { preMrCheck } from './open'
import { externalReviewProof } from '../review/external-proof'
import { breakItMinutes, scopeOf, SCOPE_HINT, uiRequirements } from './ui-requirements'

export const VERIFY_LEVELS = ['unit-test', 'type-check', 'none'] as const

export type VerifyLevel = (typeof VERIFY_LEVELS)[number]

export interface Io {
  out: (text: string) => void
  err: (text: string) => void
}

export interface PreMrContext {
  cwd: string
  io: Io
}

export interface Gap {
  rule: string
  hint: string
  latest?: JournalRecord
}

export type Verdict =
  | { type: 'no-ui-section' }
  | { type: 'no-ui'; reason: string }
  | { type: 'proven'; proofs: JournalRecord[]; breakIt?: JournalRecord; breakItMinutes: number }
  | { type: 'skipped'; skip: JournalRecord; gaps: Gap[]; breakIt?: JournalRecord; breakItMinutes: number }
  | { type: 'missing'; gaps: Gap[]; skippable: boolean }

const EXIT_MISSING = 1
const EXIT_USAGE = 2
const CLI_SESSION = 'cli'
const MAX_BUFFER = 64 * 1024 * 1024

const isBreakIt = (entry: JournalRecord): boolean => entry.kind === 'break-it' || entry.kind === 'bug-bash'

const WAIVED_BY_SKIP: ReadonlySet<string> = new Set<string>(['ui-matrix', 'ui-council'])

export const VERDICTS = ['PASS', 'PASS+NOTES', 'FAIL'] as const
const VERDICT_USAGE = 'usage: jig pre-mr verdict [--factory] --report <verifier.json>'
const BEHAVIOR_USAGE = 'jig pre-mr behavior changed|none "<reason>"'
const PRE_MR_USAGE = 'usage: jig pre-mr [<base>] [--json] [--factory] [--external-review <id>] [--lite-evidence <file>] [-- <pathspec>...] | jig pre-mr behavior changed|none "<reason>" | jig pre-mr break-it "<result>" | jig pre-mr verdict [--factory] --report <verifier.json> | jig pre-mr risk <level> "<why>"'
const SKIP_USAGE = `usage: jig skip-verify --level ${VERIFY_LEVELS.join('|')} --why "<reason>"`

class UsageError extends Error {}

const isUsageError = (error: unknown): error is Error =>
  error instanceof UsageError ||
  (error instanceof TypeError && 'code' in error && typeof error.code === 'string' && error.code.startsWith('ERR_PARSE_ARGS'))

const isVerifyLevel = (value: string | undefined): value is VerifyLevel => VERIFY_LEVELS.some((level) => level === value)

const gitLine = (args: string[], cwd: string): string | undefined => {
  const result = git(args, cwd)
  return result.ok ? result.stdout.split('\n')[0]?.trim() || undefined : undefined
}

const requireRoot = (cwd: string): string => {
  const root = gitToplevel(cwd)
  if (root === undefined) throw new Error('not inside a git repository')
  return root
}

/**
 * The tree object of the whole working tree as it is now, untracked files included and ignored files left out.
 * Built in a copy of the index, so the real index stays untouched. Worktrees share one object store,
 * so a tree written in a slot can be compared from the worktree where the code is written.
 */
export const workingTree = (root: string): string => {
  const dir = mkdtempSync(join(tmpdir(), 'jig-pre-mr-'))
  try {
    const index = join(dir, 'index')
    const current = gitLine(['rev-parse', '--git-path', 'index'], root)
    if (current !== undefined && existsSync(resolve(root, current))) {
      const original = resolve(root, current)
      const timestamp = Math.floor(statSync(original).mtimeMs / 1000)
      copyFileSync(original, index)
      utimesSync(index, timestamp, timestamp)
    }
    const withIndex = (args: string[]) =>
      spawnSync('git', args, { cwd: root, env: { ...process.env, GIT_INDEX_FILE: index }, encoding: 'utf8', windowsHide: true, maxBuffer: MAX_BUFFER })
    const added = withIndex(['add', '-A'])
    if (added.status !== 0) throw new Error(`git add -A into a temporary index failed: ${String(added.stderr).trim()}`)
    const tree = withIndex(['write-tree'])
    const sha = String(tree.stdout).trim()
    if (tree.status !== 0 || sha === '') throw new Error(`git write-tree failed: ${String(tree.stderr).trim()}`)
    return sha
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const snapshot = (root: string): { head: string; tree: string } => {
  const head = gitLine(['rev-parse', 'HEAD'], root)
  if (head === undefined) throw new Error('HEAD has no commit yet')
  return { head, tree: workingTree(root) }
}

const record = (root: string, entry: Omit<JournalEntry, 'session' | 'agent'>): JournalRecord =>
  appendJournal(root, { session: CLI_SESSION, agent: MAIN_AGENT, ...entry })

const mirror = (root: string, decision: string, fields: { why?: string; evidence?: string; result?: string }): void => {
  try {
    logToActiveJournal(root, { phase: 'verify', decision, ...fields })
  } catch {
    return
  }
}

const recordsOf = (root: string): JournalRecord[] => {
  let paths: string[]
  try {
    paths = listWorktrees(root).map((worktree) => worktree.path)
  } catch {
    paths = []
  }
  const seen = new Set<string>()
  const records: JournalRecord[] = []
  for (const path of [root, ...paths]) {
    const key = resolve(path).replace(/\\/g, '/').toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    records.push(...readJournal(path).filter((entry) => entry.kind === 'proof' || isBreakIt(entry) || entry.kind === 'skip-verify' || entry.kind === 'verdict' || entry.kind === 'risk'))
  }
  return records.sort((left, right) => right.ts.localeCompare(left.ts))
}

const changedPaths = (root: string, older: string, newer: string): Set<string> | undefined => {
  const result = git(['diff', '--name-only', '--no-renames', '-z', older, newer], root)
  return result.ok ? new Set(result.stdout.split('\0').filter(Boolean)) : undefined
}

const branchCommits = (root: string, mergeBase: string, head: string): Set<string> => {
  const result = git(['rev-list', `${mergeBase}..${head}`], root)
  const commits = new Set(result.ok ? result.stdout.split('\n').map((line) => line.trim()).filter(Boolean) : [])
  commits.add(head)
  return commits
}

export interface Evaluation {
  root: string
  mergeBase: string
  head: string
  tree: string
  files: string[]
  records: JournalRecord[]
  config: JigConfig
}

const ruleOf = (entry: JournalRecord): string => entry.rule ?? ''

const branchView = ({ root, mergeBase, head, tree, files }: Omit<Evaluation, 'records' | 'config'>) => {
  const commits = branchCommits(root, mergeBase, head)
  commits.add(mergeBase)
  const diffs = new Map<string, Set<string> | undefined>()
  const editedSince = (entry: JournalRecord): Set<string> | undefined => {
    const from = entry.tree ?? ''
    if (!diffs.has(from)) diffs.set(from, from === '' ? undefined : changedPaths(root, from, tree))
    return diffs.get(from)
  }
  return {
    onBranch: (entry: JournalRecord): boolean => entry.head !== undefined && commits.has(entry.head),
    editedSince,
    isFresh: (entry: JournalRecord): boolean => {
      const edited = editedSince(entry)
      return edited !== undefined && files.every((path) => !edited.has(path))
    },
  }
}

type Receipt = JournalRecord & ReturnType<typeof verdictEvidence>

export type AgentVerdict =
  | { type: 'missing'; latest?: JournalRecord }
  | { type: 'failed'; verdict: Receipt }
  | { type: 'given'; verdict: Receipt; status: (typeof VERDICTS)[number]; skips: JournalRecord[] }

export const evaluateVerdict = (evaluation: Evaluation, factory = false): AgentVerdict => {
  const { onBranch, isFresh } = branchView(evaluation)
  const verdicts = evaluation.records.filter((entry) => entry.kind === 'verdict')
  const entry = verdicts.find(isFresh)
  if (entry === undefined) return verdicts[0] === undefined ? { type: 'missing' } : { type: 'missing', latest: verdicts[0] }
  let verdict: Receipt
  try {
    verdict = { ...entry, ...verdictEvidence(entry, factory) }
  } catch {
    return { type: 'failed', verdict: { ...entry, rule: 'FAIL', items: [], message: 'invalid verifier receipt; verify again with --report' } }
  }
  if (verdict.rule === 'FAIL') return { type: 'failed', verdict }
  const skips = evaluation.records.filter((entry) => entry.kind === 'skip-verify' && onBranch(entry))
  return { type: 'given', verdict, status: verdict.rule === 'PASS' && skips.length === 0 ? 'PASS' : 'PASS+NOTES', skips }
}

const VERDICT_HINT = 'spawn agent `jig:verifier` with the acceptance list or scenario ids; it checks each by running it and records `jig pre-mr verdict`'

export const formatAgentVerdict = (verdict: AgentVerdict): string[] => {
  switch (verdict.type) {
    case 'missing':
      return [
        verdict.latest === undefined
          ? `- verdict: not recorded. Run: ${VERDICT_HINT}`
          : `- verdict: the last one at ${verdict.latest.ts} predates edits. Run: ${VERDICT_HINT}`,
      ]
    case 'failed':
      return [`- verdict: FAIL at ${verdict.verdict.ts} (${verdict.verdict.message ?? ''}). Fix what failed, then verify again.`]
    case 'given':
      return [
        `Verdict: ${verdict.status} (${verdict.verdict.message ?? ''})`,
        ...verdict.skips.map((skip) => `Not proven: checks waived at level ${skip.rule ?? 'none'} (${skip.message ?? 'no reason given'})`),
      ]
  }
}

export const evaluate = ({ root, mergeBase, head, tree, files, records, config }: Evaluation): Verdict => {
  if (config.ui === undefined) return { type: 'no-ui-section' }
  const { onBranch, editedSince, isFresh } = branchView({ root, mergeBase, head, tree, files })
  const proofsOf = (rule: string): JournalRecord[] => records.filter((entry) => entry.kind === 'proof' && ruleOf(entry) === rule)
  const scopeRecord = proofsOf('ui-scope').find((entry) => onBranch(entry) && scopeOf(entry) !== undefined)
  if (scopeRecord === undefined) return { type: 'missing', gaps: [{ rule: 'ui-scope', hint: SCOPE_HINT }], skippable: false }
  const scope = scopeOf(scopeRecord)
  if (scope?.value === 'none') return { type: 'no-ui', reason: scope.reason }
  const gaps: Gap[] = []
  const proofs: JournalRecord[] = [scopeRecord]
  for (const { rule, hint, declaration } of uiRequirements(root, config)) {
    const candidates = proofsOf(rule)
    const independent = rule === 'ui-council' && config.ui.council?.requireIndependent === true
    const stamp = independent ? councilRosterStamp(config.ui.council?.reviewers ?? []) : undefined
    const proof = candidates.find((entry) =>
      (declaration ? onBranch(entry) : isFresh(entry)) &&
      (stamp === undefined || entry.message?.endsWith(' ' + stamp) === true)
    )
    if (proof !== undefined) {
      proofs.push(proof)
      continue
    }
    const latest = candidates[0]
    gaps.push({ rule, hint, ...(latest === undefined ? {} : { latest }) })
  }
  const breakIt = records.find((entry) => isBreakIt(entry) && onBranch(entry))
  const advice = { ...(breakIt === undefined ? {} : { breakIt }), breakItMinutes: breakItMinutes(config) }
  if (gaps.length === 0) return { type: 'proven', proofs, ...advice }
  const skip = records.find((entry) => entry.kind === 'skip-verify' && entry.tree !== undefined && editedSince(entry)?.size === 0)
  if (skip === undefined) return { type: 'missing', gaps, skippable: gaps.some((gap) => WAIVED_BY_SKIP.has(gap.rule)) }
  const required = gaps.filter((gap) => !WAIVED_BY_SKIP.has(gap.rule))
  if (required.length > 0) return { type: 'missing', gaps: required, skippable: false }
  return { type: 'skipped', skip, gaps, ...advice }
}

// Runtime behavior is independent of visual-design receipts.
type BehaviorProof =
  | { state: 'not-needed' }
  | { state: 'missing'; gap: Gap }
  | { state: 'recorded'; receipt: JournalRecord }

const behaviorProof = (evaluation: Evaluation, factory: boolean): BehaviorProof => {
  const { onBranch, isFresh } = branchView(evaluation)
  const scopes = evaluation.records.filter((entry) => entry.kind === 'proof' && entry.tool === 'behavior' && onBranch(entry))
  const scope = scopes.find(isFresh)
  if (scope === undefined) {
    return factory || scopes.length > 0
      ? { state: 'missing', gap: { rule: 'behavior-scope', hint: BEHAVIOR_USAGE, ...(scopes[0] === undefined ? {} : { latest: scopes[0] }) } }
      : { state: 'not-needed' }
  }
  if (scope.rule === 'behavior-none') return { state: 'not-needed' }
  const receipts = evaluation.records.filter((entry) => isBreakIt(entry) && onBranch(entry) && entry.ts >= scope.ts)
  const receipt = receipts.find(isFresh)
  if (receipt?.rule === 'passed') return { state: 'recorded', receipt }
  const last = receipt ?? receipts[0]
  return {
    state: 'missing',
    gap: { rule: 'break-it', hint: 'run break-it, then jig pre-mr break-it --passed "<evidence>"',
      ...(last === undefined ? {} : { latest: last }) },
  }
}

const untrackedPaths = (root: string, paths: readonly string[]): string[] =>
  (gitStatus(root, paths) ?? []).filter((entry) => entry.status === '??').map((entry) => entry.path)

const levelLine = (skip: JournalRecord): string => `Verification level: ${skip.rule ?? 'none'} (${skip.message ?? 'no reason given'})`

const describeGap = (gap: Gap): string => {
  const state = gap.latest === undefined ? 'not recorded' : `last receipt at ${gap.latest.ts} (\`${gap.latest.message ?? ''}\`) predates edits`
  return `- ${gap.rule}: ${state}. Run: ${gap.hint}`
}

const breakItLine = (verdict: { breakIt?: JournalRecord; breakItMinutes: number }): string =>
  verdict.breakIt === undefined ? `Break-it: recommended (~${verdict.breakItMinutes} min), not recorded` : `Break-it: ${verdict.breakIt.message ?? ''}`

export const formatVerdict = (verdict: Verdict, baseLine: string): string[] => {
  switch (verdict.type) {
    case 'no-ui-section':
      return [baseLine, 'UI: no ui section in .jig/config.jsonc, not checked', 'Break-it: UI not touched']
    case 'no-ui':
      return [baseLine, `UI scope: none (${verdict.reason})`, 'Break-it: UI not touched']
    case 'proven':
      return [baseLine, ...[...new Set(verdict.proofs)].map((proof) => `proof: \`${proof.message ?? ''}\` at ${proof.ts}`), breakItLine(verdict)]
    case 'skipped':
      return [baseLine, `not proven: ${verdict.gaps.map((gap) => gap.rule).join(', ')}`, breakItLine(verdict), levelLine(verdict.skip)]
    case 'missing':
      return [
        baseLine,
        'pre-mr: the branch lacks UI receipts:',
        ...verdict.gaps.map(describeGap),
        verdict.skippable
          ? `The proof on a running app cannot run here: jig skip-verify --level ${VERIFY_LEVELS.join('|')} --why "<reason>"`
          : 'These need no running app, so jig skip-verify does not waive them.',
      ]
  }
}

const receiptOf = (entry: JournalRecord) => ({ rule: ruleOf(entry), message: entry.message ?? '', at: entry.ts })

const uiJson = (verdict: Verdict) => {
  switch (verdict.type) {
    case 'no-ui-section':
      return { state: verdict.type, proofs: [], gaps: [] }
    case 'no-ui':
      return { state: verdict.type, reason: verdict.reason, proofs: [], gaps: [] }
    case 'proven':
      return { state: verdict.type, proofs: [...new Set(verdict.proofs)].map(receiptOf), gaps: [] }
    case 'skipped':
    case 'missing':
      return {
        state: verdict.type,
        proofs: [],
        gaps: verdict.gaps.map((gap) => ({ rule: gap.rule, hint: gap.hint, ...(gap.latest === undefined ? {} : { staleAt: gap.latest.ts }) })),
      }
  }
}

const breakItJson = (verdict: Verdict) => {
  if (verdict.type !== 'proven' && verdict.type !== 'skipped') return { state: 'not-needed' }
  return verdict.breakIt === undefined
    ? { state: 'recommended', minutes: verdict.breakItMinutes }
    : { state: 'recorded', result: verdict.breakIt.message ?? '', at: verdict.breakIt.ts }
}

const agentVerdictJson = (verdict: AgentVerdict) => {
  switch (verdict.type) {
    case 'missing':
      return { status: 'missing', ...(verdict.latest === undefined ? {} : { staleAt: verdict.latest.ts }) }
    case 'failed':
    case 'given':
      return {
        status: verdict.type === 'failed' ? 'FAIL' : verdict.status,
        evidence: verdict.verdict.message, items: verdict.verdict.items, at: verdict.verdict.ts,
      }
  }
}

const evidenceOf = (verdict: Verdict, agentVerdict: AgentVerdict): Evidence[] => [
  ...(agentVerdict.type === 'missing' ? [] : verifierEvidence(agentVerdict.verdict)),
  ...(verdict.type === 'proven' ? [...new Set(verdict.proofs)].map((entry): Evidence => ({ source: 'ui', item: ruleOf(entry), check: entry.message ?? '', result: 'passed', at: entry.ts })) : []),
  ...((verdict.type === 'proven' || verdict.type === 'skipped') && verdict.breakIt !== undefined
    ? [{ source: 'break-it' as const, check: 'break-it', result: verdict.breakIt.message ?? '', at: verdict.breakIt.ts }]
    : []),
]

const notCheckedOf = (verdict: Verdict, agentVerdict: AgentVerdict): string[] => [
  ...(agentVerdict.type === 'missing' ? [] : verifierNotChecked(agentVerdict.verdict)),
  ...(verdict.type === 'no-ui-section' ? ['UI: no ui section in .jig/config.jsonc'] : []),
  ...(verdict.type === 'skipped' ? verdict.gaps.map((gap) => `${gap.rule}: waived at level ${verdict.skip.rule ?? 'none'} (${verdict.skip.message ?? 'no reason given'})`) : []),
  ...(agentVerdict.type === 'given' ? agentVerdict.skips.map((skip) => `checks waived at level ${skip.rule ?? 'none'} (${skip.message ?? 'no reason given'})`) : []),
]

const evaluateRisk = (evaluation: Evaluation, stats: readonly FileStat[]): RiskVerdict => {
  const { isFresh } = branchView(evaluation)
  const ratings = evaluation.records.filter((entry) => entry.kind === 'risk')
  return riskVerdict(riskFloor(evaluation.config.risk, evaluation.files, stats, evaluation.root), ratings.find(isFresh), ratings[0])
}

const liteEvidenceGap = (root: string, base: string, head: string, evidenceFile: string | undefined, profile: 'lite' | 'full' | undefined, cwd: string): string | undefined => {
  if (evidenceFile === undefined) return profile === 'lite' ? 'Lite delivery requires --lite-evidence from verify-evidence' : undefined
  if (profile === 'full') return 'Berth pinned this run to Full; Lite evidence cannot be used'
  try {
    const status = git(['status', '--porcelain', '--untracked-files=normal'], root)
    if (!status.ok || status.stdout.trim() !== '') return 'Lite delivery requires the clean reviewed checkout'
    const reports: unknown = JSON.parse(readFileSync(resolve(cwd, evidenceFile), 'utf8'))
    if (!isObject(reports)) return 'invalid Lite evidence bundle'
    const problems = factoryEvidenceProblems({
      plan: reports['plan'], second: reports['second'], readiness: reports['readiness'], verified: reports['verified'],
    }, resolvePluginRoot(), head, base)
    return problems.length > 0 ? problems.join('; ') : undefined
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

const check = (args: string[], ctx: PreMrContext): number => {
  const split = splitPathspec(args)
  if (split.paths?.length === 0) throw new UsageError(PRE_MR_USAGE)
  const { positionals, values } = parseArgs({ args: split.options, allowPositionals: true, strict: true, options: { json: { type: 'boolean' }, factory: { type: 'boolean' }, 'external-review': { type: 'string' }, 'lite-evidence': { type: 'string' } } })
  if (positionals.length > 1 || (values['lite-evidence'] !== undefined && values.factory !== true)) throw new UsageError(PRE_MR_USAGE)
  const root = requireRoot(ctx.cwd)
  const paths = toRootPaths(root, ctx.cwd, split.paths ?? [])
  const markReady = preMrCheck(root, values.factory === true, paths)
  const base = resolveBase(root, positionals[0], 'pre-mr', paths)
  const files = [...new Set([...base.stats.map((stat) => stat.path), ...untrackedPaths(root, paths)])]
  requireScopedChanges(paths, files.length, base.ref)
  const { head, tree } = snapshot(root)
  const evaluation = { root, mergeBase: base.mergeBase, head, tree, files, records: recordsOf(root), config: loadConfig(root) }
  const verdict = evaluate(evaluation)
  const agentVerdict = evaluateVerdict(evaluation, values.factory === true)
  const risk = evaluateRisk(evaluation, base.stats)
  const behavior = behaviorProof(evaluation, values.factory === true)
  const coordinator = process.env['BERTH_AGENT_ID']
  const boundLite = values.factory === true ? liteWorktreeCoordinator(root) : undefined
  const needsPin = values.factory === true && (boundLite !== undefined || Boolean(coordinator) || values['lite-evidence'] !== undefined)
  const externalReview = externalReviewProof(root, head, values['external-review'], needsPin, base.mergeBase)
  const lite = externalReview.profile === 'lite'
  const scopeGap = boundLite !== undefined && externalReview.profile === 'full'
    ? 'A Lite worktree cannot be delivered by a Full-pinned run; restart from a clean base'
    : lite && boundLite !== coordinator ? 'bind the candidate worktree to this Lite coordinator first'
      : lite && paths.length > 0 ? 'Lite delivery must review the entire candidate; remove the path filter' : undefined
  const riskGap = lite && (risk.type !== 'rated' || risk.level !== 'low') ? 'Lite delivery requires a fresh low risk rating, including the project risk floor' : undefined
  const liteGap = scopeGap ?? riskGap ?? liteEvidenceGap(root, base.mergeBase, head, values['lite-evidence'], externalReview.profile, ctx.cwd)
  const isReady = liteGap === undefined && verdict.type !== 'missing' && agentVerdict.type === 'given' && behavior.state !== 'missing' && externalReview.state !== 'blocked'
  if (isReady) markReady()
  const evidence = evidenceOf(verdict, agentVerdict).filter((entry) => behavior.state === 'not-needed' || entry.source !== 'break-it')
  if (behavior.state === 'recorded') evidence.push({ source: 'break-it', check: 'break-it', result: behavior.receipt.message ?? '', at: behavior.receipt.ts })
  if (values.json === true) {
    const report = {
      ready: isReady,
      base: { ref: base.ref, mergeBase: base.mergeBase, source: base.source },
      verdict: agentVerdictJson(agentVerdict),
      risk: riskJson(risk),
      ...(externalReview.state === 'blocked' ? { externalReview: { state: 'blocked', reason: externalReview.reason } } : {}),
      ...(externalReview.state === 'clean' ? { externalReview: { state: 'clean', id: externalReview.id } } : {}),
      ...(liteGap === undefined ? {} : { liteEvidence: { state: 'blocked', reason: liteGap } }),
      ui: uiJson(verdict),
      breakIt: behavior.state === 'not-needed' ? breakItJson(verdict)
        : behavior.state === 'recorded' ? { state: 'recorded', result: behavior.receipt.message ?? '', at: behavior.receipt.ts }
        : { state: 'missing', rule: behavior.gap.rule, hint: behavior.gap.hint },
      evidence,
      notChecked: notCheckedOf(verdict, agentVerdict),
    }
    ctx.io.out(`${JSON.stringify(report, null, 2)}\n`)
    return isReady ? 0 : EXIT_MISSING
  }
  const baseLine = `base: ${base.ref} (merge base ${base.mergeBase.slice(0, 8)}, from ${base.source})`
  const verdictLines = formatAgentVerdict(agentVerdict)
  const lines = [
    ...formatVerdict(verdict, baseLine).filter((line) => behavior.state === 'not-needed' || !line.startsWith('Break-it:')),
    ...(behavior.state === 'missing' ? [describeGap(behavior.gap)] : behavior.state === 'recorded' ? [breakItLine({ breakIt: behavior.receipt, breakItMinutes: 0 })] : []),
    ...(agentVerdict.type === 'given' ? verdictLines : ['pre-mr: the branch lacks an independent verdict:', ...verdictLines]),
    ...(externalReview.state === 'blocked' ? [`pre-mr: ${externalReview.reason}`] : []),
    ...(liteGap === undefined ? [] : [`pre-mr: ${liteGap}`]),
    formatRisk(risk),
  ]
  if (!isReady) {
    ctx.io.err(`${lines.join('\n')}\n`)
    return EXIT_MISSING
  }
  ctx.io.out(`${lines.join('\n')}\n`)
  return 0
}

const textArgument = (args: string[], usage: string): string => {
  const parts = args[0] === '--' ? args.slice(1) : args
  const text = parts.join(' ').trim()
  if (text === '' || (args[0] !== '--' && text.startsWith('-'))) throw new UsageError(usage)
  return text
}

export const recordUiProof = (root: string, kind: string, message: string): JournalRecord => {
  ensureJigDir(root)
  const entry = record(root, { kind: 'proof', tool: 'ui', rule: kind, message, ...snapshot(root) })
  mirror(root, `proof:${kind}`, { evidence: message, result: 'passed' })
  return entry
}

const breakIt = (args: string[], ctx: PreMrContext): number => {
  const flag = args[0]
  const outcome = flag === '--passed' || flag === '--failed' || flag === '--blocked' ? flag.slice(2) : undefined
  const result = textArgument(outcome === undefined ? args : args.slice(1), 'usage: jig pre-mr break-it [--passed|--failed|--blocked] "<evidence>"')
  const root = requireRoot(ctx.cwd)
  ensureJigDir(root)
  const entry = record(root, { kind: 'break-it', ...(outcome === undefined ? {} : { rule: outcome }), message: result, ...snapshot(root) })
  mirror(root, 'break-it', { result })
  ctx.io.out(`jig: recorded break-it at ${entry.ts}\n`)
  return 0
}

const recordBehavior = (args: string[], ctx: PreMrContext): number => {
  const [scope, ...rest] = args
  if (scope !== 'changed' && scope !== 'none') throw new UsageError('usage: ' + BEHAVIOR_USAGE)
  const reason = textArgument(rest, 'usage: ' + BEHAVIOR_USAGE)
  const root = requireRoot(ctx.cwd)
  ensureJigDir(root)
  const entry = record(root, { kind: 'proof', tool: 'behavior', rule: 'behavior-' + scope, message: reason, ...snapshot(root) })
  ctx.io.out('jig: recorded behavior scope ' + scope + ' at ' + entry.ts + '\n')
  return 0
}

const isVerdict = (value: string | undefined): value is (typeof VERDICTS)[number] => VERDICTS.some((status) => status === value)

const RISK_USAGE = `usage: ${RISK_HINT}`

const recordRisk = (args: string[], ctx: PreMrContext): number => {
  const [level, ...rest] = args
  if (!isRiskLevel(level)) throw new UsageError(RISK_USAGE)
  const why = textArgument(rest, RISK_USAGE)
  const root = requireRoot(ctx.cwd)
  ensureJigDir(root)
  const entry = record(root, { kind: 'risk', rule: level, message: why, ...snapshot(root) })
  mirror(root, `risk:${level}`, { evidence: why })
  ctx.io.out(`jig: recorded risk ${level} at ${entry.ts}; jig pre-mr raises it to the floor of risk in .jig/config.jsonc, and an edit makes it stale\n`)
  return 0
}

const baseForVerdict = (root: string): ReturnType<typeof resolveBase> | undefined => {
  for (const candidate of [undefined, 'main', 'develop', 'master']) {
    try {
      return resolveBase(root, candidate, 'pre-mr', [])
    } catch {
      continue
    }
  }
  return undefined
}

const missingUiGaps = (root: string, snap: { head: string; tree: string }): Gap[] => {
  const config = loadConfig(root)
  if (config.ui === undefined) return []
  const base = baseForVerdict(root)
  if (base === undefined) return []
  const files = [...new Set([...base.stats.map((stat) => stat.path), ...untrackedPaths(root, [])])]
  const verdict = evaluate({ root, mergeBase: base.mergeBase, head: snap.head, tree: snap.tree, files, records: recordsOf(root), config })
  return verdict.type === 'missing' ? verdict.gaps : []
}

const verifierReport = (path: string, head: string) => {
  let report: unknown
  try {
    report = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    throw new Error('cannot read verifier report as JSON')
  }
  const errors = new SchemaChecker().violations(reportSchemaFile(resolvePluginRoot(), 'verifier'), report)
  if (errors.length > 0) throw new Error(errors.join('; '))
  if (!isObject(report) || typeof report['verdict'] !== 'string') throw new Error('missing verifier verdict')
  if (report['head'] !== undefined && report['head'] !== head) throw new Error('verifier report is for a different HEAD')
  return { rule: report['verdict'], items: report['items'] }
}

const recordVerdict = (args: string[], ctx: PreMrContext): number => {
  const factory = args[0] === '--factory'
  const [status, ...rest] = factory ? args.slice(1) : args
  const path = rest[0]
  const root = requireRoot(ctx.cwd)
  ensureJigDir(root)
  const snap = snapshot(root)
  let shared: ReturnType<typeof verdictEvidence>
  try {
    if (status !== '--report' && !isVerdict(status)) throw new UsageError(VERDICT_USAGE)
    if (status === '--report' && (!path || rest.length !== 1)) throw new UsageError(VERDICT_USAGE)
    const receipt = status === '--report' && path ? verifierReport(resolve(ctx.cwd, path), snap.head)
      : { rule: status, message: textArgument(rest, VERDICT_USAGE) }
    shared = verdictEvidence(receipt, factory)
    const gaps = shared.rule === 'FAIL' ? [] : missingUiGaps(root, snap)
    if (gaps.length > 0) throw new Error(`cannot record ${shared.rule}: missing UI receipts (${gaps.map((gap) => gap.rule).join(', ')}); record them or record FAIL`)
  } catch (error) {
    preMrCheck(root, factory)
    record(root, { kind: 'verdict', rule: 'invalid', ...snap })
    if (isUsageError(error)) throw error
    ctx.io.err(`jig: ${error instanceof Error ? error.message : String(error)}\n`)
    return EXIT_MISSING
  }
  const entry = record(root, { kind: 'verdict', ...shared, ...snap })
  if (shared.rule === 'FAIL') preMrCheck(root, factory)
  mirror(root, `verdict:${shared.rule}`, { evidence: shared.message })
  ctx.io.out(`jig: recorded verdict ${shared.rule} at ${entry.ts}; an edit to the branch's files makes it stale\n`)
  return 0
}

const withUsage = (run: () => number, io: Io): number => {
  try {
    return run()
  } catch (error) {
    if (!isUsageError(error)) throw error
    io.err(`jig: ${error.message}\n`)
    return EXIT_USAGE
  }
}

export const preMr = (args: string[], ctx: PreMrContext): number =>
  withUsage(() => {
    const [sub, ...rest] = args
    if (sub === 'behavior') return recordBehavior(rest, ctx)
    if (sub === 'break-it') return breakIt(rest, ctx)
    if (sub === 'verdict') return recordVerdict(rest, ctx)
    if (sub === 'risk') return recordRisk(rest, ctx)
    return check(args, ctx)
  }, ctx.io)

export const skipVerify = (args: string[], ctx: Pick<PreMrContext, 'cwd' | 'io'>): number =>
  withUsage(() => {
    const { values, positionals } = parseArgs({ args, allowPositionals: true, strict: true, options: { level: { type: 'string' }, why: { type: 'string' } } })
    const why = values.why?.trim() ?? ''
    if (positionals.length > 0 || !isVerifyLevel(values.level) || why === '') throw new UsageError(SKIP_USAGE)
    const root = requireRoot(ctx.cwd)
    ensureJigDir(root)
    const entry = record(root, { kind: 'skip-verify', rule: values.level, message: why, ...snapshot(root) })
    mirror(root, `skip-verify:${values.level}`, { why })
    ctx.io.out(`${levelLine(entry)}\njig pre-mr passes with this level until the next edit\n`)
    return 0
  }, ctx.io)

const processIo: Io = {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
}

export const runPreMr = (args: string[]): number => preMr(args, { cwd: process.cwd(), io: processIo })

export const runSkipVerify = (args: string[]): number => skipVerify(args, { cwd: process.cwd(), io: processIo })
