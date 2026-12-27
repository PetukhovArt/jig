import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { SchemaChecker, unsupportedKeywords } from '../core/json-schema'
import { resolvePluginRoot } from '../core/paths'
import { git, gitToplevel } from '../core/git'
import { liteWorktreeCoordinator } from '../review/factory-worktree'
import { externalReviewProof } from '../review/external-proof'
import { factoryEvidenceProblems } from './evidence'
import { resolveBase } from '../review/review-plan'
import { childPath, isObject, type Json } from '../core/validator'
import { reportProblems, reportSchemaFile, roleOf } from '../hook/agent-report'

type Command = (args: string[]) => number

export const BLUEPRINT_SCHEMA = join('schema', 'blueprint.schema.json')
export const FACTORY_BLUEPRINT = join('blueprints', 'factory.json')
const ROLE = /^jig:([\w-]+)$/
const FIXED_INPUTS = new Set(['ticket', 'decisions', 'answers', 'worktree', 'rules', 'mr'])
const DONE = 'done'

interface When {
  stage?: string
  field: string
  in: string[]
}

interface Exit {
  when?: When
  to?: string
  ask?: true
  stay?: true
  post?: string
  rounds?: number
}

interface Stage {
  id: string
  'x-collector'?: { field: string; pass: string; revise: string; findings: string; optional: string; independent_of: string; same_revision?: boolean }
  state?: string
  role: string
  report: string
  inputs: string[]
  readers?: string[]
  exits: Exit[]
}

interface Blueprint {
  'x-execution'?: { start: string }
  states: { id: string; kind: 'work' | 'human' | 'end' }[]
  stages: Stage[]
  gates: { state: string; shows: string[]; approve: string; reject: string; when?: When; skip?: When }[]
  events: { on: string; in?: string[]; to?: string; stage?: string; ask?: string }[]
}

interface FieldInfo {
  found: boolean
  values: string[] | undefined
}

const loadJson = (file: string): Json => {
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
  if (!isObject(parsed)) throw new Error(`${file} is not a JSON object`)
  return parsed
}

const branches = (schema: Json, file: string): { schema: Json; file: string }[] => {
  const own = [{ schema, file }]
  const ref = schema['$ref']
  const viaRef = typeof ref === 'string' && !ref.startsWith('#') ? branches(loadJson(join(dirname(file), ref)), join(dirname(file), ref)) : []
  const viaAllOf = Array.isArray(schema['allOf']) ? schema['allOf'].filter(isObject).flatMap((sub) => branches(sub, file)) : []
  return [...own, ...viaRef, ...viaAllOf]
}

const valuesOf = (schema: Json): string[] | undefined => {
  if (Array.isArray(schema['enum'])) return schema['enum'].map(String)
  if ('const' in schema) return [String(schema['const'])]
  return undefined
}

const fieldSchemas = (schemaFile: string, path: string) => {
  let level = branches(loadJson(schemaFile), schemaFile)
  for (const segment of path.split('.')) {
    level = level.flatMap(({ schema, file }) => {
      const sub = isObject(schema['properties']) ? schema['properties'][segment] : undefined
      return isObject(sub) ? branches(sub, file) : []
    })
    if (level.length === 0) break
  }
  return level
}

export const reportField = (schemaFile: string, path: string): FieldInfo => {
  const level = fieldSchemas(schemaFile, path)
  if (level.length === 0) return { found: false, values: undefined }
  const lists = level.map(({ schema }) => valuesOf(schema)).filter((list): list is string[] => list !== undefined)
  const values = lists.reduce<string[] | undefined>((kept, list) => (kept === undefined ? list : kept.filter((value) => list.includes(value))), undefined)
  return { found: true, values }
}

const at = (...parts: (string | number)[]): string => parts.reduce<string>((path, part) => childPath(path, part), '$')

