import { configWeakening, weakeningQuestion } from './config-guard'
import { forgeProblem } from './forge'
import { canRoleEdit, HIDDEN_DENIAL, holdsHiddenScenarios, isImplementer, LEARNING_TRIAGE, roleShellDenial } from './role-guard'
import { openingProblem } from '../pre-mr/open'
import { handbackReportIn, JIG_AGENT, reportBlock, reportProblems, reportSchemaFile, roleOf, roleReportContract } from './agent-report'
import { appendFileSync, existsSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { resolveAdapter, type AgentAdapter } from '../adapters'
import { loadConfig } from '../core/config'
import { activeRunContext, logToActiveJournal } from '../task-status/task-status'
import { agentRow } from '../task-status/agents'
import { appendJournal, rotateJournal, type JournalEntry } from '../core/journal'
import { ensureJigDir, jigPaths, resolvePluginRoot, toSlash } from '../core/paths'
import { configDriftLine, loadPlan } from '../core/plan'
import { changedSince, takeSnapshot, type Snapshot } from '../core/snapshot'
import {
  closeShellCall,
  createSessionState,
  MAIN_AGENT,
  openShellCall,
  openShellCalls,
  pruneStates,
  readState,
  resetSnapshot,
  writeState,
  type SessionState,
} from '../core/state'
import { claimBrief, gateBrief, gateEdit, pruneGateClaims, releaseBrief, resetGateSkills } from '../rules/gate'
import { deliver, markTold, resetTold } from '../context/deliver'
import { RULE_FILES } from '../context/chain'
import { checkEdit } from '../gates/edit'
import { stopGate } from '../gates/stop'
import { collapseFindings, limitLines, POST_EDIT_LINE_LIMIT, type Finding } from '../tools/finding'
import { missingDepsOf, unprovisionedWorktrees, type Unprovisioned } from '../worktree/deps-pool'
import { linkedWorktreeRoot, listWorktrees, samePath } from '../worktree/list'
import type { EventBase, FileEdit, JigEvent, Outcome } from './types'

type Command = (args: string[]) => number | Promise<number>

export type { EditPair, EventBase, JigEvent, Outcome, SessionSource } from './types'

interface HookContext extends EventBase {
  pluginRoot: string
  agent: string
  turn?: number
}

type EventOf<K extends JigEvent['kind']> = Extract<JigEvent, { kind: K }>

const NONE: Outcome = { type: 'none' }
const AGENT_FLAG = '--agent'

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error))

const journal = (ctx: HookContext, entry: Omit<JournalEntry, 'session' | 'agent'>): void => {
  try {
    const turn = ctx.turn ?? readState(ctx.projectRoot, ctx.sessionId)?.turn
    appendJournal(ctx.projectRoot, { session: ctx.sessionId, agent: ctx.agent, ...entry, ...(turn === undefined ? {} : { turn }) })
  } catch {
    return
  }
}

const journalFailure = (ctx: HookContext, error: unknown): void => {
  journal(ctx, { kind: 'hook-failure', tool: 'jig', message: errorMessage(error) })
}

const trackTurn = (ctx: HookContext, state: SessionState): SessionState => {
  ctx.turn = state.turn
  return state
}

const openSession = (ctx: HookContext): SessionState =>
  trackTurn(ctx, readState(ctx.projectRoot, ctx.sessionId) ?? createSessionState(ctx.sessionId, takeSnapshot(ctx.projectRoot)))

const contextOf = (parts: readonly string[]): Outcome =>
  parts.length === 0 ? NONE : { type: 'context', text: parts.join('\n') }

const deliverPostTool = (ctx: HookContext, state: SessionState, parts: readonly string[]): Outcome => {
  if (parts.length === 0) return NONE
  if (ctx.buffersPostToolContext !== true) return contextOf(parts)
  const queued = state.pendingContext?.[ctx.agent] ?? []
  state.pendingContext = { ...state.pendingContext, [ctx.agent]: [...queued, parts.join('\n')] }
  return NONE
}

