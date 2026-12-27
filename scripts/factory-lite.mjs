import { readFileSync, writeFileSync } from 'node:fs'

const full = JSON.parse(readFileSync(new URL('../blueprints/factory.json', import.meta.url), 'utf8'))
const out = new URL('../blueprints/factory-lite.json', import.meta.url)
const liteIds = new Set(['spec', 'plan', 'implement', 'pre-review', 'env-ready', 'verify', 'review', 'merge'])
const liteId = (id) => !liteIds.has(id) ? id : id === 'spec' ? 'lite-plan' : 'lite-' + id
const liteStage = (id, role, inputs, exits, extensions) => ({
  id: liteId(id),
  state: liteId(id === 'plan' ? 'spec' : id),
  role: 'jig:' + role,
  report: 'schema/reports/' + role + '.schema.json',
  ...extensions,
  inputs,
  exits,
})
const ask = { when: { field: 'status', in: ['issues', 'blocked', 'question'] }, ask: true }
const stages = [
  liteStage('plan', 'lite-planner', ['ticket', 'answers', 'rules', 'worktree'], [
    ask,
    { when: { field: 'profile', in: ['lite'] }, to: 'lite-implement' },
    { ask: true },
  ]),
  liteStage('implement', 'lite-implementer', ['ticket', 'lite-plan', 'decisions', 'answers', 'worktree', 'rules', 'lite-pre-review'], [
    ask, { when: { field: 'risk.level', in: ['low'] }, to: 'lite-pre-review' }, { ask: true },
  ]),
  liteStage('pre-review', 'lite-reviewer', ['ticket', 'lite-plan', 'lite-implement', 'worktree', 'rules', 'answers'], [
    ask,
    { when: { field: 'verdict', in: ['act-on'] }, to: 'lite-implement', rounds: 1 },
    { when: { field: 'verdict', in: ['clean'] }, to: 'lite-env-ready' },
  ], {
    'x-collector': {
      ...full.stages.find(({ id }) => id === 'pre-review')['x-collector'],
      independent_of: 'lite-implement',
      same_revision: true,
    },
  }),
  liteStage('env-ready', 'lite-env-ready', ['ticket', 'lite-plan', 'decisions', 'answers', 'worktree', 'rules'], [
    ask, { to: 'lite-verify' },
  ]),
  liteStage('verify', 'lite-verifier', ['ticket', 'lite-plan', 'lite-implement', 'lite-pre-review', 'worktree', 'rules', 'lite-env-ready', 'answers'], [
    ...full.stages.find(({ id }) => id === 'verify').exits.map((exit) => exit.to ? { ...exit, to: liteId(exit.to) } : exit),
  ]),
]

const blueprint = {
  ...full,
  'x-execution': { profile: 'lite', start: 'lite-plan' },
  'x-coordinator': { flow: 'flows/factory-lite.md', blueprint: 'blueprints/factory-lite.json' },
  description: 'Opt-in factory profile: classify narrow tasks first; ask before escalating to a Full run.',
  states: [
    ...full.states,
    ...full.states.filter(({ id }) => liteIds.has(id) && id !== 'pre-review' && id !== 'spec').map((state) => ({ ...state, id: liteId(state.id) })),
    { id: 'lite-plan', kind: 'work', description: 'Classify scope and plan a narrow change, or promote to Full' },
    { id: 'lite-pre-review', kind: 'work', description: 'One fresh reviewer checks the diff without spawning reviewers' },
  ],
  stages: [...full.stages, ...stages],
  gates: [
    ...full.gates,
    ...full.gates.filter(({ state }) => liteIds.has(state)).map(({ state, shows, approve, reject }) => ({
      state: liteId(state),
      shows: shows.map(liteId),
      approve: liteId(approve),
      reject: liteId(reject),
    })),
  ],
  events: [...full.events.map((event) => {
    if (event.in) return { ...event, in: [...event.in, ...event.in.filter((id) => id !== 'spec' && liteIds.has(id)).map(liteId)] }
    return event
  }), { on: 'ticket.edited', in: ['lite-plan'], to: 'lite-plan' }],
}
// Render generated data compactly so reviewers can compare the graph, not hundreds of brackets.
const row = (value) => JSON.stringify(value)
const expected = '{\n' + Object.entries(blueprint).map(([key, value]) => {
  const name = row(key)
  if (!Array.isArray(value)) return '  ' + name + ': ' + row(value)
  const rows = value.map((item) => item.exits
    ? '    {\n' + Object.entries(item).map(([field, entry]) => field !== 'exits'
      ? '      ' + row(field) + ': ' + row(entry)
      : '      "exits": [\n' + entry.map((exit) => '        ' + row(exit)).join(',\n') + '\n      ]').join(',\n') + '\n    }'
    : '    ' + row(item))
  return '  ' + name + ': [\n' + rows.join(',\n') + '\n  ]'
}).join(',\n') + '\n}\n'
if (process.argv.includes('--check')) {
  if (readFileSync(out, 'utf8').replaceAll('\r\n', '\n') !== expected) {
    console.error('Factory Lite blueprint is stale; run node scripts/factory-lite.mjs')
    process.exitCode = 1
  }
} else {
  writeFileSync(out, expected)
}
