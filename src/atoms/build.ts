import { ensureJigDir, resolvePluginRoot, resolveProjectRoot } from '../core/paths'
import { buildPlan, writePlan } from '../core/plan'
import { validateDocRefs } from './doc-refs'
import { validateSkillDocs } from './skill-docs'

type Command = (args: string[]) => number | Promise<number>

export const runBuild: Command = (args) => {
  const unknown = args.find((arg) => arg !== '--check')
  if (unknown !== undefined) {
    process.stderr.write(`jig: unknown argument ${unknown}, expected --check\n`)
    return 2
  }
  const pluginRoot = resolvePluginRoot()
  const errors = [...validateSkillDocs(pluginRoot), ...validateDocRefs(pluginRoot)]
  if (errors.length > 0) {
    process.stdout.write(`${errors.join('\n')}\n`)
    return 1
  }
  if (!args.includes('--check')) {
    const projectRoot = resolveProjectRoot(process.cwd())
    ensureJigDir(projectRoot)
    writePlan(projectRoot, buildPlan(projectRoot, pluginRoot))
  }
  process.stdout.write('ok\n')
  return 0
}
