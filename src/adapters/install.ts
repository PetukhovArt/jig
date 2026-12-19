import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { resolvePluginRoot, toSlash } from '../core/paths'
import { agyHooksJson, agyPluginDir, installAgyPlugin, uninstallAgyPlugin } from './agy-plugin'

type Command = (args: string[]) => number

interface HookSpec {
  event: string
  matcher?: string
  hook: string
  timeout: number
}

const CODEX_HOOKS: readonly HookSpec[] = [
  { event: 'SessionStart', hook: 'session-start', timeout: 15 },
  { event: 'UserPromptSubmit', hook: 'user-prompt-submit', timeout: 10 },
  { event: 'PreToolUse', matcher: 'apply_patch|Edit|Write', hook: 'pre-edit', timeout: 10 },
  { event: 'PreToolUse', matcher: 'Bash|PowerShell|exec_command|shell_command|.*create_(pull|merge)_request$', hook: 'pre-shell', timeout: 10 },
  { event: 'PostToolUse', matcher: 'apply_patch|Edit|Write', hook: 'post-edit', timeout: 30 },
  { event: 'PostToolUse', matcher: 'Bash|PowerShell|exec_command|shell_command', hook: 'post-shell', timeout: 10 },
  { event: 'PostCompact', hook: 'compact', timeout: 10 },
  { event: 'SubagentStart', hook: 'subagent-start', timeout: 10 },
  { event: 'Stop', hook: 'stop', timeout: 120 },
]

const MARKER = '_jigManaged'
const LEGACY_OPENCODE_EXPORT = 'export { JigPlugin } from '
const OPENCODE_PINNED = 'const PINNED_ROOT = '
const OPENCODE_EXPORT = 'export const JigPlugin = '

type Entry = Record<string, unknown>
type HooksFile = { hooks?: Record<string, Entry[]> } & Record<string, unknown>

const codexHome = (): string => process.env['CODEX_HOME'] ?? join(homedir(), '.codex')

const commandFor = (pluginRoot: string, hook: string): string => `node "${toSlash(join(pluginRoot, 'bin', 'jig.mjs'))}" hook ${hook} --agent codex`

const entriesFor = (pluginRoot: string): Record<string, Entry[]> => {
  const byEvent: Record<string, Entry[]> = {}
  for (const spec of CODEX_HOOKS) {
    const entry: Entry = {
      [MARKER]: true,
      ...(spec.matcher === undefined ? {} : { matcher: spec.matcher }),
      hooks: [{ type: 'command', command: commandFor(pluginRoot, spec.hook), timeout: spec.timeout }],
    }
    byEvent[spec.event] = [...(byEvent[spec.event] ?? []), entry]
  }
  return byEvent
}

const readHooks = (path: string): HooksFile => {
  if (!existsSync(path)) return {}
  const value: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(`${path} is not a JSON object`)
  return value as HooksFile
}

const withoutJig = (hooks: Record<string, Entry[]>): Record<string, Entry[]> =>
  Object.fromEntries(
    Object.entries(hooks)
      .map(([event, entries]) => [event, entries.filter((entry) => entry[MARKER] !== true)] as const)
      .filter(([, entries]) => entries.length > 0),
  )

const opencodeHome = (): string => process.env['OPENCODE_CONFIG_DIR'] ?? join(homedir(), '.config', 'opencode')

const opencodeLoader = (pluginRoot: string): string => {
  const body = readFileSync(join(pluginRoot, 'opencode', 'loader.mjs'), 'utf8').replace(/^export /gm, '')
  return `${OPENCODE_PINNED}${JSON.stringify(toSlash(pluginRoot))}\n${body}\n${OPENCODE_EXPORT}await loadJig(PINNED_ROOT)\n`
}

const isJigFile = (text: string): boolean => text.startsWith(OPENCODE_PINNED) || text.startsWith(LEGACY_OPENCODE_EXPORT)

export interface HookInstaller {
  noun: string
  render: (pluginRoot: string) => string
  target: () => string
  install: (pluginRoot: string, target: string) => void
  uninstall: (target: string) => void
}

const writeCodexHooks = (path: string, pluginRoot: string | undefined): void => {
  const file = readHooks(path)
  const kept = withoutJig(file.hooks ?? {})
  const entries = pluginRoot === undefined ? undefined : entriesFor(pluginRoot)
  const hooks =
    entries === undefined
      ? kept
      : Object.fromEntries(
          [...new Set([...Object.keys(kept), ...Object.keys(entries)])].map((event) => [
            event,
            [...(kept[event] ?? []), ...(entries[event] ?? [])],
          ]),
        )
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify({ ...file, hooks }, null, 2)}\n`)
}

const codexInstaller: HookInstaller = {
  noun: 'jig hooks',
  render: (pluginRoot) => `${JSON.stringify({ hooks: entriesFor(pluginRoot) }, null, 2)}\n`,
  target: () => join(codexHome(), 'hooks.json'),
  install: (pluginRoot, target) => writeCodexHooks(target, pluginRoot),
  uninstall: (target) => writeCodexHooks(target, undefined),
}

const opencodeInstaller: HookInstaller = {
  noun: 'the jig plugin',
  render: opencodeLoader,
  target: () => join(opencodeHome(), 'plugin', 'jig.js'),
  install: (pluginRoot, target) => {
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, opencodeLoader(pluginRoot))
  },
  uninstall: (target) => {
    if (existsSync(target) && isJigFile(readFileSync(target, 'utf8'))) rmSync(target)
  },
}

const agyInstaller: HookInstaller = {
  noun: 'the jig plugin',
  render: (pluginRoot) => `${JSON.stringify(agyHooksJson(pluginRoot), null, 2)}\n`,
  target: agyPluginDir,
  install: installAgyPlugin,
  uninstall: uninstallAgyPlugin,
}

export const HOOK_INSTALLERS: Readonly<Record<string, HookInstaller>> = {
  codex: codexInstaller,
  opencode: opencodeInstaller,
  agy: agyInstaller,
}

const USAGE = `usage: jig hooks ${Object.keys(HOOK_INSTALLERS).join('|')} [--install | --uninstall]`

export const runHooks: Command = (args) => {
  const [agent, action] = args
  const installer = agent !== undefined && Object.hasOwn(HOOK_INSTALLERS, agent) ? HOOK_INSTALLERS[agent] : undefined
  if (installer === undefined) throw new Error(USAGE)
  const pluginRoot = resolvePluginRoot()
  if (action === undefined) {
    process.stdout.write(installer.render(pluginRoot))
    return 0
  }
  if (action !== '--install' && action !== '--uninstall') throw new Error(USAGE)
  const target = installer.target()
  if (action === '--install') {
    installer.install(pluginRoot, target)
  } else {
    installer.uninstall(target)
  }
  const verb = action === '--install' ? `installed ${installer.noun} in` : `removed ${installer.noun} from`
  process.stdout.write(`${verb} ${toSlash(target)}\n`)
  return 0
}
