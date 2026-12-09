import {
  GAME,
  FUEL_CELL,
  IRRADIATION_HEAT_PER_LINE,
  MODERATORS,
  PROFILES,
  blockById,
  fuelById,
  type BoilingRecipe,
  type FuelDef,
  type ReactorConfig,
} from './gameData'
import { conditionsFor, describeCondition, type Condition } from './rules'
import type { Design, ReactorMode } from './design'

export const DIRS: readonly [number, number, number][] = [
  [0, -1, 0],
  [0, 1, 0],
  [0, 0, -1],
  [0, 0, 1],
  [-1, 0, 0],
  [1, 0, 0],
]
const DOWN = 0
const UP = 1
const HORIZONTAL = [2, 5, 3, 4]
const SHELL = -1

export interface Layout {
  x: number
  y: number
  z: number
  neighbors: Int32Array
}

const layoutCache = new Map<string, Layout>()

export const layoutFor = (x: number, y: number, z: number): Layout => {
  const key = `${x}x${y}x${z}`
  let l = layoutCache.get(key)
  if (l) return l
  const n = x * y * z
  const neighbors = new Int32Array(n * 6)
  for (let yy = 0; yy < y; yy++)
    for (let zz = 0; zz < z; zz++)
      for (let xx = 0; xx < x; xx++) {
        const i = (yy * z + zz) * x + xx
        for (let d = 0; d < 6; d++) {
          const nx = xx + DIRS[d][0]
          const ny = yy + DIRS[d][1]
          const nz = zz + DIRS[d][2]
          neighbors[i * 6 + d] = nx < 0 || ny < 0 || nz < 0 || nx >= x || ny >= y || nz >= z ? SHELL : (ny * z + nz) * x + nx
        }
      }
  l = { x, y, z, neighbors }
  layoutCache.set(key, l)
  return l
}

export interface CellReport {
  valid: boolean
  problems: string[]
  notes: string[]
  cooling: number
}

export interface Structure {
  fuelCells: number
  moderators: number
  activeModerators: number
  linkingModerators: number
  heatSinks: number
  validHeatSinks: number
  irradiators: number
  irradiationLines: number
  effectiveIrradiation: number
  cellsHeatMult: number
  cellsEnergyMult: number
  moderatorsHeatMult: number
  moderatorsEnergyMult: number
  passiveCooling: number
  activeCounts: Record<string, number>
  unknownBlocks: number
  valid: Uint8Array
  linkedCells: Int8Array
  adjacentModerators: Int8Array
  irradiatorLines: Int8Array
  activeModerator: Uint8Array
  linkingModerator: Uint8Array
}

const kindOf = (id: string | null) => {
  if (!id) return 0
  if (id === FUEL_CELL) return 1
  if (MODERATORS.has(id)) return 2
  const b = blockById(id)
  if (!b) return 9
  if (b.kind === 'irradiator') return 3
  if (b.kind === 'heat_sink') return 4
  if (b.kind === 'moderator') return 2
  return 9
}

const scheduleIndex = new Map(GAME.heatSinkSchedule.map((name, i) => [name, i]))

