import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { version } from '../../package.json'
import { toSlash } from '../core/paths'

const MODEL_MAP: Readonly<Record<string, string>> = {
  opus: 'pro',
  sonnet: 'flash',
  haiku: 'flash_lite',
}

const TOOL_MAP: Readonly<Record<string, string>> = {
  Read: 'read_file',
  Edit: 'edit_file',
  MultiEdit: 'edit_file',
  Write: 'write_file',
  Bash: 'run_command',
  PowerShell: 'run_command',
  TaskOutput: 'manage_task',
  Agent: 'invoke_subagent',
  Task: 'invoke_subagent',
}

const MARKER_FILE = '.jig-managed'

export const agyHome = (env: NodeJS.ProcessEnv = process.env): string => env['AGY_HOME'] ?? join(homedir(), '.gemini', 'config')

export const agyPluginDir = (env: NodeJS.ProcessEnv = process.env): string => join(agyHome(env), 'plugins', 'jig')

const mapTools = (raw: string): string[] => {
  const cleaned = raw.trim().replace(/^\[|\]$/g, '')
  const mapped: string[] = []
  for (const part of cleaned.split(',')) {
    const token = part.trim().replace(/^['"]|['"]$/g, '')
    if (token === '') continue
    const agyTool = TOOL_MAP[token]
    if (agyTool !== undefined && !mapped.includes(agyTool)) mapped.push(agyTool)
  }
  return mapped
}

export const transformAgentForAgy = (markdown: string): string => {
  const normalized = markdown.replace(/\r\n/g, '\n')
  const match = /^---\n([\s\S]*?)\n---(\n[\s\S]*)$/.exec(normalized)
  if (match === null) return markdown
  const [, rawFrontmatter = '', body = ''] = match
  const out: string[] = []
  for (const line of rawFrontmatter.split('\n')) {
    const pair = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line)
    if (pair === null) {
      out.push(line)
      continue
    }
    const [, key = '', value = ''] = pair
    if (key === 'model') {
      const mapped = MODEL_MAP[value.trim()] ?? value.trim()
      out.push(`model: ${mapped}`)
    } else if (key === 'tools' || key === 'disallowedTools') {
      const mapped = mapTools(value)
      if (mapped.length > 0) out.push(`${key}: [${mapped.join(', ')}]`)
    } else {
      out.push(line)
    }
  }
  return `---\n${out.join('\n')}\n---${body}`
}

const hookCmd = (pluginRoot: string, hook: string): string => `node "${toSlash(join(pluginRoot, 'bin', 'jig.mjs'))}" hook ${hook} --agent agy`

export const agyHooksJson = (pluginRoot: string): Record<string, unknown> => ({
  jig: {
    SessionStart: [{ type: 'command', command: hookCmd(pluginRoot, 'session-start'), timeout: 15 }],
    PreInvocation: [{ type: 'command', command: hookCmd(pluginRoot, 'pre-invocation'), timeout: 10 }],
    PreToolUse: [
      {
        matcher: 'write_file|edit_file',
        hooks: [{ type: 'command', command: hookCmd(pluginRoot, 'pre-edit'), timeout: 10 }],
      },
      {
        matcher: 'run_command|.*create_(pull|merge)_request$',
        hooks: [{ type: 'command', command: hookCmd(pluginRoot, 'pre-shell'), timeout: 10 }],
      },
      {
        matcher: 'invoke_subagent',
        hooks: [{ type: 'command', command: hookCmd(pluginRoot, 'pre-spawn'), timeout: 10 }],
      },
    ],
    PostToolUse: [
      {
        matcher: 'write_file|edit_file',
        hooks: [{ type: 'command', command: hookCmd(pluginRoot, 'post-edit'), timeout: 30 }],
      },
      {
        matcher: 'read_file|view_file',
        hooks: [{ type: 'command', command: hookCmd(pluginRoot, 'touch'), timeout: 10 }],
      },
      {
        matcher: 'run_command',
        hooks: [{ type: 'command', command: hookCmd(pluginRoot, 'post-shell'), timeout: 10 }],
      },
    ],
    Stop: [{ type: 'command', command: hookCmd(pluginRoot, 'stop'), timeout: 120 }],
  },
})

export const agyPluginManifest = (): Record<string, unknown> => ({
  name: 'jig',
  version,
  author: {
    name: 'PetukhovArt',
    url: 'https://github.com/PetukhovArt',
  },
  homepage: 'https://github.com/PetukhovArt/jig',
  repository: 'https://github.com/PetukhovArt/jig',
})

export const installAgyPlugin = (pluginRoot: string, targetDir: string): void => {
  mkdirSync(targetDir, { recursive: true })
  writeFileSync(join(targetDir, MARKER_FILE), `${toSlash(pluginRoot)}\n`)
  writeFileSync(join(targetDir, 'plugin.json'), `${JSON.stringify(agyPluginManifest(), null, 2)}\n`)
  writeFileSync(join(targetDir, 'hooks.json'), `${JSON.stringify(agyHooksJson(pluginRoot), null, 2)}\n`)

  const agentsSrc = join(pluginRoot, 'agents')
  const agentsDst = join(targetDir, 'agents')
  rmSync(agentsDst, { recursive: true, force: true })
  if (existsSync(agentsSrc)) {
    mkdirSync(agentsDst, { recursive: true })
    for (const file of readdirSync(agentsSrc)) {
      if (!file.endsWith('.md')) continue
      writeFileSync(join(agentsDst, file), transformAgentForAgy(readFileSync(join(agentsSrc, file), 'utf8')))
    }
  }

  const skillsSrc = join(pluginRoot, 'skills')
  const skillsDst = join(targetDir, 'skills')
  rmSync(skillsDst, { recursive: true, force: true })
  if (existsSync(skillsSrc)) {
    cpSync(skillsSrc, skillsDst, { recursive: true })
  }

  const binSrc = join(pluginRoot, 'bin')
  const binDst = join(targetDir, 'bin')
  rmSync(binDst, { recursive: true, force: true })
  if (existsSync(binSrc)) {
    cpSync(binSrc, binDst, { recursive: true })
  }
}

export const uninstallAgyPlugin = (targetDir: string): boolean => {
  if (!existsSync(join(targetDir, MARKER_FILE))) return false
  rmSync(targetDir, { recursive: true, force: true })
  return true
}
