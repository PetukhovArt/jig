import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import type { RemoteStandConfig, SlotsConfig, StandConfig } from '../core/config'
import { git } from '../core/git'
import { ensureJigDir, resolvePluginRoot, toSlash } from '../core/paths'
import { acquireLock, isAlive, killTree } from '../core/proc'
import { ownerIdOf } from './guard'

const DEFAULT_LEASE_MINUTES = 60
const DEFAULT_IDLE_MINUTES = 30
const TICK_MS = 30_000
const SSH_TIMEOUT_S = 5
const MINUTE_MS = 60_000

export interface StandOps {
  mainRoot: string
  projectRoot: string
  slots: SlotsConfig
  localSlots: () => Map<number, string>
  ports: (slot: number) => Record<string, number>
  show: (slot: number, ref: string, owner: string) => number
}

interface Lease {
  owner?: string
  ref?: string
  until?: number
  releasedAt?: number
}

interface Serve {
  pid: number
  remote: boolean
  at: number
}

const standsDir = (mainRoot: string): string => join(ensureJigDir(mainRoot).cache, 'stands')

const readJson = <T>(path: string): T | undefined => {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch {
    return undefined
  }
}

const leasePath = (mainRoot: string, slot: number): string => join(standsDir(mainRoot), `${slot}.lease.json`)
const servePath = (mainRoot: string, slot: number): string => join(standsDir(mainRoot), `${slot}.serve.json`)
const logPath = (mainRoot: string, slot: number): string => join(standsDir(mainRoot), `${slot}.log`)

const writeJson = (path: string, value: unknown): void => {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value)}\n`)
}

export const readLease = (mainRoot: string, slot: number): Lease => readJson<Lease>(leasePath(mainRoot, slot)) ?? {}

const isHeld = (lease: Lease, now: number): lease is Lease & { owner: string; until: number } =>
  lease.owner !== undefined && lease.until !== undefined && lease.until > now

const runningServe = (mainRoot: string, slot: number): Serve | undefined => {
  const serve = readJson<Serve>(servePath(mainRoot, slot))
  return serve !== undefined && isAlive(serve.pid) ? serve : undefined
}

export const releaseLease = (mainRoot: string, slot: number, now = Date.now()): void => {
  writeJson(leasePath(mainRoot, slot), { releasedAt: now })
}

const isReachable = (host: string): { ok: true } | { ok: false; why: string } => {
  const [ssh = 'ssh', ...sshArgs] = sshCommand()
  const result = spawnSync(ssh, [...sshArgs, '-o', 'BatchMode=yes', '-o', `ConnectTimeout=${SSH_TIMEOUT_S}`, host, 'exit'], { encoding: 'utf8', windowsHide: true, timeout: (SSH_TIMEOUT_S + 5) * 1000 })
  if (result.status === 0) return { ok: true }
  const why = `${result.stderr ?? ''}${result.error?.message ?? ''}`.trim().split(/\r?\n/).at(-1) ?? `exit ${result.status}`
  return { ok: false, why: why === '' ? `exit ${result.status}` : why }
}

const SSH_ENV = 'JIG_SSH'

const sshCommand = (): string[] => {
  const custom = process.env[SSH_ENV]?.trim()
  return custom === undefined || custom === '' ? ['ssh'] : custom.split(/\s+/)
}

const quote = (text: string): string => `'${text.replace(/'/g, `'\\''`)}'`

const prepareRemote = (ops: StandOps, remote: RemoteStandConfig, ref: string): string | undefined => {
  const sha = git(['rev-parse', '--verify', `${ref}^{commit}`], ops.projectRoot)
  if (!sha.ok) return `no commit ${ref}`
  const commit = sha.stdout.trim()
  const custom = process.env[SSH_ENV]?.trim()
  const pushed = spawnSync('git', ['push', '--force', `${remote.host}:${remote.dir}`, `${commit}:refs/jig/stand`], {
    cwd: ops.projectRoot,
    encoding: 'utf8',
    windowsHide: true,
    env: custom === undefined || custom === '' ? process.env : { ...process.env, GIT_SSH_COMMAND: custom },
  })
  if (pushed.status !== 0) return `git push to ${remote.host}:${remote.dir} failed: ${(pushed.stderr ?? pushed.error?.message ?? '').trim()}`
  const [ssh = 'ssh', ...sshArgs] = sshCommand()
  const checkout = spawnSync(ssh, [...sshArgs, '-o', 'BatchMode=yes', remote.host, `cd ${quote(remote.dir)} && git checkout --quiet --detach ${commit}`], { encoding: 'utf8', windowsHide: true })
  return checkout.status === 0 ? undefined : `checkout on ${remote.host} failed: ${(checkout.stderr ?? '').trim()}`
}

