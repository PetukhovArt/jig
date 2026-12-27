import type { EventBase, JigEvent, NativeRules, Outcome, StartContext } from '../hook/types'

export interface ParsedHook {
  event: JigEvent
  base: EventBase
}

export interface AgentAdapter {
  name: string
  attributesShell: boolean
  buffersPostToolContext?: boolean
  startContext: StartContext
  native: NativeRules
  parseHookInput: (name: string, raw: string, env?: NodeJS.ProcessEnv) => ParsedHook | undefined
  formatOutcome: (kind: JigEvent['kind'], outcome: Outcome) => string
}
