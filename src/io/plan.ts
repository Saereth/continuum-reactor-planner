import { GAME, fuelById } from '../sim/gameData'
import { clampSize, emptyDesign, cellIndex, type Design } from '../sim/design'
import type { Analysis } from '../sim/reactor'

const snbtString = (s: string): string => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

export const planCompound = (d: Design, a: Analysis): string => {
  const cells: string[] = []
  for (let y = 0; y < d.y; y++)
    for (let z = 0; z < d.z; z++)
      for (let x = 0; x < d.x; x++) {
        const id = d.cells[cellIndex(d, x, y, z)]
        if (id) cells.push(`{x:${x},y:${y},z:${z},block:${snbtString(id)}}`)
      }
  const fuel = fuelById(d.fuel)
  const parts = [`sizeX:${d.x}`, `sizeY:${d.y}`, `sizeZ:${d.z}`, `cells:[${cells.join(',')}]`]
  if (fuel) parts.push(`Fuel:${snbtString(fuel.planKey)}`, `Variant:${snbtString(fuel.planVariant)}`)
  parts.push(`NetHeat:${a.rates.netHeat.toFixed(1)}d`, `FeGen:${Math.trunc(a.energy)}`)
  return `{${parts.join(',')}}`
}

export const giveCommand = (d: Design, a: Analysis): string =>
  `/give @p nuclearcraft:fission_reactor_plan[minecraft:custom_data={FissionDesign:${planCompound(d, a)}}]`

export const CHAT_LIMIT = 256
export const COMMAND_BLOCK_LIMIT = 32500

type Snbt = string | number | boolean | Snbt[] | { [k: string]: Snbt }

class SnbtParser {
  private i = 0
  constructor(private readonly s: string) {}

  parse(): Snbt {
    const v = this.value()
    return v
  }

  private ws() {
    while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++
  }

  private value(): Snbt {
    this.ws()
    const c = this.s[this.i]
    if (c === '{') return this.compound()
    if (c === '[') return this.list()
    if (c === '"' || c === "'") return this.quoted()
    return this.bare()
  }

  private compound(): Snbt {
    const out: Record<string, Snbt> = {}
    this.i++
    this.ws()
    if (this.s[this.i] === '}') {
      this.i++
      return out
    }
    for (;;) {
      this.ws()
      const key = this.s[this.i] === '"' || this.s[this.i] === "'" ? this.quoted() : this.word()
      this.ws()
      if (this.s[this.i] !== ':') throw new Error(`Expected ':' at ${this.i}`)
      this.i++
      out[String(key)] = this.value()
      this.ws()
      const ch = this.s[this.i++]
      if (ch === '}') return out
      if (ch !== ',') throw new Error(`Expected ',' or '}' at ${this.i - 1}`)
    }
  }

  private list(): Snbt {
    const out: Snbt[] = []
    this.i++
    this.ws()
    if (/^[BIL];/.test(this.s.slice(this.i, this.i + 2))) this.i += 2
    this.ws()
    if (this.s[this.i] === ']') {
      this.i++
      return out
    }
    for (;;) {
      out.push(this.value())
      this.ws()
      const ch = this.s[this.i++]
      if (ch === ']') return out
      if (ch !== ',') throw new Error(`Expected ',' or ']' at ${this.i - 1}`)
    }
  }

  private quoted(): string {
    const q = this.s[this.i++]
    let out = ''
    while (this.i < this.s.length) {
      const ch = this.s[this.i++]
      if (ch === '\\') out += this.s[this.i++]
      else if (ch === q) return out
      else out += ch
    }
    throw new Error('Unterminated string')
  }

  private word(): string {
    const start = this.i
    while (this.i < this.s.length && /[A-Za-z0-9_\-.+]/.test(this.s[this.i])) this.i++
    if (start === this.i) throw new Error(`Unexpected '${this.s[this.i]}' at ${this.i}`)
    return this.s.slice(start, this.i)
  }

  private bare(): Snbt {
    const w = this.word()
    if (w === 'true') return true
    if (w === 'false') return false
    const m = w.match(/^([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)[bBsSlLfFdD]?$/)
    return m ? Number(m[1]) : w
  }
}

const findKey = (v: Snbt, key: string): Snbt | undefined => {
  if (Array.isArray(v)) {
    for (const x of v) {
      const r = findKey(x, key)
      if (r !== undefined) return r
    }
  } else if (v && typeof v === 'object') {
    if (key in v) return v[key]
    for (const x of Object.values(v)) {
      const r = findKey(x, key)
      if (r !== undefined) return r
    }
  }
  return undefined
}

export const parsePlan = (text: string): Design => {
  const start = text.indexOf('FissionDesign')
  if (start < 0) throw new Error('No FissionDesign data found. Paste a /give command or the output of /data get entity @s SelectedItem while holding a Fission Reactor Plan.')
  const brace = text.lastIndexOf('{', start)
  const root = new SnbtParser(text.slice(brace)).parse()
  const fd = findKey(root, 'FissionDesign')
  if (!fd || typeof fd !== 'object' || Array.isArray(fd)) throw new Error('FissionDesign is not a compound')
  const x = clampSize(Number(fd.sizeX))
  const y = clampSize(Number(fd.sizeY))
  const z = clampSize(Number(fd.sizeZ))
  const d = emptyDesign(x, y, z)
  d.name = 'Imported plan'
  const cells = Array.isArray(fd.cells) ? fd.cells : []
  for (const c of cells) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) continue
    const cx = Number(c.x)
    const cy = Number(c.y)
    const cz = Number(c.z)
    if (cx >= 0 && cy >= 0 && cz >= 0 && cx < x && cy < y && cz < z && typeof c.block === 'string') d.cells[cellIndex(d, cx, cy, cz)] = c.block
  }
  const fuelKey = typeof fd.Fuel === 'string' ? fd.Fuel : ''
  const variant = typeof fd.Variant === 'string' ? fd.Variant : ''
  const fuel = GAME.fuels.find((f) => f.planKey === fuelKey && f.planVariant === variant) ?? GAME.fuels.find((f) => f.planKey === fuelKey)
  if (fuel) d.fuel = fuel.id
  const usesNcModerators = d.cells.some((c) => c === 'nuclearcraft:graphite_block' || c === 'nuclearcraft:beryllium_block')
  const usesMi = d.cells.some((c) => c?.startsWith('modern_industrialization:'))
  if (usesNcModerators && !usesMi) d.profile = 'nuclearcraft'
  return d
}
