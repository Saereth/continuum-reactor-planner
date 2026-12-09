import { memo, type DragEvent, type PointerEvent } from 'react'
import { blockById } from '../sim/gameData'
import { cellIndex, type Design } from '../sim/design'
import type { Structure } from '../sim/reactor'
import { textureStyle } from './BlockIcon'
import { DRAG_TYPE } from './Palette'

export interface PaintHandlers {
  onStrokeStart: () => void
  onPaint: (index: number, erase: boolean) => void
  onDropBlock: (index: number, id: string) => void
  onPick: (index: number) => void
  onHover: (index: number | null) => void
}

interface Props extends PaintHandlers {
  design: Design
  layer: number
  structure: Structure
  cell: number
  hovered: number | null
  showShell?: boolean
  label?: string
  active?: boolean
  onActivate?: () => void
}

const LayerGridImpl = ({ design, layer, structure, cell, hovered, showShell = true, label, active, onActivate, ...h }: Props) => {
  const { x: X, z: Z } = design
  const handleDown = (i: number) => (e: PointerEvent) => {
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      e.preventDefault()
      h.onPick(i)
      return
    }
    if (e.button !== 0 && e.button !== 2) return
    e.preventDefault()
    onActivate?.()
    ;(e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId)
    h.onStrokeStart()
    h.onPaint(i, e.button === 2 || e.shiftKey)
  }
  const handleEnter = (i: number) => (e: PointerEvent) => {
    h.onHover(i)
    if (e.buttons & 1) h.onPaint(i, e.shiftKey)
    else if (e.buttons & 2) h.onPaint(i, true)
  }
  const handleDrop = (i: number) => (e: DragEvent) => {
    const id = e.dataTransfer.getData(DRAG_TYPE)
    if (!id) return
    e.preventDefault()
    onActivate?.()
    h.onDropBlock(i, id)
  }

  const cells = []
  for (let z = 0; z < Z; z++) {
    for (let x = 0; x < X; x++) {
      const i = cellIndex(design, x, layer, z)
      const id = design.cells[i]
      const b = blockById(id)
      const invalid = !!id && (!structure.valid[i] || (!b && !!id))
      const cls = ['cell', id ? 'filled' : 'air', invalid ? 'invalid' : '', hovered === i ? 'hovered' : '', b?.kind === 'fuel_cell' ? 'fuel' : ''].join(' ')
      cells.push(
        <div
          key={i}
          className={cls}
          style={id ? textureStyle(b?.texture, b?.kind) : undefined}
          onPointerDown={handleDown(i)}
          onPointerEnter={handleEnter(i)}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes(DRAG_TYPE)) {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'copy'
            }
          }}
          onDrop={handleDrop(i)}
        />,
      )
    }
  }

  return (
    <div className={`layer ${active ? 'active' : ''}`}>
      {label && (
        <div className="layer-label" onClick={onActivate}>
          {label}
        </div>
      )}
      <div className={`layer-frame ${showShell ? 'shell' : ''}`} style={{ padding: showShell ? Math.max(3, Math.round(cell / 3)) : 0 }}>
        <div
          className="layer-grid"
          style={{ gridTemplateColumns: `repeat(${X}, ${cell}px)`, gridAutoRows: `${cell}px` }}
          onContextMenu={(e) => e.preventDefault()}
          onPointerLeave={() => h.onHover(null)}
        >
          {cells}
        </div>
      </div>
    </div>
  )
}

export const LayerGrid = memo(LayerGridImpl)