const claimedBrief = (ctx: HookContext): boolean => ctx.startContext !== undefined && attempt(ctx, () => claimBrief(ctx)) === true

const forgetBrief = (ctx: HookContext): void => attempt(ctx, () => releaseBrief(ctx))

const briefText = (ctx: HookContext): string[] =>
  noteOf(ctx, () => {
    const role = ctx.agent === MAIN_AGENT ? roleOfCall(ctx) : jigRoleOf(ctx)
    return role !== undefined && !canRoleEdit(ctx.pluginRoot, role) ? undefined : gateBrief(loadConfig(ctx.projectRoot))
  })

const briefOnce = (ctx: HookContext): string[] => (claimedBrief(ctx) ? briefText(ctx) : [])

const briefAtStart = (ctx: HookContext, takesContext: boolean | undefined): string[] => {
  if (takesContext === undefined) return []
  if (!takesContext) {
    forgetBrief(ctx)
    return []
  }
  claimedBrief(ctx)
  return briefText(ctx)
}

const briefAtSession = (event: EventOf<'session-start'>, ctx: HookContext, hadState: boolean): string[] => {
  if (event.source !== 'resume' && event.source !== 'fork') return briefAtStart(ctx, ctx.startContext?.session)
  if (ctx.startContext?.session === true || !hadState) claimedBrief(ctx)
  return []
}

const flushPendingContext = (ctx: HookContext): Outcome => {
  const state = readState(ctx.projectRoot, ctx.sessionId)
  const queued = state?.pendingContext?.[ctx.agent]
  if (state === undefined || queued === undefined || queued.length === 0) return NONE
  const rest = { ...state.pendingContext }
  delete rest[ctx.agent]
  if (Object.keys(rest).length === 0) delete state.pendingContext
  else state.pendingContext = rest
  writeState(ctx.projectRoot, state)
  return contextOf(queued)
}

const compactRunLine = (ctx: HookContext, now: number): string | undefined => {
  try {
    return activeRunContext(ctx.projectRoot, new Date(now))
  } catch (error) {
    journalFailure(ctx, error)
    return undefined
  }
}

const hasProjectConfig = (projectRoot: string): boolean => {
  const paths = jigPaths(projectRoot)
  return existsSync(paths.config) || existsSync(paths.localConfig)
}

const isDepsPooled = (projectRoot: string): boolean => hasProjectConfig(projectRoot) && loadConfig(projectRoot).worktree?.depsPool !== undefined

const toldWorktrees = (ctx: HookContext, state: SessionState): string[] => state.toldWorktrees?.[ctx.agent] ?? []

const tell = (ctx: HookContext, state: SessionState, checked: readonly string[], missing: readonly Unprovisioned[]): string | undefined => {
  state.toldWorktrees = { ...state.toldWorktrees, [ctx.agent]: [...toldWorktrees(ctx, state), ...checked.map(toSlash)] }
  if (missing.length === 0) return undefined
  const jig = `node "${toSlash(join(ctx.pluginRoot, 'bin', 'jig.mjs'))}"`
  return missing
    .map(({ path, deps }) => {
      const dir = toSlash(path)
      return `jig: worktree ${dir} has no ${deps} of its own. Before tests, a build or a dev server there, run \`${jig} worktree seed "${dir}"\` then \`${jig} worktree deps "${dir}"\` in the foreground: a pool miss installs, which takes minutes.`
    })
    .join('\n')
}

const cwdWorktreeNote = (ctx: HookContext, state: SessionState): string | undefined => {
  const root = linkedWorktreeRoot(ctx.cwd)
  if (root === undefined || toldWorktrees(ctx, state).some((told) => samePath(told, root)) || !isDepsPooled(ctx.projectRoot)) return undefined
  const deps = missingDepsOf(root)
  return tell(ctx, state, [root], deps === undefined ? [] : [{ path: root, deps }])
}

