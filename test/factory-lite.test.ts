import { spawnSync } from 'node:child_process'
import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { blueprintProblems } from '../src/blueprint/check'
import { factoryEvidenceProblems } from '../src/blueprint/evidence'
import { SchemaChecker } from '../src/core/json-schema'
import { isImplementer, roleShellDenial } from '../src/hook/role-guard'
import { reviewPayload } from '../src/review/handoff'

const root = resolve(__dirname, '..')
const load = (file: string) => JSON.parse(readFileSync(resolve(root, file), 'utf8'))
const full = load('blueprints/factory.json')
const lite = load('blueprints/factory-lite.json')

const next = (stage: string, report: Record<string, unknown>) => {
  const exits = lite.stages.find((candidate: { id: string }) => candidate.id === stage).exits
  return exits.find(({ when }: { when?: { field: string; in: string[] } }) =>
    !when || when.in.includes(when.field.split('.').reduce<any>((value, key) => value?.[key], report)))
}

describe('opt-in factory Lite blueprint', () => {
  it('passes schema/reference validation and embeds the Full path byte-for-byte as data', () => {
    expect(blueprintProblems(root, resolve(root, 'blueprints/factory-lite.json'))).toEqual([])
    for (const key of ['stages', 'states', 'gates']) expect(lite[key].slice(0, full[key].length)).toEqual(full[key])
    expect(lite.name).toBe(full.name)
    expect(lite.events.find(({ on }: { on: string }) => on === 'ticket.taken').to).toBe('triage')
    expect(lite.events.filter((event: { on: string; in?: string[] }) => event.on === 'ticket.edited' && event.in?.includes('lite-plan')))
      .toEqual([{ on: 'ticket.edited', in: ['lite-plan'], to: 'lite-plan' }])
    expect(new Set(lite.stages.map(({ role }: { role: string }) => role)).size).toBe(lite.stages.length)
  })

  it('requires explicit eligibility, asks on blocked planning, and promotes Full without starting Lite implementation', () => {
    expect(next('lite-plan', { status: 'done', profile: 'lite' }).to).toBe('lite-implement')
    expect(next('lite-plan', { status: 'done', profile: 'full' }).ask).toBe(true)
    expect(next('lite-plan', { status: 'done' }).ask).toBe(true)
    expect(next('lite-plan', { status: 'blocked', profile: 'lite' }).ask).toBe(true)
  })

  it('keeps prep and independent verification before delivery; only one review retry', () => {
    expect(next('lite-implement', { status: 'done', risk: { level: 'high' } }).ask).toBe(true)
    expect(next('lite-implement', { status: 'done', risk: { level: 'low' } }).to).toBe('lite-pre-review')
    expect(next('lite-pre-review', { status: 'done', verdict: 'act-on' })).toMatchObject({ to: 'lite-implement', rounds: 1 })
    expect(next('lite-pre-review', { status: 'done', verdict: 'clean' }).to).toBe('lite-env-ready')
    expect(next('lite-env-ready', { status: 'blocked' }).ask).toBe(true)
    expect(next('lite-env-ready', { status: 'done' }).to).toBe('lite-verify')
    expect(next('lite-verify', { status: 'done', verdict: 'PASS+NOTES' }).ask).toBe(true)
    expect(next('lite-verify', { status: 'done', verdict: 'PASS' }).to).toBe('lite-review')
    expect(lite.gates.find(({ state }: { state: string }) => state === 'lite-merge')?.skip).toBeUndefined()
  })

  it('cannot claim a clean review without a compared commit and an explicit finding list', () => {
    const schema = resolve(root, 'schema/reports/lite-reviewer.schema.json')
    const report = { status: 'done', summary: 'review', evidence: ['git diff'], questions: [], decisions: [], notChecked: [], verdict: 'clean', actOn: [] }
    expect(new SchemaChecker().violations(schema, report)).not.toEqual([])
    expect(new SchemaChecker().violations(schema, { ...report, base: 'b'.repeat(40), head: 'a'.repeat(40) })).toEqual([])
    expect(new SchemaChecker().violations(schema, { ...report, base: 'b'.repeat(40), head: 'a'.repeat(40), actOn: ['regression'] })).not.toEqual([])
    expect(new SchemaChecker().violations(schema, { ...report, base: 'b'.repeat(40), head: 'a'.repeat(40), notChecked: ['entire diff'] })).not.toEqual([])
    expect(new SchemaChecker().violations(schema, { ...report, base: 'b'.repeat(40), head: 'a'.repeat(40), evidence: [] })).not.toEqual([])
  })
})