const collectorFields = (collector: NonNullable<Stage['x-collector']>, schemaFile: string, location: string): string[] => {
  const problems: string[] = []
  const names = new Set(['status', 'questions', 'summary', 'decisions', 'evidence', 'notChecked', 'head', 'base'])
  for (const key of ['field', 'findings', 'optional'] as const) {
    const name = collector[key]
    if (!name.trim() || name.includes('.') || names.has(name)) {
      problems.push(`${location}.${key}: expected a distinct, non-reserved report key, got "${name}"`)
      continue
    }
    names.add(name)
    const fields = fieldSchemas(schemaFile, name)
    if (fields.length === 0) {
      problems.push(`${location}.${key}: unknown report field "${name}"`)
    } else if (key === 'field') {
      const string = fields.some(({ schema }) => schema['type'] === 'string' ||
        (Array.isArray(schema['enum']) && schema['enum'].every((value) => typeof value === 'string')))
      if (!string || fields.some(({ schema }) => 'type' in schema && schema['type'] !== 'string')) {
        problems.push(`${location}.field: expected string "${name}" in the report`)
      }
    } else {
      const array = fields.some(({ schema }) => schema['type'] === 'array')
      const strings = fields.some(({ schema, file }) => isObject(schema['items']) &&
        branches(schema['items'], file).some((item) => item.schema['type'] === 'string'))
      if (!array || !strings) problems.push(`${location}.${key}: expected an array of strings for "${name}"`)
    }
  }
  if (collector.same_revision) {
    for (const name of ['head', 'base']) {
      if (!fieldSchemas(schemaFile, name).some(({ schema }) => schema['type'] === 'string')) {
        problems.push(`${location}.same_revision: expected string "${name}" in the report`)
      }
    }
  }
  return problems
}

