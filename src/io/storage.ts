import type { Design } from '../sim/design'
import { fromCompact, toCompact } from './share'

const KEY = 'continuum-reactor-planner.designs'
const CURRENT = 'continuum-reactor-planner.current'

export interface SavedDesign {
  id: string
  name: string
  updated: number
  compact: ReturnType<typeof toCompact>
}

const read = (): SavedDesign[] => {
  try {
    const raw = localStorage.getItem(KEY)
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

const write = (list: SavedDesign[]) => localStorage.setItem(KEY, JSON.stringify(list))

export const listSaved = (): SavedDesign[] => read().sort((a, b) => b.updated - a.updated)

export const saveDesign = (d: Design, id?: string): SavedDesign => {
  const list = read()
  const entry: SavedDesign = { id: id ?? crypto.randomUUID(), name: d.name || 'Untitled reactor', updated: Date.now(), compact: toCompact(d) }
  const at = list.findIndex((s) => s.id === entry.id)
  if (at >= 0) list[at] = entry
  else list.push(entry)
  write(list)
  return entry
}

export const deleteSaved = (id: string) => write(read().filter((s) => s.id !== id))

export const loadSaved = (s: SavedDesign): Design => fromCompact(s.compact)

export const rememberCurrent = (d: Design) => {
  try {
    localStorage.setItem(CURRENT, JSON.stringify(toCompact(d)))
  } catch {
    return
  }
}

export const restoreCurrent = (): Design | null => {
  try {
    const raw = localStorage.getItem(CURRENT)
    return raw ? fromCompact(JSON.parse(raw)) : null
  } catch {
    return null
  }
}
