import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'

export const PROJECT_SETTINGS_FILE = path.join('.jig', 'video.json')
const EDGE_TTS_RETRY_PAUSES_SEC = [3, 90, 90]
const AUDIO_EXTENSIONS = /\.(mp3|wav|ogg|opus|m4a|aac|flac|aiff?)$/i
const EDGE_TTS_HOST = 'speech.platform.bing.com'
const EDGE_TTS_URL = `https://${EDGE_TTS_HOST}/`
const PROXY_ENV_KEYS = ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'ALL_PROXY', 'all_proxy']
const NON_RETRYABLE_PROXY_ERROR = /ClientProxyConnectionError|InvalidURL|ClientHttpProxyError:\s*407\b/i
const OS_PROXY_TIMEOUT_MS = 3000
const WINDOWS_PROXY_SCRIPT = [
  "$names = 'HTTPS_PROXY','HTTP_PROXY','ALL_PROXY','NO_PROXY'",
  '$envMap = @{}',
  'foreach ($n in $names) {',
  "  $v = [Environment]::GetEnvironmentVariable($n, 'User')",
  "  if (-not $v) { $v = [Environment]::GetEnvironmentVariable($n, 'Machine') }",
  '  if ($v) { $envMap[$n] = $v }',
  '}',
  '$sys = $null',
  'try {',
  `  $u = [Uri]'${EDGE_TTS_URL}'`,
  '  $p = [System.Net.WebRequest]::GetSystemWebProxy()',
  '  if ($p -and -not $p.IsBypassed($u)) {',
  '    $r = $p.GetProxy($u)',
  '    if ($r -and $r.AbsoluteUri -ne $u.AbsoluteUri) { $sys = $r.AbsoluteUri }',
  '  }',
  '} catch {}',
  '@{ env = $envMap; proxy = $sys } | ConvertTo-Json -Compress',
].join('\n')

export function loadProjectSettings(from = process.cwd()) {
  for (let dir = path.resolve(from); ; dir = path.dirname(dir)) {
    const file = path.join(dir, PROJECT_SETTINGS_FILE)
    if (existsSync(file)) return { ...JSON.parse(readFileSync(file, 'utf8')), settingsFile: file }
    if (path.dirname(dir) === dir) return {}
  }
}

export function edgeTtsCommand() {
  const pythons = process.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python']
  const candidates = [['edge-tts'], ...pythons.map((python) => [python, '-m', 'edge_tts'])]
  return candidates.find(([bin, ...prefix]) => spawnSync(bin, [...prefix, '--help']).status === 0)
}

export function resolveEdgeTtsProxy(settings = {}, runtime = {}) {
  if (settings.proxy === false) return undefined
  if (typeof settings.proxy === 'string') {
    if (!settings.proxy.trim()) return undefined
    const normalized = normalizeProxyUrl(settings.proxy)
    if (!normalized) throw new Error(`invalid proxy URL: ${settings.proxy}`)
    return normalized
  }
  const env = runtime.env ?? process.env
  const fromEnv = resolveEnvProxy(env, EDGE_TTS_HOST)
  if (fromEnv.bypassed) return undefined
  if (fromEnv.proxy) return fromEnv.proxy
  const platform = runtime.platform ?? process.platform
  const exec = runtime.exec ?? spawnSync
  return readSystemProxy(platform, exec, EDGE_TTS_HOST)
}

export function voiceKey(text, settings, step = {}) {
  if (settings.tts) return JSON.stringify(['command', settings.tts, text])
  const pick = (key, neutral) => step[key] ?? settings[key] ?? neutral
  return JSON.stringify(['edge-tts', settings.voice, pick('rate', '+0%'), pick('pitch', '+0Hz'), pick('volume', '+0%'), text])
}