const worktreePathsOf = (ctx: HookContext): string[] | undefined => {
  try {
    return listWorktrees(ctx.projectRoot).map((worktree) => worktree.path)
  } catch (error) {
    journalFailure(ctx, error)
    return undefined
  }
}

const newWorktreesNote = (ctx: HookContext, state: SessionState, before: readonly string[]): string | undefined => {
  const known = [...before, ...toldWorktrees(ctx, state)]
  const missing = unprovisionedWorktrees(ctx.projectRoot).filter((worktree) => !known.some((path) => samePath(path, worktree.path)))
  return tell(ctx, state, missing.map((worktree) => worktree.path), missing)
}

const attempt = <T>(ctx: HookContext, action: () => T): T | undefined => {
  try {
    return action()
  } catch (error) {
    journalFailure(ctx, error)
    return undefined
  }
}

const noteOf = (ctx: HookContext, note: () => string | undefined): string[] => {
  const text = attempt(ctx, note)
  return text === undefined ? [] : [text]
}

const launchDirOf = (ctx: HookContext, state: SessionState): string => state.launchDir ?? ctx.projectRoot

const rulesSession = (ctx: HookContext): SessionState => {
  const state = openSession(ctx)
  if (state.toldRules?.[ctx.agent] === undefined) markTold(state, ctx.agent, ctx.native?.atStart(launchDirOf(ctx, state)) ?? [])
  return state
}

const rulesFor = (ctx: HookContext, state: SessionState, targets: readonly string[]): string[] =>
  noteOf(ctx, () => deliver(state, ctx.agent, targets)?.text)

const absoluteIn = (ctx: HookContext, file: string): string => resolve(ctx.projectRoot, file)

const sessionStart = (event: EventOf<'session-start'>, ctx: HookContext): Outcome => {
  const now = Date.now()
  ensureJigDir(ctx.projectRoot)
  const plan = loadPlan(ctx.projectRoot, ctx.pluginRoot)
  pruneStates(ctx.projectRoot, now)
  pruneGateClaims(ctx.projectRoot, now)
  rotateJournal(ctx.projectRoot, now)
  const snapshot = takeSnapshot(ctx.projectRoot)
  const known = readState(ctx.projectRoot, ctx.sessionId)
  const state = known ?? createSessionState(ctx.sessionId, snapshot)
  resetSnapshot(state, snapshot)
  trackTurn(ctx, state)
  if (event.source !== 'compact' && ctx.agent === MAIN_AGENT) state.launchDir = ctx.cwd
  const parts: string[] = []
  if (event.source === 'compact') {
    resetTold(state, ctx.agent)
    resetGateSkills(ctx.projectRoot, ctx.sessionId, ctx.agent)
    const runLine = compactRunLine(ctx, now)
    if (runLine !== undefined) {
      parts.push(runLine)
    }
  }
  parts.push(...noteOf(ctx, () => cwdWorktreeNote(ctx, state)))
  if (ctx.role !== undefined && ctx.agent === MAIN_AGENT) parts.push(roleReportContract(ctx.role, reportSchemaFile(ctx.pluginRoot, ctx.role)))
  parts.push(...briefAtSession(event, ctx, known !== undefined))
  writeState(ctx.projectRoot, state)
  const driftLine = configDriftLine(plan)
  if (driftLine !== undefined) {
    parts.push(driftLine)
  }
  return contextOf(parts)
}

const compact = (ctx: HookContext): Outcome => {
  const state = openSession(ctx)
  resetTold(state, ctx.agent)
  resetGateSkills(ctx.projectRoot, ctx.sessionId, ctx.agent)
  writeState(ctx.projectRoot, state)
  if (ctx.agent !== MAIN_AGENT || ctx.startContext?.session === false) forgetBrief(ctx)
  return NONE
}

const isRuleFile = (path: string): boolean => RULE_FILES.includes(basename(path))

const markReadRules = (ctx: HookContext, state: SessionState, paths: readonly string[]): void => {
  markTold(state, ctx.agent, paths.filter(isRuleFile))
}

