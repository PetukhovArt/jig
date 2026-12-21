import { type Json, Validator } from '../../core/validator'

export function readAcceptance(raw: unknown, validator: Validator) {
  const root = validator.object(raw, 'acceptance', ['title','summary','risks','wording','examples','diagrams','files','checks']) ?? {}
  function records<T>(object: Json, name: string, keys: string[], path: string, parse: (row: Json, key: string) => T): T[] {
    const value = object[name]
    if (value === undefined) return []
    if (!Array.isArray(value)) {
      validator.report(path, 'expected an array')
      return []
    }
    return value.map((item, index) => {
      const key = path + '[' + index + ']'
      return parse(validator.object(item, key, keys) ?? {}, key)
    })
  }
  function rows<T>(name: string, keys: string[], parse: (row: Json, key: string) => T) {
    return records(root, name, keys, 'acceptance.' + name, parse)
  }
  function text(row: Json, path: string, key: string) {
    const value = validator.string(row[key], path + '.' + key)
    if (value?.trim() === '') validator.report(path + '.' + key, 'expected nonempty text')
    return value ?? ''
  }
  function optional(row: Json, path: string, key: string) {
    return row[key] === undefined ? undefined : text(row, path, key)
  }
  function rectangle(value: unknown, path: string): number[] {
    if (Array.isArray(value) && value.length === 4 && value.every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0)
      && value[2] > 0 && value[3] > 0 && value[0] + value[2] <= 100 && value[1] + value[3] <= 100) return value
    validator.report(path + '.area', 'expected [left, top, width, height] in percent inside the capture')
    return []
  }
  return {
    title: optional(root, 'acceptance', 'title'), summary: optional(root, 'acceptance', 'summary'),
    checks: rows('checks',['title','result','evidence'],(row,path) => ({
      title: text(row,path,'title'), result: text(row,path,'result'), evidence: text(row,path,'evidence'),
    })),
    risks: rows('risks', ['title','impact','cause','action','evidence'], (row, path) => ({
      title: text(row,path,'title'), impact: text(row,path,'impact'), cause: text(row,path,'cause'),
      action: text(row,path,'action'), evidence: text(row,path,'evidence'),
    })),
    wording: rows('wording', ['text','component','shot','area'], (row,path) => {
      if (row.area !== undefined && !row.shot) validator.report(path + '.area', 'requires a shot')
      return { text: text(row,path,'text'), component: text(row,path,'component'), shot: optional(row,path,'shot'),
        area: row.area === undefined ? undefined : rectangle(row.area,path) }
    }),
    examples: rows('examples', ['title','shot','reference','before','notes'], (row,path) => {
      if (row.reference !== undefined && row.before !== undefined) validator.report(path,'choose reference or before')
      return { title: text(row,path,'title'), shot: text(row,path,'shot'), reference: optional(row,path,'reference'),
        before: optional(row,path,'before'), notes: records(row,'notes',['text','area'],path + '.notes',(note,key) => ({
          text: text(note,key,'text'), area: rectangle(note.area,key),
        })) }
    }),
    diagrams: rows('diagrams',['title','source'],(row,path) => ({ title: text(row,path,'title'), source: text(row,path,'source') })),
    files: rows('files',['path','change','description','kind'],(row,path) => ({
      path: text(row,path,'path'), change: text(row,path,'change'), description: text(row,path,'description'),
      kind: row.kind === undefined ? undefined : validator.oneOf(row.kind,path + '.kind',['added','modified','deleted','renamed']),
    })),
  }
}
