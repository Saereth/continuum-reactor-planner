import { useEffect, useMemo, useRef, useState } from 'react'
import { GAME, fuelById, type FuelDef } from '../sim/gameData'
import { TextureIcon } from './BlockIcon'

interface Props {
  value: string
  onChange: (id: string) => void
}

const GROUP_LABEL: Record<string, string> = {
  thorium: 'Thorium',
  uranium: 'Uranium',
  neptunium: 'Neptunium',
  plutonium: 'Plutonium',
  mixed: 'Mixed oxide',
  americium: 'Americium',
  curium: 'Curium',
  berkelium: 'Berkelium',
  californium: 'Californium',
  xenorium: 'Xenorium',
}

export const groupLabel = (g: string) => GROUP_LABEL[g] ?? g

export const FuelPicker = ({ value, onChange }: Props) => {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const fuel = fuelById(value)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = GAME.fuels.filter((f) => !q || `${f.name} ${f.group} ${f.itemName}`.toLowerCase().includes(q))
    const out: { group: string; fuels: FuelDef[] }[] = []
    for (const f of list) {
      let g = out.find((x) => x.group === f.group)
      if (!g) out.push((g = { group: f.group, fuels: [] }))
      g.fuels.push(f)
    }
    return out
  }, [query])

  return (
    <div className="fuel-picker" ref={ref}>
      <button className="fuel-current" onClick={() => setOpen((o) => !o)}>
        <TextureIcon texture={fuel?.texture} size={22} />
        <span className="fuel-name">{fuel ? `${fuel.name}` : 'Choose fuel'}</span>
        <span className="fuel-group">{fuel ? groupLabel(fuel.group) : ''}</span>
        <span className="caret">▾</span>
      </button>
      {open && (
        <div className="fuel-menu">
          <input autoFocus className="search" placeholder="Search fuels (e.g. HEU-235 oxide)" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="fuel-list">
            {groups.map((g) => (
              <div key={g.group}>
                <div className="fuel-group-head">{groupLabel(g.group)}</div>
                {g.fuels.map((f) => (
                  <button
                    key={f.id}
                    className={`fuel-row ${f.id === value ? 'selected' : ''}`}
                    onClick={() => {
                      onChange(f.id)
                      setOpen(false)
                    }}
                  >
                    <TextureIcon texture={f.texture} size={18} />
                    <span className="fr-name">{f.name}</span>
                    <span className="fr-stat" title="Base heat per fuel cell">
                      {f.heat} H/t
                    </span>
                    <span className="fr-stat" title="Base power per fuel cell">
                      {f.power} FE/t
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
