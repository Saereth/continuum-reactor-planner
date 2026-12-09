import { blockById } from '../sim/gameData'
import { cellCoords, type Design } from '../sim/design'
import { cellReport, type Analysis } from '../sim/reactor'
import { describeRules } from '../sim/rules'
import { BlockIcon } from './BlockIcon'

interface Props {
  design: Design
  analysis: Analysis
  index: number | null
  selected: string | null
}

export const Inspector = ({ design, analysis, index, selected }: Props) => {
  if (index === null || index >= design.cells.length) {
    const b = blockById(selected)
    return (
      <div className="inspector">
        <div className="insp-head">
          <BlockIcon id={selected} size={28} />
          <div>
            <div className="insp-name">{b ? b.name : 'Eraser'}</div>
            <div className="insp-sub">Selected tool</div>
          </div>
        </div>
        {b?.kind === 'heat_sink' && (
          <>
            <div className="insp-line">Cooling {b.cooling} H/t{b.active ? ' while supplied with coolant' : ''}</div>
            <div className="insp-rule">{describeRules(b.id)}</div>
          </>
        )}
        <div className="insp-help">
          Left-drag to place, right-drag or Shift-drag to erase, Alt-click to pick a block. Drag blocks from the palette onto any layer.
        </div>
      </div>
    )
  }
  const id = design.cells[index]
  const [x, y, z] = cellCoords(design, index)
  const b = blockById(id)
  const r = cellReport(design, analysis, index)
  return (
    <div className="inspector">
      <div className="insp-head">
        <BlockIcon id={id} size={28} />
        <div>
          <div className="insp-name">{id ? (b?.name ?? id) : 'Empty'}</div>
          <div className="insp-sub">
            x {x + 1}, layer {y + 1}, z {z + 1}
          </div>
        </div>
        {id && <span className={`insp-badge ${r.valid ? 'ok' : 'bad'}`}>{r.valid ? 'Working' : 'Not working'}</span>}
      </div>
      {r.notes.map((n, i) => (
        <div key={i} className="insp-line">
          {n}
        </div>
      ))}
      {r.problems.map((n, i) => (
        <div key={i} className="insp-line bad">
          {n}
        </div>
      ))}
      {b?.kind === 'heat_sink' && <div className="insp-rule">{describeRules(b.id)}</div>}
    </div>
  )
}
