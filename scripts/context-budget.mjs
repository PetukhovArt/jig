import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const BUDGET_FILE = join(root, 'evals', 'context-budget.json')
const FIXTURE = join(root, 'evals', '_fixture-base')
const CHARS_PER_TOKEN = 4
const SAMPLE_PROMPT = 'The last page of the camera list shows one item too many. Fix it.'

const tokens = (text) => Math.ceil(text.length / CHARS_PER_TOKEN)

const frontmatter = (text) => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (match === null) return {}
  const fields = {}
  for (const line of match[1].split(/\r?\n/)) {
    const field = /^([a-zA-Z-]+):\s*(.*)$/.exec(line)
    if (field !== null) fields[field[1]] = field[2].replace(/^"(.*)"$/, '$1')
  }
  return fields
}

const modelSkills = () =>
  readdirSync(join(root, 'skills'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(root, 'skills', entry.name, 'SKILL.md')))
    .map((entry) => ({ name: entry.name, fields: frontmatter(readFileSync(join(root, 'skills', entry.name, 'SKILL.md'), 'utf8')) }))
    .filter((skill) => skill.fields['disable-model-invocation'] !== 'true')
    .map((skill) => ({ source: `skill ${skill.name}`, text: `${skill.fields.name ?? skill.name}: ${skill.fields.description ?? ''}` }))

const agentDescriptions = () => {
  const dir = join(root, 'agents')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((file) => file.endsWith('.md'))
    .map((file) => {
      const fields = frontmatter(readFileSync(join(dir, file), 'utf8'))
      return { source: `agent ${file}`, text: `${fields.name ?? file}: ${fields.description ?? ''}` }
    })
}

const hookText = (cwd, event, input) => {
  const result = spawnSync(process.execPath, [join(root, 'bin', 'jig.mjs'), 'hook', event], { cwd, input: JSON.stringify({ session_id: 'context-budget', cwd, ...input }), encoding: 'utf8' })
  const out = (result.stdout ?? '').trim()
  if (out === '') return ''
  try {
    const parsed = JSON.parse(out)
    return parsed.hookSpecificOutput?.additionalContext ?? parsed.systemMessage ?? ''
  } catch {
    return out
  }
}

const hookOutputs = () => {
  const dir = mkdtempSync(join(tmpdir(), 'jig-budget-'))
  try {
    cpSync(FIXTURE, dir, { recursive: true, filter: (source) => !source.includes('node_modules') })
    const git = (...args) => spawnSync('git', ['-c', 'user.email=budget@jig', '-c', 'user.name=budget', ...args], { cwd: dir, encoding: 'utf8' })
    git('init', '-q', '-b', 'main')
    git('add', '-A')
    git('commit', '-qm', 'base')
    return [
      { source: 'hook SessionStart', text: hookText(dir, 'session-start', { hook_event_name: 'SessionStart', source: 'startup' }) },
      { source: 'hook UserPromptSubmit', text: hookText(dir, 'user-prompt-submit', { hook_event_name: 'UserPromptSubmit', prompt: SAMPLE_PROMPT }) },
    ]
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const routes = (entryTokens) => {
  const flowsDir = join(root, 'skills', 'jig', 'flows')
  if (!existsSync(flowsDir)) return []
  const skillsOf = (text) => (/^Skills:\s*(.+?)\.?$/m.exec(text)?.[1] ?? '').split(',').map((item) => item.trim().split(' ')[0]).filter(Boolean)
  const route = (flow, texts) => {
    const skills = [...new Set(texts.flatMap(skillsOf))]
    const skillTokens = skills.map((name) => join(root, 'skills', name, 'SKILL.md')).filter(existsSync).reduce((sum, path) => sum + tokens(readFileSync(path, 'utf8')), 0)
    return { flow, tokens: entryTokens + texts.reduce((sum, text) => sum + tokens(text), 0) + skillTokens }
  }
  return readdirSync(flowsDir)
    .filter((file) => file.endsWith('.md'))
    .flatMap((file) => {
      const name = file.replace(/\.md$/, '')
      const text = readFileSync(join(flowsDir, file), 'utf8')
      const variantDir = join(flowsDir, name)
      const variants = existsSync(variantDir) ? readdirSync(variantDir).filter((entry) => entry.endsWith('.md')) : []
      return [route(name, [text]), ...variants.map((entry) => route(`${name}/${entry.replace(/\.md$/, '')}`, [text, readFileSync(join(variantDir, entry), 'utf8')]))]
    })
    .sort((left, right) => right.tokens - left.tokens)
}

export const measure = () => {
  const always = [...modelSkills(), ...agentDescriptions(), ...hookOutputs()].map((item) => ({ ...item, tokens: tokens(item.text) }))
  const entryTokens = tokens(readFileSync(join(root, 'skills', 'jig', 'SKILL.md'), 'utf8'))
  return { always, alwaysTokens: always.reduce((sum, item) => sum + item.tokens, 0), entryTokens, routes: routes(entryTokens) }
}

const main = () => {
  const result = measure()
  const budget = JSON.parse(readFileSync(BUDGET_FILE, 'utf8'))
  const heaviest = result.routes[0]?.tokens ?? 0
  const lines = [
    `context: ${result.alwaysTokens} tokens in every session (budget ${budget.always}), ${result.entryTokens} more when /jig routes (budget ${budget.entry}), at most ${heaviest} for a routed flow with its skills (budget ${budget.route}); chars/${CHARS_PER_TOKEN}`,
    ...result.always.filter((item) => item.tokens > 0).map((item) => `  ${item.source}: ${item.tokens}`),
    ...result.routes.map((route) => `  route ${route.flow}: ${route.tokens}`),
  ]
  const verbose = process.argv.includes('--verbose')
  const over = result.alwaysTokens > budget.always || result.entryTokens > budget.entry || heaviest > budget.route
  if (process.argv.includes('--write')) {
    writeFileSync(BUDGET_FILE, `${JSON.stringify({ ...budget, always: result.alwaysTokens, entry: result.entryTokens, route: heaviest }, null, 2)}\n`)
    process.stdout.write(`${lines[0]}\nbudget set to the measured values\n`)
    return 0
  }
  if (over || verbose) process.stdout.write(`${lines.join('\n')}\n`)
  if (over) process.stderr.write('context budget exceeded: cut text that loads in every session, or move it behind a route\n')
  return over ? 1 : 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main()
