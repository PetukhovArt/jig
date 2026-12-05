export type OperatorRole = 'admin' | 'viewer'

export interface Operator {
  id: string
  name: string
  role: OperatorRole
}

export const operators: readonly Operator[] = [
  { id: 'op-1', name: 'Anna Petrova', role: 'admin' },
  { id: 'op-2', name: 'Ivan Sokolov', role: 'viewer' },
  { id: 'op-3', name: 'Maria Lebedeva', role: 'viewer' },
  { id: 'op-4', name: 'Oleg Volkov', role: 'admin' },
]
