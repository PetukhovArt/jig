import { loadConfig } from '../core/config'
import { expandToken, splitCommand } from '../core/command'
import { resolveProjectRoot, toSlash } from '../core/paths'
import { resolveBin, run } from '../core/proc'

const FILE_TOKEN = '{file}'
const TIMEOUT_MS = 30_000

export const NO_TOOL =
  'no architecture tool configured (architecture.context in .jig/config.jsonc): place each file by the layers and imports of its neighbours, and say in the report that no tool was asked'

export const fileContext = async (projectRoot: string, template: string, file: string): Promise<string> => {
  const [command = '', ...args] = expandToken(splitCommand(template), FILE_TOKEN, [toSlash(file)])
  const result = await run([...(resolveBin(projectRoot, [], command) ?? [command]), ...args], { cwd: projectRoot, timeoutMs: TIMEOUT_MS })
  if (result.timedOut) return `failed: timeout after ${TIMEOUT_MS} ms`
  if (result.error !== undefined) return `failed: ${result.error}`
  const output = (result.stdout || result.stderr).trim()
  return result.code === 0 ? output || '(no output)' : `failed: exit ${result.code}${output === '' ? '' : `: ${output}`}`
}

export const runArchitecture = async (args: string[]): Promise<number> => {
  const [sub, ...files] = args
  if (sub !== 'context' || files.length === 0) {
    process.stderr.write('jig: usage: jig architecture context <file>...\n')
    return 2
  }
  const root = resolveProjectRoot(process.cwd())
  const template = loadConfig(root).architecture?.context
  if (template === undefined) {
    process.stdout.write(`${NO_TOOL}\n`)
    return 0
  }
  for (const file of files) process.stdout.write(`## ${toSlash(file)}\n${await fileContext(root, template, file)}\n\n`)
  return 0
}
