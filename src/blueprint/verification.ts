import { isObject } from '../core/validator'

const rows = (value: unknown) => Array.isArray(value) ? value.filter(isObject) : []
const text = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''

// The checked scenario and its observed surface must match the plan and the same prepared fixture.
export const verificationProblems = (plan: unknown, readiness: unknown, verified: unknown, head: string, examiner?: unknown): string[] => {
  if (!isObject(plan) || !isObject(readiness) || !isObject(verified)) return ['expected a plan, readiness and verification report']
  if (readiness['status'] !== 'done' || readiness['head'] !== head) return ['environment is not ready for this SHA']
  if (verified['status'] !== 'done' || verified['verdict'] !== 'PASS' || verified['head'] !== head) {
    return ['verification did not pass on this SHA']
  }
  if (!Array.isArray(plan['validation']) || plan['validation'].length === 0) return ['plan has no acceptance scenarios']
  const problems: string[] = []
  const checks = rows(verified['items'])
  const fixtures = rows(readiness['fixtures'])
  if (checks.some((check) => check['result'] !== 'passed') || rows(verified['items']).length !== (Array.isArray(verified['items']) ? verified['items'].length : 0)) {
    problems.push('verification includes a failed, unverified or malformed item')
  }
  const fixtureMatches = (requirement: Record<string, unknown>, check: Record<string, unknown>) => {
    const { surface, profile } = requirement
    if (surface === undefined) return true
    const { fixtureId, target } = check
    return text(profile) && text(fixtureId) && text(target) && check['surface'] === surface &&
      fixtures.filter((fixture) => fixture['id'] === fixtureId && fixture['profile'] === profile &&
        fixture['surface'] === surface && fixture['target'] === target).length === 1
  }
  if (examiner !== undefined) {
    const hidden = isObject(examiner) && examiner['status'] === 'done' ? rows(examiner['scenarios']) : []
    if (hidden.length === 0) problems.push('examiner supplied no hidden scenarios')
    const hiddenIds = new Set<string>()
    for (const scenario of hidden) {
      const id = scenario['id']
      if (!text(id) || hiddenIds.has(id)) {
        problems.push('examiner has a missing or duplicate scenario id')
        continue
      }
      hiddenIds.add(id)
      const matches = checks.filter((check) => check['item'] === id && check['set'] === 'hidden')
      const check = matches[0]
      if (matches.length !== 1 || check?.['result'] !== 'passed') {
        problems.push(id + ': requires exactly one passing hidden check')
      } else {
        const surface = scenario['surface']
        const fallback = rows(plan['validation']).filter((row) => row['surface'] === 'real-dev')
        if (surface !== undefined ? !fixtureMatches(scenario, check)
          : fallback.length > 0 && !fallback.some((row) => fixtureMatches(row, check))) {
          problems.push(id + ': no matching live fixture for the hidden check')
        }
      }
    }
  }
  const seen = new Set<string>()
  for (const required of rows(plan['validation'])) {
    const id = required['id']
    if (!text(id) || seen.has(id)) {
      problems.push('plan has a missing or duplicate scenario id')
      continue
    }
    seen.add(id)
    const matching = checks.filter((check) => check['item'] === id && check['set'] === 'visible')
    const check = matching[0]
    if (matching.length !== 1 || check?.['result'] !== 'passed') {
      problems.push(id + ': requires exactly one passing check')
      continue
    }
    if (!fixtureMatches(required, check)) {
      problems.push(id + ': no matching ' + String(required['surface']) + ' fixture; a mock cannot substitute for a live check')
    }
  }
  if (seen.size === 0 || seen.size !== plan['validation'].length) problems.push('plan has invalid acceptance scenarios')
  return problems
}