const touch = (event: EventOf<'touch'>, ctx: HookContext): Outcome => {
  const state = rulesSession(ctx)
  if (event.read) {
    markReadRules(ctx, state, event.paths)
    const native = ctx.native
    if (native !== undefined) {
      for (const path of event.paths) markTold(state, ctx.agent, native.onRead(path, launchDirOf(ctx, state)))
    }
  }
  const parts = [...briefOnce(ctx), ...rulesFor(ctx, state, event.paths)]
  const outcome = deliverPostTool(ctx, state, parts)
  writeState(ctx.projectRoot, state)
  return outcome
}

const instructionsLoaded = (event: EventOf<'instructions-loaded'>, ctx: HookContext): Outcome => {
  const state = rulesSession(ctx)
  markTold(state, ctx.agent, [event.file])
  writeState(ctx.projectRoot, state)
  return NONE
}

const RETRY = 'jig: repeat the same edit after you have taken these instructions into account; it will pass.'

const rulesBackstop = (ctx: HookContext, files: readonly string[]): string | undefined => {
  const state = rulesSession(ctx)
  const delivery = deliver(state, ctx.agent, files.map((file) => absoluteIn(ctx, file)), { requireRules: true })
  if (delivery === undefined) return undefined
  writeState(ctx.projectRoot, state)
  return `${delivery.text}\n\n${RETRY}`
}

const prompt = (event: EventOf<'prompt'>, ctx: HookContext): Outcome => {
  if (isImplementer(ctx.role) && holdsHiddenScenarios(event.text ?? '')) return { type: 'block', reason: HIDDEN_DENIAL }
  const state = openSession(ctx)
  resetSnapshot(state, takeSnapshot(ctx.projectRoot))
  state.turn += 1
  ctx.turn = state.turn
  writeState(ctx.projectRoot, state)
  return NONE
}

const preInvocation = (event: EventOf<'pre-invocation'>, ctx: HookContext): Outcome => {
  if (event.invocationNum === 0) {
    const gated = prompt({ kind: 'prompt', ...(event.text === undefined ? {} : { text: event.text }) }, ctx)
    if (gated.type !== 'none') return gated
  }
  return flushPendingContext(ctx)
}

const gateFile = (event: FileEdit, ctx: HookContext): Outcome => {
  const weakened = configWeakening(ctx.projectRoot, event.file, event.edits)
  if (weakened.length > 0) {
    journal(ctx, { kind: 'deny', tool: 'jig', rule: 'jig/config-guard', file: event.file, message: weakened.join(', ') })
    return { type: 'ask', reason: weakeningQuestion(event.file, weakened) }
  }
  const verdict = gateEdit({
    projectRoot: ctx.projectRoot,
    pluginRoot: ctx.pluginRoot,
    sessionId: ctx.sessionId,
    agent: ctx.agent,
    file: event.file,
    edits: event.edits,
    config: loadConfig(ctx.projectRoot),
  })
  for (const hit of verdict.hits) {
    journal(ctx, { kind: 'deny', tool: 'jig', rule: hit.rule, file: event.file, ...(hit.line === undefined ? {} : { line: hit.line }), message: hit.message })
  }
  return verdict.reason === undefined ? NONE : { type: 'deny', reason: verdict.reason }
}

const preEdit = (event: FileEdit, ctx: HookContext): Outcome => {
  const rules = rulesBackstop(ctx, [event.file])
  return rules === undefined ? gateFile(event, ctx) : { type: 'deny', reason: rules }
}

const prePatch = (event: EventOf<'pre-patch'>, ctx: HookContext): Outcome => {
  const rules = rulesBackstop(ctx, event.files.map((file) => file.file))
  if (rules !== undefined) return { type: 'deny', reason: rules }
  const reasons = event.files.map((file) => gateFile(file, ctx)).flatMap((outcome) => (outcome.type === 'deny' || outcome.type === 'ask' ? [outcome.reason] : []))
  return reasons.length === 0 ? NONE : { type: 'deny', reason: reasons.join('\n\n') }
}

