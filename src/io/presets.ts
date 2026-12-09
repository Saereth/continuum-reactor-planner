import presetFile from '../data/presets.json'
import { fuelById } from '../sim/gameData'
import { emptyDesign, type Design } from '../sim/design'
import { unpackCells } from './cellCodec'

interface PresetEntry {
  fuel: string
  x: number
  y: number
  z: number
  palette: string[]
  cells: string
  energy: number
}

const file = presetFile as { size: number; generated: string; presets: PresetEntry[] }

export const PRESETS = file.presets

export const presetFor = (fuelId: string): PresetEntry | undefined => PRESETS.find((p) => p.fuel === fuelId)

export const loadPreset = (p: PresetEntry): Design => {
  const d = emptyDesign(p.x, p.y, p.z, 'continuum2')
  const fuel = fuelById(p.fuel)
  d.fuel = p.fuel
  d.cells = unpackCells(p.palette, p.cells)
  d.name = `${fuel?.name ?? p.fuel} stable preset`
  return d
}
