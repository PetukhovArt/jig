#!/usr/bin/env node
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'

const USAGE = 'usage: node check-scenarios.mjs <folder with markdown scenario files>'
const root = process.argv[2]
if (!root) {
  console.error(USAGE)
  process.exit(2)
}
try {
  if (!statSync(root).isDirectory()) throw new Error()
} catch {
  console.error(`not a directory: ${root}\n${USAGE}`)
  process.exit(2)
}

const TAG_OF = { HP: '@happy-path', ALT: '@alternate', EXC: '@exception', TC: '@test-case' }
const SCENARIO = /^(Scenario Outline|Scenario Template|Scenario|Example|Структура сценария|Сценарий|Пример):\s*(.*)$/
const DEFAULT_ID = /^(HP-(\d{2})|HP(\d{2})-(ALT|EXC)-(\d{2})|HP(\d{2})-TC-(Pos|Neg|Perf)-(\d{2}))\s+\S/
const LOOKS_LIKE_DEFAULT_ID = /^HP[-\d]/
const THEN = ['Then', 'Тогда']
const GIVEN_OR_WHEN = ['Given', 'When', 'Дано', 'Когда']
const problems = []
const report = (file, line, message) => problems.push(`${relative(process.cwd(), file)}:${line}: ${message}`)
const twoDigits = value => String(value).padStart(2, '0')

const mdFiles = dir =>
  readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return mdFiles(path)
    return entry.name.endsWith('.md') ? [path] : []
  })

const storyOf = file => {
  const path = relative(root, file)
  const folder = dirname(path)
  return path.split(sep).find(part => /^us-\d+/i.test(part)) ?? (folder === '.' ? '(scenarios folder)' : folder)
}

const checkFrontmatter = (file, lines) => {
  if (lines[0] !== '---') return
  const end = lines.indexOf('---', 1)
  if (end < 0) return report(file, 1, 'frontmatter is not closed with ---')
  const title = lines.slice(1, end).find(line => line.startsWith('title:'))
  if (title && /^title:\s*[^\s"'].*: /.test(title)) report(file, 1, `quote the title, it contains ": " (${title})`)
}

const storyScenarios = new Map()
let scenarioCount = 0

const checkBlock = (file, startLine, block) => {
  const body = block.map(line => line.trim()).filter(Boolean)
  const titleIndex = body.findIndex(line => SCENARIO.test(line))
  if (titleIndex < 0) {
    return report(file, startLine, `no scenario line: expected "Scenario: …" or "Сценарий: …" in the block`)
  }
  scenarioCount += 1
  const title = SCENARIO.exec(body[titleIndex])[2]
  const tags = body.slice(0, titleIndex).filter(line => line.startsWith('@')).join(' ').split(/\s+/)
  const hasStep = keywords => body.some(line => keywords.some(keyword => line.startsWith(`${keyword} `)))
  if (!hasStep(THEN)) report(file, startLine, `"${title}": no Then / Тогда step`)
  if (!hasStep(GIVEN_OR_WHEN)) report(file, startLine, `"${title}": needs a Given / Дано or a When / Когда step`)

  if (!LOOKS_LIKE_DEFAULT_ID.test(title)) return
  const match = DEFAULT_ID.exec(title)
  if (!match) {
    return report(file, startLine + titleIndex + 1, `"${title}": ID must be HP-01, HP01-ALT-01, HP01-EXC-01 or HP01-TC-Pos-01, then a title`)
  }
  const [, id, hpOwn, hpExt, extKind, , hpTc] = match
  const kind = hpOwn ? 'HP' : hpTc ? 'TC' : extKind
  if (!tags.includes(TAG_OF[kind])) {
    report(file, startLine + 1, `${id}: tag must be ${TAG_OF[kind]}, got: ${tags.join(' ') || '(none)'}`)
  }
  const story = storyOf(file)
  if (!storyScenarios.has(story)) storyScenarios.set(story, [])
  storyScenarios.get(story).push({ id, kind, hp: Number(hpOwn ?? hpExt ?? hpTc), file, line: startLine + titleIndex + 1 })
}

for (const file of mdFiles(root)) {
  const lines = readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split('\n')
  checkFrontmatter(file, lines)
  let start = -1
  lines.forEach((line, index) => {
    if (start < 0 && line.trim() === '```gherkin') start = index
    else if (start >= 0 && line.trim() === '```') {
      checkBlock(file, start + 1, lines.slice(start + 1, index))
      start = -1
    }
  })
  if (start >= 0) report(file, start + 1, 'gherkin block is not closed')
}

const checkStory = (story, scenarios) => {
  const seen = new Set()
  for (const scenario of scenarios) {
    if (seen.has(scenario.id)) report(scenario.file, scenario.line, `${scenario.id} repeats in ${story}`)
    seen.add(scenario.id)
  }
  const happy = scenarios.filter(scenario => scenario.kind === 'HP')
  const hpNumbers = new Set(happy.map(scenario => scenario.hp))
  for (let number = 1; number <= Math.max(0, ...hpNumbers); number += 1) {
    if (!hpNumbers.has(number)) {
      report(happy[0].file, 1, `${story}: HP-${twoDigits(number)} is missing, happy paths run HP-01, HP-02 … without gaps`)
    }
  }
  const lastNumber = new Map()
  for (const scenario of scenarios.filter(item => item.kind !== 'HP')) {
    if (!hpNumbers.has(scenario.hp)) {
      report(scenario.file, scenario.line, `${scenario.id} extends HP-${twoDigits(scenario.hp)}, which ${story} does not have`)
    }
    if (scenario.kind === 'TC') continue
    const key = `${scenario.hp}-${scenario.kind}`
    const expected = (lastNumber.get(key) ?? 0) + 1
    const actual = Number(scenario.id.slice(-2))
    if (actual !== expected) {
      report(
        scenario.file,
        scenario.line,
        `${scenario.id}: expected HP${twoDigits(scenario.hp)}-${scenario.kind}-${twoDigits(expected)}, numbers run from 01 in file order without gaps`
      )
    }
    lastNumber.set(key, actual)
  }
}

for (const [story, scenarios] of storyScenarios) checkStory(story, scenarios)

if (problems.length > 0) {
  console.log(problems.join('\n'))
  console.log(`${problems.length} problem(s)`)
  process.exit(1)
}
console.log(`ok: ${scenarioCount} scenarios, ${storyScenarios.size} stories in the HP-NN scheme`)
