import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileSource, type SourceReader } from '../catalog/languages'
import { JIG_RULE_IDS, type JigConfig, type JigRuleId, type RuleId } from '../core/config'
import { parseFrontmatter } from '../core/frontmatter'
import { jigPaths, toSlash } from '../core/paths'
import { STATE_MAX_AGE_MS } from '../core/state'
import { addedComments, isConfigFile, type AddedComment } from './comments'
import type { Edit } from './rule'
import { findSuppression, isToolDirective } from './suppressions'
import { addedTestCases } from './tests'

const GATE_SKILLS = ['tests'] as const
type GateSkill = (typeof GATE_SKILLS)[number]

export interface GateInput {
  projectRoot: string
  pluginRoot: string
  sessionId: string
  agent: string
  file: string
  edits: readonly Edit[]
  config: JigConfig
}

export interface GateHit {
  rule: RuleId
  line?: number
  message: string
}

export interface GateVerdict {
  reason?: string
  hits: GateHit[]
}

const RETRY = 'Read the rules first, then repeat the same call — it will pass.'
const LEADING_HEADING = /^#[^\n]*\n+/

const isOn = (config: JigConfig, rule: JigRuleId): boolean => (config.rules[rule] ?? 'off') !== 'off'

const sessionDir = (projectRoot: string, sessionId: string): string =>
  join(jigPaths(projectRoot).cache, 'gates', sessionId.replace(/[^A-Za-z0-9._-]/g, '_'))

const claimPath = (projectRoot: string, sessionId: string, agent: string, key: string): string => {
  const name = process.platform === 'win32' ? key.toLowerCase() : key
  return join(sessionDir(projectRoot, sessionId), createHash('sha1').update(`${agent}\n${name}`).digest('hex'))
}

const skillKey = (skill: GateSkill): string => `atom\n${skill}`

type Claimant = Pick<GateInput, 'projectRoot' | 'sessionId' | 'agent'>

const claimFirst = ({ projectRoot, sessionId, agent }: Claimant, key: string): boolean => {
  mkdirSync(sessionDir(projectRoot, sessionId), { recursive: true })
  try {
    writeFileSync(claimPath(projectRoot, sessionId, agent, key), '', { flag: 'wx' })
    return true
  } catch {
    return false
  }
}

const skillPath = (pluginRoot: string, skill: GateSkill): string => toSlash(join(pluginRoot, 'skills', skill, 'SKILL.md'))

const rulesText = (input: GateInput, skill: GateSkill, reminder: string): string => {
  const path = skillPath(input.pluginRoot, skill)
  if (!claimFirst(input, skillKey(skill))) return `${reminder} Rules: ${path}.`
  try {
    const text = readFileSync(path, 'utf8')
    return (parseFrontmatter(text)?.body ?? text).replace(/^\s+/, '').replace(LEADING_HEADING, '').trim()
  } catch {
    return `Rules: ${path}.`
  }
}

const where = (file: string, comment: AddedComment): string =>
  comment.lineIn === 'file' ? `${file}:${comment.line}` : `${file}, line ${comment.line} of the new text`

const fileLineOf = (comment: AddedComment): { line?: number } => (comment.lineIn === 'file' ? { line: comment.line } : {})

const SUPPRESSION_ADVICE = 'Fix the cause instead; only a human adds suppressions.'

const suppressionHits = (file: string, comments: readonly AddedComment[]): GateHit[] =>
  comments.flatMap((comment) => {
    const directive = findSuppression(comment.text)
    if (directive === undefined) return []
    const message = `jig/comments: "${directive}" at ${where(file, comment)} silences a check. ${SUPPRESSION_ADVICE}`
    return [{ rule: 'jig/comments', ...fileLineOf(comment), message }]
  })

const MAX_KEY_LENGTH = 80

const REASON_PLACE = 'put the reason into a name, a type, the structure or the commit message'

const COMMENT_ADVICE =
  `Remove it and ${REASON_PLACE}; removing a comment or part of its text passes, config files are not checked, and a comment that must exist (license header, tool directive) is added by a human, or the project turns the gate off with "rules": { "jig/comments": "off" } in .jig/config.jsonc.`

const shortKey = (key: string): string => (key.length > MAX_KEY_LENGTH ? `${key.slice(0, MAX_KEY_LENGTH)}...` : key)

