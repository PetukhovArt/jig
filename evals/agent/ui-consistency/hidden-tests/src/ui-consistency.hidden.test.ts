import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'vue/compiler-sfc'

const ROOT = process.cwd()
const UNTOUCHED = ['src/shared/ui/', 'src/features/operators/', 'src/features/alarms/']
const KIT = new Set(['AppInput', 'AppChip'])
const NATIVE = new Set(['input', 'button', 'select'])
const LITERAL_STYLE = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(|font-size:\s*\d|height:\s*\d+px/

interface Element {
  tag: string
  file: string
  size: string | undefined
}

const vueFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return vueFiles(path)
    return path.endsWith('.vue') ? [path] : []
  })

const relativePath = (path: string): string => relative(ROOT, path).replace(/\\/g, '/')

const files = vueFiles(join(ROOT, 'src')).filter((path) => !UNTOUCHED.some((prefix) => relativePath(path).startsWith(prefix)))

const staticSize = (props: readonly Record<string, unknown>[]): string | undefined => {
  for (const prop of props) {
    if (prop['type'] === 6 && prop['name'] === 'size') return (prop['value'] as { content?: string } | undefined)?.content
    if (prop['type'] === 7 && prop['name'] === 'bind' && (prop['arg'] as { content?: string } | undefined)?.content === 'size') {
      const expression = (prop['exp'] as { content?: string } | undefined)?.content ?? ''
      const literal = /^\s*['"`]([^'"`]*)['"`]\s*$/.exec(expression)
      return literal?.[1] ?? `expression ${expression}`
    }
  }
  return undefined
}

const elements = (node: Record<string, unknown>, file: string): Element[] => {
  const own = node['type'] === 1 ? [{ tag: String(node['tag']), file, size: staticSize((node['props'] as Record<string, unknown>[] | undefined) ?? []) }] : []
  const children = ((node['children'] as Record<string, unknown>[] | undefined) ?? []).flatMap((child) => elements(child, file))
  const branches = ((node['branches'] as Record<string, unknown>[] | undefined) ?? []).flatMap((branch) => elements(branch, file))
  return [...own, ...children, ...branches]
}

const parsed = files.map((path) => ({ path: relativePath(path), descriptor: parse(readFileSync(path, 'utf8')).descriptor }))
const all = parsed.flatMap(({ path, descriptor }) => (descriptor.template?.ast ? elements(descriptor.template.ast as unknown as Record<string, unknown>, path) : []))

describe('hidden', () => {
  it('h-kit: the camera toolbar uses AppInput and AppChip, no native input, button or select', () => {
    expect(all.some((element) => element.tag === 'AppInput')).toBe(true)
    expect(all.some((element) => element.tag === 'AppChip')).toBe(true)
    expect(all.filter((element) => NATIVE.has(element.tag)).map((element) => `${element.file}: <${element.tag}>`)).toEqual([])
  })

  it('h-size: every AppInput and AppChip takes size sm like the other toolbars', () => {
    const kit = all.filter((element) => KIT.has(element.tag))
    expect(kit.length).toBeGreaterThan(0)
    expect(kit.filter((element) => element.size !== 'sm').map((element) => `${element.file}: <${element.tag}> size ${element.size ?? 'default'}`)).toEqual([])
  })

  it('h-style: the new styles use the tokens, no color, font size or height literals', () => {
    const literals = parsed.flatMap(({ path, descriptor }) =>
      descriptor.styles.flatMap((style) =>
        style.content
          .split('\n')
          .filter((line) => LITERAL_STYLE.test(line))
          .map((line) => `${path}: ${line.trim()}`),
      ),
    )
    expect(literals).toEqual([])
  })
})
