import raw from '../data/gameData.json'

export type BlockKind = 'fuel_cell' | 'irradiator' | 'moderator' | 'heat_sink'

export interface BlockDef {
  id: string
  kind: BlockKind
  name: string
  texture: string | null
  hiddenInPack: boolean
  inReactorInner?: boolean
  irradiationPerLine?: number
  sink?: string
  cooling?: number
  rules?: string[]
  active?: boolean
}

export interface FuelDef {
  id: string
  recipe: string
  group: string
  isotope: string
  form: string
  formLabel: string
  name: string
  itemName: string
  planKey: string
  planVariant: string
  heat: number
  power: number
  processTime: number
  depleted: string | null
  depletedName?: string | null
  texture: string | null
  hiddenInPack: boolean
}

export interface BoilingRecipe {
  id: string
  input: string
  inputAmount: number
  output: string
  outputAmount: number
  heatRequired: number
}

export interface ReactorConfig {
  minSize: number
  maxSize: number
  explosionRadius: number
  heatCapacity: number
  heatMultiplier: number
  heatMultiplierCap: number
  moderatorFeMultiplier: number
  moderatorHeatMultiplier: number
  supportsBoiling: boolean
  boilingMult: number
  feGenerationMultiplier: number
  activeCoolantPerTick: number
  fuelHeatMultiplier: number
  depletionMultiplier: number
  generationMultiplier: number
}

export interface ActiveCoolant {
  coolant: string
  sinkHeat: number
}

export type ProfileId = 'continuum2' | 'nuclearcraft'

export interface GameData {
  source: { nuclearcraftJar: string; pack: string }
  config: ReactorConfig
  blocks: BlockDef[]
  moderatorTag: string[]
  heatSinkSchedule: string[]
  ruleTags: Record<string, string[]>
  ruleLang: Record<string, string>
  shell: { casing: string | null; glass: string | null; tag: string[] }
  activeCoolants: ActiveCoolant[]
  fluidNames: Record<ProfileId, Record<string, [string, string]>>
  fuels: FuelDef[]
  boiling: BoilingRecipe[]
  steamTurbine: { fluid: string; fePerMb: number } | null
  icons: { plan: string | null; controller: string | null }
}

export const GAME: GameData = raw as unknown as GameData

export const FUEL_CELL = 'nuclearcraft:fission_reactor_solid_fuel_cell'
export const IRRADIATION_CHAMBER = 'nuclearcraft:fission_reactor_irradiation_chamber'
export const PILE_DRIVER = 'nuclearcraft:fission_reactor_pile-driver_irradiation_chamber'
export const CASING = 'nuclearcraft:fission_reactor_casing'
export const IRRADIATION_HEAT_PER_LINE = 15

const blockIndex = new Map(GAME.blocks.map((b) => [b.id, b]))
const fuelIndex = new Map(GAME.fuels.map((f) => [f.id, f]))

export const blockById = (id: string | null | undefined): BlockDef | undefined => (id ? blockIndex.get(id) : undefined)
export const fuelById = (id: string | null | undefined): FuelDef | undefined => (id ? fuelIndex.get(id) : undefined)

export const MODERATORS = new Set(GAME.moderatorTag)

export interface Profile {
  id: ProfileId
  label: string
  description: string
  moderators: string[]
  fluidName: (coolant: string) => string
  fluidId: (coolant: string) => string
  boiling: BoilingRecipe[]
  boilingIssues: Record<string, string>
  steamFluid: string
}

const NC_FLUID_SWAP: Record<string, string> = {
  'modern_industrialization:steam': 'nuclearcraft:steam',
  'modern_industrialization:helium': 'nuclearcraft:helium',
}

export const PROFILES: Record<ProfileId, Profile> = {
  continuum2: {
    id: 'continuum2',
    label: 'FTB Continuum 2',
    description: 'Blocks and fluids as the pack ships them: Modern Industrialization graphite and beryllium moderators, MI Molten Redstone for active redstone sinks, MI steam.',
    moderators: GAME.moderatorTag.filter((id) => !blockById(id)?.hiddenInPack),
    fluidName: (c) => GAME.fluidNames.continuum2[c]?.[1] ?? c,
    fluidId: (c) => GAME.fluidNames.continuum2[c]?.[0] ?? c,
    boiling: GAME.boiling,
    boilingIssues: Object.fromEntries(
      GAME.boiling
        .filter((r) => r.input === 'modern_industrialization:helium')
        .map((r) => [
          r.id,
          'In FTB Continuum 2 this recipe takes Modern Industrialization Helium, but the reactor controller tank only accepts NuclearCraft Helium, so helium boiling cannot run until that is fixed.',
        ]),
    ),
    steamFluid: 'modern_industrialization:steam',
  },
  nuclearcraft: {
    id: 'nuclearcraft',
    label: 'NuclearCraft (default)',
    description: 'NuclearCraft on its own: its own graphite and beryllium blocks and its own coolant fluids.',
    moderators: GAME.moderatorTag.filter((id) => id.startsWith('nuclearcraft:')),
    fluidName: (c) => GAME.fluidNames.nuclearcraft[c]?.[1] ?? c,
    fluidId: (c) => GAME.fluidNames.nuclearcraft[c]?.[0] ?? c,
    boiling: GAME.boiling.map((r) => ({
      ...r,
      input: NC_FLUID_SWAP[r.input] ?? r.input,
      output: NC_FLUID_SWAP[r.output] ?? r.output,
    })),
    boilingIssues: {},
    steamFluid: 'nuclearcraft:steam',
  },
}

export const paletteFor = (profile: ProfileId): BlockDef[] => {
  const p = PROFILES[profile]
  return GAME.blocks.filter((b) => b.kind !== 'moderator' || p.moderators.includes(b.id))
}

export const fluidLabel = (id: string): string => {
  const [, path] = id.split(':')
  return (path ?? id)
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}