export async function synthesize(text, outBase, settings, step = {}, runtime = {}) {
  for (const stale of audioFiles(outBase)) rmSync(stale)
  const exec = runtime.exec ?? spawnSync
  if (settings.tts) {
    const argv = splitCommand(settings.tts).map((arg) => arg.replaceAll('{text}', text).replaceAll('{out}', outBase))
    const usesTextArg = settings.tts.includes('{text}')
    const r = exec(argv[0], argv.slice(1), { input: usesTextArg ? undefined : text, encoding: 'utf8' })
    if (r.status !== 0) throw new Error(`tts command failed:\n${r.stderr || r.error?.message || ''}`)
  } else {
    const [bin, ...prefix] = runtime.edgeTtsCmd ?? edgeTtsCommand() ?? fail('edge-tts not found: pipx install edge-tts (or pip install edge-tts), or set "tts" to another command')
    const pick = (key, neutral) => ['--' + key, step[key] ?? settings[key] ?? neutral]
    const proxy = resolveEdgeTtsProxy(settings, runtime)
    const args = [
      ...prefix,
      ...(proxy ? ['--proxy', proxy] : []),
      '--voice', settings.voice ?? fail('no "voice": set it in scenario.json or .jig/video.json'),
      ...pick('rate', '+0%'), ...pick('pitch', '+0Hz'), ...pick('volume', '+0%'),
      '--text', text,
      '--write-media', `${outBase}.mp3`,
    ]
    const retryPausesSec = runtime.retryPausesSec ?? EDGE_TTS_RETRY_PAUSES_SEC
    const wait = runtime.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
    let r
    for (const pause of [...retryPausesSec, undefined]) {
      r = exec(bin, args, { encoding: 'utf8' })
      const stderr = r.stderr || r.error?.message || ''
      if (r.status === 0 || pause === undefined || NON_RETRYABLE_PROXY_ERROR.test(stderr)) break
      console.log(`edge-tts failed, retrying in ${pause}s`)
      await wait(pause * 1000)
    }
    if (r.status !== 0) {
      const via = proxy ? ` (proxy ${redactProxy(proxy)})` : ''
      throw new Error(`edge-tts failed${via}:\n${r.stderr || r.error?.message || ''}`)
    }
  }
  return audioFiles(outBase)[0] ?? fail(`the tts command wrote no ${outBase}.<ext>: put {out} in the output path, e.g. --write-media {out}.mp3`)
}

export function audioFiles(outBase) {
  const dir = path.dirname(outBase)
  const name = path.basename(outBase)
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((f) => f.startsWith(`${name}.`) && AUDIO_EXTENSIONS.test(f)).map((f) => path.join(dir, f))
}

export function splitCommand(command) {
  const args = []
  let current = ''
  let quote
  let hasToken = false
  for (const char of command) {
    if (quote) {
      if (char === quote) quote = undefined
      else current += char
    } else if (char === '"' || char === "'") {
      quote = char
      hasToken = true
    } else if (/\s/.test(char)) {
      if (hasToken) args.push(current)
      current = ''
      hasToken = false
    } else {
      current += char
      hasToken = true
    }
  }
  if (quote) fail(`tts command: unclosed ${quote}`)
  if (hasToken) args.push(current)
  return args
}

function resolveEnvProxy(env, targetHost) {
  const noProxy = env.NO_PROXY || env.no_proxy || ''
  if (noProxy && noProxy.split(',').some((entry) => matchesHostPattern(targetHost, entry))) {
    return { bypassed: true, proxy: undefined }
  }
  for (const key of PROXY_ENV_KEYS) {
    const raw = env[key]
    if (!raw) continue
    const normalized = normalizeProxyUrl(raw, { httpOnly: true })
    if (normalized) return { bypassed: false, proxy: normalized }
  }
  return { bypassed: false, proxy: undefined }
}

function readSystemProxy(platform, exec, targetHost) {
  if (platform === 'win32') return readWindowsProxy(exec, targetHost)
  if (platform === 'darwin') return readMacOsProxy(exec, targetHost)
  return undefined
}

function readWindowsProxy(exec, targetHost) {
  const r = exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_PROXY_SCRIPT], {
    encoding: 'utf8',
    timeout: OS_PROXY_TIMEOUT_MS,
    windowsHide: true,
  })
  if (r.status !== 0 || !r.stdout?.trim()) return undefined
  let parsed
  try {
    parsed = JSON.parse(r.stdout.trim().replace(/^\uFEFF/, ''))
  } catch {
    return undefined
  }
  if (parsed?.env && typeof parsed.env === 'object') {
    const fromUserEnv = resolveEnvProxy(parsed.env, targetHost)
    if (fromUserEnv.bypassed) return undefined
    if (fromUserEnv.proxy) return fromUserEnv.proxy
  }
  return normalizeProxyUrl(parsed?.proxy, { httpOnly: true })
}

