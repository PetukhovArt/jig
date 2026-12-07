export interface RoleTarget {
  name: string
  role: string
  scorer: 'exit' | 'questions' | 'seeded'
  bar: number
}

export interface RoleBaseline {
  roleHash: string
  cases: { id: string; pass: boolean }[]
}

export function leaks(dir: string, patterns?: { label: string; regex: RegExp }[]): string[]
export function roleHash(root: string, role: string): string
export function targetStatus(root: string, target: RoleTarget, cases: { id: string }[], baseline: RoleBaseline | undefined): { ok: boolean; line: string }
export const SCORERS: Record<RoleTarget['scorer'], (report: Record<string, unknown>, label: Record<string, unknown>) => boolean>