export const analyzeStructure = (cells: (string | null)[], layout: Layout, cfg: ReactorConfig): Structure => {
  const n = cells.length
  const nb = layout.neighbors
  const kinds = new Uint8Array(n)
  for (let i = 0; i < n; i++) kinds[i] = kindOf(cells[i])

  const valid = new Uint8Array(n)
  const linkedCells = new Int8Array(n)
  const adjacentModerators = new Int8Array(n)
  const irradiatorLines = new Int8Array(n)
  const activeModerator = new Uint8Array(n)
  const linkingModerator = new Uint8Array(n)

  let fuelCells = 0
  let moderators = 0
  let irradiators = 0
  let heatSinks = 0
  let unknownBlocks = 0
  let cellsHeatMult = 0
  let cellsEnergyMult = 0
  let moderatorsHeatMult = 0
  let moderatorsEnergyMult = 0
  const modHeat = cfg.moderatorHeatMultiplier / 100
  const modFe = cfg.moderatorFeMultiplier / 100

  for (let i = 0; i < n; i++) {
    const k = kinds[i]
    if (k === 2) moderators++
    else if (k === 3) irradiators++
    else if (k === 4) heatSinks++
    else if (k === 9) unknownBlocks++
    if (k !== 1) continue
    fuelCells++
    valid[i] = 1
    let extra = 0
    for (let d = 0; d < 6; d++) {
      let pos = i
      let mods = 0
      for (let step = 1; step <= 5; step++) {
        pos = nb[pos * 6 + d]
        if (pos === SHELL) break
        const pk = kinds[pos]
        if (pk === 1) {
          extra++
          if (mods > 0) {
            let back = nb[i * 6 + d]
            for (let m = 0; m < mods; m++) {
              linkingModerator[back] = 1
              back = nb[back * 6 + d]
            }
          }
          break
        }
        if (pk !== 2) break
        if (++mods > 4) break
      }
    }
    linkedCells[i] = extra
    cellsHeatMult += ((extra + 1) * (extra + 2)) / 2
    cellsEnergyMult += extra + 1
    let mods = 0
    for (let d = 0; d < 6; d++) {
      const p = nb[i * 6 + d]
      if (p !== SHELL && kinds[p] === 2) {
        activeModerator[p] = 1
        mods++
      }
    }
    adjacentModerators[i] = mods
    moderatorsHeatMult += mods * (extra + 1) * modHeat
    moderatorsEnergyMult += mods * (extra + 1) * modFe
  }

  let activeModerators = 0
  let linkingModerators = 0
  for (let i = 0; i < n; i++) {
    if (kinds[i] !== 2) continue
    if (activeModerator[i]) activeModerators++
    if (linkingModerator[i]) linkingModerators++
    valid[i] = activeModerator[i] || linkingModerator[i] ? 1 : 0
  }

  const qualifies = (cond: Condition, pos: number): boolean => {
    if (pos === SHELL) return cond.matchesShell
    const id = cells[pos]
    if (!id || !cond.blocks.has(id)) return false
    const k = kinds[pos]
    if (k === 4 && !valid[pos]) return false
    if (k === 2 && !activeModerator[pos]) return false
    return true
  }

  const evalCond = (cond: Condition, i: number): boolean => {
    const base = i * 6
    switch (cond.func) {
      case '<': {
        let c = 0
        for (let d = 0; d < 6; d++) if (qualifies(cond, nb[base + d]) && ++c >= cond.count) return false
        return c < cond.count
      }
      case '=': {
        let c = 0
        for (let d = 0; d < 6; d++) if (qualifies(cond, nb[base + d]) && ++c > cond.count) return false
        return c === cond.count
      }
      case '-': {
        for (let d = 0; d < 6; d++) if (qualifies(cond, nb[base + d]) && qualifies(cond, nb[base + (d ^ 1)])) return true
        return false
      }
      case '^': {
        let vertical = qualifies(cond, nb[base + UP]) ? 1 : 0
        if (qualifies(cond, nb[base + DOWN])) vertical = 1
        const m = [0, 0, 0, 0]
        for (let h = 0; h < 4; h++) {
          if (qualifies(cond, nb[base + HORIZONTAL[h]])) {
            if (1 + vertical >= cond.count) return true
            m[h] = 1
          }
        }
        for (let h = 0; h < 4; h++) if (m[h] + m[(h + 1) % 4] + vertical >= cond.count) return true
        return false
      }
      default: {
        let c = 0
        for (let d = 0; d < 6; d++) if (qualifies(cond, nb[base + d]) && ++c >= cond.count) return true
        return c >= cond.count
      }
    }
  }

  const byType = new Map<string, number[]>()
  for (let i = 0; i < n; i++) {
    if (kinds[i] !== 4) continue
    const sink = blockById(cells[i])!.sink!
    let arr = byType.get(sink)
    if (!arr) byType.set(sink, (arr = []))
    arr.push(i)
  }
  const order = [...byType.keys()].sort((a, b) => (scheduleIndex.get(a) ?? 1e9) - (scheduleIndex.get(b) ?? 1e9))
  for (const sink of order) {
    if (!scheduleIndex.has(sink)) continue
    const positions = byType.get(sink)!
    const conds = conditionsFor(`nuclearcraft:${sink}_heat_sink`)
    for (const i of positions) {
      if (valid[i]) continue
      let ok = true
      for (const c of conds) {
        if (!evalCond(c, i)) {
          ok = false
          break
        }
      }
      if (ok) valid[i] = 1
    }
  }

  let irradiationLines = 0
  let effectiveIrradiation = 0
  for (let i = 0; i < n; i++) {
    if (kinds[i] !== 3) continue
    const per = blockById(cells[i])?.irradiationPerLine ?? 1
    let lines = 0
    for (let d = 0; d < 6; d++) {
      const first = nb[i * 6 + d]
      if (first === SHELL || kinds[first] !== 2 || !activeModerator[first]) continue
      const second = nb[first * 6 + d]
      if (second !== SHELL && kinds[second] === 1) lines++
    }
    irradiatorLines[i] = lines
    irradiationLines += lines
    effectiveIrradiation += lines * per
    valid[i] = lines > 0 ? 1 : 0
  }

  let passiveCooling = 0
  let validHeatSinks = 0
  const activeCounts: Record<string, number> = {}
  for (let i = 0; i < n; i++) {
    if (kinds[i] !== 4 || !valid[i]) continue
    validHeatSinks++
    const b = blockById(cells[i])!
    if (b.active) {
      const coolant = b.sink!.replace(/^active_/, '')
      activeCounts[coolant] = (activeCounts[coolant] ?? 0) + 1
    } else {
      passiveCooling += b.cooling ?? 0
    }
  }

  return {
    fuelCells,
    moderators,
    activeModerators,
    linkingModerators,
    heatSinks,
    validHeatSinks,
    irradiators,
    irradiationLines,
    effectiveIrradiation,
    cellsHeatMult,
    cellsEnergyMult,
    moderatorsHeatMult,
    moderatorsEnergyMult,
    passiveCooling,
    activeCounts,
    unknownBlocks,
    valid,
    linkedCells,
    adjacentModerators,
    irradiatorLines,
    activeModerator,
    linkingModerator,
  }
}

