import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { toSlash } from '../src/core/paths'
import { isAlive } from '../src/core/proc'

const REPO = join(__dirname, '..')
const BIN = join(REPO, 'bin', 'jig.mjs')
const FAKE_SSH = `node ${toSlash(join(__dirname, 'fixtures', 'fake-ssh.mjs'))}`
const BASE = 41000 + Math.floor(Math.random() * 2000) * 10

describe('a stand is a shared resource held by a lease', () => {
  let root = ''
  let app = ''
  let box = ''

  const jig = (...args: string[]) => {
    const result = spawnSync(process.execPath, [BIN, 'slot', ...args], {
      cwd: app,
      encoding: 'utf8',
      env: { ...process.env, CLAUDE_PLUGIN_ROOT: REPO, JIG_SSH: FAKE_SSH },
    })
    return { code: result.status, stdout: result.stdout, stderr: result.stderr }
  }
  const gitIn = (dir: string, ...args: string[]) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd: dir, stdio: 'pipe' })
  const configure = (remote?: Record<string, { host: string; dir: string }>) =>
    writeFileSync(
      join(app, '.jig', 'config.jsonc'),
      JSON.stringify({
        slots: {
          worktreesDir: '..',
          dev: 'node server.js',
          ready: 'node ready.js',
          ports: { APP_PORT: { base: BASE, step: 1, target: '.env.local' } },
          stand: { idleMinutes: 30, leaseMinutes: 30, ...(remote === undefined ? {} : { remote }) },
        },
      }),
    )
  const page = async (slot: number) => {
    const ready = jig('ready', String(slot), '--timeout', '60')
    const log = join(app, '.jig', 'cache', 'stands', `${slot}.log`)
    expect(ready.code, `${ready.stderr}\nstand log:\n${existsSync(log) ? readFileSync(log, 'utf8') : '(none)'}`).toBe(0)
    return (await fetch(`http://localhost:${BASE + slot}`)).text()
  }
  const stopStands = async () => {
    const dir = join(app, '.jig', 'cache', 'stands')
    if (!existsSync(dir)) return
    for (const file of readdirSync(dir).filter((name) => name.endsWith('.serve.json'))) {
      const { pid } = JSON.parse(readFileSync(join(dir, file), 'utf8')) as { pid: number }
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
        const deadline = Date.now() + 5_000
        while (isAlive(pid) && Date.now() < deadline) await sleep(100)
        expect(isAlive(pid), 'stand process still running after taskkill').toBe(false)
      } else {
        process.kill(pid, 'SIGTERM')
      }
      rmSync(join(dir, file), { force: true })
    }
  }

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'jig-stand-'))
    app = join(root, 'app')
    mkdirSync(join(app, '.jig'), { recursive: true })
    writeFileSync(join(app, 'server.js'), "require('http').createServer((q, s) => s.end(require('fs').readFileSync(__dirname + '/page.txt', 'utf8').trim())).listen(Number(process.env.APP_PORT))\n")
    writeFileSync(join(app, 'ready.js'), "fetch('http://localhost:' + process.env.APP_PORT).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))\n")
    writeFileSync(join(app, 'page.txt'), 'main')
    writeFileSync(join(app, '.gitignore'), '.env.local\n.jig/cache/\n.jig/journal/\n')
    configure()
    gitIn(app, 'init', '-q', '-b', 'main')
    gitIn(app, 'add', '-A')
    gitIn(app, 'commit', '-qm', 'app')
    gitIn(app, 'switch', '-q', '-c', 'feat-a')
    writeFileSync(join(app, 'page.txt'), 'feat-a')
    gitIn(app, 'commit', '-qam', 'feat-a')
    gitIn(app, 'switch', '-q', 'main')
    box = join(root, 'box')
    gitIn(root, 'clone', '-q', app, box)
    expect(jig('new').code).toBe(0)
  })

  afterEach(async () => {
    jig('release', '1')
    await stopStands()
  }, 20_000)

  afterAll(async () => {
    await stopStands()
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }, 20_000)

  it('serves a branch to its holder and refuses another runner at once, naming the holder and the lease end', async () => {
    const held = jig('acquire', 'feat-a', '--owner', 'runner-a')
    expect(held.code).toBe(0)
    expect(await page(1)).toBe('feat-a')

    const refused = jig('acquire', 'main', '--owner', 'runner-b')
    expect(refused.code).toBe(1)
    expect(refused.stderr).toMatch(/no free stand: stand 1 held by runner-a until \d{4}-\d\d-\d\dT[\d:.]+Z \(feat-a\)/)
    expect(jig('release', '1').code).toBe(0)
    await stopStands()
  }, 120_000)

  it('runs a stand on an SSH host: pushes the commit there and serves it on the local port', async () => {
    configure({ 1: { host: 'box', dir: toSlash(box) } })
    const held = jig('acquire', 'feat-a', '--owner', 'runner-c')
    expect(held.stdout).toContain(`stand 1 box:${toSlash(box)} feat-a`)
    expect(await page(1)).toBe('feat-a')
    expect(execFileSync('git', ['rev-parse', 'HEAD'], { cwd: box, encoding: 'utf8' })).toBe(execFileSync('git', ['rev-parse', 'feat-a'], { cwd: app, encoding: 'utf8' }))
    expect(jig('release', '1').code).toBe(0)
    await stopStands()
  }, 120_000)

  it('falls back to a local stand when the SSH host is unreachable, and says so', async () => {
    configure({ 1: { host: 'box.unreachable', dir: toSlash(box) } })
    const held = jig('acquire', 'main', '--owner', 'runner-d')
    expect(held.code).toBe(0)
    expect(held.stderr).toContain('stand host box.unreachable is unreachable (ssh: Could not resolve hostname box.unreachable): using a local stand')
    expect(await page(1)).toBe('main')
    expect(jig('release', '1').code).toBe(0)
  }, 120_000)
})
