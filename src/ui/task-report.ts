import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { gitCurrentBranch } from '../core/git'
import { projectRootOf, UsageError } from './command'
import { EVIDENCE_PAGE, uiBranchDir } from './dir'
import { readReport } from './prove/report'
import { writeAcceptancePage } from './prove/portable'

export function runReport(args: string[]): number {
  const { values } = parseArgs({ args, options: { lang: { type: 'string', default: 'en' } } })
  if (values.lang !== 'en' && values.lang !== 'ru') throw new UsageError('usage: jig report [--lang en|ru]')
  const root = projectRootOf(process.cwd())
  const dir = uiBranchDir(root)
  if (existsSync(join(dir,'result.json'))) throw new UsageError('UI evidence exists: regenerate the acceptance page with jig ui prove --collect and the original proof options')
  const report = readReport(dir, values.lang)
  if (!report.acceptance.summary) throw new UsageError('write acceptance.summary in ' + join(dir,'report.json'))
  if (report.acceptance.examples.length || report.acceptance.wording.some(row => row.shot)) {
    throw new UsageError('use jig ui prove to bind screenshots to their verified states')
  }
  writeAcceptancePage(dir, { taskOnly: true, branch: gitCurrentBranch(root) ?? '', tree: '', generatedAt: new Date().toISOString(),
    combos: [], skipped: [], notes: [], manual: [] }, undefined, report)
  process.stdout.write(join(dir,EVIDENCE_PAGE) + '\n')
  return 0
}