export const blueprintProblems = (pluginRoot: string, file: string): string[] => {
  const outside = unsupportedKeywords(loadJson(join(pluginRoot, BLUEPRINT_SCHEMA)))
  if (outside.length > 0) return outside.map((path) => `${BLUEPRINT_SCHEMA.replaceAll('\\', '/')}: ${path} is outside the JSON Schema subset jig checks`)
  const shape = new SchemaChecker().violations(join(pluginRoot, BLUEPRINT_SCHEMA), loadJson(file))
  if (shape.length > 0) return shape
  const blueprint = loadJson(file) as unknown as Blueprint
  const problems: string[] = []
  const states = new Map(blueprint.states.map((state) => [state.id, state.kind]))
  const stages = new Map(blueprint.stages.map((stage) => [stage.id, stage]))
  const state = (id: string | undefined, path: string): void => {
    if (id !== undefined && !states.has(id)) problems.push(`${path}: unknown state "${id}"`)
  }
  const stage = (id: string | undefined, path: string): void => {
    if (id !== undefined && !stages.has(id)) problems.push(`${path}: unknown stage "${id}"`)
  }
  const duplicates = (ids: string[], path: string): void => {
    ids.forEach((id, index) => {
      if (ids.indexOf(id) !== index) problems.push(`${at(path, index)}: duplicate id "${id}"`)
    })
  }
  duplicates(blueprint.states.map((entry) => entry.id), 'states')
  duplicates(blueprint.stages.map((entry) => entry.id), 'stages')
  state(blueprint['x-execution']?.start, at('x-execution', 'start'))
  const schemaOf = new Map<string, string>()

  blueprint.stages.forEach((entry, index) => {
    const path = at('stages', index)
    state(entry.state, `${path}.state`)
    const role = ROLE.exec(entry.role)?.[1]
    if (role === undefined || !existsSync(join(pluginRoot, 'agents', `${role}.md`))) {
      problems.push(`${path}.role: unknown role "${entry.role}": no agents/${role ?? entry.role}.md`)
      return
    }
    const expected = `schema/reports/${role}.schema.json`
    if (entry.report !== expected || !existsSync(join(pluginRoot, expected))) {
      problems.push(`${path}.report: expected "${expected}", the report schema of ${entry.role}`)
      return
    }
    schemaOf.set(entry.id, join(pluginRoot, expected))
  })

  const checkWhen = (when: When, own: string, path: string): FieldInfo | undefined => {
    stage(when.stage, `${path}.stage`)
    const schemaFile = schemaOf.get(when.stage ?? own)
    if (schemaFile === undefined) return undefined
    const info = reportField(schemaFile, when.field)
    if (!info.found) {
      problems.push(`${path}.field: "${when.field}" is not in ${relative(pluginRoot, schemaFile).replaceAll('\\', '/')}`)
      return undefined
    }
    when.in.forEach((value, index) => {
      if (info.values !== undefined && !info.values.includes(value)) problems.push(`${path}.in[${index}]: "${value}" is not a value of ${when.field}: ${info.values.join(', ')}`)
    })
    return info
  }

  blueprint.stages.forEach((entry, index) => {
    const path = at('stages', index)
    entry.inputs.forEach((input, inputIndex) => {
      if (FIXED_INPUTS.has(input)) return
      if (!stages.has(input)) return problems.push(`${at('stages', index, 'inputs', inputIndex)}: unknown input "${input}"`)
      const readers = stages.get(input)?.readers
      if (readers !== undefined && !readers.includes(entry.id)) problems.push(`${at('stages', index, 'inputs', inputIndex)}: stage "${input}" is for ${readers.join(', ')} only`)
    })
    entry.readers?.forEach((reader, readerIndex) => stage(reader, at('stages', index, 'readers', readerIndex)))
    const covered = new Map<string, Set<string>>()
    let otherwise = false
    entry.exits.forEach((exit, exitIndex) => {
      const exitPath = at('stages', index, 'exits', exitIndex)
      const moves = [exit.to, exit.ask, exit.stay].filter((move) => move !== undefined).length
      if (moves !== 1) problems.push(`${exitPath}: expected exactly one of to, ask, stay`)
      state(exit.to, `${exitPath}.to`)
      if (exit.when === undefined) {
        otherwise = true
        return
      }
      const info = checkWhen(exit.when, entry.id, `${exitPath}.when`)
      if (info === undefined || (exit.when.stage !== undefined && exit.when.stage !== entry.id)) return
      const seen = covered.get(exit.when.field) ?? new Set<string>()
      exit.when.in.forEach((value) => seen.add(value))
      covered.set(exit.when.field, seen)
    })
    const schemaFile = schemaOf.get(entry.id)
    const collector = entry['x-collector']
    if (collector && schemaFile) {
      const location = at('stages', index, 'x-collector')
      stage(collector.independent_of, location + '.independent_of')
      if (collector.independent_of === entry.id) problems.push(location + '.independent_of: expected a different stage')
      if (collector.pass === collector.revise) problems.push(location + '.revise: expected a different value from pass')
      const { values } = reportField(schemaFile, collector.field)
      for (const key of ['pass', 'revise'] as const) {
        if (values && !values.includes(collector[key])) problems.push(`${location}.${key}: "${collector[key]}" is not a value of ${collector.field}`)
      }
      problems.push(...collectorFields(collector, schemaFile, location))
    }
    if (otherwise || schemaFile === undefined) return
    if (!covered.has('status')) covered.set('status', new Set())
    for (const [field, seen] of covered) {
      const values = reportField(schemaFile, field).values ?? []
      const open = values.filter((value) => !seen.has(value) && !(field === 'status' && value === DONE))
      if (open.length > 0) problems.push(`${path}.exits: no exit for ${field} ${open.join(', ')} of ${entry.role}`)
    }
  })

  blueprint.states.forEach((entry, index) => {
    const workers = blueprint.stages.filter((candidate) => candidate.state === entry.id).length
    const gates = blueprint.gates.filter((gate) => gate.state === entry.id).length
    const expected = { work: [1, 0], human: [0, 1], end: [0, 0] }[entry.kind]
    if (workers !== expected[0] || gates !== expected[1]) problems.push(`${at('states', index)}: a ${entry.kind} state has ${expected[0]} stage and ${expected[1]} gate, "${entry.id}" has ${workers} and ${gates}`)
  })
  if (blueprint.stages.some((entry) => entry.exits.some((exit) => exit.ask === true)) && !states.has('closed')) problems.push('$.states: an ask exit can end a ticket in "closed", which is missing')

  blueprint.gates.forEach((gate, index) => {
    state(gate.state, at('gates', index, 'state'))
    state(gate.approve, at('gates', index, 'approve'))
    state(gate.reject, at('gates', index, 'reject'))
    gate.shows.forEach((shown, shownIndex) => stage(shown, at('gates', index, 'shows', shownIndex)))
    if (gate.when !== undefined && gate.skip !== undefined) {
      problems.push(`${at('gates', index)}: gate cannot declare both when and skip`)
    }
    if (gate.when !== undefined) {
      if (gate.when.stage === undefined) problems.push(`${at('gates', index, 'when')}: name the stage whose report decides`)
      else checkWhen(gate.when, gate.when.stage, `${at('gates', index, 'when')}`)
    }
    if (gate.skip !== undefined) {
      if (gate.skip.stage === undefined) problems.push(`${at('gates', index, 'skip')}: name the stage whose report decides`)
      else checkWhen(gate.skip, gate.skip.stage, `${at('gates', index, 'skip')}`)
    }
  })

  blueprint.events.forEach((event, index) => {
    const path = at('events', index)
    event.in?.forEach((id, inIndex) => state(id, at('events', index, 'in', inIndex)))
    state(event.to, `${path}.to`)
    stage(event.stage, `${path}.stage`)
    const actions = [event.to, event.stage, event.ask].filter((action) => action !== undefined).length
    if (actions !== 1) problems.push(`${path}: expected exactly one of to, stage, ask`)
  })
  return problems
}