export const javaRound = (v: number): number => Math.floor(v + 0.5)

export const heatCapacity = (outer: [number, number, number], cfg: ReactorConfig): number => {
  const volume = Math.max(1, outer[0] * outer[1] * outer[2])
  const mult = Math.max(1, javaRound(Math.log(volume) * 10) / 10 - 1)
  return cfg.heatCapacity * mult
}

export const heatMultiplier = (h: number, cooling: number, cfg: ReactorConfig): number => {
  if (h <= 0) return 1
  const c = Math.max(1, cooling)
  const v = Math.log10(h / c) / (1 + Math.exp((h / c) * cfg.heatMultiplier)) + 1
  return javaRound(v * 100) / 100
}

export const collectedHeatMultiplier = (heat: number, maxHeat: number, cfg: ReactorConfig): number =>
  maxHeat <= 0 ? 1 : Math.min(cfg.heatMultiplierCap, Math.pow((heat + maxHeat / 8) / maxHeat, 5) + 0.9999694824)

export const activeCoolingOf = (counts: Record<string, number>): number => {
  let c = 0
  for (const ac of GAME.activeCoolants) c += (counts[ac.coolant] ?? 0) * ac.sinkHeat
  return c
}

export interface Operating {
  fuel: FuelDef | undefined
  mode: ReactorMode
  moderation: number
  boiling: BoilingRecipe | undefined
  coolantSupplied: boolean
}

export interface Rates {
  heatPerTick: number
  cooling: number
  netHeat: number
  heatMult: number
  capacity: number
}

export const ratesFor = (s: Structure, op: Operating, cfg: ReactorConfig, outer: [number, number, number], coolantSupplied = op.coolantSupplied): Rates => {
  const mod = op.moderation / 100
  const fuelHeat = op.fuel?.heat ?? 0
  const processing = !!op.fuel && s.fuelCells > 0
  const heatPerTick = processing
    ? (fuelHeat * (s.cellsHeatMult + s.moderatorsHeatMult) * cfg.fuelHeatMultiplier + s.irradiationLines * IRRADIATION_HEAT_PER_LINE) * mod
    : 0
  const cooling = s.passiveCooling + (coolantSupplied ? activeCoolingOf(s.activeCounts) : 0)
  return {
    heatPerTick,
    cooling,
    netHeat: heatPerTick - cooling,
    heatMult: heatMultiplier(heatPerTick, cooling, cfg),
    capacity: heatCapacity(outer, cfg),
  }
}