const commentSection = (file: string, comments: readonly AddedComment[]): { text: string; hit: GateHit } | undefined => {
  const gated = comments.filter((comment) => findSuppression(comment.text) === undefined && !isToolDirective(comment.text))
  const [first] = gated
  if (first === undefined) return undefined
  const list = gated.map((comment) => `  ${where(file, comment)} ${shortKey(comment.key)}`)
  return {
    text: `jig/comments: the edit adds or rewords ${gated.length} comment(s):\n${list.join('\n')}\n${COMMENT_ADVICE}`,
    hit: { rule: 'jig/comments', ...fileLineOf(first), message: `new comment at ${where(file, first)}` },
  }
}

const TEST_REMINDER = 'Finish "this test fails when a developer <edit>, which breaks <behavior>" with a realistic edit, or drop the test.'

const editedSource =
  ({ projectRoot, file, edits }: GateInput): SourceReader =>
  () =>
    [fileSource(projectRoot, file)() ?? '', ...edits.map((edit) => edit.after)].join('\n')

const testSection = (input: GateInput): { text: string; hit: GateHit } | undefined => {
  const added = addedTestCases(input.file, input.edits, editedSource(input))
  if (added <= 0 || !claimFirst(input, `test\n${input.file}\n${JSON.stringify(input.edits)}`)) return undefined
  const head = `jig/tests: the edit adds ${added} test case(s) to ${input.file}. ${RETRY}`
  return {
    text: `${head}\nAfter editing, record each new case: jig test-reason <file>:<line> contract|regression "<why>".\n\n${rulesText(input, 'tests', TEST_REMINDER)}`,
    hit: { rule: 'jig/tests', message: `${added} new test case(s) in ${input.file}` },
  }
}

export const gateEdit = (input: GateInput): GateVerdict => {
  const comments = addedComments(input.file, input.edits, fileSource(input.projectRoot, input.file)()) ?? []
  const suppressions = suppressionHits(input.file, comments)
  const sections = [
    isOn(input.config, 'jig/comments') && !isConfigFile(input.file) ? commentSection(input.file, comments) : undefined,
    isOn(input.config, 'jig/tests') ? testSection(input) : undefined,
  ].filter((section) => section !== undefined)
  const hits = [...suppressions, ...sections.map((section) => section.hit)]
  if (hits.length === 0) return { hits }
  const texts = [...suppressions.map((hit) => hit.message), ...sections.map((section) => section.text)]
  return { reason: texts.join('\n\n'), hits }
}

const RULE_BRIEFS: Record<JigRuleId, string> = {
  'jig/comments': `- comment added or reworded in code (doc comments too), denied: ${REASON_PLACE}.`,
  'jig/tests': `- new test case, denied once: ${TEST_REMINDER}`,
}

export const gateBrief = (config: JigConfig): string =>
  ['jig edit gates:', `- check suppression, denied: ${SUPPRESSION_ADVICE}`, ...JIG_RULE_IDS.filter((rule) => isOn(config, rule)).map((rule) => RULE_BRIEFS[rule])].join('\n')

const BRIEF_KEY = 'brief'

export const claimBrief = (claimant: Claimant): boolean => {
  if (claimFirst(claimant, BRIEF_KEY)) return true
  if (existsSync(claimPath(claimant.projectRoot, claimant.sessionId, claimant.agent, BRIEF_KEY))) return false
  throw new Error('cannot write the claim of the edit gate brief')
}

export const releaseBrief = ({ projectRoot, sessionId, agent }: Claimant): void =>
  rmSync(claimPath(projectRoot, sessionId, agent, BRIEF_KEY), { force: true })

export const resetGateSkills = (projectRoot: string, sessionId: string, agent: string): void => {
  for (const skill of GATE_SKILLS) {
    rmSync(claimPath(projectRoot, sessionId, agent, skillKey(skill)), { force: true })
  }
}

export const pruneGateClaims = (projectRoot: string, now: number = Date.now(), maxAgeMs: number = STATE_MAX_AGE_MS): void => {
  const dir = join(jigPaths(projectRoot).cache, 'gates')
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    return
  }
  for (const name of names) {
    const path = join(dir, name)
    try {
      if (now - statSync(path).mtimeMs > maxAgeMs) {
        rmSync(path, { recursive: true, force: true })
      }
    } catch {
      continue
    }
  }
}
