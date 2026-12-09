import { describe, expect, it } from 'vitest'
import { cellIndex, emptyDesign, swapProfileBlocks } from '../sim/design'
import { FUEL_CELL } from '../sim/gameData'
import { analyze } from '../sim/reactor'
import { packCells, unpackCells } from './cellCodec'
import { decodeShare, designFromJson, designToJson, encodeShare } from './share'
import { giveCommand, parsePlan } from './plan'

const sample = () => {
  const d = emptyDesign(4, 3, 5)
  d.name = 'Test reactor'
  d.fuel = 'nuclearcraft:fuel_plutonium_hep_239_ox'
  d.mode = 'steam'
  d.moderation = 80
  d.cells[cellIndex(d, 1, 1, 2)] = FUEL_CELL
  d.cells[cellIndex(d, 2, 1, 2)] = 'modern_industrialization:graphite_block'
  d.cells[cellIndex(d, 0, 0, 0)] = 'nuclearcraft:enderium_heat_sink'
  d.cells[cellIndex(d, 3, 2, 4)] = 'nuclearcraft:active_redstone_heat_sink'
  return d
}

describe('cell codec', () => {
  it('round trips', () => {
    const cells = ['a', null, 'b', 'a', null]
    const { palette, data } = packCells(cells)
    expect(unpackCells(palette, data)).toEqual(cells)
  })
})

describe('share codes', () => {
  it('round trips a design through a share code', async () => {
    const d = sample()
    const code = await encodeShare(d)
    expect(code.startsWith('r1.')).toBe(true)
    const back = await decodeShare(`https://example.test/planner/#design=${code}`)
    expect(back).toEqual(d)
  })

  it('round trips through a JSON file', () => {
    const d = sample()
    expect(designFromJson(designToJson(d))).toEqual(d)
  })

  it('rejects garbage', async () => {
    await expect(decodeShare('hello')).rejects.toThrow()
  })
})

describe('in-game plan', () => {
  it('builds a give command the plan parser reads back', () => {
    const d = sample()
    const cmd = giveCommand(d, analyze(d))
    expect(cmd).toContain('nuclearcraft:fission_reactor_plan[minecraft:custom_data={FissionDesign:{sizeX:4,sizeY:3,sizeZ:5,')
    expect(cmd).toContain('Fuel:"plutonium/hep-239",Variant:"_ox"')
    const back = parsePlan(cmd)
    expect(back.x).toBe(4)
    expect(back.y).toBe(3)
    expect(back.z).toBe(5)
    expect(back.cells).toEqual(d.cells)
    expect(back.fuel).toBe(d.fuel)
  })

  it('reads /data get output with NC moderators as the NuclearCraft block set', () => {
    const text =
      'Saereth has the following entity data: {count: 1, components: {"minecraft:custom_data": {FissionDesign: {sizeX: 3, sizeY: 1, sizeZ: 1, Fuel: "uranium/heu-235", Variant: "", NetHeat: 12.5d, FeGen: 960, cells: [{x: 0, y: 0, z: 0, block: "nuclearcraft:fission_reactor_solid_fuel_cell"}, {x: 1, y: 0, z: 0, block: "nuclearcraft:graphite_block"}]}}}, id: "nuclearcraft:fission_reactor_plan"}'
    const d = parsePlan(text)
    expect(d.profile).toBe('nuclearcraft')
    expect(d.cells[0]).toBe(FUEL_CELL)
    expect(d.cells[1]).toBe('nuclearcraft:graphite_block')
    expect(d.fuel).toBe('nuclearcraft:fuel_uranium_heu_235')
    const swapped = swapProfileBlocks(d, 'continuum2')
    expect(swapped.cells[1]).toBe('modern_industrialization:graphite_block')
  })
})