export const energyPerTick = (s: Structure, op: Operating, cfg: ReactorConfig, factor: number, reactivity = 100): number => {
  if (!op.fuel || s.fuelCells === 0 || op.mode !== 'energy') return 0
  const mod = op.moderation / 100
  const gen = Math.trunc(
    (((((op.fuel.power * (s.cellsEnergyMult + s.moderatorsEnergyMult) * factor * cfg.feGenerationMultiplier) / 10) * cfg.generationMultiplier * reactivity) / 100) * mod),
  )
  return Math.max(0, gen)
}

export const steamPerTick = (rates: Rates, op: Operating, cfg: ReactorConfig, s: Structure): { steam: number; coolantIn: number } => {
  if (!op.fuel || s.fuelCells === 0 || op.mode !== 'steam' || !op.boiling || op.boiling.heatRequired <= 0) return { steam: 0, coolantIn: 0 }
  const heatEff = rates.cooling * (cfg.boilingMult / 100) * rates.heatMult * (op.moderation / 100)
  const ops = Math.trunc(heatEff / op.boiling.heatRequired)
  if (ops <= 0) return { steam: 0, coolantIn: 0 }
  return { steam: ops * op.boiling.outputAmount, coolantIn: ops * op.boiling.inputAmount }
}

export const irradiativeFlux = (s: Structure, fuel: FuelDef | undefined): number => {
  if (!fuel || s.effectiveIrradiation === 0) return 0
  const hm = Math.pow(fuel.heat, 1.8) / 1000
  const tm = Math.pow(20000 / fuel.processTime, 1.8)
  return Math.trunc(s.effectiveIrradiation * (hm + tm))
}

export interface Warning {
  level: 'error' | 'warn' | 'info'
  text: string
}

export interface Analysis {
  cfg: ReactorConfig
  structure: Structure
  op: Operating
  rates: Rates
  ratesNoCoolant: Rates
  outer: [number, number, number]
  factor: number
  energy: number
  steam: number
  boilingInput: number
  activeCooling: number
  coolantDemand: { coolant: string; fluidId: string; fluidName: string; sinks: number; mbPerTick: number; cooling: number }[]
  fuelTicksPerItem: number
  fuelItemsPerHour: number
  feFromTurbine: number
  flux: number
  warnings: Warning[]
}

export const operatingOf = (d: Design, coolantSupplied = true): Operating => ({
  fuel: fuelById(d.fuel),
  mode: d.mode,
  moderation: Math.min(100, Math.max(0, d.moderation)),
  boiling: PROFILES[d.profile].boiling.find((r) => r.id === d.boiling),
  coolantSupplied,
})

