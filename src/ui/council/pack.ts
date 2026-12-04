import { randomInt } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import type { UiCouncilAxis } from '../../core/config-ui'
import { git } from '../../core/git'
import { childPath, required, Validator } from '../../core/validator'
import { existingUiBranchDir } from '../dir'
import { decodePng, encodePng, type Image } from '../prove/png'

export interface Shot {
  scene: string
  pose: string
  file: string
  label?: string
}

export type Side = 'A' | 'B'

export interface Pair {
  id: string
  label: string
  after: Side
}

export interface CouncilKey {
  version: 1
  head: string
  axes: UiCouncilAxis[]
  pairs: Pair[]
  context: string[]
}

export const BEFORE = 'before'
export const AFTER = 'after'
export const CONTEXT = 'context'
export const CAPTURES_FILE = 'captures.json'
export const KEY_FILE = 'key.json'
export const PACK_DIR = 'pack'
export const BRIEF_FILE = 'brief.md'
export const SCORES_DIR = 'scores'
export const SUMMARY_FILE = 'summary.md'

export const DEFAULT_AXES: UiCouncilAxis[] = [
  { id: 'visual', label: 'Visual design', description: 'type, color, icons, spacing and hierarchy: what is primary and where the eye goes first' },
  {
    id: 'layout',
    label: 'Layout',
    description:
      'use of space, density, long strings and large text, fit to the window; trouble: text out of its box, a long email or path past the edge, an action at the end of a row pushed out or cut, a translated label that does not fit its button',
  },
  { id: 'glance', label: 'At a glance', description: 'what matters on this screen is visible at once, without clicks, hover or scroll, and secondary things do not crowd it' },
  {
    id: 'polish',
    label: 'Polish',
    description:
      'alignment, gaps, state indicators; trouble: an ellipsis with no way to read the whole text, a badge wrapped to a second line, a last row cut mid-letter, a squashed icon or avatar, raw values like NaN, undefined, 1284 without separators or "1 members"',
  },
  { id: 'states', label: 'States', description: 'empty, loading and error states say what happened and what to do next; a skeleton repeats the final layout; no raw error text' },
  {
    id: 'consistency',
    label: 'Fits the product',
    description:
      'the same spacing scale, type sizes, control sizes, icon style and shared components as the neighbor screens in `context/`; a control larger, smaller or styled apart from its siblings is worse',
  },
]

const GAP = 48
const GAP_COLOR = [28, 28, 30, 255] as const
const SHOT_KEYS = ['scene', 'pose', 'file', 'label'] as const

export const councilDir = (root: string): string => join(existingUiBranchDir(root), 'council')

const readShot = (validator: Validator, value: unknown, path: string): Shot | undefined => {
  const object = validator.object(value, path, SHOT_KEYS)
  if (object === undefined || !required(validator, object, path, ['scene', 'pose', 'file'])) return undefined
  const text = (key: (typeof SHOT_KEYS)[number]): string | undefined => (object[key] === undefined ? undefined : validator.string(object[key], childPath(path, key)))
  const scene = text('scene')
  const pose = text('pose')
  const file = text('file')
  const label = text('label')
  if (scene === undefined || pose === undefined || file === undefined) return undefined
  return { scene, pose, file, ...(label === undefined ? {} : { label }) }
}

