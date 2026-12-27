import type { AgentDetails } from '../task-status/agents'

export type SessionSource = 'startup' | 'resume' | 'clear' | 'compact' | 'fork'

export interface EditPair {
  before: string
  after: string
}

export interface FileEdit {
  file: string
  edits: EditPair[]
}

export type JigEvent =
  | { kind: 'session-start'; source: SessionSource }
  | { kind: 'compact' }
  | { kind: 'prompt'; text?: string }
  | { kind: 'pre-invocation'; invocationNum: number; text?: string }
  | ({ kind: 'pre-edit' } & FileEdit)
  | { kind: 'pre-patch'; files: FileEdit[] }
  | { kind: 'post-edit'; file: string }
  | { kind: 'post-patch'; files: string[] }
  | { kind: 'touch'; paths: string[]; read: boolean }
  | { kind: 'instructions-loaded'; file: string }
  | { kind: 'pre-shell'; callId: string; command?: string; cwd?: string; interactive?: boolean }
  | { kind: 'pre-forge'; source: string | undefined; interactive: boolean }
  | { kind: 'pre-spawn'; agentType: string; prompt: string }
  | { kind: 'post-shell'; callId: string; isBackground: boolean; paths?: string[] }
  | { kind: 'subagent-start'; agentId: string; agentType: string; prompt?: string; details?: AgentDetails }
  | { kind: 'subagent-stop'; agentId: string; agentType: string; message: string; transcriptPath?: string; stopHookActive: boolean; details?: AgentDetails }
  | { kind: 'stop'; stopHookActive: boolean; message?: string }

export interface NativeRules {
  atStart: (launchDir: string) => string[]
  onRead: (file: string, launchDir: string) => string[]
}

export interface StartContext {
  session: boolean
  subagent: boolean
}

export interface EventBase {
  sessionId: string
  agentId?: string
  projectRoot: string
  cwd: string
  attributesShell?: boolean
  buffersPostToolContext?: boolean
  startContext?: StartContext
  role?: string
  agentType?: string
  native?: NativeRules
}

export type Outcome =
  | { type: 'none' }
  | { type: 'deny'; reason: string }
  | { type: 'ask'; reason: string }
  | { type: 'context'; text: string }
  | { type: 'block'; reason: string }