export const analyze = (d: Design, cfg: ReactorConfig = GAME.config, coolantSupplied = true): Analysis => {
  const layout = layoutFor(d.x, d.y, d.z)
  const structure = analyzeStructure(d.cells, layout, cfg)
  const op = operatingOf(d, coolantSupplied)
  const outer: [number, number, number] = [d.x + 2, d.y + 2, d.z + 2]
  const rates = ratesFor(structure, op, cfg, outer)
  const ratesNoCoolant = ratesFor(structure, op, cfg, outer, false)
  const factor = rates.heatMult + collectedHeatMultiplier(0, rates.capacity, cfg) - 1
  const energy = energyPerTick(structure, op, cfg, factor)
  const { steam, coolantIn } = steamPerTick(rates, op, cfg, structure)
  const profile = PROFILES[d.profile]
  const activeCooling = coolantSupplied ? activeCoolingOf(structure.activeCounts) : 0

  const coolantDemand = GAME.activeCoolants
    .filter((ac) => (structure.activeCounts[ac.coolant] ?? 0) > 0)
    .map((ac) => {
      const sinks = structure.activeCounts[ac.coolant]
      return {
        coolant: ac.coolant,
        fluidId: profile.fluidId(ac.coolant),
        fluidName: profile.fluidName(ac.coolant),
        sinks,
        mbPerTick: sinks * cfg.activeCoolantPerTick,
        cooling: sinks * ac.sinkHeat,
      }
    })

  const processTime = (op.fuel?.processTime ?? 0) * cfg.depletionMultiplier
  const burn = structure.fuelCells * factor
  const fuelTicksPerItem = op.fuel && burn > 0 ? processTime / burn : Infinity
  const fuelItemsPerHour = Number.isFinite(fuelTicksPerItem) ? 72000 / fuelTicksPerItem : 0
  const feFromTurbine = GAME.steamTurbine && op.boiling && op.boiling.output.endsWith(':steam') ? steam * GAME.steamTurbine.fePerMb : 0

  const warnings: Warning[] = []
  const s = structure
  if (!op.fuel) warnings.push({ level: 'error', text: 'No fuel selected.' })
  if (s.fuelCells === 0) warnings.push({ level: 'error', text: 'There are no fuel cells, so the reactor will not run.' })
  if (s.unknownBlocks > 0) warnings.push({ level: 'error', text: `${s.unknownBlocks} block(s) are not reactor components, so the reactor will not form.` })
  const invalidSinks = s.heatSinks - s.validHeatSinks
  if (invalidSinks > 0) warnings.push({ level: 'warn', text: `${invalidSinks} heat sink(s) break their placement rule and give no cooling.` })
  const idleMods = s.moderators - countWhere(s, (i) => s.activeModerator[i] === 1 || s.linkingModerator[i] === 1)
  if (idleMods > 0) warnings.push({ level: 'warn', text: `${idleMods} moderator(s) touch no fuel cell and link none, so they do nothing.` })
  const deadIrr = countWhere(s, (i) => isIrradiatorCell(d.cells[i]) && s.irradiatorLines[i] === 0)
  if (deadIrr > 0) warnings.push({ level: 'warn', text: `${deadIrr} irradiation chamber(s) have no moderator line to a fuel cell and will not irradiate.` })
  if (op.fuel && s.fuelCells > 0 && rates.netHeat > 0)
    warnings.push({ level: 'error', text: `Heat builds by ${fmt(rates.netHeat)} H/t at full power. The reactor will melt down.` })
  if (coolantDemand.length && op.fuel && s.fuelCells > 0 && ratesNoCoolant.netHeat > 0 && rates.netHeat <= 0)
    warnings.push({ level: 'warn', text: 'Stable only while every active heat sink is kept supplied with coolant.' })
  if (op.fuel && s.fuelCells > 0 && factor <= 0)
    warnings.push({ level: 'warn', text: 'The reactor is so over-cooled that its heat multiplier is at or below zero: it makes no power and burns no fuel.' })
  if (op.mode === 'steam') {
    if (!cfg.supportsBoiling) warnings.push({ level: 'error', text: 'Boiling mode is disabled in the NuclearCraft config.' })
    const issue = op.boiling ? profile.boilingIssues[op.boiling.id] : undefined
    if (issue) warnings.push({ level: 'error', text: issue })
    if (!op.boiling) warnings.push({ level: 'error', text: 'No boiling recipe selected.' })
  }
  if (op.moderation < 100) warnings.push({ level: 'info', text: `Moderation is set to ${op.moderation}% (computer control). Heat and output scale with it.` })

  return {
    cfg,
    structure,
    op,
    rates,
    ratesNoCoolant,
    outer,
    factor,
    energy,
    steam,
    boilingInput: coolantIn,
    activeCooling,
    coolantDemand,
    fuelTicksPerItem,
    fuelItemsPerHour,
    feFromTurbine,
    flux: irradiativeFlux(structure, op.fuel),
    warnings,
  }
}

const countWhere = (s: Structure, pred: (i: number) => boolean): number => {
  let c = 0
  for (let i = 0; i < s.valid.length; i++) if (pred(i)) c++
  return c
}

const isIrradiatorCell = (id: string | null) => blockById(id)?.kind === 'irradiator'

export const fmt = (v: number, digits = 0): string => {
  if (!Number.isFinite(v)) return '∞'
  const scale = Math.pow(10, digits)
  if (Math.abs(v) * scale < 0.5) v = 0
  return v.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
}