const startServe = (ops: StandOps, slot: number, remote: boolean): void => {
  const bin = join(resolvePluginRoot(), 'bin', 'jig.mjs')
  const child = spawn(process.execPath, [bin, 'slot', 'serve', String(slot), ...(remote ? ['--remote'] : [])], {
    cwd: ops.mainRoot,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  })
  child.unref()
}

interface StandChoice {
  slot: number
  remote?: RemoteStandConfig
}

const candidates = (ops: StandOps, stand: StandConfig, owner: string, now: number, local: Map<number, string>, withRemote: boolean): { free: StandChoice[]; held: string[] } => {
  const numbers = [...new Set([...local.keys(), ...(withRemote ? Object.keys(stand.remote ?? {}).map(Number) : [])])].sort((a, b) => a - b)
  const free: (StandChoice & { rank: number })[] = []
  const held: string[] = []
  for (const slot of numbers) {
    const lease = readLease(ops.mainRoot, slot)
    const remote = withRemote ? stand.remote?.[String(slot)] : undefined
    if (remote === undefined && !local.has(slot)) continue
    if (isHeld(lease, now) && lease.owner !== owner) {
      held.push(`stand ${slot} held by ${lease.owner} until ${new Date(lease.until).toISOString()}${lease.ref === undefined ? '' : ` (${lease.ref})`}`)
      continue
    }
    const rank = isHeld(lease, now) ? 0 : runningServe(ops.mainRoot, slot) === undefined ? 2 : 1
    free.push(remote === undefined ? { slot, rank } : { slot, remote, rank })
  }
  return { free: free.sort((a, b) => a.rank - b.rank), held }
}

export const standAcquire = async (args: string[], ops: StandOps): Promise<number> => {
  const { values, positionals } = parseArgs({ args, options: { owner: { type: 'string' }, lease: { type: 'string' } }, allowPositionals: true, strict: true })
  const [ref] = positionals
  const stand = ops.slots.stand
  if (positionals.length !== 1 || ref === undefined) return fail('usage: slot acquire <branch|commit> [--owner <id>] [--lease <minutes>]', 2)
  if (stand === undefined) return fail('no slots.stand in .jig/config.jsonc: the slots are not shared stands, use slot show', 2)
  if (ops.slots.dev === undefined) return fail('no slots.dev in .jig/config.jsonc: a stand needs the command that runs the app', 2)
  const minutes = values.lease === undefined ? (stand.leaseMinutes ?? DEFAULT_LEASE_MINUTES) : Number(values.lease)
  if (!(Number.isInteger(minutes) && minutes > 0)) return fail('--lease takes whole minutes', 2)
  const owner = ownerIdOf({ flag: values.owner })
  const lock = await acquireLock(join(standsDir(ops.mainRoot), '.lock'))
  if (lock === undefined) return fail('another slot acquire is running, retry', 1)
  let chosen: StandChoice | undefined
  const notes: string[] = []
  try {
    const now = Date.now()
    const local = ops.localSlots()
    let { free, held } = candidates(ops, stand, owner, now, local, true)
    const first = free[0]
    if (first?.remote !== undefined) {
      const reach = isReachable(first.remote.host)
      if (!reach.ok) {
        notes.push(`stand host ${first.remote.host} is unreachable (${reach.why}): using a local stand`)
        ;({ free, held } = candidates(ops, stand, owner, now, local, false))
      }
    }
    chosen = free[0]
    if (chosen === undefined) return fail(held.length === 0 ? 'no stand: create a slot with slot new' : `no free stand: ${held.join('; ')}`, 1)
    writeJson(leasePath(ops.mainRoot, chosen.slot), { owner, ref, until: now + minutes * MINUTE_MS })
  } finally {
    lock.release()
  }
  for (const note of notes) process.stderr.write(`jig: ${note}\n`)
  const { slot, remote } = chosen
  if (remote === undefined) {
    const shown = ops.show(slot, ref, owner)
    if (shown !== 0) {
      releaseLease(ops.mainRoot, slot)
      return shown
    }
  } else {
    const failure = prepareRemote(ops, remote, ref)
    if (failure !== undefined) {
      releaseLease(ops.mainRoot, slot)
      return fail(failure, 1)
    }
  }
  const running = runningServe(ops.mainRoot, slot)
  if (running !== undefined && running.remote !== (remote !== undefined)) killServe(ops.mainRoot, slot, running)
  const isWarm = running !== undefined && running.remote === (remote !== undefined)
  if (!isWarm) startServe(ops, slot, remote !== undefined)
  const until = new Date(readLease(ops.mainRoot, slot).until ?? Date.now()).toISOString()
  const where = remote === undefined ? (ops.localSlots().get(slot) ?? '') : `${remote.host}:${remote.dir}`
  const ports = Object.entries(ops.ports(slot)).map(([key, port]) => `${key}=${port}`).join(' ')
  print(`stand ${slot} ${toSlash(where)} ${ref} ports ${ports === '' ? '-' : ports} lease until ${until}, ${isWarm ? 'running' : 'starting'}; run slot ready ${slot}, then slot release ${slot}`)
  return 0
}

