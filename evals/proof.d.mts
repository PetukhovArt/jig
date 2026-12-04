export interface RunLike {
  score: number
  costUsd?: number
  turns?: number
}

export interface RunStats {
  scores: number[]
  cost: number | undefined
  turns: number | undefined
}

export interface CaseVerdict {
  verdict: 'gain' | 'ceiling' | 'loss' | 'not-proven'
  reason: string
  with: RunStats
  without: RunStats
}

export interface NegativeVerdict {
  verdict: 'clean' | 'loss' | 'not-proven'
  reason: string
  with: RunStats
  without: RunStats
}

export interface EffortResult {
  effort: string
  verdict: 'proven' | 'not-proven'
  cases: Array<{ with: { scores: number[] } }>
}

export declare const caseVerdict: (withRuns: RunLike[], withoutRuns: RunLike[]) => CaseVerdict
export declare const negativeVerdict: (withRuns: RunLike[], withoutRuns: RunLike[]) => NegativeVerdict
export declare const effortVerdict: (cases: Array<{ verdict: string }>, negatives: Array<{ verdict: string }>) => 'proven' | 'not-proven'
export declare const pickEffort: (efforts: EffortResult[]) => string | undefined
export declare const partHash: (root: string, part: { files: string[] }) => string
export declare const loadParts: (root?: string) => Record<string, { files: string[]; model: string; effort?: string }>
export declare const partStatus: (root: string, name: string, part: { files: string[]; model: string; effort?: string }) => { part: string; status: 'proven' | 'missing' | 'stale' | 'not-proven'; reason?: string }
