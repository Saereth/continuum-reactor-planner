import { GAME, PROFILES, type ProfileId } from './gameData'

export type ReactorMode = 'energy' | 'steam'

export interface Design {
  v: 1
  name: string
  x: number
  y: number
  z: number
  cells: (string | null)[]
  fuel: string
  mode: ReactorMode
  moderation: number
  boiling: string
  profile: ProfileId
}

export const MIN_INTERIOR = Math.max(1, GAME.config.minSize - 2)
export const MAX_INTERIOR = Math.max(MIN_INTERIOR, GAME.config.maxSize - 2)

export const clampSize = (n: number): number => Math.min(MAX_INTERIOR, Math.max(MIN_INTERIOR, Math.round(n) || MIN_INTERIOR))

export const cellIndex = (d: { x: number; z: number }, x: number, y: number, z: number): number => (y * d.z + z) * d.x + x

export const cellCoords = (d: { x: number; z: number }, i: number): [number, number, number] => {
  const x = i % d.x
  const rest = Math.floor(i / d.x)
  return [x, Math.floor(rest / d.z), rest % d.z]
}

export const defaultFuel = (): string => {
  const heu = GAME.fuels.find((f) => f.id === 'nuclearcraft:fuel_uranium_leu_235')
  return (heu ?? GAME.fuels[0]).id
}

export const defaultBoiling = (profile: ProfileId): string => {
  const recipes = PROFILES[profile].boiling
  return (recipes.find((r) => r.input === 'minecraft:water') ?? recipes[0])?.id ?? ''
}

export const emptyDesign = (x = 5, y = 5, z = 5, profile: ProfileId = 'continuum2'): Design => ({
  v: 1,
  name: 'Untitled reactor',
  x: clampSize(x),
  y: clampSize(y),
  z: clampSize(z),
  cells: new Array(clampSize(x) * clampSize(y) * clampSize(z)).fill(null),
  fuel: defaultFuel(),
  mode: 'energy',
  moderation: 100,
  boiling: defaultBoiling(profile),
  profile,
})

export const resizeDesign = (d: Design, nx: number, ny: number, nz: number): Design => {
  const x = clampSize(nx)
  const y = clampSize(ny)
  const z = clampSize(nz)
  const cells: (string | null)[] = new Array(x * y * z).fill(null)
  for (let yy = 0; yy < Math.min(y, d.y); yy++)
    for (let zz = 0; zz < Math.min(z, d.z); zz++)
      for (let xx = 0; xx < Math.min(x, d.x); xx++) cells[(yy * z + zz) * x + xx] = d.cells[cellIndex(d, xx, yy, zz)]
  return { ...d, x, y, z, cells }
}

export const outerSize = (d: { x: number; y: number; z: number }): [number, number, number] => [d.x + 2, d.y + 2, d.z + 2]

export const blockCounts = (d: Design): Map<string, number> => {
  const m = new Map<string, number>()
  for (const c of d.cells) if (c) m.set(c, (m.get(c) ?? 0) + 1)
  return m
}

export const shellCounts = (d: { x: number; y: number; z: number }) => {
  const [X, Y, Z] = outerSize(d)
  const total = X * Y * Z - d.x * d.y * d.z
  const edges = 4 * (d.x + d.y + d.z) + 8
  return { total, edges, faces: total - edges }
}

export const swapProfileBlocks = (d: Design, profile: ProfileId): Design => {
  const from = PROFILES[d.profile].moderators
  const to = PROFILES[profile].moderators
  const map = new Map<string, string>()
  for (const id of from) {
    const path = id.split(':')[1]
    const match = to.find((t) => t.split(':')[1] === path)
    if (match) map.set(id, match)
  }
  return {
    ...d,
    profile,
    cells: d.cells.map((c) => (c && map.has(c) ? map.get(c)! : c)),
    boiling: PROFILES[profile].boiling.some((r) => r.id === d.boiling) ? d.boiling : defaultBoiling(profile),
  }
}