const killServe = (mainRoot: string, slot: number, serve: Serve): void => {
  killTree({ pid: serve.pid, kill: () => process.kill(serve.pid) }, 'SIGTERM')
  rmSync(servePath(mainRoot, slot), { force: true })
}

const lastHeldOf = (lease: Lease, now: number): number => {
  if (isHeld(lease, now)) return now
  return Math.max(lease.until ?? 0, lease.releasedAt ?? 0) || now
}

export const standServe = (args: string[], ops: StandOps): Promise<number> | number => {
  const { values, positionals } = parseArgs({ args, options: { remote: { type: 'boolean' } }, allowPositionals: true, strict: true })
  const slot = Number(positionals[0])
  const dev = ops.slots.dev
  const remote = values.remote === true ? ops.slots.stand?.remote?.[String(slot)] : undefined
  if (!(Number.isInteger(slot) && slot >= 1) || dev === undefined || (values.remote === true && remote === undefined)) return fail('usage: slot serve <N> [--remote]', 2)
  const dir = ops.localSlots().get(slot)
  if (remote === undefined && dir === undefined) return fail(`no slot ${slot}`, 1)
  const ports = ops.ports(slot)
  const env = { ...Object.fromEntries(Object.entries(ports).map(([key, port]) => [key, String(port)])), JIG_SLOT: String(slot) }
  mkdirSync(standsDir(ops.mainRoot), { recursive: true })
  const log = openSync(logPath(ops.mainRoot, slot), 'a')
  const [ssh = 'ssh', ...sshArgs] = sshCommand()
  const child =
    remote === undefined
      ? spawn(dev, { cwd: dir, env: { ...process.env, ...env }, shell: true, detached: process.platform !== 'win32', stdio: ['ignore', log, log], windowsHide: true })
      : spawn(
          ssh,
          [
            ...sshArgs,
            '-tt',
            '-o', 'BatchMode=yes',
            '-o', 'ExitOnForwardFailure=yes',
            '-o', 'ServerAliveInterval=30',
            ...Object.values(ports).flatMap((port) => ['-L', `${port}:localhost:${port}`]),
            remote.host,
            `cd ${quote(remote.dir)} && ${Object.entries(env).map(([key, value]) => `${key}=${value}`).join(' ')} ${dev}`,
          ],
          { detached: process.platform !== 'win32', stdio: ['ignore', log, log], windowsHide: true },
        )
  writeJson(servePath(ops.mainRoot, slot), { pid: process.pid, remote: remote !== undefined, at: Date.now() })
  const idleMs = (ops.slots.stand?.idleMinutes ?? DEFAULT_IDLE_MINUTES) * MINUTE_MS
  let lastHeld = lastHeldOf(readLease(ops.mainRoot, slot), Date.now())
  return new Promise((done) => {
    const stop = (code: number): void => {
      clearInterval(timer)
      rmSync(servePath(ops.mainRoot, slot), { force: true })
      done(code)
    }
    const tick = (): void => {
      const now = Date.now()
      const lease = readLease(ops.mainRoot, slot)
      lastHeld = isHeld(lease, now) ? now : Math.max(lastHeld, lease.releasedAt ?? 0)
      if (now - lastHeld < idleMs) return
      writeFileSync(log, `jig: stand ${slot} idle for ${Math.round((now - lastHeld) / MINUTE_MS)} min, stopping\n`)
      killTree(child, 'SIGTERM')
      stop(0)
    }
    const timer = setInterval(tick, TICK_MS)
    child.on('exit', (code) => stop(code ?? 0))
    process.once('SIGTERM', () => {
      killTree(child, 'SIGTERM')
      stop(0)
    })
    tick()
  })
}

const fail = (message: string, code: number): number => {
  process.stderr.write(`jig: ${message}\n`)
  return code
}

const print = (text: string): void => {
  process.stdout.write(`${text}\n`)
}
