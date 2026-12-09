import { describe, expect, it } from 'vitest'
import { analyze, cellReport, heatCapacity, heatMultiplier } from './reactor'
import { cellIndex, emptyDesign, type Design } from './design'
import { simulateTimeline } from './timeline'
import { FUEL_CELL, GAME } from './gameData'
import { compileRule, describeRules } from './rules'

const GRAPHITE = 'modern_industrialization:graphite_block'
const sink = (name: string) => `nuclearcraft:${name}_heat_sink`
const LEU235 = 'nuclearcraft:fuel_uranium_leu_235'

const build = (x: number, y: number, z: number, place: [number, number, number, string][], fuel = LEU235): Design => {
  const d = emptyDesign(x, y, z)
  d.fuel = fuel
  for (const [px, py, pz, id] of place) d.cells[cellIndex(d, px, py, pz)] = id
  return d
}

describe('game data', () => {
  it('loads the pack moderators and every heat sink', () => {
    expect(GAME.moderatorTag).toContain(GRAPHITE)
    expect(GAME.blocks.filter((b) => b.kind === 'heat_sink').length).toBeGreaterThanOrEqual(40)
    expect(GAME.fuels.find((f) => f.id === LEU235)).toMatchObject({ heat: 50, power: 240, processTime: 4800 })
  })

  it('parses rule syntax like HeatSinkDef', () => {
    const tin = compileRule('lapis_heat_sink-2')
    expect(tin.func).toBe('-')
    expect(tin.blocks.has(sink('lapis'))).toBe(true)
    const glow = compileRule('#nuclearcraft:moderators>2')
    expect(glow.func).toBe('>')
    expect(glow.count).toBe(2)
    expect(glow.blocks.has(GRAPHITE)).toBe(true)
    const water = compileRule('water_heat_sink')
    expect(water.blocks.has(sink('active_water'))).toBe(true)
    const casing = compileRule('#nuclearcraft:fission_reactor_casing^3')
    expect(casing.func).toBe('^')
    expect(casing.count).toBe(3)
    expect(casing.matchesShell).toBe(true)
  })

  it('describes placement rules in the mod wording', () => {
    expect(describeRules(sink('gold'))).toBe('Must be placed next to at least 1 Water Heat Sink and next to at least 1 Redstone Heat Sink')
  })
})

describe('reactor maths', () => {
  it('single LEU-235 cell in a 3x3x3 shell', () => {
    const d = build(1, 1, 1, [[0, 0, 0, FUEL_CELL]])
    const a = analyze(d)
    expect(a.structure.fuelCells).toBe(1)
    expect(a.rates.heatPerTick).toBe(50)
    expect(a.rates.cooling).toBe(0)
    expect(a.rates.heatMult).toBe(1)
    expect(a.energy).toBe(239)
    expect(a.rates.capacity).toBeCloseTo(2.3e6, 3)
    expect(a.fuelTicksPerItem).toBeCloseTo(4800, 6)
  })

  it('two cells linked through a moderator', () => {
    const d = build(1, 1, 3, [
      [0, 0, 0, FUEL_CELL],
      [0, 0, 1, GRAPHITE],
      [0, 0, 2, FUEL_CELL],
    ])
    const a = analyze(d)
    expect(a.structure.cellsHeatMult).toBe(6)
    expect(a.structure.cellsEnergyMult).toBe(4)
    expect(a.structure.moderatorsHeatMult).toBeCloseTo(2 * 2 * 0.3333333333, 6)
    expect(a.structure.moderatorsEnergyMult).toBeCloseTo(2 * 2 * 0.16666666667, 6)
    expect(a.rates.heatPerTick).toBeCloseTo(50 * (6 + 4 * 0.3333333333), 4)
    expect(a.energy).toBe(1119)
  })

  it('links through at most four moderators', () => {
    const line = (mods: number) => {
      const place: [number, number, number, string][] = [[0, 0, 0, FUEL_CELL]]
      for (let i = 1; i <= mods; i++) place.push([0, 0, i, GRAPHITE])
      place.push([0, 0, mods + 1, FUEL_CELL])
      return analyze(build(1, 1, mods + 2, place)).structure.linkedCells[0]
    }
    expect(line(4)).toBe(1)
    expect(line(5)).toBe(0)
  })

  it('matches the heat capacity size scaling', () => {
    expect(heatCapacity([7, 7, 7], GAME.config)).toBeCloseTo(1e6 * (Math.floor(Math.log(343) * 10 + 0.5) / 10 - 1), 3)
    expect(heatCapacity([3, 3, 3], GAME.config)).toBeCloseTo(2.3e6, 3)
  })

  it('heat multiplier follows the controller curve', () => {
    expect(heatMultiplier(100, 100, GAME.config)).toBe(1)
    expect(heatMultiplier(50, 100, GAME.config)).toBe(0.89)
    expect(heatMultiplier(0, 100, GAME.config)).toBe(1)
  })
})