const editToolFindings = async (ctx: HookContext, file: string): Promise<Finding[]> => {
  let runs: Awaited<ReturnType<typeof checkEdit>>
  try {
    runs = await checkEdit(loadPlan(ctx.projectRoot, ctx.pluginRoot), ctx.projectRoot, file)
  } catch (error) {
    journalFailure(ctx, error)
    return []
  }
  for (const toolRun of runs) {
    if (toolRun.failure !== undefined) {
      journal(ctx, { kind: 'tool-failure', tool: toolRun.tool, file, message: toolRun.failure, durationMs: toolRun.durationMs })
    }
    for (const finding of toolRun.findings) {
      journal(ctx, { kind: 'finding', tool: finding.tool, rule: finding.rule, file: finding.file, line: finding.line, message: finding.message })
    }
  }
  return runs.flatMap((toolRun) => toolRun.findings)
}

const postEdit = async (files: readonly string[], ctx: HookContext): Promise<Outcome> => {
  const now = Date.now()
  const state = rulesSession(ctx)
  const toolFindings: Finding[] = []
  for (const file of files) {
    state.edits.push({ path: file, at: now, agent: ctx.agent })
    toolFindings.push(...(await editToolFindings(ctx, file)))
  }
  const findingLines = collapseFindings(toolFindings)
  const worktreeNote = noteOf(ctx, () => cwdWorktreeNote(ctx, state))
  const rules = rulesFor(ctx, state, files.map((file) => absoluteIn(ctx, file)))
  const outcome = deliverPostTool(ctx, state, [...briefOnce(ctx), ...rules, ...limitLines(findingLines, POST_EDIT_LINE_LIMIT, ctx.pluginRoot), ...worktreeNote])
  writeState(ctx.projectRoot, state)
  return outcome
}

const jigRoleOf = (ctx: HookContext): string | undefined =>
  ctx.agentType !== undefined && JIG_AGENT.test(ctx.agentType) ? roleOf(ctx.agentType) : undefined

const roleOfCall = (ctx: HookContext): string | undefined => jigRoleOf(ctx) ?? ctx.role

const preSpawn = (event: EventOf<'pre-spawn'>): Outcome =>
  isImplementer(roleOf(event.agentType)) && holdsHiddenScenarios(event.prompt) ? { type: 'deny', reason: HIDDEN_DENIAL } : NONE

const preShell = (event: EventOf<'pre-shell' | 'pre-forge'>, ctx: HookContext): Outcome => {
  const role = roleOfCall(ctx)
  const command = event.kind === 'pre-shell' ? event.command ?? '' : ''
  const roleDenial = isImplementer(role) || role === LEARNING_TRIAGE
    ? 'jig/role: only the runner may open a request for this role.'
    : undefined
  const denial = event.kind === 'pre-forge' ? roleDenial : roleShellDenial(role, command)
  if (denial !== undefined) {
    journal(ctx, { kind: 'deny', tool: 'jig', rule: role ?? '', message: command })
    return { type: 'deny', reason: denial }
  }
  let outcome: Outcome = NONE
  try {
    const problem = event.kind === 'pre-forge' ? openingProblem(ctx.cwd, event.source) : forgeProblem(event.cwd ?? ctx.cwd, command, roleDenial)
    if (problem && (!event.interactive || roleDenial)) return { type: 'deny', reason: problem }
    if (problem) outcome = { type: 'ask', reason: problem }
  } catch {
    return { type: 'deny', reason: 'jig/pre-mr: cannot read the branch verification status. Check the checkout and rerun jig pre-mr.' }
  }
  if (event.kind === 'pre-forge' || !hasProjectConfig(ctx.projectRoot)) return outcome
  const snapshot = takeSnapshot(ctx.projectRoot)
  const worktrees = isDepsPooled(ctx.projectRoot) ? worktreePathsOf(ctx) : undefined
  openShellCall(ctx.projectRoot, ctx.sessionId, event.callId, worktrees === undefined ? { snapshot } : { snapshot, worktrees })
  return outcome
}