export const readCaptures = (dir: string): Shot[] => {
  const path = join(dir, CAPTURES_FILE)
  if (!existsSync(path)) throw new Error(`${path} is missing: capture the scenes and list them there (flow ui, council step)`)
  let value: unknown
  try {
    value = JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    throw new Error(`${path}: not JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
  const validator = new Validator()
  const object = validator.object(value, '$', ['shots'])
  const list = object?.['shots']
  if (object !== undefined && !Array.isArray(list)) validator.report('$.shots', 'expected an array')
  const shots = Array.isArray(list) ? list.flatMap((entry, index) => readShot(validator, entry, childPath('$.shots', index)) ?? []) : []
  for (const shot of shots) {
    if (!existsSync(resolve(dir, shot.file))) validator.report('$.shots', `${shot.file} does not exist`)
  }
  if (validator.errors.length > 0) throw new Error(`${path}: ${validator.errors.join('; ')}`)
  return shots
}

const pairId = (shot: Shot): string => `${shot.scene}--${shot.pose}`.replace(/[^\w.-]+/g, '-')

const sideBySide = (left: Image, right: Image): Image => {
  const width = left.width + GAP + right.width
  const height = Math.max(left.height, right.height)
  const rgba = Buffer.alloc(width * height * 4)
  for (let offset = 0; offset < rgba.length; offset += 4) rgba.set(GAP_COLOR, offset)
  const blit = (image: Image, x0: number): void => {
    for (let y = 0; y < image.height; y++) {
      image.rgba.copy(rgba, (y * width + x0) * 4, y * image.width * 4, (y + 1) * image.width * 4)
    }
  }
  blit(left, 0)
  blit(right, left.width + GAP)
  return { width, height, rgba }
}

const fenced = (value: unknown): string => ['```json', JSON.stringify(value, null, 2), '```'].join('\n')

export const briefText = (axes: readonly UiCouncilAxis[], pairs: readonly Pair[], context: readonly string[]): string => {
  const example = {
    pairs: Object.fromEntries(pairs.slice(0, 2).map((pair) => [pair.id, Object.fromEntries(axes.map((axis) => [axis.id, 'A']))])),
    fixes: [{ pair: pairs[0]?.id ?? '<pair id>', side: 'B', harm: 'ugly', fix: '<what is wrong on this screen and what change you would make>' }],
  }
  return [
    '# Design review: A or B',
    '',
    'You are a senior product designer. Each image in `pairs/` shows one screen in one pose twice, with the same test data: version A on the left, version B on the right, split by a dark gap. Review by reading the images only: do not edit files and do not start servers, browsers or apps.',
    '',
    'Do not try to tell which version is older or newer. Judge what you see. The names and texts are test data: judge how the screen lays them out, not their wording.',
    '',
    '## Pairs',
    '',
    ...pairs.map((pair) => `- \`pairs/${pair.id}.png\` (id \`${pair.id}\`): ${pair.label}`),
    '',
    ...(context.length > 0
      ? ['## Neighbor screens', '', 'Screens of the same product that this change did not touch. Axis `consistency` compares A and B against them.', '', ...context.map((file) => `- \`context/${file}\``), '']
      : []),
    '## How to judge',
    '',
    'For every pair and every axis answer `A`, `B` or `same`. `same` only when no difference matters for that axis.',
    '',
    ...axes.map((axis) => `- \`${axis.id}\`, ${axis.label}: ${axis.description}.`),
    '',
    'Then name up to five fixes, the most important first. Each names the pair, the side (`A` or `B`) it is about, a harm and the change you would make. Concrete: "B, phone: the question card leaves 120 px to scroll; give it the space above the input", not "improve spacing".',
    '',
    '- `broken`: text cannot be read, an action cannot be reached, or the screen shows wrong data (`NaN`, "1 members", a raw error);',
    '- `ugly`: usable, but visibly off;',
    '- `fragile`: fine now, but one real value (a long name, a translation, 1000 rows) breaks it.',
    '',
    '## Answer',
    '',
    'Write plain text and short lists, then end with exactly one json block of this shape, with an answer for every pair and axis:',
    '',
    fenced(example),
    '',
  ].join('\n')
}

export interface PackResult {
  pairs: Pair[]
  context: string[]
  missing: string[]
}

export const pack = (dir: string, axes: readonly UiCouncilAxis[], cwd: string, pick: () => Side = () => (randomInt(2) === 0 ? 'A' : 'B')): PackResult => {
  const before = readCaptures(join(dir, BEFORE))
  const after = readCaptures(join(dir, AFTER))
  const context = existsSync(join(dir, CONTEXT, CAPTURES_FILE)) ? readCaptures(join(dir, CONTEXT)) : []
  const beforeById = new Map(before.map((shot) => [pairId(shot), shot]))
  const afterById = new Map(after.map((shot) => [pairId(shot), shot]))
  const missing = [
    ...before.filter((shot) => !afterById.has(pairId(shot))).map((shot) => `${pairId(shot)}: in before, not in after`),
    ...after.filter((shot) => !beforeById.has(pairId(shot))).map((shot) => `${pairId(shot)}: in after, not in before`),
  ]
  if (missing.length > 0) return { pairs: [], context: [], missing }
  if (after.length === 0) throw new Error(`${join(dir, AFTER, CAPTURES_FILE)} lists no shots`)

  const packDir = join(dir, PACK_DIR)
  rmSync(packDir, { recursive: true, force: true })
  mkdirSync(join(packDir, 'pairs'), { recursive: true })
  const pairs = after.map((shot): Pair => {
    const id = pairId(shot)
    const old = beforeById.get(id) as Shot
    const side = pick()
    const newImage = decodePng(readFileSync(resolve(dir, AFTER, shot.file)))
    const oldImage = decodePng(readFileSync(resolve(dir, BEFORE, old.file)))
    const [left, right] = side === 'A' ? [newImage, oldImage] : [oldImage, newImage]
    writeFileSync(join(packDir, 'pairs', `${id}.png`), encodePng(sideBySide(left, right)))
    return { id, label: shot.label ?? old.label ?? `${shot.scene}, ${shot.pose}`, after: side }
  })
  const contextFiles = context.map((shot, index) => {
    const name = `${index + 1}-${basename(shot.file)}`
    mkdirSync(join(packDir, CONTEXT), { recursive: true })
    copyFileSync(resolve(dir, CONTEXT, shot.file), join(packDir, CONTEXT, name))
    return name
  })
  writeFileSync(join(packDir, BRIEF_FILE), briefText(axes, pairs, contextFiles))
  const head = git(['rev-parse', 'HEAD'], cwd)
  const key: CouncilKey = { version: 1, head: head.ok ? head.stdout.trim() : '', axes: [...axes], pairs, context: contextFiles }
  writeFileSync(join(dir, KEY_FILE), `${JSON.stringify(key, null, 2)}\n`)
  rmSync(join(dir, SCORES_DIR), { recursive: true, force: true })
  return { pairs, context: contextFiles, missing: [] }
}
