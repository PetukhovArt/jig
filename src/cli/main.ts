import { version } from '../../package.json'
import { runHooks } from '../adapters/install'
import { runBuild } from '../atoms/build'
import { runContext } from '../context/command'
import { runDoctor } from '../doctor'
import { runCheck } from '../gates/stop'
import { runHook } from '../hook/dispatch'
import { runInit } from '../init/init'
import { runLoop } from '../loop/loop'
import { runCorrect } from '../correct/inputs'
import { runArchitecture } from '../architecture/context'
import { runBlueprint } from '../blueprint/check'
import { runPolicy, runRules } from '../policy/command'
import { runPreMr, runSkipVerify } from '../pre-mr/pre-mr'
import { runMr } from '../mr/status'
import { runReview } from '../review/review'
import { runReviewPlan } from '../review/review-plan'
import { runTestReason } from '../rules/test-reason'
import { runReviewHandoff } from '../review/handoff-cli'
import { runReviewCycle } from '../review-cycle/review-cycle'
import { runScore } from '../scorer/command'
import { runSlot } from '../slot/slot'
import { runTaskStatus } from '../task-status/task-status'
import { runTiers } from '../tiers/tiers'
import { runUi } from '../ui/ui'
import { runReport } from '../ui/task-report'
import { runWorktree } from '../worktree/worktree'

type Command = (args: string[]) => number | Promise<number>

const EXIT_FAILURE = 2
const MIN_NODE_MAJOR = 20

const runVersion: Command = () => {
  process.stdout.write(`jig ${version}\n`)
  return 0
}

const commands = new Map<string, Command>([
  ['hook', runHook],
  ['hooks', runHooks],
  ['check', runCheck],
  ['build', runBuild],
  ['context', runContext],
  ['slot', runSlot],
  ['worktree', runWorktree],
  ['task-status', runTaskStatus],
  ['policy', runPolicy],
  ['architecture', runArchitecture],
  ['blueprint', runBlueprint],
  ['score', runScore],
  ['rules', runRules],
  ['correct', runCorrect],
  ['loop', runLoop],
  ['init', runInit],
  ['doctor', runDoctor],
  ['tiers', runTiers],
  ['review', runReview],
  ['review-plan', runReviewPlan],
  ['test-reason', runTestReason],
  ['review-handoff', runReviewHandoff],
  ['review-cycle', runReviewCycle],
  ['mr', (args) => runMr(args)],
  ['pre-mr', runPreMr],
  ['skip-verify', runSkipVerify],
  ['ui', runUi],
  ['report', runReport],
  ['version', runVersion],
])

const fail = (message: string): number => {
  process.stderr.write(`jig: ${message}\n`)
  return EXIT_FAILURE
}

const run = async (argv: string[]): Promise<number> => {
  const nodeVersion = process.versions.node
  const nodeMajor = Number(nodeVersion.split('.')[0])
  if (nodeMajor < MIN_NODE_MAJOR) {
    return fail(`Node >= ${MIN_NODE_MAJOR} required, found ${nodeVersion}`)
  }

  const [name, ...args] = argv
  if (name === undefined) {
    return fail(`missing command, expected one of: ${[...commands.keys()].join(', ')}`)
  }

  const command = commands.get(name)
  if (command === undefined) {
    return fail(`unknown command ${name}`)
  }

  try {
    return await command(args)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return fail(message)
  }
}

process.exitCode = await run(process.argv.slice(2))
