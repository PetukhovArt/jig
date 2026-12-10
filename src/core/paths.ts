import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { PROJECT_DIR_ENVS } from '../adapters/project-dir'
import { gitToplevel } from './git'

export interface JigPaths {
  dir: string
  config: string
  localConfig: string
  gitignore: string
  journal: string
  runs: string
  cache: string
  ui: string
  sessions: string
  plan: string
  heavyLock: string
  tscCache: string
  eslintCache: string
}

const LOCAL_CONFIG = 'config.local.jsonc'
const JIG_IGNORED = ['journal/', 'runs/', 'cache/', 'ui/', LOCAL_CONFIG]
const JIG_GITIGNORE = `${JIG_IGNORED.join('\n')}\n`

export const resolveProjectRoot = (cwd: string, env: NodeJS.ProcessEnv = process.env, names: readonly string[] = PROJECT_DIR_ENVS): string => {
  const fromEnv = names.map((name) => env[name]).find(Boolean)
  if (fromEnv) return resolve(fromEnv)
  return resolve(gitToplevel(cwd) ?? cwd)
}

export const resolvePluginRoot = (
  env: NodeJS.ProcessEnv = process.env,
  entry: string | undefined = process.argv[1],
): string => {
  const fromEnv = env['CLAUDE_PLUGIN_ROOT'] || env['PLUGIN_ROOT']
  if (fromEnv) return resolve(fromEnv)
  if (entry === undefined) return process.cwd()
  return dirname(dirname(resolve(entry)))
}

export const jigPaths = (projectRoot: string): JigPaths => {
  const dir = join(projectRoot, '.jig')
  const cache = join(dir, 'cache')
  return {
    dir,
    config: join(dir, 'config.jsonc'),
    localConfig: join(dir, 'config.local.jsonc'),
    gitignore: join(dir, '.gitignore'),
    journal: join(dir, 'journal'),
    runs: join(dir, 'runs'),
    cache,
    ui: join(dir, 'ui'),
    sessions: join(cache, 'sessions'),
    plan: join(cache, 'plan.json'),
    heavyLock: join(cache, 'heavy.lock'),
    tscCache: join(cache, 'tsc'),
    eslintCache: join(cache, 'eslint'),
  }
}

export const ensureJigDir = (projectRoot: string): JigPaths => {
  const paths = jigPaths(projectRoot)
  mkdirSync(paths.dir, { recursive: true })
  if (!existsSync(paths.gitignore)) {
    writeFileSync(paths.gitignore, JIG_GITIGNORE)
    return paths
  }
  const current = readFileSync(paths.gitignore, 'utf8')
  const lines = current.split(/\r?\n/)
  const missing = [LOCAL_CONFIG, 'ui/'].filter((line) => !lines.includes(line))
  if (missing.length > 0) {
    appendFileSync(paths.gitignore, `${current === '' || current.endsWith('\n') ? '' : '\n'}${missing.join('\n')}\n`)
  }
  return paths
}

export const toSlash = (path: string): string => path.replace(/\\/g, '/')

export const toProjectPath = (projectRoot: string, file: string, cwd: string = projectRoot): string => {
  const absolute = isAbsolute(file) ? file : resolve(cwd, file)
  return toSlash(relative(projectRoot, absolute))
}