describe('heat sink placement', () => {
  it('water validates next to a fuel cell, quartz needs an active moderator', () => {
    const d = build(3, 1, 1, [
      [0, 0, 0, sink('water')],
      [1, 0, 0, FUEL_CELL],
      [2, 0, 0, sink('quartz')],
    ])
    const a = analyze(d)
    expect(a.structure.valid[cellIndex(d, 0, 0, 0)]).toBe(1)
    expect(a.structure.valid[cellIndex(d, 2, 0, 0)]).toBe(0)
    expect(cellReport(d, a, cellIndex(d, 2, 0, 0)).problems[0]).toContain('Moderator')
  })

  it('quartz ignores a moderator that touches no fuel cell', () => {
    const d = build(4, 1, 1, [
      [0, 0, 0, FUEL_CELL],
      [1, 0, 0, sink('water')],
      [2, 0, 0, GRAPHITE],
      [3, 0, 0, sink('quartz')],
    ])
    expect(analyze(d).structure.valid[cellIndex(d, 3, 0, 0)]).toBe(0)
  })

  it('enderium sits in a corner of three casing faces', () => {
    const d = build(3, 3, 3, [
      [1, 1, 1, FUEL_CELL],
      [0, 0, 0, sink('enderium')],
      [1, 0, 0, sink('enderium')],
    ])
    const a = analyze(d)
    expect(a.structure.valid[cellIndex(d, 0, 0, 0)]).toBe(1)
    expect(a.structure.valid[cellIndex(d, 1, 0, 0)]).toBe(0)
  })

  it('tin sits between two lapis', () => {
    const d = build(3, 1, 2, [
      [0, 0, 0, sink('lapis')],
      [1, 0, 0, sink('tin')],
      [2, 0, 0, sink('lapis')],
      [0, 0, 1, FUEL_CELL],
      [1, 0, 1, FUEL_CELL],
      [2, 0, 1, FUEL_CELL],
    ])
    const a = analyze(d)
    expect(a.structure.valid[cellIndex(d, 0, 0, 0)]).toBe(1)
    expect(a.structure.valid[cellIndex(d, 2, 0, 0)]).toBe(1)
    expect(a.structure.valid[cellIndex(d, 1, 0, 0)]).toBe(1)
  })

  it('gold accepts an active water sink as its water neighbor', () => {
    const d = build(3, 1, 2, [
      [0, 0, 0, sink('active_water')],
      [1, 0, 0, sink('gold')],
      [2, 0, 0, sink('redstone')],
      [0, 0, 1, FUEL_CELL],
      [2, 0, 1, FUEL_CELL],
    ])
    const a = analyze(d)
    expect(a.structure.valid[cellIndex(d, 1, 0, 0)]).toBe(1)
    expect(a.structure.activeCounts.water).toBe(1)
    expect(a.coolantDemand[0]).toMatchObject({ coolant: 'water', mbPerTick: 10 })
  })

  it('an invalid heat sink makes its dependants invalid', () => {
    const d = build(3, 1, 1, [
      [0, 0, 0, sink('water')],
      [1, 0, 0, sink('gold')],
      [2, 0, 0, sink('redstone')],
    ])
    const a = analyze(d)
    expect(a.structure.validHeatSinks).toBe(0)
  })
})

describe('irradiation', () => {
  it('counts a line through an active moderator', () => {
    const d = build(3, 1, 1, [
      [0, 0, 0, FUEL_CELL],
      [1, 0, 0, GRAPHITE],
      [2, 0, 0, 'nuclearcraft:fission_reactor_pile-driver_irradiation_chamber'],
    ])
    const a = analyze(d)
    expect(a.structure.irradiationLines).toBe(1)
    expect(a.structure.effectiveIrradiation).toBe(5)
    expect(a.rates.heatPerTick).toBeCloseTo(50 * (1 + 0.3333333333) + 15, 4)
  })
})

describe('timeline', () => {
  it('melts an uncooled cell at capacity / net heat', () => {
    const a = analyze(build(1, 1, 1, [[0, 0, 0, FUEL_CELL]]))
    const t = simulateTimeline(a)
    expect(t.stable).toBe(false)
    expect(t.meltdownTick).not.toBeNull()
    const expected = 2.3e6 / 50
    expect(t.meltdownTick!).toBeGreaterThan(expected)
    expect(t.meltdownTick!).toBeLessThan(expected + 101)
    expect(t.peakEnergy).toBeGreaterThan(240)
  })

  it('a cooled reactor holds at zero heat', () => {
    const d = build(3, 1, 1, [
      [0, 0, 0, sink('water')],
      [1, 0, 0, FUEL_CELL],
      [2, 0, 0, sink('redstone')],
    ])
    const a = analyze(d)
    expect(a.rates.netHeat).toBeLessThanOrEqual(0)
    const t = simulateTimeline(a)
    expect(t.stable).toBe(true)
    expect(t.meltdownTick).toBeNull()
    expect(t.samples.every((s) => s.heat === 0)).toBe(true)
  })
})
