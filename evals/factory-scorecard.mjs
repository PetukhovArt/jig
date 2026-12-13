import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const rate = (passed, measured) => ({ passed, measured, rate: measured === 0 ? null : passed / measured })
const booleanRate = (values) => {
  const measured = values.filter((value) => typeof value === 'boolean')
  return rate(measured.filter(Boolean).length, measured.length)
}
const quantity = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0
const integer = (value) => quantity(value) && Number.isSafeInteger(value)
const sum = (values) => values.reduce((total, value) => total + value, 0)
const measuredSum = (values, check = integer) => {
  const measured = values.filter(check)
  return { total: measured.length === 0 ? null : sum(measured), measured: measured.length }
}
const pairRate = (values) => {
  const measured = values.filter((row) => integer(row?.passed) && integer(row?.measured) && row.passed <= row.measured)
  return rate(sum(measured.map((row) => row.passed)), sum(measured.map((row) => row.measured)))
}

export const summarizeFactoryMetrics = (runs) => {
  if (!Array.isArray(runs) || runs.some((run) => run == null || typeof run.id !== 'string' || run.id === '')) {
    throw new Error('expected factory runs with nonempty ids')
  }
  if (new Set(runs.map((run) => run.id)).size !== runs.length) throw new Error('duplicate factory run id')
  const accepted = runs.filter((run) => run.accepted === true).length
  const cost = measuredSum(runs.map((run) => run.costUsd), quantity)
  const states = new Map()
  for (const run of runs) {
    for (const stage of Array.isArray(run.stages) ? run.stages : []) {
      if (stage == null || typeof stage.id !== 'string' || stage.id === '') continue
      const samples = states.get(stage.id) ?? []
      samples.push(stage)
      states.set(stage.id, samples)
    }
  }
  const stages = Object.fromEntries([...states].map(([id, samples]) => [id, {
    executions: samples.length,
    inputTokens: measuredSum(samples.map((sample) => sample.inputTokens)),
    cacheReadTokens: measuredSum(samples.map((sample) => sample.cacheReadTokens)),
    outputTokens: measuredSum(samples.map((sample) => sample.outputTokens)),
    durationMs: measuredSum(samples.map((sample) => sample.durationMs)),
  }]))
  return {
    version: 1,
    runs: runs.length,
    quality: {
      acceptance: booleanRate(runs.map((run) => run.accepted)),
      firstReview: booleanRate(runs.map((run) => run.firstReviewPassed)),
      hidden: pairRate(runs.map((run) => run.hidden)),
      escapedDefects: measuredSum(runs.map((run) => run.escapedDefects)),
    },
    escalation: {
      questionPrecision: pairRate(runs.map((run) => run.questions)),
      decisionOverride: pairRate(runs.map((run) => run.overrides)),
      missed: measuredSum(runs.map((run) => run.missedEscalations)),
    },
    cost: {
      costUsd: cost,
      perAcceptedMrUsd: accepted > 0 && cost.measured === runs.length && runs.every((run) => typeof run.accepted === 'boolean') && cost.total !== null ? cost.total / accepted : null,
      reworkLoops: measuredSum(runs.map((run) => run.reworkLoops)),
      stages,
    },
    reliability: {
      unattendedCompletion: booleanRate(runs.map((run) => run.unattendedCompletion)),
      recoveries: booleanRate(runs.map((run) => run.recovered)),
      fallbacks: booleanRate(runs.map((run) => run.fallbackSucceeded)),
    },
  }
}

if (process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    if (process.argv.length !== 3) throw new Error('usage: node evals/factory-scorecard.mjs <runs.json>')
    const input = JSON.parse(readFileSync(process.argv[2], 'utf8'))
    process.stdout.write(JSON.stringify(summarizeFactoryMetrics(input), null, 2) + '\n')
  } catch (error) {
    process.stderr.write('factory-scorecard: ' + (error instanceof Error ? error.message : String(error)) + '\n')
    process.exitCode = 2
  }
}
