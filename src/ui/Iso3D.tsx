import { useEffect, useMemo, useRef, useState } from 'react'
import { blockById } from '../sim/gameData'
import { cellIndex, type Design } from '../sim/design'
import type { Structure } from '../sim/reactor'

interface Props {
  design: Design
  structure: Structure
  activeLayer: number
  onPickLayer: (y: number) => void
}

const imageCache = new Map<string, HTMLImageElement>()

const loadImage = (src: string, onLoad: () => void): HTMLImageElement => {
  let img = imageCache.get(src)
  if (!img) {
    img = new Image()
    img.src = src
    imageCache.set(src, img)
  }
  if (!img.complete) img.addEventListener('load', onLoad, { once: true })
  return img
}

const FALLBACK: Record<string, string> = { fuel_cell: '#4a7d3a', moderator: '#3b3b44', irradiator: '#6a4a8a', heat_sink: '#5a6670' }

export const Iso3D = ({ design, structure, activeLayer, onPickLayer }: Props) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [rotation, setRotation] = useState(0)
  const [cutaway, setCutaway] = useState<'all' | 'upto' | 'only'>('all')
  const [explode, setExplode] = useState(0)
  const [tick, setTick] = useState(0)
  const [size, setSize] = useState({ w: 600, h: 500 })

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.max(200, e.contentRect.width), h: Math.max(200, e.contentRect.height) }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const rotated = useMemo(() => {
    const { x: X, y: Y, z: Z } = design
    const rx = rotation % 2 === 0 ? X : Z
    const rz = rotation % 2 === 0 ? Z : X
    const map = (x: number, z: number): [number, number] => {
      switch (rotation) {
        case 1:
          return [z, X - 1 - x]
        case 2:
          return [X - 1 - x, Z - 1 - z]
        case 3:
          return [Z - 1 - z, x]
        default:
          return [x, z]
      }
    }
    const grid: number[] = new Array(rx * Y * rz).fill(-1)
    for (let y = 0; y < Y; y++)
      for (let z = 0; z < Z; z++)
        for (let x = 0; x < X; x++) {
          const [nx, nz] = map(x, z)
          grid[(y * rz + nz) * rx + nx] = cellIndex(design, x, y, z)
        }
    return { rx, rz, Y, grid }
  }, [design, rotation])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(size.w * dpr)
    canvas.height = Math.round(size.h * dpr)
    canvas.style.width = `${size.w}px`
    canvas.style.height = `${size.h}px`
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.w, size.h)
    ctx.imageSmoothingEnabled = false

    const { rx, rz, Y, grid } = rotated
    const gap = explode
    const visible = (y: number) => (cutaway === 'all' ? true : cutaway === 'upto' ? y <= activeLayer : y === activeLayer)
    const idAt = (x: number, y: number, z: number): string | null => {
      if (x < 0 || z < 0 || y < 0 || x >= rx || z >= rz || y >= Y || !visible(y)) return null
      return design.cells[grid[(y * rz + z) * rx + x]]
    }

    const span = rx + rz
    const layersHeight = Y * (1 + gap)
    const W = Math.max(6, Math.min((size.w * 0.9) / (span / 2), (size.h * 0.88) / (span / 4 + layersHeight * 0.6)))
    const H = W * 0.6
    const P = (x: number, y: number, z: number): [number, number] => [(x - z) * (W / 2), (x + z) * (W / 4) - y * H]
    const minX = P(0, 0, rz)[0]
    const maxX = P(rx, 0, 0)[0]
    const topY = P(0, layersHeight, 0)[1]
    const botY = P(rx, 0, rz)[1]
    const ox = (size.w - (maxX - minX)) / 2 - minX
    const oy = (size.h - (botY - topY)) / 2 - topY

    const redraw = () => setTick((t) => t + 1)

    const face = (img: HTMLImageElement | null, color: string, o: [number, number], u: [number, number], v: [number, number], shade: number, tint: string | null) => {
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(o[0], o[1])
      ctx.lineTo(o[0] + u[0], o[1] + u[1])
      ctx.lineTo(o[0] + u[0] + v[0], o[1] + u[1] + v[1])
      ctx.lineTo(o[0] + v[0], o[1] + v[1])
      ctx.closePath()
      ctx.clip()
      if (img && img.complete && img.naturalWidth > 0) {
        const tw = img.naturalWidth
        ctx.save()
        ctx.transform(u[0] / tw, u[1] / tw, v[0] / tw, v[1] / tw, o[0], o[1])
        ctx.drawImage(img, 0, 0, tw, tw, -0.05, -0.05, tw + 0.1, tw + 0.1)
        ctx.restore()
      } else {
        ctx.fillStyle = color
        ctx.fill()
      }
      if (shade > 0) {
        ctx.fillStyle = `rgba(0,0,0,${shade})`
        ctx.fill()
      }
      if (tint) {
        ctx.fillStyle = tint
        ctx.fill()
      }
      ctx.restore()
      ctx.beginPath()
      ctx.moveTo(o[0], o[1])
      ctx.lineTo(o[0] + u[0], o[1] + u[1])
      ctx.lineTo(o[0] + u[0] + v[0], o[1] + u[1] + v[1])
      ctx.lineTo(o[0] + v[0], o[1] + v[1])
      ctx.closePath()
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'
      ctx.lineWidth = 0.6
      ctx.stroke()
    }

    ctx.save()
    ctx.translate(ox, oy)

    const floor = [P(0, 0, 0), P(rx, 0, 0), P(rx, 0, rz), P(0, 0, rz)]
    ctx.beginPath()
    floor.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
    ctx.closePath()
    ctx.fillStyle = 'rgba(120,140,160,0.08)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(160,180,200,0.35)'
    ctx.stroke()

    for (let s = 0; s <= rx + rz - 2; s++) {
      for (let y = 0; y < Y; y++) {
        if (!visible(y)) continue
        for (let x = Math.max(0, s - rz + 1); x <= Math.min(rx - 1, s); x++) {
          const z = s - x
          const idx = grid[(y * rz + z) * rx + x]
          const id = design.cells[idx]
          if (!id) continue
          const b = blockById(id)
          const img = b?.texture ? loadImage(b.texture, redraw) : null
          const color = FALLBACK[b?.kind ?? ''] ?? '#666'
          const tint = !structure.valid[idx] ? 'rgba(255,40,40,0.45)' : null
          const yy = y * (1 + gap)
          const openTop = gap > 0 || !idAt(x, y + 1, z)
          const openFront = !idAt(x, y, z + 1)
          const openRight = !idAt(x + 1, y, z)
          if (openFront) face(img, color, P(x, yy + 1, z + 1), [W / 2, W / 4], [0, H], 0.28, tint)
          if (openRight) face(img, color, P(x + 1, yy + 1, z), [-W / 2, W / 4], [0, H], 0.45, tint)
          if (openTop) face(img, color, P(x, yy + 1, z), [W / 2, W / 4], [-W / 2, W / 4], 0, tint)
        }
      }
    }

    const top = layersHeight
    const box = (a: [number, number, number], b: [number, number, number]) => {
      const pa = P(...a)
      const pb = P(...b)
      ctx.beginPath()
      ctx.moveTo(pa[0], pa[1])
      ctx.lineTo(pb[0], pb[1])
      ctx.stroke()
    }
    ctx.strokeStyle = 'rgba(170,190,210,0.35)'
    ctx.setLineDash([4, 4])
    box([rx, 0, 0], [rx, top, 0])
    box([0, 0, rz], [0, top, rz])
    box([rx, 0, rz], [rx, top, rz])
    box([0, top, 0], [rx, top, 0])
    box([0, top, 0], [0, top, rz])
    box([rx, top, 0], [rx, top, rz])
    box([0, top, rz], [rx, top, rz])
    ctx.setLineDash([])
    ctx.restore()
  }, [design, structure, rotated, size, cutaway, activeLayer, explode, tick])

  return (
    <div className="iso">
      <div className="iso-toolbar">
        <button onClick={() => setRotation((r) => (r + 3) % 4)} title="Rotate left">⟲</button>
        <button onClick={() => setRotation((r) => (r + 1) % 4)} title="Rotate right">⟳</button>
        <span className="sep" />
        <label>
          Show
          <select value={cutaway} onChange={(e) => setCutaway(e.target.value as typeof cutaway)}>
            <option value="all">All layers</option>
            <option value="upto">Up to the selected layer</option>
            <option value="only">Selected layer only</option>
          </select>
        </label>
        <label>
          Layer
          <input type="range" min={0} max={design.y - 1} value={activeLayer} onChange={(e) => onPickLayer(Number(e.target.value))} />
          <span className="mono">{activeLayer + 1}</span>
        </label>
        <label>
          Spread
          <input type="range" min={0} max={2} step={0.1} value={explode} onChange={(e) => setExplode(Number(e.target.value))} />
        </label>
      </div>
      <div className="iso-canvas" ref={wrapRef}>
        <canvas ref={canvasRef} />
      </div>
    </div>
  )
}
