import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseFrontmatter } from '../core/frontmatter'

const EDIT_TOOL = /edit|write/i

export const canRoleEdit = (pluginRoot: string, role: string): boolean => {
  if (!/^[\w-]+$/.test(role)) return true
  try {
    const tools = parseFrontmatter(readFileSync(join(pluginRoot, 'agents', `${role}.md`), 'utf8'))?.data['tools']
    return !Array.isArray(tools) || tools.some((tool) => EDIT_TOOL.test(tool))
  } catch {
    return true
  }
}

const HIDDEN_SCENARIOS = /jig:hidden-scenarios|\bHID-\d+\b/

export const isImplementer = (role: string | undefined): boolean => role === 'implementer' || role === 'lite-implementer'
export const LEARNING_TRIAGE = 'learning-triage'

export const holdsHiddenScenarios = (text: string): boolean => HIDDEN_SCENARIOS.test(text)

interface ShellRule {
  pattern: RegExp
  reason: string
}

const ROLE_SHELL_RULES: Readonly<Record<string, readonly ShellRule[]>> = {
  implementer: [
    { pattern: /\bgit\s+push\b/, reason: 'the implementer never pushes: the runner publishes the branch after verification' },
    { pattern: /\b(gh|glab)\s+(pr|mr|issue|release|api)\b/, reason: 'the implementer never merges or posts to a forge or a tracker: the runner does' },
  ],
  [LEARNING_TRIAGE]: [
    { pattern: /\bgit\s+(push|commit)\b/, reason: 'learning-triage only proposes: the runner applies drop and strengthen, the owner approves the rest' },
    { pattern: /\b(gh|glab)\s+(issue|pr|mr)\s+(create|new|comment|edit|close|note)\b|\b(gh|glab)\s+api\b.*(-X|--method)\s*(POST|PUT|PATCH|DELETE)/i, reason: 'learning-triage never posts: a harness issue is a draft the owner approves before the runner posts it' },
  ],
}

export const roleShellDenial = (role: string | undefined, command: string): string | undefined => {
  const policy = isImplementer(role) ? 'implementer' : role
  const rule = (policy === undefined ? undefined : ROLE_SHELL_RULES[policy])?.find(({ pattern }) => pattern.test(command))
  return rule === undefined ? undefined : `jig/role: ${rule.reason}. Leave it to the runner and say so in the report.`
}

export const HIDDEN_DENIAL =
  'jig/role: the brief holds hidden scenarios (jig:hidden-scenarios or HID-<n>). The implementer must never see them: send it the plan card and the visible Validation only.'
