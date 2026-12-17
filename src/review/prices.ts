import { families } from '../tiers/catalog/resolve.mjs'
import type { Price } from '../tiers/tiers'

export const DEFAULT_PRICES: Readonly<Record<string, Price>> = Object.fromEntries(
  Object.entries(families).map(([name, { input, output }]) => [name, { input, output }]),
)

export const CACHE_MULTIPLIERS = { write5m: 1.25, write1h: 2, read: 0.1 } as const

export const priceOf = (model: string, prices: Readonly<Record<string, Price>>): Price | undefined =>
  prices[model] ?? Object.entries(prices).find(([family]) => model.includes(family))?.[1]