export const cellReport = (d: Design, a: Analysis, i: number): CellReport => {
  const id = d.cells[i]
  const s = a.structure
  const r: CellReport = { valid: true, problems: [], notes: [], cooling: 0 }
  if (!id) return r
  const b = blockById(id)
  if (!b && !MODERATORS.has(id)) {
    r.valid = false
    r.problems.push('Not a fission reactor component.')
    return r
  }
  if (id === FUEL_CELL) {
    const extra = s.linkedCells[i]
    const mods = s.adjacentModerators[i]
    r.notes.push(`Linked to ${extra} other fuel cell${extra === 1 ? '' : 's'}`)
    r.notes.push(`${mods} adjacent moderator${mods === 1 ? '' : 's'}`)
    const heatMult = ((extra + 1) * (extra + 2)) / 2 + mods * (extra + 1) * (a.cfg.moderatorHeatMultiplier / 100)
    const feMult = extra + 1 + mods * (extra + 1) * (a.cfg.moderatorFeMultiplier / 100)
    r.notes.push(`Heat x${fmt(heatMult, 2)}, power x${fmt(feMult, 2)}`)
    if (a.op.fuel) r.notes.push(`Makes ${fmt(heatMult * a.op.fuel.heat * a.cfg.fuelHeatMultiplier * (a.op.moderation / 100), 1)} H/t`)
    return r
  }
  if (b?.kind === 'moderator' || MODERATORS.has(id)) {
    if (s.activeModerator[i]) r.notes.push('Active: touches a fuel cell')
    if (s.linkingModerator[i]) r.notes.push('Part of a line linking two fuel cells')
    if (!s.activeModerator[i] && !s.linkingModerator[i]) {
      r.valid = false
      r.problems.push('Touches no fuel cell and links none. Heat sink rules only count moderators that touch a fuel cell.')
    } else if (!s.activeModerator[i]) {
      r.notes.push('Does not touch a fuel cell, so heat sink rules and irradiation lines ignore it')
    }
    return r
  }
  if (b?.kind === 'irradiator') {
    const lines = s.irradiatorLines[i]
    r.valid = lines > 0
    if (lines > 0) r.notes.push(`${lines} irradiation line${lines === 1 ? '' : 's'} (+${lines * IRRADIATION_HEAT_PER_LINE} H/t)`)
    else r.problems.push('Needs a moderator touching it with a fuel cell directly behind that moderator.')
    if ((b.irradiationPerLine ?? 1) > 1) r.notes.push(`Counts ${b.irradiationPerLine}x per line`)
    return r
  }
  if (b?.kind === 'heat_sink') {
    r.valid = s.valid[i] === 1
    if (r.valid) {
      r.cooling = b.active ? (GAME.activeCoolants.find((c) => `active_${c.coolant}` === b.sink)?.sinkHeat ?? 0) : (b.cooling ?? 0)
      r.notes.push(`Cooling ${fmt(r.cooling)} H/t${b.active ? ' while supplied' : ''}`)
    } else {
      const conds = conditionsFor(id)
      const failing = conds.filter((c) => !conditionHolds(d, a, c, i))
      r.problems.push(...(failing.length ? failing : conds).map((c) => `Not ${describeCondition(c)}`))
      if (failing.length === 0) r.problems.push('Depends on a heat sink that is validated later in the reactor check order.')
    }
  }
  return r
}

const conditionHolds = (d: Design, a: Analysis, cond: Condition, i: number): boolean => {
  const layout = layoutFor(d.x, d.y, d.z)
  const nb = layout.neighbors
  const s = a.structure
  const q = (pos: number): boolean => {
    if (pos === SHELL) return cond.matchesShell
    const id = d.cells[pos]
    if (!id || !cond.blocks.has(id)) return false
    const b = blockById(id)
    if (b?.kind === 'heat_sink' && !s.valid[pos]) return false
    if (MODERATORS.has(id) && !s.activeModerator[pos]) return false
    return true
  }
  const base = i * 6
  let c = 0
  switch (cond.func) {
    case '<':
      for (let k = 0; k < 6; k++) if (q(nb[base + k])) c++
      return c < cond.count
    case '=':
      for (let k = 0; k < 6; k++) if (q(nb[base + k])) c++
      return c === cond.count
    case '-':
      for (let k = 0; k < 6; k++) if (q(nb[base + k]) && q(nb[base + (k ^ 1)])) return true
      return false
    case '^': {
      const vertical = q(nb[base + UP]) || q(nb[base + DOWN]) ? 1 : 0
      const m = HORIZONTAL.map((h) => (q(nb[base + h]) ? 1 : 0))
      if (m.some((v) => v && 1 + vertical >= cond.count)) return true
      for (let h = 0; h < 4; h++) if (m[h] + m[(h + 1) % 4] + vertical >= cond.count) return true
      return false
    }
    default:
      for (let k = 0; k < 6; k++) if (q(nb[base + k])) c++
      return c >= cond.count
  }
}
