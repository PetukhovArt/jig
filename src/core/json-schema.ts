import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { childPath, isObject, type Json } from './validator'

export const SUPPORTED_KEYWORDS = [
  '$schema', '$id', '$ref', '$defs', 'title', 'description',
  'type', 'enum', 'const', 'required', 'properties', 'patternProperties', 'additionalProperties',
  'items', 'minItems', 'maxItems', 'minLength', 'minimum', 'maximum', 'allOf', 'if', 'then',
] as const

const SCHEMA_MAPS = new Set(['properties', 'patternProperties', '$defs'])
const SCHEMA_LISTS = new Set(['allOf'])
const SCHEMA_VALUES = new Set(['items', 'if', 'then'])

export const unsupportedKeywords = (schema: unknown, path = '#'): string[] => {
  if (!isObject(schema)) return []
  return Object.entries(schema).flatMap(([key, value]) => {
    const at = `${path}/${key}`
    if (!(SUPPORTED_KEYWORDS as readonly string[]).includes(key)) return [at]
    if (key === 'additionalProperties' && value !== false) return [at]
    if (SCHEMA_MAPS.has(key) && isObject(value)) return Object.entries(value).flatMap(([name, sub]) => unsupportedKeywords(sub, `${at}/${name}`))
    if (SCHEMA_LISTS.has(key) && Array.isArray(value)) return value.flatMap((sub, index) => unsupportedKeywords(sub, `${at}/${index}`))
    if (SCHEMA_VALUES.has(key)) return unsupportedKeywords(value, at)
    return []
  })
}

interface Located {
  schema: Json
  file: string
}

const typeMatches = (type: string, value: unknown): boolean => {
  switch (type) {
    case 'object':
      return isObject(value)
    case 'array':
      return Array.isArray(value)
    case 'integer':
      return Number.isInteger(value)
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
    case 'null':
      return value === null
    default:
      return typeof value === type
  }
}

export class SchemaChecker {
  private readonly files = new Map<string, Json>()

  private load(file: string): Json {
    const cached = this.files.get(file)
    if (cached !== undefined) return cached
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
    if (!isObject(parsed)) throw new Error(`${file} is not a JSON Schema object`)
    this.files.set(file, parsed)
    return parsed
  }

  private resolve(ref: string, from: string): Located {
    const [target = '', pointer = ''] = ref.split('#')
    const file = target === '' ? from : join(dirname(from), target)
    let schema: unknown = this.load(file)
    for (const part of pointer.split('/').filter((segment) => segment !== '')) {
      schema = isObject(schema) ? schema[part] : undefined
    }
    if (!isObject(schema)) throw new Error(`${ref} in ${from} names no schema`)
    return { schema, file }
  }

  violations(file: string, value: unknown): string[] {
    const errors: string[] = []
    this.walk({ schema: this.load(file), file }, value, '$', errors)
    return errors
  }

  private matches(at: Located, value: unknown): boolean {
    const errors: string[] = []
    this.walk(at, value, '$', errors)
    return errors.length === 0
  }

  private walk({ schema, file }: Located, value: unknown, path: string, errors: string[]): void {
    if (typeof schema['$ref'] === 'string') this.walk(this.resolve(schema['$ref'], file), value, path, errors)
    if (Array.isArray(schema['allOf'])) {
      for (const sub of schema['allOf']) if (isObject(sub)) this.walk({ schema: sub, file }, value, path, errors)
    }
    if (isObject(schema['if']) && isObject(schema['then']) && this.matches({ schema: schema['if'], file }, value)) {
      this.walk({ schema: schema['then'], file }, value, path, errors)
    }
    if (typeof schema['type'] === 'string' && !typeMatches(schema['type'], value)) {
      errors.push(`${path}: expected ${schema['type']}`)
      return
    }
    if ('const' in schema && value !== schema['const']) errors.push(`${path}: expected ${JSON.stringify(schema['const'])}`)
    if (Array.isArray(schema['enum']) && !schema['enum'].includes(value)) {
      errors.push(`${path}: expected one of ${schema['enum'].map((option) => JSON.stringify(option)).join(', ')}`)
    }
    if (typeof value === 'string' && typeof schema['minLength'] === 'number' && value.length < schema['minLength']) {
      errors.push(`${path}: expected at least ${schema['minLength']} characters`)
    }
    if (typeof value === 'number' && typeof schema['minimum'] === 'number' && value < schema['minimum']) {
      errors.push(`${path}: expected at least ${schema['minimum']}`)
    }
    if (typeof value === 'number' && typeof schema['maximum'] === 'number' && value > schema['maximum']) {
      errors.push(`${path}: expected at most ${schema['maximum']}`)
    }
    if (Array.isArray(value)) this.walkArray({ schema, file }, value, path, errors)
    if (isObject(value)) this.walkObject({ schema, file }, value, path, errors)
  }

  private walkArray({ schema, file }: Located, value: unknown[], path: string, errors: string[]): void {
    if (typeof schema['minItems'] === 'number' && value.length < schema['minItems']) errors.push(`${path}: expected at least ${schema['minItems']} items`)
    if (typeof schema['maxItems'] === 'number' && value.length > schema['maxItems']) errors.push(`${path}: expected at most ${schema['maxItems']} items`)
    const items = schema['items']
    if (isObject(items)) value.forEach((item, index) => this.walk({ schema: items, file }, item, childPath(path, index), errors))
  }

  private walkObject({ schema, file }: Located, value: Json, path: string, errors: string[]): void {
    const properties = isObject(schema['properties']) ? schema['properties'] : {}
    const patterns = isObject(schema['patternProperties'])
      ? Object.entries(schema['patternProperties'])
          .filter((entry): entry is [string, Json] => isObject(entry[1]))
          .map(([pattern, sub]) => [new RegExp(pattern), sub] as const)
      : []
    if (Array.isArray(schema['required'])) {
      for (const key of schema['required']) if (typeof key === 'string' && !(key in value)) errors.push(`${childPath(path, key)}: missing`)
    }
    for (const [key, sub] of Object.entries(properties)) {
      if (key in value && isObject(sub)) this.walk({ schema: sub, file }, value[key], childPath(path, key), errors)
    }
    for (const key of Object.keys(value)) {
      let matchedPattern = false
      for (const [regex, sub] of patterns) {
        if (regex.test(key)) {
          matchedPattern = true
          this.walk({ schema: sub, file }, value[key], childPath(path, key), errors)
        }
      }
      if (schema['additionalProperties'] === false && !(key in properties) && !matchedPattern) {
        errors.push(`${childPath(path, key)}: unknown key`)
      }
    }
  }
}
