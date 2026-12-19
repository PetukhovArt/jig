import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { git } from '../core/git'

const source = (cwd: string, requested?: string) => {
  const result = git(['rev-parse', '--git-common-dir', '--git-dir', '--symbolic-full-name', 'HEAD'], cwd)
  const [common, checkout, ref] = result.stdout.trim().split(/\r?\n/)
  if (!result.ok || !common || !checkout || !ref) return undefined
  const literal = requested?.replace(/^(?:[^:]+:|refs\/heads\/)/, '')
  const branch = literal && !/^(?:HEAD|\$.*|%.*%)$/.test(literal) ? literal : ref.replace(/^refs\/heads\//, '')
  const dir = branch === 'HEAD' ? checkout : common
  const key = createHash('sha256').update(branch).digest('hex')
  return { branch, path: resolve(cwd, dir, 'jig-pre-mr-' + key) }
}

const failure = (path: string): string | undefined => {
  try {
    return readFileSync(path, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined
    throw error
  }
}

export const preMrCheck = (root: string, factory = false, paths: readonly string[] = []) => {
  const target = source(root)
  if (!target) throw new Error('pre-mr: cannot identify the source branch')
  const previous = failure(target.path)
  const needsFactory = factory || previous?.includes('factory')
  const scope = paths.length ? createHash('sha256').update(JSON.stringify([...paths].sort())).digest('hex') : 'full'
  const needsFull = scope === 'full' || (previous !== undefined && !previous.endsWith(' ' + scope))
  const marker = [randomUUID(), needsFactory ? 'factory' : '', needsFull ? 'full' : scope].join(' ')
  writeFileSync(target.path, marker)
  return () => {
    if ((needsFactory && !factory) || (needsFull && paths.length)) return
    if (source(root)?.path === target.path && failure(target.path) === marker) rmSync(target.path)
  }
}

export const openingProblem = (cwd: string, branch?: string): string | undefined => {
  const target = source(cwd, branch)
  if (!target) return undefined
  const marker = failure(target.path)
  if (marker === undefined) return undefined
  const rerun = 'jig pre-mr' + (marker.includes('factory') ? ' --factory' : '') + (marker.includes('full') ? ' without a path filter' : '')
  return `jig/pre-mr: verification failed or is incomplete on ${target.branch}. Fix the problems and rerun ${rerun}. Only a person may approve opening this request despite the failed checks or open it manually.`
}
