import { SchemaChecker } from '../core/json-schema'
import { isObject } from '../core/validator'
import { reportSchemaFile } from '../hook/agent-report'
import { verificationProblems } from './verification'

export interface FactoryReports {
  plan: unknown
  second: unknown
  readiness: unknown
  verified: unknown
}

export const factoryEvidenceProblems = (
  reports: FactoryReports, pluginRoot: string, head: string, liteBase?: string,
): string[] => {
  const { plan, second, readiness, verified } = reports
  const lite = liteBase !== undefined
  const checker = new SchemaChecker()
  const roles = [
    { role: lite ? 'lite-planner' : 'planner', report: plan },
    { role: lite ? 'lite-reviewer' : 'examiner', report: second },
    { role: 'env-ready', report: readiness },
    { role: 'verifier', report: verified },
  ]
  const shape = roles.flatMap(({ role, report }) =>
    checker.violations(reportSchemaFile(pluginRoot, role), report).map((problem) => role + ': ' + problem))
  if (shape.length > 0) return shape
  if (lite) {
    if (!isObject(plan) || plan['status'] !== 'done' || plan['profile'] !== 'lite') return ['Lite requires an eligible plan']
    if (!isObject(second) || second['status'] !== 'done' || second['verdict'] !== 'clean' || second['head'] !== head || second['base'] !== liteBase) {
      return ['Lite requires a clean independent review of this base and SHA']
    }
    if (isObject(verified) && Array.isArray(verified['items']) && verified['items'].some((item) => isObject(item) && item['set'] === 'hidden')) {
      return ['Lite verification cannot contain hidden scenarios']
    }
  }
  return verificationProblems(plan, readiness, verified, head, lite ? undefined : second)
}
