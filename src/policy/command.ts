import { parseArgs } from 'node:util'
import { resolveProjectRoot } from '../core/paths'
import { formatPolicy, loadRules, policyFor, RULE_KINDS, type RuleKind } from './policy'
import { syncRules } from './sync'

const POLICY_USAGE = `usage: jig policy <${[...RULE_KINDS, 'all'].join('|')}> --for <file>... [--json]`

const isKind = (value: string | undefined): value is RuleKind | 'all' => value === 'all' || (RULE_KINDS as readonly string[]).includes(value ?? '')

export const runPolicy = (args: string[]): number => {
  const { values, positionals } = parseArgs({ args, options: { for: { type: 'boolean' }, json: { type: 'boolean' } }, allowPositionals: true, strict: true })
  const [kind, ...files] = positionals
  if (!isKind(kind) || values.for !== true || files.length === 0) {
    process.stderr.write(`jig: ${POLICY_USAGE}\n`)
    return 2
  }
  const policy = policyFor(resolveProjectRoot(process.cwd()), kind, files)
  process.stdout.write(values.json === true ? `${JSON.stringify(policy, null, 2)}\n` : formatPolicy(policy))
  return 0
}

export const runRules = (args: string[]): number => {
  if (args.length !== 1 || args[0] !== 'sync') {
    process.stderr.write('jig: usage: jig rules sync\n')
    return 2
  }
  const root = resolveProjectRoot(process.cwd())
  const set = loadRules(root)
  const team = set.rules.filter((rule) => rule.source === 'team' && rule.missingEvidence.length === 0)
  const result = syncRules(root, team)
  const stale = set.rules.filter((rule) => rule.source === 'team' && rule.missingEvidence.length > 0)
  const lines = [
    ...result.written.map((file) => `wrote ${file}`),
    ...result.removed.map((file) => `removed ${file}`),
    ...stale.map((rule) => `left out ${rule.id}: stale, evidence ${rule.missingEvidence.join(', ')} is gone`),
    ...set.problems.map((problem) => `skipped ${problem}`),
    `rules sync: ${team.length} team rule(s), ${result.written.length} written, ${result.removed.length} removed, ${result.unchanged} unchanged`,
  ]
  process.stdout.write(`${lines.join('\n')}\n`)
  return set.problems.length > 0 ? 1 : 0
}