const attributeShellChanges = (ctx: HookContext, state: SessionState, before: Snapshot): void => {
  const at = Date.now()
  for (const path of changedSince(ctx.projectRoot, before)) {
    state.edits.push({ path, at, agent: ctx.agent, via: 'shell' })
  }
}

const postShell = (event: EventOf<'post-shell'>, ctx: HookContext): Outcome => {
  const call = event.isBackground ? undefined : closeShellCall(ctx.projectRoot, ctx.sessionId, event.callId)
  const paths = event.paths ?? []
  const brief = briefOnce(ctx)
  if (call === undefined && paths.length === 0 && brief.length === 0) return NONE
  const state = rulesSession(ctx)
  markReadRules(ctx, state, paths)
  const rules = rulesFor(ctx, state, paths)
  if (call !== undefined) attributeShellChanges(ctx, state, call.snapshot)
  const before = call?.worktrees
  const worktreeNote = before === undefined ? [] : noteOf(ctx, () => newWorktreesNote(ctx, state, before))
  const outcome = deliverPostTool(ctx, state, [...brief, ...rules, ...worktreeNote])
  writeState(ctx.projectRoot, state)
  return outcome
}

const AGENT_PATH = /\S*[\\/]agents[\\/]([\w-]+)\.md\b/g

const subagentStart = (event: EventOf<'subagent-start'>, ctx: HookContext): Outcome => {
  const prompt = event.prompt?.replace(AGENT_PATH, 'agent jig:$1')
  journal(ctx, { kind: 'subagent-start', tool: 'jig', rule: event.agentType, ...(prompt === undefined ? {} : { message: prompt }) })
  const state = openSession(ctx)
  resetTold(state, ctx.agent)
  writeState(ctx.projectRoot, state)
  logToActiveJournal(ctx.projectRoot, agentRow('start', event.agentId, event.agentType, event.details))
  return contextOf(briefAtStart(ctx, ctx.startContext?.subagent))
}

const checkReport = (ctx: HookContext, role: string, reports: readonly (string | undefined)[]): Outcome => {
  const schemaFile = reportSchemaFile(ctx.pluginRoot, role)
  let problems: string[] = []
  for (const report of reports) {
    if (report === undefined) continue
    problems = reportProblems(report, schemaFile)
    if (problems.length === 0) return NONE
  }
  journal(ctx, { kind: 'report-block', tool: 'jig', rule: role, message: problems.join('; ') })
  return { type: 'block', reason: reportBlock(problems, schemaFile) }
}

const subagentStop = (event: EventOf<'subagent-stop'>, ctx: HookContext): Outcome => {
  if (JIG_AGENT.test(event.agentType) && !event.stopHookActive) {
    const outcome = checkReport(ctx, roleOf(event.agentType), [event.message, handbackReportIn(event.transcriptPath)])
    if (outcome.type === 'block') return outcome
  }
  if (event.agentId) logToActiveJournal(ctx.projectRoot, agentRow('stop', event.agentId, '', event.details))
  return NONE
}

const roleSessionReport = (event: EventOf<'stop'>, ctx: HookContext): Outcome =>
  ctx.role === undefined || event.stopHookActive || event.message === undefined ? NONE : checkReport(ctx, ctx.role, [event.message])

const stop = async (event: EventOf<'stop'>, ctx: HookContext): Promise<Outcome> => {
  const report = roleSessionReport(event, ctx)
  if (report.type !== 'none') return report
  const state = openSession(ctx)
  const attributesShell = ctx.attributesShell === true
  if (attributesShell) {
    for (const callId of openShellCalls(ctx.projectRoot, ctx.sessionId)) {
      const call = closeShellCall(ctx.projectRoot, ctx.sessionId, callId)
      if (call !== undefined) attributeShellChanges(ctx, state, call.snapshot)
    }
  }
  const verdict = await stopGate({ projectRoot: ctx.projectRoot, pluginRoot: ctx.pluginRoot, state, stopHookActive: event.stopHookActive, attributesShell })
  writeState(ctx.projectRoot, state)
  for (const note of verdict.notes) {
    journal(ctx, note)
  }
  return verdict.outcome
}

