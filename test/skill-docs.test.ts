import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { validateSkillDocs } from '../src/atoms/skill-docs'

const REPO_ROOT = resolve(import.meta.dirname, '..')
const AGENT = 'agents/probe.md'
const FLOW = 'skills/jig/flows/flow-a.md'

const doc = (frontmatter: string[], body = '# Body'): string => ['---', ...frontmatter, '---', body, ''].join('\n')

const agent = (name: string, extra: string[] = []): string =>
  doc([`name: ${name}`, 'description: "flow-a only: probes."', 'model: sonnet', 'effort: medium', ...extra])

const DEFAULT_FILES: Record<string, string> = {
  'skills/jig/SKILL.md': doc(['name: jig', 'description: "probe skill."'], 'Start with `flows/flow-a.md`.'),
  [AGENT]: agent('probe'),
  'schema/reports/probe.schema.json': '{"allOf":[{"$ref":"report.schema.json"}]}',
  [FLOW]: doc(['name: flow-a', 'description: "probe the validator."'], '# flow-a\n\n1. Spawn agent `jig:probe`.'),
}

const roots: string[] = []

const makePluginRoot = (files: Record<string, string | undefined>): string => {
  const root = mkdtempSync(join(tmpdir(), 'jig-skill-docs-'))
  roots.push(root)
  for (const [path, text] of Object.entries({ ...DEFAULT_FILES, ...files })) {
    if (text === undefined) continue
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

describe('validateSkillDocs', () => {
  it('accepts the agents and flows of the repository', () => {
    expect(validateSkillDocs(REPO_ROOT)).toEqual([])
  })

  it('accepts the minimal plugin', () => {
    expect(validateSkillDocs(makePluginRoot({}))).toEqual([])
  })

  it.each([
    ['agent without frontmatter', { [AGENT]: '# probe\n' }, `${AGENT}: frontmatter is missing`],
    ['agent name differs from file', { [AGENT]: agent('other') }, `${AGENT}: name "other" does not match file name "probe"`],
    ['unknown agent key', { [AGENT]: agent('probe', ['tier: deep']) }, `${AGENT}: unknown frontmatter key "tier"`],
    ['unknown model', { [AGENT]: agent('probe').replace('model: sonnet', 'model: huge') }, `${AGENT}: model must be one of`],
    ['agent no skill spawns', { 'agents/lonely.md': agent('lonely'), 'schema/reports/lonely.schema.json': '{}' }, 'agents/lonely.md: agent is never spawned'],
    ['agent without a report schema', { 'schema/reports/probe.schema.json': undefined }, `${AGENT}: no report schema schema/reports/probe.schema.json`],
    ['report schema without an agent', { 'schema/reports/gone.schema.json': '{}' }, 'schema/reports/gone.schema.json: no agent agents/gone.md'],
    ['report schema keyword jig does not check', { 'schema/reports/probe.schema.json': '{"properties":{"id":{"pattern":"^a"}}}' }, 'schema/reports/probe.schema.json: #/properties/id/pattern is outside'],
    ['mention of a missing agent', { 'skills/jig/references/x.md': 'One line.\nSpawn agent `jig:prob`.\n' }, 'skills/jig/references/x.md:2: agent `jig:prob` does not exist'],
    ['mention of a role', { 'skills/jig/references/x.md': 'Spawn role `probe`.\n' }, 'skills/jig/references/x.md:1: role `probe`: roles are agents now'],
    ['flow without frontmatter', { [FLOW]: '# flow-a\n\nSpawn agent `jig:probe`.\n' }, `${FLOW}: frontmatter is missing`],
    ['flow name differs from file', { [FLOW]: doc(['name: flow-b', 'description: "x."'], 'Spawn agent `jig:probe`.') }, `${FLOW}: name "flow-b" does not match file name "flow-a"`],
    ['mention of a missing flow', { 'skills/other/notes.md': 'Then `flows/flow-z.md`.\n' }, 'skills/other/notes.md:1: flows/flow-z.md does not exist'],
    ['skill name differs from folder', { 'skills/jig-x/SKILL.md': doc(['name: Jig X', 'description: "x."']) }, 'skills/jig-x/SKILL.md: name "Jig X" does not match folder name "jig-x"'],
    ['skill folder not kebab-case', { 'skills/Jig_X/SKILL.md': doc(['name: Jig_X', 'description: "x."']) }, 'skills/Jig_X/SKILL.md: folder name is not lowercase words joined by hyphens'],
  ])('reports %s', (_name, files, expected) => {
    const errors = validateSkillDocs(makePluginRoot(files))
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain(expected)
  })
})
