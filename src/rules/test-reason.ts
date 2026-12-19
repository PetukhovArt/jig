import { createHash } from 'node:crypto'
import { isAbsolute, relative, resolve } from 'node:path'
import { fileSource, languageFor } from '../catalog/languages'
import { gitCurrentBranch, gitShortSha } from '../core/git'
import { appendJournal, JOURNAL_MESSAGE_MAX, readJournal } from '../core/journal'
import { ensureJigDir, resolveProjectRoot, toSlash } from '../core/paths'

const branch = (root: string) => gitCurrentBranch(root) ?? gitShortSha(root) ?? ''

function declarations(root: string, file: string, scope: string) {
  const pattern = languageFor(file)?.testCase
  const cases = new Map<number, string[]>()
  if (!pattern) return cases
  const lines = fileSource(root, file)()?.split(/\r?\n/) ?? []
  const counts = new Map<string, number>()
  for (const [index, line] of lines.entries()) {
    for (const match of line.matchAll(pattern)) {
      const start = line.slice(match.index).trim()
      const signature = start.endsWith(']') || start.endsWith('(') ? start + (lines[index + 1]?.trim() ?? '') : start
      const ordinal = (counts.get(signature) ?? 0) + 1
      counts.set(signature, ordinal)
      const id = createHash('sha256').update(JSON.stringify([scope, file, signature, ordinal])).digest('hex')
      const at = index + 1
      cases.set(at, [...(cases.get(at) ?? []), id])
    }
  }
  return cases
}

export function runTestReason(args: string[], cwd = process.cwd()): number {
  const [location, reason, why] = args
  const match = /^(.*?):(\d+)(?:#(\d+))?$/.exec(location ?? '')
  if (!match?.[1] || !why?.trim() || why.length > JOURNAL_MESSAGE_MAX || args.length !== 3 || (reason !== 'contract' && reason !== 'regression')) {
    throw new Error(`usage: jig test-reason <file>:<line>[#case] contract|regression "<why up to ${JOURNAL_MESSAGE_MAX} characters>"`)
  }
  const root = resolveProjectRoot(cwd)
  const file = toSlash(relative(root, resolve(cwd, match[1])))
  if (isAbsolute(file) || file.startsWith('../')) throw new Error('test must be inside the project')
  const line = Number(match[2])
  const cases = declarations(root, file, branch(root)).get(line)
  if (cases && cases.length > 1 && !match[3]) throw new Error('multiple cases on this line, append #1, #2, ...')
  const id = cases?.[Number(match[3] ?? 1) - 1]
  if (!id) throw new Error(`no test declaration at ${location}`)
  ensureJigDir(root)
  appendJournal(root, { kind: 'test-reason', session: 'cli', agent: 'main', file, line, rule: reason, testId: id, message: why.trim() })
  return 0
}

export function testReasons(root: string) {
  const scope = branch(root)
  const recorded = new Map<string, string>()
  for (const row of readJournal(root)) {
    if (row.kind === 'test-reason' && row.testId && row.message) {
      recorded.set(row.testId, `${row.rule} ${JSON.stringify(row.message)}`)
    }
  }
  return (file: string, chunk: string[]) => {
    const cases = declarations(root, file, scope)
    const reasons: string[] = []
    let line = 0
    for (const raw of chunk) {
      const hunk = /^@@ -[\d,]+ \+(\d+)/.exec(raw)
      if (hunk) line = Number(hunk[1])
      if (raw.startsWith('+')) {
        const added = cases.get(line) ?? []
        added.forEach((id, index) => {
          const suffix = added.length > 1 ? '#' + (index + 1) : ''
          reasons.push(`test-reason ${file}:${line}${suffix} ${recorded.get(id) ?? 'missing'}`)
        })
      }
      if (raw.startsWith('+') || raw.startsWith(' ')) line++
    }
    return reasons
  }
}
