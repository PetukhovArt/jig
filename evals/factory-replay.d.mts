export type ReplayVerdict = 'pass' | 'fail' | 'blocked'

export interface ReplayCheck {
  sha: string
  verdict: ReplayVerdict
  durationMs: number
  reason?: string
}

export interface FactoryReplay {
  version: 1
  caseId: string
  baseSha: string
  checkerSha256: string
  calibrated: boolean
  negative: ReplayCheck
  positive: ReplayCheck
  candidate?: ReplayCheck
}

export function runFactoryReplay(file: string): FactoryReplay
