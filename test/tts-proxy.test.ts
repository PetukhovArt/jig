import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { resolveEdgeTtsProxy, synthesize, voiceKey, type ExecFn } from '../skills/jig-video/scripts/tts.mjs'

const tempDirs: string[] = []

const makeTempDir = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'jig-tts-proxy-'))
  tempDirs.push(dir)
  return dir
}

const unusedExec: ExecFn = () => {
  throw new Error('OS proxy probe should not run')
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('resolveEdgeTtsProxy', () => {
  it('prefers explicit settings.proxy over env vars, NO_PROXY, and OS proxy', () => {
    const env = { HTTPS_PROXY: 'http://env-proxy:3128', NO_PROXY: '*' }
    expect(resolveEdgeTtsProxy({ proxy: 'http://127.0.0.1:12334/' }, { env, platform: 'win32', exec: unusedExec })).toBe('http://127.0.0.1:12334')
    expect(resolveEdgeTtsProxy({ proxy: '127.0.0.1:12334' }, { env, platform: 'linux', exec: unusedExec })).toBe('http://127.0.0.1:12334')
  })

  it('disables proxy auto-detection when settings.proxy is false or empty', () => {
    const env = { HTTPS_PROXY: 'http://env-proxy:3128' }
    expect(resolveEdgeTtsProxy({ proxy: false }, { env, platform: 'win32', exec: unusedExec })).toBeUndefined()
    expect(resolveEdgeTtsProxy({ proxy: '' }, { env, platform: 'darwin', exec: unusedExec })).toBeUndefined()
    expect(resolveEdgeTtsProxy({ proxy: '   ' }, { env, platform: 'linux', exec: unusedExec })).toBeUndefined()
  })

  it('throws on an invalid explicit settings.proxy URL', () => {
    expect(() => resolveEdgeTtsProxy({ proxy: 'not a url' }, { env: {}, platform: 'linux', exec: unusedExec })).toThrow(/invalid proxy/i)
  })

  it.each([
    ['HTTPS_PROXY first', { HTTPS_PROXY: 'http://https:1', https_proxy: 'http://lower:2', HTTP_PROXY: 'http://http:3' }, 'http://https:1'],
    ['https_proxy over HTTP_PROXY', { https_proxy: 'http://lower:2', HTTP_PROXY: 'http://http:3' }, 'http://lower:2'],
    ['HTTP_PROXY over ALL_PROXY', { HTTP_PROXY: 'http://http:3', ALL_PROXY: 'http://all:4' }, 'http://http:3'],
    ['http_proxy over ALL_PROXY', { http_proxy: 'http://http-lower:3', ALL_PROXY: 'http://all:4' }, 'http://http-lower:3'],
    ['ALL_PROXY HTTP fallback', { ALL_PROXY: 'http://all:4' }, 'http://all:4'],
    ['all_proxy bare host:port', { all_proxy: '127.0.0.1:12334' }, 'http://127.0.0.1:12334'],
    ['preserves proxy credentials', { HTTPS_PROXY: 'http://user:pass@proxy.example:8080/' }, 'http://user:pass@proxy.example:8080'],
  ])('resolves env proxy (%s)', (_label, env, expected) => {
    expect(resolveEdgeTtsProxy({}, { env, platform: 'linux', exec: unusedExec })).toBe(expected)
  })

  it('ignores non-HTTP schemes like socks5 in env auto-detection', () => {
    expect(resolveEdgeTtsProxy({}, { env: { ALL_PROXY: 'socks5://127.0.0.1:1080' }, platform: 'linux', exec: unusedExec })).toBeUndefined()
  })

  it.each([
    ['wildcard', '*'],
    ['exact host', 'localhost,speech.platform.bing.com'],
    ['mixed case host', 'SPEECH.PLATFORM.BING.COM'],
    ['leading dot suffix', '.bing.com'],
    ['bare domain suffix', 'bing.com'],
    ['wildcard domain suffix', '*.platform.bing.com'],
    ['matching port 443', '.bing.com:443'],
  ])('respects NO_PROXY match (%s) and skips OS fallback', (_label, noProxy) => {
    const env = { HTTPS_PROXY: 'http://proxy.example:3128', NO_PROXY: noProxy }
    expect(resolveEdgeTtsProxy({}, { env, platform: 'win32', exec: unusedExec })).toBeUndefined()
    expect(resolveEdgeTtsProxy({}, { env: { no_proxy: noProxy }, platform: 'win32', exec: unusedExec })).toBeUndefined()
  })

  it.each([
    ['unrelated hosts', 'localhost,127.0.0.1,.local'],
    ['partial suffix without dot boundary', 'ebing.com'],
    ['different port', '.bing.com:80'],
    ['deeper wildcard', '*.speech.platform.bing.com'],
  ])('does not bypass on non-matching NO_PROXY (%s)', (_label, noProxy) => {
    const env = { HTTPS_PROXY: 'http://proxy.example:3128', NO_PROXY: noProxy }
    expect(resolveEdgeTtsProxy({}, { env, platform: 'linux', exec: unusedExec })).toBe('http://proxy.example:3128')
  })

  it('falls back to Windows PowerShell User env then GetSystemWebProxy', () => {
    const fromUserEnv: ExecFn = () => ({
      status: 0,
      stdout: JSON.stringify({ env: { HTTPS_PROXY: 'http://127.0.0.1:12334' }, proxy: 'http://10.0.0.1:3128/' }),
    })
    expect(resolveEdgeTtsProxy({}, { env: {}, platform: 'win32', exec: fromUserEnv })).toBe('http://127.0.0.1:12334')

    const fromSysProxy: ExecFn = () => ({
      status: 0,
      stdout: JSON.stringify({ env: {}, proxy: 'http://10.0.0.1:3128/' }),
    })
    expect(resolveEdgeTtsProxy({}, { env: {}, platform: 'win32', exec: fromSysProxy })).toBe('http://10.0.0.1:3128')

    const bypassedByUserEnv: ExecFn = () => ({
      status: 0,
      stdout: JSON.stringify({ env: { NO_PROXY: '.bing.com' }, proxy: 'http://10.0.0.1:3128/' }),
    })
    expect(resolveEdgeTtsProxy({}, { env: {}, platform: 'win32', exec: bypassedByUserEnv })).toBeUndefined()

    const failedProbe: ExecFn = () => ({ status: 1, stderr: 'probe error' })
    expect(resolveEdgeTtsProxy({}, { env: {}, platform: 'win32', exec: failedProbe })).toBeUndefined()
  })

  it('falls back to macOS scutil --proxy and honors ExceptionsList', () => {
    const scutilHttps: ExecFn = (bin, args) => {
      expect(bin).toBe('scutil')
      expect(args).toEqual(['--proxy'])
      return {
        status: 0,
        stdout: [
          '<dictionary> {',
          '  ExceptionsList : <array> {',
          '    0 : *.local',
          '    1 : 169.254/16',
          '  }',
          '  HTTPEnable : 1',
          '  HTTPPort : 8080',
          '  HTTPProxy : 127.0.0.1',
          '  HTTPSEnable : 1',
          '  HTTPSPort : 12334',
          '  HTTPSProxy : 127.0.0.1',
          '}',
        ].join('\n'),
      }
    }
    expect(resolveEdgeTtsProxy({}, { env: {}, platform: 'darwin', exec: scutilHttps })).toBe('http://127.0.0.1:12334')

    const scutilHttpOnly: ExecFn = () => ({
      status: 0,
      stdout: '<dictionary> {\n  HTTPEnable : 1\n  HTTPPort : 8080\n  HTTPProxy : ::1\n  HTTPSEnable : 0\n}\n',
    })
    expect(resolveEdgeTtsProxy({}, { env: {}, platform: 'darwin', exec: scutilHttpOnly })).toBe('http://[::1]:8080')

    const scutilBypassed: ExecFn = () => ({
      status: 0,
      stdout: '<dictionary> {\n  ExceptionsList : <array> {\n    0 : *.bing.com\n  }\n  HTTPSEnable : 1\n  HTTPSPort : 12334\n  HTTPSProxy : 127.0.0.1\n}\n',
    })
    expect(resolveEdgeTtsProxy({}, { env: {}, platform: 'darwin', exec: scutilBypassed })).toBeUndefined()

    const scutilSocksOnly: ExecFn = () => ({
      status: 0,
      stdout: '<dictionary> {\n  SOCKSEnable : 1\n  SOCKSPort : 1080\n  SOCKSProxy : 127.0.0.1\n}\n',
    })
    expect(resolveEdgeTtsProxy({}, { env: {}, platform: 'darwin', exec: scutilSocksOnly })).toBeUndefined()
  })

  it('returns undefined on Linux when no env proxy is set', () => {
    expect(resolveEdgeTtsProxy({}, { env: {}, platform: 'linux', exec: unusedExec })).toBeUndefined()
  })
})

describe('voiceKey', () => {
  it('stays identical when settings.proxy changes', () => {
    const base = { voice: 'en-US-AndrewNeural', rate: '+5%' }
    expect(voiceKey('Hello world', base)).toBe(voiceKey('Hello world', { ...base, proxy: 'http://127.0.0.1:12334' }))
    expect(voiceKey('Hello world', base)).toBe(voiceKey('Hello world', { ...base, proxy: false }))
  })
})

describe('synthesize with edge-tts proxy and retries', () => {
  it('passes --proxy to edge-tts when resolved and omits it when absent', async () => {
    const dir = makeTempDir()
    const calls: string[][] = []
    const fakeExec: ExecFn = (_bin, args) => {
      calls.push(args)
      const mediaIdx = args.indexOf('--write-media')
      writeFileSync(args[mediaIdx + 1]!, 'mp3')
      return { status: 0, stdout: '', stderr: '' }
    }

    await synthesize('Hi', join(dir, 'with-proxy'), { voice: 'en-US-AndrewNeural' }, {}, {
      edgeTtsCmd: ['edge-tts'],
      env: { HTTPS_PROXY: 'http://127.0.0.1:12334' },
      platform: 'linux',
      exec: fakeExec,
    })
    expect(calls[0]).toContain('--proxy')
    expect(calls[0]?.[calls[0].indexOf('--proxy') + 1]).toBe('http://127.0.0.1:12334')

    await synthesize('Hi', join(dir, 'no-proxy'), { voice: 'en-US-AndrewNeural', proxy: false }, {}, {
      edgeTtsCmd: ['edge-tts'],
      env: { HTTPS_PROXY: 'http://127.0.0.1:12334' },
      platform: 'linux',
      exec: fakeExec,
    })
    expect(calls[1]).not.toContain('--proxy')
  })

  it('fails fast without retrying on proxy connection or 407 auth errors and redacts credentials', async () => {
    const dir = makeTempDir()
    let attempts = 0
    const sleeps: number[] = []
    const fakeExec: ExecFn = () => {
      attempts += 1
      return { status: 1, stderr: 'aiohttp.client_exceptions.ClientProxyConnectionError: Cannot connect to host 127.0.0.1:59999' }
    }

    let caught: Error | undefined
    try {
      await synthesize('Hi', join(dir, 'dead-proxy'), { voice: 'en-US-AndrewNeural', proxy: 'http://alice:secret@127.0.0.1:59999' }, {}, {
        edgeTtsCmd: ['edge-tts'],
        env: {},
        platform: 'linux',
        exec: fakeExec,
        retryPausesSec: [3, 90],
        sleep: async (ms) => { sleeps.push(ms) },
      })
    } catch (error) {
      caught = error as Error
    }

    expect(caught?.message).toMatch(/http:\/\/\*\*\*@127\.0\.0\.1:59999/)
    expect(caught?.message).not.toContain('secret')
    expect(attempts).toBe(1)
    expect(sleeps).toEqual([])

    attempts = 0
    const authFailExec: ExecFn = () => {
      attempts += 1
      return { status: 1, stderr: "aiohttp.client_exceptions.ClientHttpProxyError: 407, message='Proxy Authentication Required'" }
    }
    await expect(
      synthesize('Hi', join(dir, 'auth-proxy'), { voice: 'en-US-AndrewNeural', proxy: 'http://127.0.0.1:8080' }, {}, {
        edgeTtsCmd: ['edge-tts'],
        env: {},
        platform: 'linux',
        exec: authFailExec,
        retryPausesSec: [3, 90],
        sleep: async (ms) => { sleeps.push(ms) },
      }),
    ).rejects.toThrow(/407/)
    expect(attempts).toBe(1)
    expect(sleeps).toEqual([])
  })

  it('retries transient rate-limit failures until edge-tts succeeds', async () => {
    const dir = makeTempDir()
    let attempts = 0
    const sleeps: number[] = []
    const fakeExec: ExecFn = (_bin, args) => {
      attempts += 1
      if (attempts < 2) return { status: 1, stderr: 'aiohttp.client_exceptions.WSServerHandshakeError: 429' }
      const mediaIdx = args.indexOf('--write-media')
      writeFileSync(args[mediaIdx + 1]!, 'mp3')
      return { status: 0, stdout: '', stderr: '' }
    }

    const file = await synthesize('Hi', join(dir, 'retry-ok'), { voice: 'en-US-AndrewNeural' }, {}, {
      edgeTtsCmd: ['edge-tts'],
      env: {},
      platform: 'linux',
      exec: fakeExec,
      retryPausesSec: [3, 90],
      sleep: async (ms) => { sleeps.push(ms) },
    })

    expect(file).toBe(join(dir, 'retry-ok.mp3'))
    expect(attempts).toBe(2)
    expect(sleeps).toEqual([3000])
  })
})
