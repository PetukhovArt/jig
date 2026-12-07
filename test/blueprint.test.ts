import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { blueprintProblems, FACTORY_BLUEPRINT } from '../src/blueprint/check'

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
      json.stages[5].exits[1].to = 'implemnt'
      json.stages[5].exits[2].when.field = 'verdikt'
      json.stages[4].inputs.push('examine')
    })
    expect(blueprintProblems(root, blueprint)).toEqual([
      '$.stages[0].role: unknown role "jig:triager": no agents/triager.md',
      '$.stages[4].inputs[7]: stage "examine" is for verify only',
      '$.stages[5].exits[1].to: unknown state "implemnt"',
      '$.stages[5].exits[2].when.field: "verdikt" is not in schema/reports/verifier.schema.json',
      '$.stages[5].exits: no exit for verdict PASS, PASS+NOTES of jig:verifier',
    ])
  })
})
