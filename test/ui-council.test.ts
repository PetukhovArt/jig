import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { git } from '../src/core/git'
import { readJournal } from '../src/core/journal'
import { encodePng } from '../src/ui/prove/png'
import { councilDir, type CouncilKey } from '../src/ui/council/pack'
import { ui } from '../src/ui/ui'

let root: string
let out: string[]

const write = (file: string, text: string | Buffer): void => {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
}

const run = (...args: string[]): number => ui(['council', ...args], { cwd: root, io: { out: (text) => out.push(text), err: (text) => out.push(text) } })

const shot = (shade: number): Buffer => encodePng({ width: 2, height: 2, rgba: Buffer.alloc(16, shade) })

const answer = (key: CouncilKey, preferNew: (axis: string) => boolean): string => {
  const pair = key.pairs[0]
  if (pair === undefined) throw new Error('no pair')
  const answers = Object.fromEntries(key.axes.map((axis) => [axis.id, preferNew(axis.id) ? 'B' : 'A']))
  return `Looks fine.\n\n\`\`\`json\n${JSON.stringify({ pairs: { [pair.id]: answers }, fixes: [] })}\n\`\`\`\n`
}

const score = (name: string, text: string): number => {
  const file = join(root, `${name}.md`)
  writeFileSync(file, text)
  return run('score', name, '--file', file)
}

const councilProofs = (): number => readJournal(root).filter((record) => record.kind === 'proof' && record.rule === 'ui-council').length

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'jig-ui-council-'))
  out = []
  expect(git(['init', '-q', '-b', 'feat'], root).ok).toBe(true)
  expect(git(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'base'], root).ok).toBe(true)
  write(join(root, '.jig/config.jsonc'), JSON.stringify({ ui: { targets: [{ name: 'web', runtime: 'browser', widths: [1280] }], themes: [{ name: 'light' }] } }))
  ui(['reference', 'none', 'redesign without a design'], { cwd: root, io: { out: () => undefined, err: () => undefined } })
  for (const side of ['before', 'after']) {
    write(join(councilDir(root), side, 'captures.json'), JSON.stringify({ shots: [{ scene: 'settings', pose: 'desktop', file: 's.png' }] }))
    write(join(councilDir(root), side, 's.png'), shot(side === 'before' ? 10 : 200))
  }
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('jig ui council', () => {
  it('reads each vote through the key: passes with a receipt when the new side wins every axis, fails when the old side wins one', () => {
    expect(run('pack')).toBe(0)
    const keyFile = join(councilDir(root), 'key.json')
    const key = JSON.parse(readFileSync(keyFile, 'utf8')) as CouncilKey
    writeFileSync(keyFile, JSON.stringify({ ...key, pairs: key.pairs.map((pair) => ({ ...pair, after: 'B' })) }))

    expect(score('host-1', 'no json here')).toBe(1)
    expect(score('host-1', answer(key, () => true))).toBe(0)
    expect(score('host-2', answer(key, () => true))).toBe(0)
    expect(run('summarize')).toBe(0)
    expect(councilProofs()).toBe(1)

    expect(score('host-1', answer(key, (axis) => axis !== 'consistency'))).toBe(0)
    expect(score('host-2', answer(key, (axis) => axis !== 'consistency'))).toBe(0)
    expect(run('summarize')).toBe(1)
    expect(out.join('')).toContain('Worse: consistency.')
    expect(councilProofs()).toBe(1)
  })
})

it('does not convert saved manual votes into independent command evidence', () => {
  expect(run('pack')).toBe(0)
  const keyFile = join(councilDir(root), 'key.json')
  const key = JSON.parse(readFileSync(keyFile, 'utf8')) as CouncilKey
  writeFileSync(keyFile, JSON.stringify({ ...key, pairs: key.pairs.map((pair) => ({ ...pair, after: 'B' })) }))
  expect(score('host-1', answer(key, () => true))).toBe(0)
  expect(score('host-2', answer(key, () => true))).toBe(0)

  write(join(root, '.jig/config.local.jsonc'), JSON.stringify({ ui: { council: {
    requireIndependent: true,
    reviewers: [
      { name: 'host-1', harness: 'claude', model: 'one', command: 'one {brief}' },
      { name: 'host-2', harness: 'codex', model: 'two', command: 'two {brief}' },
    ],
  } } }))
  expect(run('summarize')).not.toBe(0)
  expect(out.join('')).toContain('has no command score')
  expect(councilProofs()).toBe(0)

  const io = { out: (text: string) => out.push(text), err: (text: string) => out.push(text) }
  expect(ui(['council', 'run'], {
    cwd: root, io, run: () => ({ code: 0, stdout: answer(key, () => true), stderr: '' }),
  })).toBe(0)
  expect(run('summarize')).toBe(0)
  expect(councilProofs()).toBe(1)
})
