import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { blueprintProblems, FACTORY_BLUEPRINT } from '../src/blueprint/check'
import { SchemaChecker, unsupportedKeywords } from '../src/core/json-schema'
import { reportProblems } from '../src/hook/agent-report'

const ROOT = resolve(__dirname, '..')
const dirs: string[] = []

const pluginCopy = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'jig-blueprint-'))
  dirs.push(dir)
  for (const part of ['agents', 'schema', 'blueprints']) cpSync(join(ROOT, part), join(dir, part), { recursive: true })
  return dir
}

const edit = (file: string, change: (json: Record<string, any>) => void): void => {
  const json = JSON.parse(readFileSync(file, 'utf8'))
  change(json)
  writeFileSync(file, JSON.stringify(json, null, 2))
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('the factory blueprint a runner compiles', () => {
  it('fails when a role report gains a value the blueprint does not route, until the blueprint follows', () => {
    const root = pluginCopy()
    const blueprint = join(root, FACTORY_BLUEPRINT)
    expect(blueprintProblems(root, blueprint)).toEqual([])
    edit(join(root, 'schema', 'reports', 'triage.schema.json'), (schema) => schema.allOf[1].properties.exit.enum.push('defer'))
    expect(blueprintProblems(root, blueprint)).toEqual(['$.stages[0].exits: no exit for exit defer of jig:triage'])
    edit(blueprint, (json) => json.stages[0].exits.push({ when: { field: 'exit', in: ['defer'] }, to: 'closed' }))
    expect(blueprintProblems(root, blueprint)).toEqual([])
  })

  it('names an unknown role, state, report field or hidden input by its path in the file', () => {
    const root = pluginCopy()
    const blueprint = join(root, FACTORY_BLUEPRINT)
    edit(blueprint, (json) => {
      json.stages[0].role = 'jig:triager'
      delete json.stages[6].exits[1].ask
      json.stages[6].exits[1].to = 'implemnt'
      json.stages[6].exits[2].when.field = 'verdikt'
      json.stages[4].inputs.push('examine')
    })
    expect(blueprintProblems(root, blueprint)).toEqual([
      '$.stages[0].role: unknown role "jig:triager": no agents/triager.md',
      '$.stages[4].inputs[7]: stage "examine" is for verify only',
      '$.stages[6].exits[1].to: unknown state "implemnt"',
      '$.stages[6].exits[2].when.field: "verdikt" is not in schema/reports/verifier.schema.json',
      '$.stages[6].exits: no exit for verdict PASS of jig:verifier',
    ])
  })

  it('rejects a pre-review clean verdict when actOn is non-empty', () => {
    const schema = join(ROOT, 'schema', 'reports', 'review-runner.schema.json')
    const make = (overrides: Record<string, unknown>): string => {
      const body = { status: 'done', summary: 'reviewed', evidence: ['jig review-plan'], notChecked: [], decisions: [], questions: [], verdict: 'clean', actOn: [], consider: [], ...overrides }
      return `STATUS: done\n\n\`\`\`json\n${JSON.stringify(body)}\n\`\`\`\n`
    }
    expect(reportProblems(make({}), schema)).toEqual([])
    expect(reportProblems(make({ actOn: ['src/a.ts:10: fix null check'] }), schema)).toContain('$.actOn: expected at most 0 items')
    expect(reportProblems(make({ verdict: 'act-on', actOn: ['src/a.ts:10: fix null check'] }), schema)).toEqual([])
  })

  it('accepts x- extensions across blueprint objects and rejects unknown non-x- keys', () => {
    const root = pluginCopy()
    const blueprint = join(root, FACTORY_BLUEPRINT)
    edit(blueprint, (json) => {
      json['x-owner'] = 'platform'
      json.states[0]['x-color'] = 'blue'
      json.stages[0]['x-timeoutMs'] = 60000
      json.stages[0].exits[0]['x-priority'] = 1
      json.stages[0].exits[0].when['x-note'] = 'escalate'
      json.gates[0]['x-channel'] = 'chat'
      json.events[0]['x-source'] = 'webhook'
    })
    expect(blueprintProblems(root, blueprint)).toEqual([])
    edit(blueprint, (json) => {
      json['x-execution'].start = 'missing'
      const collector = json.stages.find((stage: { id: string }) => stage.id === 'pre-review')['x-collector']
      collector.independent_of = 'missing'
      collector.pass = 'invalid'
    })
    expect(blueprintProblems(root, blueprint)).toEqual([
      expect.stringContaining('unknown state "missing"'),
      expect.stringContaining('unknown stage "missing"'),
      expect.stringContaining('.pass: "invalid" is not a value of verdict'),
    ])
    edit(blueprint, (json) => {
      delete json['x-execution']
      delete json.stages.find((stage: { id: string }) => stage.id === 'pre-review')['x-collector']
    })
    expect(blueprintProblems(root, blueprint)).toEqual([])
    edit(blueprint, (json) => {
      json.unknownTop = true
      json.gates[0].extra = 'nope'
    })
    expect(blueprintProblems(root, blueprint)).toEqual(['$.gates[0].extra: unknown key', '$.unknownTop: unknown key'])
  })

  it('rejects review collectors that collide with report fields or cannot collect the declared report types', () => {
    const root = pluginCopy()
    const blueprint = join(root, FACTORY_BLUEPRINT)
    for (const optional of ['actOn', 'summary', 'evidence']) {
      edit(blueprint, (json) => {
        json.stages.find((stage: { id: string }) => stage.id === 'pre-review')['x-collector'].optional = optional
      })
      expect(blueprintProblems(root, blueprint)).toEqual([expect.stringContaining('.optional:')])
    }
    edit(blueprint, (json) => {
      const collector = json.stages.find((stage: { id: string }) => stage.id === 'pre-review')['x-collector']
      collector.optional = 'consider'
      collector.same_revision = true
    })
    edit(join(root, 'schema', 'reports', 'review-runner.schema.json'), (schema) => {
      const fields = schema.allOf[1].properties
      fields.verdict = { type: 'number' }
      fields.actOn.items.type = 'number'
      fields.consider = { type: 'string' }
      fields.head = { type: 'number' }
    })
    expect(blueprintProblems(root, blueprint)).toEqual([
      expect.stringContaining('.field: expected string "verdict"'),
      expect.stringContaining('.findings:'),
      expect.stringContaining('.optional:'),
      expect.stringContaining('.same_revision: expected string "head"'),
      expect.stringContaining('.same_revision: expected string "base"'),
    ])
  })

  it('validates gate.when and rejects a gate declaring both when and skip', () => {
    const root = pluginCopy()
    const blueprint = join(root, FACTORY_BLUEPRINT)
    edit(blueprint, (json) => {
      json.gates[2].when = { stage: 'implement', field: 'risk.level', in: ['high'] }
    })
    expect(blueprintProblems(root, blueprint)).toEqual([])

    edit(blueprint, (json) => {
      json.gates[2].when = { field: 'risk.level', in: ['high'] }
    })
    expect(blueprintProblems(root, blueprint)).toEqual(['$.gates[2].when: name the stage whose report decides'])

    edit(blueprint, (json) => {
      json.gates[2].when = { stage: 'implement', field: 'risk.level', in: ['extreme'] }
    })
    expect(blueprintProblems(root, blueprint)).toEqual(['$.gates[2].when.in[0]: "extreme" is not a value of risk.level: low, medium, high'])

    edit(blueprint, (json) => {
      json.gates[2].when = { stage: 'implement', field: 'risk.level', in: ['high'] }
      json.gates[3].when = { stage: 'implement', field: 'risk.level', in: ['medium', 'high'] }
    })
    expect(blueprintProblems(root, blueprint)).toEqual(['$.gates[3]: gate cannot declare both when and skip'])
  })
})

describe('SchemaChecker patternProperties and numeric bounds', () => {
  it('validates patternProperties subschemas, allows pattern-matched keys with additionalProperties: false, and checks minimum/maximum', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jig-schema-'))
    dirs.push(dir)
    const schemaFile = join(dir, 'sample.schema.json')
    const schema = {
      type: 'object',
      required: ['score'],
      additionalProperties: false,
      properties: {
        score: { type: 'number', minimum: 0, maximum: 1 },
      },
      patternProperties: {
        '^x-': {},
        '^tag-': { type: 'string', minLength: 1 },
      },
    }
    writeFileSync(schemaFile, JSON.stringify(schema))
    expect(unsupportedKeywords(schema)).toEqual([])
    const checker = new SchemaChecker()
    expect(checker.violations(schemaFile, { score: 0.5, 'x-meta': { a: 1 }, 'tag-env': 'prod' })).toEqual([])
    expect(checker.violations(schemaFile, { score: -0.1, 'tag-env': '', bogus: 1 })).toEqual([
      '$.score: expected at least 0',
      '$["tag-env"]: expected at least 1 characters',
      '$.bogus: unknown key',
    ])
    expect(checker.violations(schemaFile, { score: 1.5 })).toEqual(['$.score: expected at most 1'])
  })
})
