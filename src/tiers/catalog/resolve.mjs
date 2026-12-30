import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import families from './families.json' with { type: 'json' }

export { families }
export const familyOf = id => id.toLowerCase().split(/[^a-z0-9]+/).find(key => Object.hasOwn(families, key))

function discover(host) {
  const options = { encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024, timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] }
  if (host === 'codex') {
    const models = JSON.parse(process.platform === 'win32' ? execFileSync('cmd.exe', ['/d','/c','codex debug models'], options) : execFileSync('codex', ['debug','models'], options)).models
    return models.filter(m => m.visibility === 'list').map(m => ({
      id: m.slug, efforts: m.supported_reasoning_levels?.map(level => level.effort),
      vision: m.input_modalities?.includes('image')
    }))
  }
  if (host === 'agy') {
    return execFileSync('agy', ['models'], options).split(/\r?\n/).flatMap(line => {
      const id = line.trim().split(/\s+/)[0]
      return /-(low|medium|high|xhigh)$/.test(id) ? [{ id }] : []
    })
  }
}

export function catalog(host, inventory, overrides) {
  if (overrides === undefined) {
    const path = process.env.MODEL_CATALOG_CONFIG || join(homedir(), '.config', 'model-catalog', 'overrides.json')
    const config = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {}
    overrides = config.overrides?.[host] ?? {}
    inventory ??= config.inventories?.[host]
  }
  let offline = false
  if (inventory === undefined) {
    try { inventory = discover(host) } catch {
      offline = true
      process.stderr.write('Model discovery unavailable for ' + host + ', using the bundled snapshot.\n')
    }
  }
  if (inventory != null && (!Array.isArray(inventory) || inventory.some(m => !m || typeof m.id !== 'string' || !m.id.trim()))) {
    throw Error('Expected an inventory of model IDs for ' + host)
  }

  function tierOf(model) {
    const key = familyOf(model.id)
    const family = families[key]
    const words = model.id.toLowerCase().split(/[^a-z0-9]+/)
    if (family?.disabled || words.includes('orchestrator')) return null
    if (model.tier === 'max' || overrides.max === model.id || (key && overrides.max === key)) return 'max'
    if (family) return family.tier
    if (words.includes('grok')) return words.includes('heavy') ? 'max' : words.includes('fast') ? 'fast' : 'pro'
    return model.tier
  }

  const snapshot = effort => Object.values(families).filter(f => f.host === host).map(f => ({
    id: f.id + (host === 'agy' ? '-' + effort : '')
  }))
  const isMax = id => tierOf(inventory?.find(m => m.id === id) ?? { id }) === 'max'
  const available = (m, effort) => (host !== 'agy' || m.id.endsWith('-' + effort)) &&
    (!m.efforts || m.efforts.includes(effort))

  function select(tier, effort, vision = false) {
    const choice = overrides[tier]
    const pin = choice && choice !== familyOf(choice) ? choice : undefined
    const candidates = inventory ?? snapshot(effort)
    if (!inventory && !offline && pin) candidates.unshift({ id: pin })
    const preferred = m => Boolean(choice && (pin ? m.id === pin : familyOf(m.id) === choice))
    const matches = candidates.filter(m => {
      const classified = tierOf(m)
      if (classified !== tier && !(classified === undefined && m.id === pin)) return false
      if (m.id !== pin && (m.stable === false || (m.stable !== true && /(?:^|[-./_])(preview|beta|legacy|experimental|canary)(?:$|[-./_])/i.test(m.id)))) return false
      return available(m, effort) && (!vision || (m.vision ?? families[familyOf(m.id)]?.vision))
    })
    return matches.sort((a,b) => Number(preferred(b)) - Number(preferred(a)) ||
      Number(!!b.recommended) - Number(!!a.recommended) ||
      b.id.localeCompare(a.id, 'en', {numeric:true}))[0]?.id
  }
  function supports(id, effort, tier) {
    const models = inventory ?? (offline ? snapshot(effort) : undefined)
    const model = models ? models.find(m => m.id === id) : { id }
    if (!model || !available(model, effort)) return false
    const classified = tierOf(model)
    return classified === undefined || classified === tier
  }
  return Object.assign(select, { isMax, supports })
}
