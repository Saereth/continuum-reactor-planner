import { PROFILES, fuelById, type ProfileId } from '../sim/gameData'
import { clampSize, defaultBoiling, defaultFuel, type Design } from '../sim/design'
import { packCells, unpackCells } from './cellCodec'

interface Compact {
  v: 1
  n: string
  s: [number, number, number]
  f: string
  m: 'e' | 's'
  o: number
  b: string
  p: ProfileId
  pal: string[]
  c: string
}

export const toCompact = (d: Design): Compact => {
  const { palette, data } = packCells(d.cells)
  return { v: 1, n: d.name, s: [d.x, d.y, d.z], f: d.fuel, m: d.mode === 'steam' ? 's' : 'e', o: d.moderation, b: d.boiling, p: d.profile, pal: palette, c: data }
}

export const fromCompact = (w: Partial<Compact>): Design => {
  if (!w || !Array.isArray(w.s) || typeof w.c !== 'string' || !Array.isArray(w.pal)) throw new Error('Not a reactor design')
  const [x, y, z] = w.s.map(clampSize)
  const profile: ProfileId = w.p && w.p in PROFILES ? w.p : 'continuum2'
  const cells = unpackCells(w.pal, w.c)
  if (cells.length !== x * y * z) throw new Error('Design cell count does not match its size')
  return {
    v: 1,
    name: typeof w.n === 'string' ? w.n.slice(0, 80) : 'Shared reactor',
    x,
    y,
    z,
    cells,
    fuel: fuelById(w.f) ? w.f! : defaultFuel(),
    mode: w.m === 's' ? 'steam' : 'energy',
    moderation: Math.min(100, Math.max(0, Number(w.o ?? 100))),
    boiling: PROFILES[profile].boiling.some((r) => r.id === w.b) ? w.b! : defaultBoiling(profile),
    profile,
  }
}

const toBase64Url = (bytes: Uint8Array): string => {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const fromBase64Url = (s: string): Uint8Array => {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

const pipe = async (data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> => {
  const blob = new Blob([data as BlobPart])
  const res = new Response(blob.stream().pipeThrough(stream))
  return new Uint8Array(await res.arrayBuffer())
}

export const encodeShare = async (d: Design): Promise<string> => {
  const json = new TextEncoder().encode(JSON.stringify(toCompact(d)))
  const packed = await pipe(json, new CompressionStream('deflate-raw'))
  return 'r1.' + toBase64Url(packed)
}

export const decodeShare = async (code: string): Promise<Design> => {
  const trimmed = code.trim().replace(/^.*#design=/, '').replace(/^.*[?&]d=/, '')
  if (!trimmed.startsWith('r1.')) throw new Error('Unrecognised share code')
  const bytes = await pipe(fromBase64Url(trimmed.slice(3)), new DecompressionStream('deflate-raw'))
  return fromCompact(JSON.parse(new TextDecoder().decode(bytes)))
}

export const shareUrl = async (d: Design): Promise<string> => {
  const code = await encodeShare(d)
  const base = typeof location !== 'undefined' ? location.href.split('#')[0] : ''
  return `${base}#design=${code}`
}

export const designToJson = (d: Design): string => JSON.stringify({ format: 'continuum-reactor-planner', ...toCompact(d) }, null, 2)

export const designFromJson = (text: string): Design => fromCompact(JSON.parse(text))