function readMacOsProxy(exec, targetHost) {
  const r = exec('scutil', ['--proxy'], { encoding: 'utf8', timeout: OS_PROXY_TIMEOUT_MS })
  if (r.status !== 0 || !r.stdout) return undefined
  return parseScutilProxy(r.stdout, targetHost)
}

function parseScutilProxy(output, targetHost) {
  const fields = {}
  const exceptions = []
  let inExceptions = false
  for (const line of output.split(/\r?\n/)) {
    if (inExceptions) {
      if (/^\s*\}/.test(line)) {
        inExceptions = false
        continue
      }
      const item = /^\s*\d+\s*:\s*(.+?)\s*$/.exec(line)
      if (item) exceptions.push(item[1])
      continue
    }
    if (/^\s*ExceptionsList\s*:\s*<array>\s*\{/.test(line)) {
      inExceptions = true
      continue
    }
    const pair = /^\s*([A-Za-z0-9_]+)\s*:\s*(.+?)\s*$/.exec(line)
    if (pair) fields[pair[1]] = pair[2]
  }
  if (exceptions.some((pattern) => matchesHostPattern(targetHost, pattern))) return undefined
  for (const prefix of ['HTTPS', 'HTTP']) {
    if (fields[`${prefix}Enable`] !== '1') continue
    const host = fields[`${prefix}Proxy`]
    if (!host) continue
    const port = fields[`${prefix}Port`]
    const formattedHost = host.includes(':') && !host.includes('://') && !host.startsWith('[') ? `[${host}]` : host
    const candidate = port && port !== '0' && !host.includes('://') ? `${formattedHost}:${port}` : host
    const normalized = normalizeProxyUrl(candidate, { httpOnly: true })
    if (normalized) return normalized
  }
  return undefined
}

function matchesHostPattern(host, rawPattern, port = '443') {
  const token = rawPattern.trim().toLowerCase()
  if (!token) return false
  if (token === '*') return true
  const colonIdx = token.lastIndexOf(':')
  let patternHost = token
  if (colonIdx !== -1 && token.indexOf(':') === colonIdx && !token.includes(']')) {
    const patternPort = token.slice(colonIdx + 1)
    if (/^\d+$/.test(patternPort)) {
      if (patternPort !== String(port)) return false
      patternHost = token.slice(0, colonIdx)
    }
  }
  const normalizedHost = host.toLowerCase().replace(/\.$/, '')
  patternHost = patternHost.replace(/\.$/, '')
  if (patternHost.startsWith('*.')) {
    const suffix = patternHost.slice(2)
    return suffix.length > 0 && normalizedHost.endsWith(`.${suffix}`)
  }
  const domain = patternHost.startsWith('.') ? patternHost.slice(1) : patternHost
  return domain.length > 0 && (normalizedHost === domain || normalizedHost.endsWith(`.${domain}`))
}

function normalizeProxyUrl(raw, { httpOnly = false } = {}) {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (!trimmed || /\s/.test(trimmed)) return undefined
  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `http://${trimmed}`
  let parsed
  try {
    parsed = new URL(withScheme)
  } catch {
    return undefined
  }
  if (!parsed.hostname) return undefined
  if (httpOnly && parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined
  return parsed.pathname === '/' && !parsed.search && !parsed.hash ? parsed.href.slice(0, -1) : parsed.href
}

function redactProxy(proxyUrl) {
  try {
    const parsed = new URL(proxyUrl)
    if (parsed.username || parsed.password) {
      parsed.username = '***'
      parsed.password = ''
    }
    return parsed.pathname === '/' && !parsed.search && !parsed.hash ? parsed.href.slice(0, -1) : parsed.href
  } catch {
    return '<invalid-proxy>'
  }
}

function fail(msg) {
  console.error(msg)
  process.exit(1)
}
