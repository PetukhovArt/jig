import { isObject } from '../core/validator'
import type { Row, RowInput } from './task-status'

export interface AgentDetails {
  parent?: string
  model?: string
  effort?: string
}

interface Agent extends AgentDetails {
  id: string
  responsibility?: string
  startedAt?: string
  stoppedAt?: string
}

export const agentRow = (result: 'start' | 'stop', id: string, responsibility: string, details: AgentDetails = {}): RowInput => ({
  phase: 'agent',
  decision: id,
  why: responsibility,
  evidence: JSON.stringify(details),
  result,
})

export const isAgentRow = (row: Row): boolean => row.phase === 'agent' && (row.result === 'start' || row.result === 'stop') && row.evidence.startsWith('{')

export const agentsOf = (rows: readonly Row[]): Agent[] => {
  const agents = new Map<string, Agent>()
  for (const row of rows) {
    if (!isAgentRow(row)) continue
    let details: unknown
    try {
      details = JSON.parse(row.evidence)
    } catch {
      continue
    }
    if (!isObject(details)) continue
    const id = row.decision
    const agent: Agent = agents.get(id) ?? { id }
    if (row.result === 'start') {
      agent.startedAt ??= row.ts
      if (row.why) agent.responsibility = row.why
    } else {
      agent.stoppedAt ??= row.ts
    }
    for (const key of ['parent', 'model', 'effort'] as const) {
      const value = details[key]
      if (typeof value === 'string' && value) agent[key] = value
    }
    agents.set(id, agent)
  }
  return [...agents.values()]
}
