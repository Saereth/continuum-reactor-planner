import { useMemo, useState } from 'react'
import { FUEL_CELL, GAME, paletteFor, type BlockDef, type ProfileId } from '../sim/gameData'
import { describeRules } from '../sim/rules'
import { BlockIcon } from './BlockIcon'

interface Props {
  profile: ProfileId
  selected: string | null
  onSelect: (id: string | null) => void
  counts: Map<string, number>
}

const coolantName = (b: BlockDef) => GAME.activeCoolants.find((c) => `active_${c.coolant}` === b.sink)

export const DRAG_TYPE = 'application/x-reactor-block'

export const Palette = ({ profile, selected, onSelect, counts }: Props) => {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'cooling' | 'name'>('cooling')
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const blocks = paletteFor(profile).filter((b) => !q || b.name.toLowerCase().includes(q) || b.id.includes(q))
    const bySort = (a: BlockDef, b: BlockDef) => (sort === 'name' ? a.name.localeCompare(b.name) : (b.cooling ?? 0) - (a.cooling ?? 0))
    return [
      { title: 'Core', items: blocks.filter((b) => b.kind === 'fuel_cell' || b.kind === 'irradiator') },
      { title: 'Moderators', items: blocks.filter((b) => b.kind === 'moderator') },
      { title: 'Heat sinks', items: blocks.filter((b) => b.kind === 'heat_sink' && !b.active).sort(bySort) },
      { title: 'Active heat sinks (need coolant)', items: blocks.filter((b) => b.kind === 'heat_sink' && b.active).sort(bySort) },
    ].filter((g) => g.items.length)
  }, [profile, query, sort])

  return (
    <aside className="palette">
      <div className="palette-head">
        <input className="search" placeholder="Search blocks" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select value={sort} onChange={(e) => setSort(e.target.value as 'cooling' | 'name')} title="Sort heat sinks">
          <option value="cooling">By cooling</option>
          <option value="name">By name</option>
        </select>
      </div>
      <button className={`palette-item eraser ${selected === null ? 'selected' : ''}`} onClick={() => onSelect(null)} title="Erase (right-drag on the grid erases too)">
        <BlockIcon id={null} size={28} />
        <span className="pi-name">Eraser</span>
        <span className="pi-key">E</span>
      </button>
      {groups.map((g) => (
        <section key={g.title}>
          <h3>{g.title}</h3>
          {g.items.map((b) => (
            <button
              key={b.id}
              className={`palette-item ${selected === b.id ? 'selected' : ''}`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(DRAG_TYPE, b.id)
                e.dataTransfer.setData('text/plain', b.id)
                e.dataTransfer.effectAllowed = 'copy'
                onSelect(b.id)
              }}
              onClick={() => onSelect(b.id)}
              title={tooltip(b)}
            >
              <BlockIcon id={b.id} size={28} title="" />
              <span className="pi-name">{shortName(b)}</span>
              <span className="pi-meta">
                {b.kind === 'heat_sink' ? `${b.active ? coolantName(b)?.sinkHeat ?? b.cooling : b.cooling}` : b.id === FUEL_CELL ? '' : b.kind === 'irradiator' ? `x${b.irradiationPerLine}` : ''}
              </span>
              {(counts.get(b.id) ?? 0) > 0 && <span className="pi-count">{counts.get(b.id)}</span>}
            </button>
          ))}
        </section>
      ))}
    </aside>
  )
}

const shortName = (b: BlockDef) =>
  b.name
    .replace(/^Fission Reactor /, '')
    .replace(/ Heat Sink$/, '')
    .replace(/^Block of /, '')
    .replace(/ Block$/, '')

const tooltip = (b: BlockDef): string => {
  const lines = [b.name, b.id]
  if (b.kind === 'heat_sink') {
    lines.push(`Cooling: ${b.cooling} H/t${b.active ? ' (needs coolant)' : ''}`)
    lines.push(describeRules(b.id))
  }
  if (b.kind === 'moderator') lines.push('Place next to fuel cells. Up to four in a straight line link two fuel cells.')
  if (b.kind === 'fuel_cell') lines.push('Burns the reactor fuel. Linked cells multiply heat and power.')
  if (b.kind === 'irradiator') lines.push('End of a moderator line from a fuel cell. Adds 15 H/t per line.')
  return lines.join('\n')
}
