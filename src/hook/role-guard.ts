const HIDDEN_SCENARIOS = /jig:hidden-scenarios|\bHID-\d+\b/

export const IMPLEMENTER = 'implementer'

export const holdsHiddenScenarios = (text: string): boolean => HIDDEN_SCENARIOS.test(text)

interface ShellRule {
  pattern: RegExp
  reason: string
}

const ROLE_SHELL_RULES: Readonly<Record<string, readonly ShellRule[]>> = {
  [IMPLEMENTER]: [
    { pattern: /\bgit\s+push\b/, reason: 'the implementer never pushes: the runner publishes the branch after verification' },
    { pattern: /\b(gh|glab)\s+(pr|mr|issue|release|api)\b/, reason: 'the implementer never merges or posts to a forge or a tracker: the runner does' },
  ],
}

export const roleShellDenial = (role: string | undefined, command: string): string | undefined => {
  const rule = (role === undefined ? undefined : ROLE_SHELL_RULES[role])?.find(({ pattern }) => pattern.test(command))
  return rule === undefined ? undefined : `jig/role: ${rule.reason}. Leave it to the runner and say so in the report.`
}

export const HIDDEN_DENIAL =
  'jig/role: the brief holds hidden scenarios (jig:hidden-scenarios or HID-<n>). The implementer must never see them: send it the plan card and the visible Validation only.'
