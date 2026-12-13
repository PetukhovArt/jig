import { createHash } from 'node:crypto'
import type { UiCouncilReviewer } from '../../core/config-ui'

export const councilRosterStamp = (reviewers: readonly UiCouncilReviewer[]): string =>
  'command-roster:' + createHash('sha256')
    .update(JSON.stringify(reviewers.map(({ name, command, harness, model }) => [name, command, harness, model])))
    .digest('hex')
