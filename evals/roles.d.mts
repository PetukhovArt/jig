export type HarnessName = 'claude' | 'codex' | 'grok' | 'opencode'

export interface RoleConfiguration {
  name: string
  harness?: HarnessName
  model?: string
  effort?: string
}

export interface RoleTarget {
  name: string
  role: string
  scorer: 'exit' | 'questions' | 'seeded'
  bar: number
  configurations?: RoleConfiguration[]
}

export interface RoleBaseline {
  roleHash: string
  harness?: HarnessName
  model?: string
  effort?: string
  cases: { id: string; pass: boolean; durationMs?: number; error?: string }[]
}

export interface RepoRef {
  repo: string
  ref: string
  path?: string
}

export type RepoRefInput = string | RepoRef

export interface RoleCase {
  id: string
  dir?: string
  startingRepoRefs?: RepoRefInput[]
}

export interface HarnessSpec {
  command: HarnessName
  args: string[]
  input: string
  env: Record<string, string>
  streamJson: boolean
}

export interface MatrixConfigResult {
  name: string
  harness: string
  model: string
  effort: string
  passed: number
  total: number
  passRate: number
  totalDurationMs: number
  avgDurationMs: number
  cases: { id: string; pass: boolean; durationMs?: number; error?: string }[]
}

export interface MatrixReport {
  target: string
  role: string
  roleHash?: string
  at?: string
  configurations: MatrixConfigResult[]
}

export const HARNESSES: readonly HarnessName[]
export function parseRepoRef(entry: RepoRefInput): RepoRef
export function caseRefProblems(cases: RoleCase[]): string[]
export function scaffold(testCase: RoleCase): string
export function harnessCommand(options: {
  harness?: HarnessName | string
  model?: string
  effort?: string
  role: string
  pluginRoot?: string
  brief?: string
  cwd?: string
}): HarnessSpec
export function formatMatrixTable(matrix: MatrixReport): string
export function leaks(dir: string, patterns?: { label: string; regex: RegExp }[]): string[]
export function roleHash(root: string, role: string): string
export function targetStatus(root: string, target: RoleTarget, cases: { id: string }[], baseline: RoleBaseline | undefined): { ok: boolean; line: string }
export const SCORERS: Record<RoleTarget['scorer'], (report: Record<string, unknown>, label: Record<string, unknown>) => boolean>
