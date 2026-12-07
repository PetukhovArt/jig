import { existsSync, readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { FrontmatterValue } from '../core/frontmatter'
import { unsupportedKeywords } from '../core/json-schema'
import { REPORTS_DIR } from '../hook/agent-report'
import { toSlash } from '../core/paths'
import { flowNames, listMarkdown, listSkillFolders, parseMarkdownFile, readText } from './markdown'

const FLOWS_DIR = 'skills/jig/flows'
const AGENTS_DIR = 'agents'
const AGENT_KEYS = new Set(['name', 'description', 'model', 'effort', 'maxTurns', 'tools', 'disallowedTools', 'skills'])
const AGENT_MODELS = ['opus', 'sonnet', 'haiku', 'fable', 'inherit']
const AGENT_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']
const AGENT_MENTION = /\bagents? `jig:([a-z0-9-]+)`/g
const MAX_DESCRIPTION_LENGTH = 200
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const MAX_SKILL_NAME_LENGTH = 64
const ROLE_MENTION = /\b[Rr]oles? `[^`]+`(?:(?:, |,? and |,? or )`[^`]+`)*/g
const BACKTICKED = /`([^`]+)`/g
const FLOW_MENTION = /\bflows\/((?:[a-z0-9-]+\/)?[A-Za-z0-9_-]+)\.md/g

interface Mention {
  name: string
  file: string
  line: number
}

const lineAt = (text: string, index: number): number => text.slice(0, index).split('\n').length

const findMentions = (file: string, text: string): { roles: Mention[]; flows: Mention[]; agents: Mention[] } => {
  const roles = [...text.matchAll(ROLE_MENTION)].flatMap((match) =>
    [...match[0].matchAll(BACKTICKED)].map((name) => ({ name: name[1] ?? '', file, line: lineAt(text, match.index) })),
  )
  const flows = [...text.matchAll(FLOW_MENTION)].map((match) => ({ name: match[1] ?? '', file, line: lineAt(text, match.index) }))
  const agents = [...text.matchAll(AGENT_MENTION)].map((match) => ({ name: match[1] ?? '', file, line: lineAt(text, match.index) }))
  return { roles, flows, agents }
}

const SKILL_MENTION = /\bskills? `jig:([a-z0-9-]+)`/g
const SKILLS_LINE = /^Skills: (.+)$/gm
const SKILLS_HEADER = /^\*\*Class:\*\*[^\n]*?\*\*Skills?:\*\*([^\n]*)/gm
const PRELOADED = /^skills: \[([^\]]*)\]$/gm

const skillMentions = (text: string): Mention[] => {
  const at = (name: string, index: number): Mention => ({ name, file: '', line: lineAt(text, index) })
  return [
    ...[...text.matchAll(SKILL_MENTION)].map((match) => at(match[1] ?? '', match.index)),
    ...[...text.matchAll(SKILLS_LINE)].flatMap((match) => (match[1] ?? '').split(',').map((item) => at(item.trim().split(' ')[0]?.replace(/\.$/, '') ?? '', match.index))),
    ...[...text.matchAll(SKILLS_HEADER)].flatMap((match) => [...(match[1] ?? '').matchAll(/`([a-z0-9-]+)`/g)].map((name) => at(name[1] ?? '', match.index))),
    ...[...text.matchAll(PRELOADED)].flatMap((match) => (match[1] ?? '').split(',').map((item) => at(item.trim().replace(/^jig:/, ''), match.index))),
  ]
}

const listSkillMarkdown = (pluginRoot: string): string[] => {
  try {
    return readdirSync(join(pluginRoot, 'skills'), { recursive: true, encoding: 'utf8' })
      .filter((path) => path.endsWith('.md'))
      .map((path) => `skills/${toSlash(path)}`)
      .sort()
  } catch {
    return []
  }
}

const RUNNER_DOC = 'docs/factory.md'

const runnerDocs = (pluginRoot: string): string[] => (existsSync(join(pluginRoot, RUNNER_DOC)) ? [RUNNER_DOC] : [])

const checkDescription = (description: FrontmatterValue | undefined): string[] => {
  if (typeof description !== 'string' || description.trim() === '') return ['description is missing']
  if (/[\r\n]/.test(description)) return ['description must be one line']
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    return [`description is longer than ${MAX_DESCRIPTION_LENGTH} characters (${description.length})`]
  }
  return []
}

const checkName = (name: FrontmatterValue | undefined, expected: string, source = 'file name'): string[] => {
  if (name === expected) return []
  return typeof name === 'string' && name !== '' ? [`name "${name}" does not match ${source} "${expected}"`] : ['name is missing']
}

const checkFlow = (pluginRoot: string, path: string): string[] => {
  const parsed = parseMarkdownFile(readText(join(pluginRoot, path)))
  if (typeof parsed === 'string') return [parsed]
  return [...checkName(parsed.data['name'], basename(path, '.md')), ...checkDescription(parsed.data['description'])]
}

const checkAgent = (pluginRoot: string, name: string): string[] => {
  const parsed = parseMarkdownFile(readText(join(pluginRoot, AGENTS_DIR, `${name}.md`)))
  if (typeof parsed === 'string') return [parsed]
  const { data } = parsed
  const unknownKeys = Object.keys(data).filter((key) => !AGENT_KEYS.has(key))
  const choices: [string, readonly string[]][] = [
    ['model', AGENT_MODELS],
    ['effort', AGENT_EFFORTS],
  ]
  return [
    ...unknownKeys.map((key) => `unknown frontmatter key "${key}"`),
    ...checkName(data['name'], name),
    ...checkDescription(data['description']),
    ...choices.filter(([key, allowed]) => !allowed.includes(String(data[key] ?? ''))).map(([key, allowed]) => `${key} must be one of ${allowed.join(', ')}`),
  ]
}

const checkSkill = (pluginRoot: string, folder: string): string[] => {
  const parsed = parseMarkdownFile(readText(join(pluginRoot, 'skills', folder, 'SKILL.md')))
  const problems = typeof parsed === 'string' ? [parsed] : checkName(parsed.data['name'], folder, 'folder name')
  if (!SKILL_NAME.test(folder) || folder.length > MAX_SKILL_NAME_LENGTH) {
    problems.push(`folder name is not lowercase words joined by hyphens, at most ${MAX_SKILL_NAME_LENGTH} characters`)
  }
  return problems.map((problem) => `skills/${folder}/SKILL.md: ${problem}`)
}

const SCHEMA_SUFFIX = '.schema.json'

const reportSchemaErrors = (pluginRoot: string, agents: ReadonlySet<string>): string[] => {
  const dir = join(pluginRoot, REPORTS_DIR)
  const files = existsSync(dir) ? readdirSync(dir).filter((file) => file.endsWith(SCHEMA_SUFFIX)) : []
  const roles = new Set(files.map((file) => file.slice(0, -SCHEMA_SUFFIX.length)))
  const shown = toSlash(REPORTS_DIR)
  return [
    ...[...agents].filter((name) => !roles.has(name)).map((name) => `${AGENTS_DIR}/${name}.md: no report schema ${shown}/${name}${SCHEMA_SUFFIX}`),
    ...[...roles].filter((role) => role !== 'report' && !agents.has(role)).map((role) => `${shown}/${role}${SCHEMA_SUFFIX}: no agent ${AGENTS_DIR}/${role}.md`),
    ...files.flatMap((file) =>
      unsupportedKeywords(JSON.parse(readText(join(dir, file)))).map((at) => `${shown}/${file}: ${at} is outside the JSON Schema subset jig checks`),
    ),
  ]
}

export const validateSkillDocs = (pluginRoot: string): string[] => {
  const flows = new Set(flowNames(pluginRoot))
  const mentions = [...listSkillMarkdown(pluginRoot), ...runnerDocs(pluginRoot)].map((file) => findMentions(file, readText(join(pluginRoot, file)).replace(/\r\n/g, '\n')))
  const flowErrors = [...flows].flatMap((name) => {
    const path = `${FLOWS_DIR}/${name}.md`
    return checkFlow(pluginRoot, path).map((problem) => `${path}: ${problem}`)
  })
  const mentionErrors = [
    ...mentions
      .flatMap((found) => found.roles)
      .map((mention) => `${mention.file}:${mention.line}: role \`${mention.name}\`: roles are agents now, name it agent \`jig:${mention.name}\` with a file in ${AGENTS_DIR}/`),
    ...mentions
      .flatMap((found) => found.flows)
      .filter((mention) => !flows.has(mention.name))
      .map((mention) => `${mention.file}:${mention.line}: flows/${mention.name}.md does not exist in ${FLOWS_DIR}/`),
  ]
  const agents = listMarkdown(join(pluginRoot, AGENTS_DIR)).map((name) => basename(name, '.md'))
  const agentNames = new Set(agents)
  const agentMentions = mentions.flatMap((found) => found.agents)
  const spawned = new Set(agentMentions.map((mention) => mention.name))
  const agentErrors = [
    ...agents.flatMap((name) =>
      [...checkAgent(pluginRoot, name), ...(spawned.has(name) ? [] : [`agent is never spawned: name it as agent \`jig:${name}\` in a flow or skill, or delete it`])].map(
        (problem) => `${AGENTS_DIR}/${name}.md: ${problem}`,
      ),
    ),
    ...agentMentions.filter((mention) => !agentNames.has(mention.name)).map((mention) => `${mention.file}:${mention.line}: agent \`jig:${mention.name}\` does not exist in ${AGENTS_DIR}/`),
  ]
  agentErrors.push(...reportSchemaErrors(pluginRoot, agentNames))
  const skillFolders = listSkillFolders(pluginRoot)
  const skillErrors = skillFolders.flatMap((folder) => checkSkill(pluginRoot, folder))
  const known = new Set(skillFolders)
  const skillMentionErrors = [...listSkillMarkdown(pluginRoot), ...agents.map((name) => `${AGENTS_DIR}/${name}.md`)].flatMap((file) =>
    skillMentions(readText(join(pluginRoot, file)).replace(/\r\n/g, '\n'))
      .filter((mention) => !known.has(mention.name))
      .map((mention) => `${file}:${mention.line}: skill \`${mention.name}\` does not exist in skills/`),
  )
  return [...skillErrors, ...agentErrors, ...flowErrors, ...mentionErrors, ...skillMentionErrors]
}
