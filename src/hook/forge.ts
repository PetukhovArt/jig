import { resolve } from 'node:path'
import { openingProblem } from '../pre-mr/open'

const segments = function* (command: string) {
  const tokens = /#[^\n]*|'[^']*'|"(?:\\.|[^"\\])*"|[;|&()\n]|[^\s'";&|()]+/g
  let words: string[] = []
  for (const [part] of command.replace(/[\\`]\r?\n/g, ' ').matchAll(tokens)) {
    if (part.startsWith('#')) continue
    if (/^[;|&()\n]$/.test(part)) {
      if (words.length) yield words
      words = []
    } else words.push(part.replace(/^['"]|['"]$/g, ''))
  }
  if (words.length) yield words
}

const option = (args: string[], ...names: string[]) => {
  for (const [i, arg] of args.entries()) {
    if (names.includes(arg)) return args[i + 1]
    if (names.some((name) => arg.startsWith(name + '='))) return arg.slice(arg.indexOf('=') + 1) || args[i + 1]
  }
  return undefined
}

const apiCreates = (args: string[]) => {
  const method = option(args, '--method', '-X') ?? args.find((word) => word.startsWith('-X'))?.slice(2)
  const post = method ? method.toUpperCase() === 'POST' : args.some((word) => /^(?:-f|-F|--field|--raw-field|--input)(?:=|$)/.test(word))
  return post && args.some((word) => /\/(?:pulls|merge_requests)\/?(?:\?.*)?$/.test(word))
}

const creation = (words: string[]): (string | undefined)[] => {
  if (words.includes('--help') || words.includes('-h') || words.includes('--dry-run')) return []
  while (words[0] && /^(?:\w+=|(?:env|command|exec|then|do|if|sudo|\{)$)/.test(words[0])) words.shift()
  const program = words.shift()?.split(/[\\/]/).at(-1)?.toLowerCase().replace(/\.exe$/, '')
  if (program === 'git') {
    const create = words.includes('push') && words.some((word, i) =>
      /^(-o|--push-option=)merge_request\.create$/.test(word) ||
      ((word === '--push-option' || word === '-o') && words[i + 1] === 'merge_request.create'))
    if (!create || words.includes('-n')) return []
    const refs = words.slice(words.indexOf('push') + 1).filter((word, i, args) =>
      !word.startsWith('-') && !['-o', '--push-option'].includes(args[i - 1] ?? '')).slice(1)
    return refs.length ? refs.map(ref => ref.replace(/^\+/, '').split(':')[0]) : [undefined]
  }
  if (program !== 'gh' && program !== 'glab') return []
  const next = () => {
    while (words[0]?.startsWith('-')) {
      if (['--repo', '-R', '--hostname', '--host'].includes(words.shift() ?? '')) words.shift()
    }
    return words.shift()
  }
  const group = next()
  if (group === 'api') {
    const field = words.find(word => /^(head|source_branch)=/.test(word))
    return apiCreates(words) ? [field?.slice(field.indexOf('=') + 1)] : []
  }
  if (group !== (program === 'gh' ? 'pr' : 'mr')) return []
  const operation = next()
  if (operation !== 'create' && !(program === 'glab' && operation === 'new')) return []
  return [program === 'gh' ? option(words, '--head', '-H') : option(words, '--source-branch', '-s')]
}

export const forgeProblem = (cwd: string, command: string, roleDenial?: string, checking = false): string | undefined => {
  if (!/(?:gh|glab|merge_request\.create)/i.test(command)) return undefined
  let dir = cwd
  for (const words of segments(command)) {
    if (/^(cd|set-location)$/i.test(words[0] ?? '')) {
      const path = /^(?:-path|-literalpath|--|\/d)$/i.test(words[1] ?? '') ? words[2] : words[1]
      if (path) dir = resolve(dir, path)
    }
    if (/^(?:.*[\\/])?(?:ba|z)?sh(?:\.exe)?$|^(?:.*[\\/])?(?:pwsh|powershell|cmd)(?:\.exe)?$/i.test(words[0] ?? '')) {
      const start = words.findIndex((word) => /^(?:-\w*c|-command|\/c)$/i.test(word))
      if (start >= 0) {
        const inner = forgeProblem(dir, words.slice(start + 1).join(' '), roleDenial, checking)
        if (inner) return inner
      }
    }
    if (words.includes('pre-mr') && words.some((word) => /(^|[\\/])jig(?:\.mjs)?$/.test(word))) checking = true
    for (const source of creation(words)) {
      if (roleDenial) return roleDenial
      if (checking) return 'jig/pre-mr: run verification in its own call before opening a request so the hook can check the result.'
      const problem = openingProblem(dir, source)
      if (problem) return problem
    }
  }
  return undefined
}
