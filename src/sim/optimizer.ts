import { GAME, FUEL_CELL, PROFILES, blockById, fuelById, type ReactorConfig } from './gameData'
import { analyzeStructure, collectedHeatMultiplier, energyPerTick, layoutFor, ratesFor, steamPerTick, type Operating } from './reactor'
import type { Design } from './design'

export interface OptimizeOptions {
  design: Design
  allowed: string[]
  iterations?: number
  seed?: number
  fillEmptyOnly?: boolean
  cfg?: ReactorConfig
  coolantSupplied?: boolean
  onProgress?: (fraction: number, best: Design, bestScore: number) => void
  progressEvery?: number
}

export interface OptimizeResult {
  design: Design
  score: number
  stable: boolean
  output: number
}

const mulberry32 = (seed: number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Scored {
  score: number
  stable: boolean
  output: number
}

export const scoreCells = (cells: (string | null)[], d: Design, op: Operating, cfg: ReactorConfig): Scored => {
  const layout = layoutFor(d.x, d.y, d.z)
  const s = analyzeStructure(cells, layout, cfg)
  if (s.fuelCells === 0 || !op.fuel) return { score: -1e15, stable: false, output: 0 }
  const outer: [number, number, number] = [d.x + 2, d.y + 2, d.z + 2]
  const rates = ratesFor(s, op, cfg, outer)
  const factor = rates.heatMult + collectedHeatMultiplier(0, rates.capacity, cfg) - 1
  let output: number
  if (op.mode === 'steam') {
    output = steamPerTick(rates, op, cfg, s).steam * (GAME.steamTurbine?.fePerMb ?? 10)
  } else {
    output = energyPerTick(s, op, cfg, factor)
  }
  const fePerHeat = Math.max(0.5, op.fuel.power / Math.max(1, op.fuel.heat))
  const over = Math.max(0, rates.netHeat)
  let waste = 0
  for (let i = 0; i < cells.length; i++) {
    const id = cells[i]
    if (!id) continue
    if (!s.valid[i] && id !== FUEL_CELL) waste += 1
  }
  const stable = rates.netHeat <= 0
  const score = output - over * fePerHeat * 40 - waste * fePerHeat * 6 - (stable ? 0 : fePerHeat * 200)
  return { score, stable, output }
}

export const optimize = (opts: OptimizeOptions): OptimizeResult => {
  const cfg = opts.cfg ?? GAME.config
  const base = opts.design
  const n = base.cells.length
  const rand = mulberry32(opts.seed ?? 0x5eed)
  const op: Operating = {
    fuel: fuelById(base.fuel),
    mode: base.mode,
    moderation: base.moderation,
    boiling: PROFILES[base.profile].boiling.find((r) => r.id === base.boiling),
    coolantSupplied: opts.coolantSupplied ?? true,
  }
  const allowed = opts.allowed.filter((id) => id === FUEL_CELL || blockById(id))
  const moderators = allowed.filter((id) => blockById(id)?.kind === 'moderator')
  const sinks = allowed.filter((id) => blockById(id)?.kind === 'heat_sink')
  const irradiators = allowed.filter((id) => blockById(id)?.kind === 'irradiator')
  const canFuel = allowed.includes(FUEL_CELL)
  const locked = base.cells.map((c) => (opts.fillEmptyOnly ? c !== null : false))
  const free: number[] = []
  for (let i = 0; i < n; i++) if (!locked[i]) free.push(i)

  const pick = (): string | null => {
    const r = rand()
    if (r < 0.08) return null
    if (r < 0.26 && canFuel) return FUEL_CELL
    if (r < 0.42 && moderators.length) return moderators[Math.floor(rand() * moderators.length)]
    if (r < 0.44 && irradiators.length) return irradiators[Math.floor(rand() * irradiators.length)]
    if (sinks.length) return sinks[Math.floor(rand() * sinks.length)]
    return null
  }

  const cells = base.cells.slice()
  if (!cells.some((c) => c === FUEL_CELL) && canFuel && free.length) {
    for (const i of free) cells[i] = pick()
    if (!cells.some((c) => c === FUEL_CELL)) cells[free[Math.floor(free.length / 2)]] = FUEL_CELL
  }

  let cur = scoreCells(cells, base, op, cfg)
  let best = { cells: cells.slice(), ...cur }
  let bestStable = cur.stable ? { cells: cells.slice(), ...cur } : null

  const iterations = opts.iterations ?? Math.min(200000, Math.max(20000, free.length * 600))
  const scale = Math.max(50, (op.fuel?.power ?? 100) * 2)
  const warmStart = base.cells.some(Boolean) && !opts.fillEmptyOnly
  const t0 = warmStart ? scale * 0.15 : scale
  const t1 = scale * 0.0005
  const every = opts.progressEvery ?? Math.max(1, Math.floor(iterations / 50))

  if (free.length === 0) {
    return { design: { ...base, cells }, score: cur.score, stable: cur.stable, output: cur.output }
  }

  for (let it = 0; it < iterations; it++) {
    const temp = t0 * Math.pow(t1 / t0, it / iterations)
    const swap = rand() < 0.2 && free.length > 1
    const a = free[Math.floor(rand() * free.length)]
    let b = -1
    const prevA = cells[a]
    let prevB: string | null = null
    if (swap) {
      b = free[Math.floor(rand() * free.length)]
      if (b === a || cells[a] === cells[b]) continue
      prevB = cells[b]
      cells[a] = prevB
      cells[b] = prevA
    } else {
      const next = pick()
      if (next === prevA) continue
      cells[a] = next
    }
    const cand = scoreCells(cells, base, op, cfg)
    const delta = cand.score - cur.score
    if (delta >= 0 || rand() < Math.exp(delta / temp)) {
      cur = cand
      if (cand.score > best.score) best = { cells: cells.slice(), ...cand }
      if (cand.stable && (!bestStable || cand.output > bestStable.output || (cand.output === bestStable.output && cand.score > bestStable.score)))
        bestStable = { cells: cells.slice(), ...cand }
    } else {
      cells[a] = prevA
      if (swap) cells[b] = prevB
    }
    if (opts.onProgress && it % every === 0) {
      const show = bestStable ?? best
      opts.onProgress(it / iterations, { ...base, cells: show.cells.slice() }, show.score)
    }
  }

  const chosen = bestStable ?? best
  const cleaned = prune(chosen.cells, base, cfg, locked)
  const final = scoreCells(cleaned, base, op, cfg)
  return { design: { ...base, cells: cleaned }, score: final.score, stable: final.stable, output: final.output }
}

export const prune = (cells: (string | null)[], d: Design, cfg: ReactorConfig, locked?: boolean[]): (string | null)[] => {
  const out = cells.slice()
  for (let pass = 0; pass < 4; pass++) {
    const s = analyzeStructure(out, layoutFor(d.x, d.y, d.z), cfg)
    let changed = false
    for (let i = 0; i < out.length; i++) {
      if (locked?.[i]) continue
      const id = out[i]
      if (!id || id === FUEL_CELL || blockById(id)?.kind === 'irradiator') continue
      if (!s.valid[i]) {
        out[i] = null
        changed = true
      }
    }
    if (!changed) break
  }
  return out
}

export const defaultAllowed = (profileId: Design['profile'], includeActive: boolean): string[] => {
  const p = PROFILES[profileId]
  const ids = [FUEL_CELL, p.moderators[0]].filter(Boolean) as string[]
  for (const b of GAME.blocks) {
    if (b.kind === 'heat_sink' && (includeActive || !b.active)) ids.push(b.id)
  }
  return ids
}