describe('Lite delivery evidence', () => {
  it('keeps implementation publish-blocked like Full', () => {
    expect(isImplementer('lite-implementer')).toBe(true)
    expect(roleShellDenial('lite-implementer', 'git push')).toContain('never pushes')
    expect(roleShellDenial('lite-implementer', 'glab mr create')).toContain('never merges or posts')
    expect(roleShellDenial('lite-implementer', 'git commit -m regression')).toBeUndefined()
  })

  it('rejects a stale review, a mock, and a Full plan; accepts exact-SHA live DEV evidence', () => {
    const dir = mkdtempSync(resolve(tmpdir(), 'jig-lite-proof-'))
    try {
      const cwd = resolve(dir, 'repo')
      mkdirSync(cwd)
      const git = (...args: string[]) => {
        const run = spawnSync('git', args, { cwd, encoding: 'utf8' })
        expect(run.status, run.stderr).toBe(0)
        return run.stdout.trim()
      }
      git('init', '-q', '-b', 'main')
      git('-c', 'user.name=Jig', '-c', 'user.email=jig@example.invalid', 'commit', '-qm', 'Fixture', '--allow-empty')
      const head = git('rev-parse', 'HEAD')
      const common = { status: 'done', summary: 'fixture', evidence: ['command output'], notChecked: [], decisions: [], questions: [] }
      const required = { kind: 'HP', id: 'HP-1', scenario: 'Open the real journal', surface: 'real-dev', profile: 'project/dev' }
      const plan = { ...common, profile: 'lite', card: 'ready', goal: 'no false error', doneWhen: 'real requests work', validation: [required] }
      const review = { ...common, base: head, head, verdict: 'clean', actOn: [] }
      const observed = { surface: 'real-dev', target: 'dev-a', fixtureId: 'running' }
      const ready = { ...common, head, fixtures: [{ ...observed, id: 'running', profile: required.profile, ownership: 'reused', evidence: 'live data' }] }
      const item = { ...observed, item: 'HP-1', set: 'visible', check: 'replayed', result: 'passed' }
      const verify = { ...common, head, verdict: 'PASS', items: [item] }
      const run = ([plan, second, readiness, verified]: object[]) => factoryEvidenceProblems({ plan, second, readiness, verified }, root, head, head)
      expect(run([plan, review, ready, verify])).toEqual([])
      for (const reports of [
        [plan, { ...review, base: 'b'.repeat(40), head: 'a'.repeat(40) }, ready, verify],
        [plan, review, ready, { ...verify, items: [{ ...item, surface: 'mock' }] }],
        [{ ...plan, profile: 'full' }, review, ready, verify],
        [plan, review, ready, { ...verify, items: [item, { ...item, item: 'HID-1', set: 'hidden' }] }],
      ]) {
        const rejected = run(reports)
        expect(rejected.length).toBeGreaterThan(0)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

it.skipIf(process.platform === 'win32')('routes both Lite reviewers through its verify and delivery CLI', () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'jig-lite-routing-'))
  try {
    const source = resolve(dir, 'repo')
    const candidate = resolve(dir, 'candidate')
    let cwd = source
    mkdirSync(cwd)
    const git = (...args: string[]) => {
      const result = spawnSync('git', args, { cwd, encoding: 'utf8' })
      expect(result.status, result.stderr).toBe(0)
      return result.stdout.trim()
    }
    git('init', '-q', '-b', 'main')
    git('config', 'user.name', 'Jig')
    git('config', 'user.email', 'jig@example.invalid')
    writeFileSync(resolve(cwd, '.gitignore'), '.jig/\n')
    git('add', '.')
    git('commit', '-qm', 'Fixture')
    const base = git('rev-parse', 'HEAD')
    git('branch', 'different-target')
    git('worktree', 'add', '-q', '-b', 'change', candidate)
    cwd = candidate
    writeFileSync(resolve(cwd, 'example.md'), 'A documentation fix\n')
    git('add', 'example.md')
    git('commit', '-qm', 'Candidate')
    const head = git('rev-parse', 'HEAD')

    const berth = resolve(dir, 'berth')
    const route = resolve(dir, 'route.json')
    const actualBerth = process.env['JIG_TEST_BERTH']
    if (actualBerth) symlinkSync(actualBerth, berth)
    else writeFileSync(berth, `#!/bin/sh
pins="$BERTH_DATA_DIR/factory-review-routes"
case "$2" in
  --project) mkdir -p "$pins"; cp "${route}" "$pins/$BERTH_AGENT_ID.json"; cat "$pins/$BERTH_AGENT_ID.json" ;;
  --coordinator) test -f "$pins/$3.json" || { echo "no factory review route pinned for that coordinator" >&2; exit 1; }; cat "$pins/$3.json" ;;
  *) exit 2 ;;
esac
`, { mode: 0o700 })
    const data = resolve(dir, 'berth-data')
    mkdirSync(data)
    const env = { ...process.env, PATH: dir + delimiter + process.env['PATH'], BERTH_AGENT_ID: 'test-coordinator', BERTH_DATA_DIR: data }
    const configure = (profile: 'full' | 'lite', external?: { reviewerId: string; publicKey: string }) => {
      writeFileSync(route, JSON.stringify({ stage: 'pre_review', profile, executor: external ? 'external' : 'cli', ...external }))
      writeFileSync(resolve(data, 'config.json'), JSON.stringify({ factory_profile: { example: profile } }))
      writeFileSync(resolve(data, 'router.toml'), [
        'schema_version = 1', '[factory]', `pre_review_executor = "${external ? 'external' : 'cli'}"`,
        ...(external ? [`external_reviewer_id = "${external.reviewerId}"`, `external_reviewer_public_key = "${external.publicKey}"`] : []),
      ].join('\n'))
    }
    const jig = (args: string[], input?: string, at = cwd) => spawnSync(process.execPath, [resolve(root, 'bin/jig.mjs'), ...args], { cwd: at, env, input, encoding: 'utf8' })
    const run = (args: string[], input?: string, at = cwd) => {
      const result = jig(args, input, at)
      expect(result.status, result.stderr).toBe(0)
      return result.stdout
    }
    const common = { status: 'done', summary: 'fixture', evidence: ['Observed command output'], notChecked: [], decisions: [], questions: [] }
    const report = { ...common, verdict: 'clean' }
    const prepare = (sha: string) => [
      { ...common, profile: 'lite', card: 'ready', goal: 'small fix', doneWhen: 'new docs', validation: [{ kind: 'HP', id: 'HP-1', scenario: 'Open the docs' }] },
      { ...report, actOn: [], base, head: sha },
      { ...common, head: sha, fixtures: [] },
      { ...common, head: sha, verdict: 'PASS', items: [{ item: 'HP-1', set: 'visible', check: 'replay', result: 'passed' }] },
    ].map((json, index) => {
      const file = resolve(dir, `report-${index}.json`)
      writeFileSync(file, JSON.stringify(json))
      return file
    })
    let files = prepare(head)
    const verify = ['blueprint', 'verify-evidence', '--lite', '--base', 'main']
    const liteFile = resolve(dir, 'lite-evidence.json')
    const externalFile = resolve(dir, 'external-evidence.json')
    const receipt = ['--lite-evidence', liteFile]
    const delivery = ['pre-mr', 'main', '--factory', '--json']
    run(['pre-mr', 'behavior', 'none', 'docs only'])
    run(['pre-mr', 'verdict', '--factory', 'PASS', 'HP-1: open docs -> passed'])

    env.BERTH_AGENT_ID = ''
    expect(JSON.parse(run(delivery)).ready).toBe(true)
    env.BERTH_AGENT_ID = 'test-coordinator'
    configure('lite')
    const select = ['review-handoff', 'select', '--berth', '--project', 'example']
    expect(JSON.parse(run(select, undefined, source))).toMatchObject({ reviewer: 'jig', profile: 'lite' })
    const bind = ['review-handoff', 'bind', '--berth']
    expect(jig(bind, undefined, source).stderr).toContain('linked candidate worktree')
    expect(jig([...verify, ...files]).stderr).toContain('bind the candidate worktree')
    expect(() => readFileSync(resolve(source, '.git', 'jig-factory-lite'))).toThrow()
    expect(JSON.parse(run(bind))).toMatchObject({ coordinator: env.BERTH_AGENT_ID, profile: 'lite' })
    run(bind)
    run([...verify, ...files, '--write-lite-evidence', liteFile])
    const check = (args: string[]) => JSON.parse(jig(args).stdout)
    expect(check([...delivery, ...receipt])).toMatchObject({ ready: false, risk: { level: null } })
    run(['pre-mr', 'risk', 'low', 'small and reversible'])
    expect(check(delivery)).toMatchObject({ ready: false, liteEvidence: { reason: expect.stringContaining('--lite-evidence') } })
    expect(JSON.parse(run([...delivery, ...receipt])).ready).toBe(true)
    const projectConfig = resolve(cwd, '.jig/config.jsonc')
    writeFileSync(projectConfig, '{"risk":{"sensitivePaths":["example.md"]}}')
    expect(check([...delivery, ...receipt])).toMatchObject({ ready: false, risk: { level: 'medium', rated: 'low' } })
    expect(check([...delivery, ...receipt, '--', 'example.md']).ready).toBe(false)
    rmSync(projectConfig)
    const localPin = resolve(data, 'factory-review-routes', 'test-coordinator.json')
    rmSync(localPin)
    expect(check(delivery)).toMatchObject({ ready: false, externalReview: { reason: expect.stringContaining('pinned') } })
    expect(jig([...verify, ...files]).stderr).toContain('pinned')
    run(select, undefined, source)
    renameSync(berth, berth + '.current')
    writeFileSync(berth, `#!/bin/sh\necho "error: unrecognized subcommand 'factory-review-route'" >&2\nexit 2\n`, { mode: 0o700 })
    expect(check(delivery).ready).toBe(false)
    expect(jig([...verify, ...files]).stderr).toContain('unrecognized subcommand')
    rmSync(berth)
    renameSync(berth + '.current', berth)
    env.BERTH_AGENT_ID = ''
    expect(check([...delivery, ...receipt]).ready).toBe(false)
    expect(jig([...verify, ...files]).stderr).toContain('pinned Berth coordinator')
    expect(check(delivery).ready).toBe(false)
    git('branch', '-f', 'different-target', head)
    const wrongTarget = JSON.parse(jig(['pre-mr', 'different-target', '--factory', '--json', ...receipt]).stdout)
    expect(wrongTarget.ready).toBe(false)
    expect(wrongTarget.liteEvidence.reason).toContain('base and SHA')
    env.BERTH_AGENT_ID = 'full-coordinator'
    configure('full')
    run(select)
    expect(jig([...verify, ...files]).stderr).toContain('pinned this run to Full')
    expect(JSON.parse(jig([...delivery, ...receipt]).stdout).ready).toBe(false)
    expect(check(delivery).liteEvidence.reason).toContain('Lite worktree')
    env.BERTH_AGENT_ID = 'external-coordinator'

    const reviewerId = 'example-reviewer'
    const { privateKey, publicKey } = generateKeyPairSync('ed25519')
    const key = publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
    configure('lite', { reviewerId, publicKey: key })
    expect(JSON.parse(run(select, undefined, source))).toMatchObject({ reviewer: 'external', profile: 'lite', reviewerId })
    expect(jig(bind).stderr).toContain('another coordinator')
    const externalCandidate = resolve(dir, 'external-candidate')
    git('worktree', 'add', '-q', '-b', 'external', externalCandidate, head)
    cwd = externalCandidate
    run(bind)
    run(['pre-mr', 'behavior', 'none', 'docs only'])
    run(['pre-mr', 'verdict', '--factory', 'PASS', 'HP-1: open docs -> passed'])
    run(['pre-mr', 'risk', 'low', 'small and reversible'])
    expect(jig([...verify, ...files]).stderr).toContain('needs --external-review')
    expect(JSON.parse(jig(delivery).stdout).ready).toBe(false)
    const request = JSON.parse(run(['review-handoff', 'request', env.BERTH_AGENT_ID, 'main', '--berth']))
    const proof = ['--external-review', request.id]
    expect(jig([...verify, ...files, ...proof]).stderr).toContain('pending')
    const worker = ['--berth', '--coordinator', env.BERTH_AGENT_ID]
    const { token } = JSON.parse(run(['review-handoff', 'claim', request.id, ...worker]))
    const finish = ['review-handoff', 'complete', request.id, token, ...worker]
    const envelope = (key: typeof privateKey, body: unknown = report, id = request.id, claimToken = token) => JSON.stringify({
      report: body, signature: sign(null, reviewPayload(id, reviewerId, claimToken, body), key).toString('base64url'),
    })
    const rejected = jig(finish, envelope(generateKeyPairSync('ed25519').privateKey))
    expect(rejected.status).not.toBe(0)
    expect(rejected.stderr).toContain('invalid review signature')
    expect(jig([...verify, ...files, ...proof]).stderr).toContain('running')
    const wait = ['review-handoff', 'wait', request.id, '--berth', '--base', 'main']
    expect(jig(wait.slice(0, -2)).stderr).toContain('--base <original-target>')
    run(finish, envelope(privateKey))
    expect(JSON.parse(run(wait))).toMatchObject({ state: 'completed', report })
    git('branch', '-f', 'shifted-target', head)
    const shifted = jig([...wait.slice(0, -1), 'shifted-target'])
    expect(shifted.status).not.toBe(0)
    expect(JSON.parse(shifted.stdout)).toMatchObject({ state: 'stale' })


    run([...verify, ...files, ...proof, '--write-lite-evidence', externalFile])
    const externalReceipt = ['--lite-evidence', externalFile]
    expect(JSON.parse(jig([...delivery, ...proof]).stdout).ready).toBe(false)
    expect(JSON.parse(run([...delivery, ...proof, ...externalReceipt])).ready).toBe(true)

    writeFileSync(resolve(cwd, 'example.md'), 'Later candidate\n')
    git('commit', '-qam', 'Another SHA')
    files = prepare(git('rev-parse', 'HEAD'))
    const stale = jig([...verify, ...files, ...proof])
    expect(stale.status).toBe(1)
    expect(stale.stderr).toContain('different base or SHA')
    expect(check([...delivery, ...proof, ...externalReceipt])).toMatchObject({ ready: false, risk: { level: null, staleAt: expect.any(String) } })
    const blockedRequest = JSON.parse(run(['review-handoff', 'request', env.BERTH_AGENT_ID, 'main', '--berth']))
    const blockedClaim = JSON.parse(run(['review-handoff', 'claim', blockedRequest.id, ...worker]))
    const blockedReport = { ...report, status: 'blocked', summary: 'No permitted review environment' }
    run(['review-handoff', 'complete', blockedRequest.id, blockedClaim.token, ...worker],
      envelope(privateKey, blockedReport, blockedRequest.id, blockedClaim.token))
    const blocked = jig(['review-handoff', 'wait', blockedRequest.id, '--berth', '--base', 'main'])
    expect(blocked.status).toBe(1)
    expect(JSON.parse(blocked.stdout)).toMatchObject({ state: 'completed', report: { status: 'blocked' } })

  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, 15_000)
