import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const bundlePath = join(root, 'bin', 'jig.mjs')
const skillDir = join(root, 'skills', 'jig')
const roleIndexPath = join(skillDir, 'references', 'roles.md')
const agentsDir = join(root, 'agents')
const flowsDir = join(skillDir, 'flows')
const skillPath = join(skillDir, 'SKILL.md')
const skillsDir = join(root, 'skills')
const readmePath = join(root, 'README.md')
const README_BLOCKS = ['flows', 'skills', 'disciplines', 'roles']
const FLOWS_START = '<!-- flows:start -->'
const FLOWS_END = '<!-- flows:end -->'
const VARIANTS_START = '<!-- variants:start -->'
const VARIANTS_END = '<!-- variants:end -->'
const DISCIPLINES_START = '<!-- disciplines:start -->'
const DISCIPLINES_END = '<!-- disciplines:end -->'
const SHARED_FLOW = 'mr'
const isCheck = process.argv.includes('--check')

const normalizeEol = (text) => text.replace(/\r\n/g, '\n')

const README_MAX_LINES = 150
const proseLines = (text) => {
  let inBlock = false
  let count = 0
  for (const line of normalizeEol(text).split('\n')) {
    if (/^<!-- [a-z]+:start -->$/.test(line)) inBlock = true
    if (!inBlock) count += 1
    if (/^<!-- [a-z]+:end -->$/.test(line)) inBlock = false
  }
  return count
}