const USAGE = 'usage: jig blueprint check [file] | jig blueprint report <role> [file] | jig blueprint verify-evidence <plan.json> <examine.json> <env-ready.json> <verify.json> | jig blueprint verify-evidence --lite <lite-plan.json> <lite-pre-review.json> <env-ready.json> <verify.json> --base <ref> [--external-review <id>] [--write-lite-evidence <file>]\n'

export const runBlueprint: Command = (args) => {
  const [sub, target, fileArg] = args
  if (sub === 'verify-evidence') {
    const { values, positionals } = parseArgs({
      args: args.slice(1), allowPositionals: true, strict: true,
      options: { lite: { type: 'boolean' }, base: { type: 'string' }, 'external-review': { type: 'string' }, 'write-lite-evidence': { type: 'string' } },
    })
    const lite = values.lite === true
    const external = values['external-review']
    const output = values['write-lite-evidence']
    const [planFile, secondFile, readyFile, verifyFile] = positionals
    if (planFile === undefined || secondFile === undefined || readyFile === undefined || verifyFile === undefined
      || positionals.length !== 4 || (lite ? !values.base : external !== undefined || output !== undefined || values.base !== undefined)) {
      process.stderr.write(USAGE)
      return 2
    }
    const cwd = gitToplevel(process.cwd()) ?? process.cwd()
    const head = git(['rev-parse', 'HEAD'], cwd)
    const status = git(['status', '--porcelain', '--untracked-files=normal'], cwd)
    if (!head.ok || !status.ok || status.stdout.trim() !== '') {
      process.stderr.write('verification: use the clean checkout of the reviewed commit\n')
      return 1
    }
    const reports = {
      plan: loadJson(resolve(planFile)),
      second: loadJson(resolve(secondFile)),
      readiness: loadJson(resolve(readyFile)),
      verified: loadJson(resolve(verifyFile)),
    }
    const sha = head.stdout.trim()
    const base = lite ? resolveBase(cwd, values.base, 'blueprint verify-evidence --lite').mergeBase : undefined
    const review = lite ? externalReviewProof(cwd, sha, external, true, base) : undefined
    const problems = review?.state === 'blocked' ? [review.reason]
      : review?.profile === 'full' ? ['Berth pinned this run to Full; Lite evidence cannot be used']
        : lite && liteWorktreeCoordinator(cwd) !== process.env['BERTH_AGENT_ID'] ? ['bind the candidate worktree to this Lite coordinator first']
          : factoryEvidenceProblems(reports, resolvePluginRoot(), sha, base)
    if (problems.length > 0) {
      process.stderr.write(problems.map((problem) => 'verification: ' + problem + '\n').join(''))
      return 1
    }
    if (output !== undefined) writeFileSync(resolve(output), JSON.stringify(reports) + '\n', { flag: 'wx' })
    process.stdout.write('verification: observed surface matches the approved plan and current SHA\n')
    return 0
  }
  if (sub === 'report') {
    if (target === undefined || target === '') {
      process.stderr.write(USAGE)
      return 2
    }
    const pluginRoot = resolvePluginRoot()
    const role = roleOf(target)
    const schemaFile = reportSchemaFile(pluginRoot, role)
    const text = fileArg === undefined ? readFileSync(0, 'utf8') : readFileSync(resolve(fileArg), 'utf8')
    const problems = reportProblems(text, schemaFile)
    if (problems.length === 0) {
      process.stdout.write(`report: ${role} ok\n`)
      return 0
    }
    process.stderr.write(problems.map((problem) => `${role}: ${problem}\n`).join(''))
    return 1
  }
  if (sub !== 'check') {
    process.stderr.write(USAGE)
    return 2
  }
  const pluginRoot = resolvePluginRoot()
  const file = target === undefined ? join(pluginRoot, FACTORY_BLUEPRINT) : resolve(target)
  const problems = blueprintProblems(pluginRoot, file)
  const name = relative(process.cwd(), file).replaceAll('\\', '/')
  if (problems.length === 0) {
    process.stdout.write(`blueprint: ${name} ok\n`)
    return 0
  }
  process.stderr.write(problems.map((problem) => `${name}: ${problem}\n`).join(''))
  return 1
}