const route = (event: JigEvent, ctx: HookContext): Outcome | Promise<Outcome> => {
  switch (event.kind) {
    case 'session-start':
      return sessionStart(event, ctx)
    case 'compact':
      return compact(ctx)
    case 'prompt':
      return prompt(event, ctx)
    case 'pre-invocation':
      return preInvocation(event, ctx)
    case 'pre-edit':
      return preEdit(event, ctx)
    case 'pre-patch':
      return prePatch(event, ctx)
    case 'post-edit':
      return postEdit([event.file], ctx)
    case 'post-patch':
      return postEdit(event.files, ctx)
    case 'touch':
      return touch(event, ctx)
    case 'instructions-loaded':
      return instructionsLoaded(event, ctx)
    case 'pre-shell':
    case 'pre-forge':
      return preShell(event, ctx)
    case 'pre-spawn':
      return preSpawn(event)
    case 'post-shell':
      return postShell(event, ctx)
    case 'subagent-start':
      return subagentStart(event, { ...ctx, agent: event.agentId })
    case 'subagent-stop':
      return subagentStop(event, { ...ctx, agent: event.agentId })
    case 'stop':
      return stop(event, ctx)
  }
}

export const dispatch = async (event: JigEvent, base: EventBase, pluginRoot: string = resolvePluginRoot()): Promise<Outcome> => {
  const ctx: HookContext = { ...base, pluginRoot, agent: base.agentId ?? MAIN_AGENT }
  try {
    return await route(event, ctx)
  } catch (error) {
    journalFailure(ctx, error)
    return NONE
  }
}

export const handleHook = async (
  name: string,
  raw: string,
  env: NodeJS.ProcessEnv = process.env,
  adapter: AgentAdapter = resolveAdapter(),
): Promise<string> => {
  let parsed: ReturnType<AgentAdapter['parseHookInput']>
  try {
    parsed = adapter.parseHookInput(name, raw, env)
  } catch {
    return ''
  }
  if (parsed === undefined) return ''
  const outcome = await dispatch(
    parsed.event,
    {
      ...parsed.base,
      attributesShell: adapter.attributesShell,
      ...(adapter.buffersPostToolContext === true ? { buffersPostToolContext: true } : {}),
      startContext: adapter.startContext,
      native: adapter.native,
    },
    resolvePluginRoot(env),
  )
  return adapter.formatOutcome(parsed.event.kind, outcome)
}

export const parseHookArgs = (args: readonly string[]): { name: string; adapter: AgentAdapter } => {
  const at = args.indexOf(AGENT_FLAG)
  if (at === -1) return { name: args[0] ?? '', adapter: resolveAdapter() }
  const agent = args[at + 1]
  if (agent === undefined) throw new Error(`${AGENT_FLAG} needs an agent name`)
  const positional = args.filter((_, index) => index !== at && index !== at + 1)
  return { name: positional[0] ?? '', adapter: resolveAdapter(agent) }
}

const readStdin = async (): Promise<string> => {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer))
  }
  return Buffer.concat(chunks).toString('utf8')
}

const traceHook = (name: string, adapter: AgentAdapter, raw: string, output: string): void => {
  const log = process.env['JIG_HOOK_LOG']
  if (log === undefined || log === '') return
  try {
    appendFileSync(log, `${JSON.stringify({ at: new Date().toISOString(), name, agent: adapter.name, input: raw, output })}\n`)
  } catch {
    return
  }
}

export const runHook: Command = async (args) => {
  const { name, adapter } = parseHookArgs(args)
  try {
    const raw = await readStdin()
    const output = await handleHook(name, raw, process.env, adapter)
    traceHook(name, adapter, raw, output)
    if (output !== '') {
      process.stdout.write(output)
    }
  } catch {
    return 0
  }
  return 0
}