const bundle = async () => {
  const result = await build({
    entryPoints: [join(root, 'src', 'cli', 'main.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outfile: bundlePath,
    banner: { js: '#!/usr/bin/env node' },
    loader: { '.html': 'text' },
    minify: false,
    legalComments: 'none',
    write: false,
    logLevel: 'warning',
  })
  const [output] = result.outputFiles
  return output.text
}

const unquote = (value) => value.trim().replace(/^(['"])(.*)\1$/, '$2')

const readFrontmatter = (text) => {
  const match = /^---\n([\s\S]*?)\n---(\n|$)/.exec(normalizeEol(text))
  if (!match) return {}
  const fields = {}
  let blockKey
  for (const line of match[1].split('\n')) {
    const nested = /^\s+([A-Za-z][\w-]*):\s*(.*)$/.exec(line)
    if (nested && blockKey) {
      const map = typeof fields[blockKey] === 'object' ? fields[blockKey] : {}
      map[nested[1]] = unquote(nested[2])
      fields[blockKey] = map
      continue
    }
    const pair = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line)
    if (!pair) continue
    fields[pair[1]] = unquote(pair[2])
    blockKey = fields[pair[1]] === '' ? pair[1] : undefined
  }
  return fields
}

const listMarkdown = (dir) =>
  existsSync(dir) ? readdirSync(dir).filter((file) => file.endsWith('.md')).sort() : []

const readEntries = (dir, label) =>
  listMarkdown(dir).map((file) => {
    const fields = readFrontmatter(readFileSync(join(dir, file), 'utf8'))
    if (!fields.name || !fields.description) {
      throw new Error(`${label}/${file}: frontmatter lacks name or description`)
    }
    return { file, ...fields }
  })

const triggerOf = (dir, description) => {
  const match = /^(Apply .*?)\.(\s|$)/.exec(description)
  if (!match) throw new Error(`skills/${dir}/SKILL.md: a discipline description is one sentence that starts with "Apply " and ends with a period`)
  return match[1]
}

const readSkills = () =>
  readdirSync(skillsDir)
    .filter((dir) => existsSync(join(skillsDir, dir, 'SKILL.md')))
    .sort()
    .map((dir) => ({ dir, ...readFrontmatter(readFileSync(join(skillsDir, dir, 'SKILL.md'), 'utf8')) }))

const isDiscipline = (skill) => skill.metadata?.kind === 'discipline'

const disciplines = () => readSkills().filter(isDiscipline).map(({ dir, name, description }) => ({ dir, name, when: triggerOf(dir, description) }))

const disciplineIndexLines = () => disciplines().map(({ name, when }) => `- \`${name}\`: ${when}`)

const roleIndex = () => {
  const agents = readEntries(agentsDir, 'agents').map(({ file, name, description, model, effort }) => `- agent \`jig:${name}\` (\`agents/${file}\`, ${model}/${effort}): ${description}`)
  return ['# Agent index', '', ...agents].join('\n').trimEnd() + '\n'
}

const replaceBlock = (text, startMarker, endMarker, lines, label = 'skills/jig/SKILL.md') => {
  const start = text.indexOf(`${startMarker}\n`)
  const end = text.indexOf(`${endMarker}\n`)
  if (start === -1 || end < start) {
    throw new Error(`${label}: needs the lines ${startMarker} and ${endMarker}, in that order`)
  }
  return [text.slice(0, start), startMarker, '\n', ...lines.map((line) => `${line}\n`), text.slice(end)].join('')
}

const cell = (text) => text.replaceAll('|', '\\|')

const details = (summary, lines) => ['', `<details><summary><b>${summary}</b></summary>`, '', ...lines, '', '</details>', '']

const variantsOf = (parent) => readEntries(join(flowsDir, parent), `flows/${parent}`)

const parentFlows = () => readEntries(flowsDir, 'flows').filter(({ name }) => existsSync(join(flowsDir, name)))

const flowWithVariants = (parent) => {
  const path = join(flowsDir, `${parent}.md`)
  const lines = variantsOf(parent).map(({ file, name, description }) => `- \`flows/${parent}/${file}\` (${name}): ${description}`)
  return [path, replaceBlock(normalizeEol(readFileSync(path, 'utf8')), VARIANTS_START, VARIANTS_END, lines, `skills/jig/flows/${parent}.md`)]
}

const readmeFlows = () => {
  const flows = readEntries(flowsDir, 'flows').filter(({ name }) => name !== SHARED_FLOW)
  const rows = flows.flatMap(({ file, name, description }) => [
    `| [${name}](skills/jig/flows/${file}) | ${cell(description)} |`,
    ...(existsSync(join(flowsDir, name)) ? variantsOf(name).map((variant) => `| [${name}/${variant.name}](skills/jig/flows/${name}/${variant.file}) | ${cell(variant.description)} |`) : []),
  ])
  const variants = rows.length - flows.length
  return details(`All ${flows.length} flows and their ${variants} variants`, ['| flow | for |', '| --- | --- |', ...rows])
}

const readmeSkills = () => {
  const skills = readSkills().filter((skill) => !isDiscipline(skill))
  return details(`All ${skills.length} skills`, [
    '| skill | started by | what it does |',
    '| --- | --- | --- |',
    ...skills.map(({ dir, name, description, ['disable-model-invocation']: userOnly }) => {
      const codexPolicy = join(skillsDir, dir, 'agents', 'openai.yaml')
      if (userOnly === 'true' && !(existsSync(codexPolicy) && /allow_implicit_invocation:\s*false/.test(readFileSync(codexPolicy, 'utf8')))) {
        throw new Error(`skills/${dir}: disable-model-invocation needs agents/openai.yaml with allow_implicit_invocation: false, the key Codex reads`)
      }
      const startedBy = userOnly === 'true' ? 'you' : 'you or the model'
      const what = description.replace(/\s+Use (for|when) .*$/, '')
      return `| [\`/${name}\`](skills/${dir}/SKILL.md) | ${startedBy} | ${cell(what)} |`
    }),
  ])
}

const readmeDisciplines = () => {
  const list = disciplines()
  return details(`All ${list.length} disciplines`, [
    '| discipline | apply |',
    '| --- | --- |',
    ...list.map(({ dir, name, when }) => `| [${name}](skills/${dir}/SKILL.md) | ${cell(when.replace(/^Apply /, ''))} |`),
  ])
}

const readmeRoles = () => {
  const agents = readEntries(agentsDir, 'agents')
  return details(`All ${agents.length} agents`, [
    '| agent | model / effort | when |',
    '| --- | --- | --- |',
    ...agents.map(({ file, name, description, model, effort }) => `| [jig:${name}](agents/${file}) | ${model}/${effort} | ${cell(description)} |`),
  ])
}

const readmeWithIndexes = () => {
  const generators = { flows: readmeFlows, skills: readmeSkills, disciplines: readmeDisciplines, roles: readmeRoles }
  return README_BLOCKS.reduce(
    (text, block) => replaceBlock(text, `<!-- ${block}:start -->`, `<!-- ${block}:end -->`, generators[block](), 'README.md'),
    normalizeEol(readFileSync(readmePath, 'utf8')),
  )
}

const skillWithIndexes = () => {
  const text = normalizeEol(readFileSync(skillPath, 'utf8'))
  const flowLines = readEntries(flowsDir, 'flows')
    .filter(({ name }) => name !== SHARED_FLOW)
    .map(({ name, description }) => `- \`${name}\`: ${description}`)
  const withDisciplines = replaceBlock(text, DISCIPLINES_START, DISCIPLINES_END, disciplineIndexLines())
  return replaceBlock(withDisciplines, FLOWS_START, FLOWS_END, flowLines)
}

const isStale = (path, expected) => {
  if (!existsSync(path)) return true
  return normalizeEol(readFileSync(path, 'utf8')) !== normalizeEol(expected)
}

const writeOutput = (path, text) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

const main = async () => {
  const outputs = [
    [bundlePath, await bundle()],
    [roleIndexPath, roleIndex()],
    [skillPath, skillWithIndexes()],
    [readmePath, readmeWithIndexes()],
    ...parentFlows().map(({ name }) => flowWithVariants(name)),
  ]

  if (isCheck) {
    const stale = outputs.filter(([path, text]) => isStale(path, text)).map(([path]) => relative(root, path).replaceAll('\\', '/'))
    if (stale.length > 0) {
      process.stderr.write(`${stale.join(', ')} stale, run npm run build\n`)
      return 1
    }
    const readmeLines = proseLines(readFileSync(readmePath, 'utf8'))
    if (readmeLines > README_MAX_LINES) {
      process.stderr.write(`README.md has ${readmeLines} lines outside the generated blocks, at most ${README_MAX_LINES}: move reference detail to docs/\n`)
      return 1
    }
    return 0
  }

  for (const [path, text] of outputs) {
    writeOutput(path, text)
  }
  return 0
}

try {
  process.exitCode = await main()
} catch (error) {
  process.stderr.write(`build: ${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 2
}
