import type { CouncilKey, Side } from './pack'

export const HARMS = ['broken', 'ugly', 'fragile'] as const
export type Harm = (typeof HARMS)[number]
type Answer = Side | 'same'

export interface Fix {
  pair: string
  side: Side
  harm: Harm
  fix: string
}

export interface Reply {
  pairs: Record<string, Record<string, Answer>>
  fixes: Fix[]
}

const ANSWERS: readonly string[] = ['A', 'B', 'same']
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const lastJsonBlock = (text: string): string | undefined => [...text.matchAll(/```json\s*\n([\s\S]*?)```/g)].at(-1)?.[1]

export const parseReply = (text: string, key: CouncilKey): { reply?: Reply; problems: string[] } => {
  const block = lastJsonBlock(text)
  if (block === undefined) return { problems: ['the answer has no ```json block'] }
  let value: unknown
  try {
    value = JSON.parse(block)
  } catch (error) {
    return { problems: [`the json block does not parse: ${error instanceof Error ? error.message : String(error)}`] }
  }
  if (!isRecord(value) || !isRecord(value['pairs'])) return { problems: ['the json block needs "pairs" and "fixes"'] }
  const pairs = value['pairs']
  const problems: string[] = []
  for (const pair of key.pairs) {
    const answers = pairs[pair.id]
    if (!isRecord(answers)) {
      problems.push(`no answers for pair ${pair.id}`)
      continue
    }
    for (const axis of key.axes) {
      if (!ANSWERS.includes(String(answers[axis.id]))) problems.push(`${pair.id}.${axis.id} is ${JSON.stringify(answers[axis.id])}, expected A, B or same`)
    }
  }
  const rawFixes = value['fixes'] ?? []
  if (!Array.isArray(rawFixes)) problems.push('"fixes" must be a list')
  const ids = new Set(key.pairs.map((pair) => pair.id))
  const fixes = (Array.isArray(rawFixes) ? rawFixes : []).flatMap((fix, index): Fix[] => {
    if (!isRecord(fix) || !ids.has(String(fix['pair'])) || (fix['side'] !== 'A' && fix['side'] !== 'B') || !HARMS.includes(fix['harm'] as Harm) || typeof fix['fix'] !== 'string') {
      problems.push(`fixes[${index}] needs a known pair, side A or B, harm ${HARMS.join('|')} and fix`)
      return []
    }
    return [{ pair: String(fix['pair']), side: fix['side'], harm: fix['harm'] as Harm, fix: fix['fix'] }]
  })
  if (problems.length > 0) return { problems }
  return { reply: { pairs: pairs as Reply['pairs'], fixes }, problems: [] }
}

export interface AxisVotes {
  axis: string
  label: string
  after: number
  before: number
  same: number
}

export interface Verdict {
  axes: AxisVotes[]
  worse: AxisVotes[]
  brokenAfter: (Fix & { reviewer: string })[]
  unanimousBefore: string[]
  passed: boolean
}

export const judge = (key: CouncilKey, replies: Readonly<Record<string, Reply>>): Verdict => {
  const reviewers = Object.keys(replies)
  const answerOf = (reviewer: string, pair: string, axis: string): Answer | undefined => replies[reviewer]?.pairs[pair]?.[axis]
  const axes = key.axes.map((axis): AxisVotes => {
    const votes: AxisVotes = { axis: axis.id, label: axis.label, after: 0, before: 0, same: 0 }
    for (const reviewer of reviewers) {
      for (const pair of key.pairs) {
        const answer = answerOf(reviewer, pair.id, axis.id)
        if (answer === 'same') votes.same++
        else if (answer === pair.after) votes.after++
        else votes.before++
      }
    }
    return votes
  })
  const afterSide = new Map(key.pairs.map((pair) => [pair.id, pair.after]))
  const brokenAfter = reviewers.flatMap((reviewer) =>
    (replies[reviewer]?.fixes ?? []).filter((fix) => fix.harm === 'broken' && afterSide.get(fix.pair) === fix.side).map((fix) => ({ ...fix, reviewer })),
  )
  const preferredBefore = (pair: CouncilKey['pairs'][number], axis: string): boolean =>
    reviewers.length > 0 &&
    reviewers.every((reviewer) => {
      const answer = answerOf(reviewer, pair.id, axis)
      return answer !== undefined && answer !== 'same' && answer !== pair.after
    })
  const unanimousBefore = key.pairs.flatMap((pair) => key.axes.filter((axis) => preferredBefore(pair, axis.id)).map((axis) => `${pair.id}.${axis.id}`))
  const worse = axes.filter((votes) => votes.before > votes.after)
  return { axes, worse, brokenAfter, unanimousBefore, passed: worse.length === 0 && brokenAfter.length === 0 }
}

export const formatVerdict = (key: CouncilKey, verdict: Verdict, replies: Readonly<Record<string, Reply>>): string => {
  const reviewers = Object.keys(replies)
  const afterSide = new Map(key.pairs.map((pair) => [pair.id, pair.after]))
  const fixLines = reviewers.flatMap((reviewer) =>
    (replies[reviewer]?.fixes ?? []).map((fix) => `- ${reviewer}, ${fix.pair} (${afterSide.get(fix.pair) === fix.side ? 'after' : 'before'}), \`${fix.harm}\`: ${fix.fix}`),
  )
  return [
    `# UI council: ${verdict.passed ? 'passed' : 'worse than before'}`,
    '',
    `Head: ${key.head || 'unknown'}; ${key.pairs.length} pairs; reviewers: ${reviewers.join(', ')}.`,
    '',
    '| axis | after better | before better | same |',
    '| --- | --- | --- | --- |',
    ...verdict.axes.map((votes) => `| ${votes.label} (\`${votes.axis}\`) | ${votes.after} | ${votes.before} | ${votes.same} |`),
    '',
    ...(verdict.worse.length > 0 ? [`Worse: ${verdict.worse.map((votes) => votes.axis).join(', ')}.`, ''] : []),
    ...(verdict.brokenAfter.length > 0 ? ['Broken on the new version:', '', ...verdict.brokenAfter.map((fix) => `- ${fix.reviewer}, ${fix.pair}: ${fix.fix}`), ''] : []),
    ...(verdict.unanimousBefore.length > 0 ? [`Every reviewer preferred the old version: ${verdict.unanimousBefore.join(', ')}.`, ''] : []),
    '## Fixes',
    '',
    ...(fixLines.length > 0 ? fixLines : ['none']),
    '',
  ].join('\n')
}
