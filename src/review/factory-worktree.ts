import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { git } from '../core/git'

const gitDir = (root: string, ...args: string[]): string => {
  const result = git(['rev-parse', ...args], root)
  if (!result.ok) throw new Error('cannot identify the factory worktree')
  return realpathSync(result.stdout.trim())
}

const liteMarker = (root: string): string => join(gitDir(root, '--absolute-git-dir'), 'jig-factory-lite')

export const liteWorktreeCoordinator = (root: string): string | undefined => {
  try {
    return readFileSync(liteMarker(root), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

export const bindLiteWorktree = (root: string, coordinator: string): void => {
  if (gitDir(root, '--absolute-git-dir') === gitDir(root, '--path-format=absolute', '--git-common-dir')) {
    throw new Error('bind Lite in the linked candidate worktree, not the source checkout')
  }
  try {
    writeFileSync(liteMarker(root), coordinator, { flag: 'wx', mode: 0o600 })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    if (liteWorktreeCoordinator(root) !== coordinator) throw new Error('Lite worktree belongs to another coordinator')
  }
}
