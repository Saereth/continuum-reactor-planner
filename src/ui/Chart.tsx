import { useMemo, useState } from 'react'
import { fmt } from '../sim/reactor'
import { formatDuration, type Timeline } from '../sim/timeline'

interface Props {
  timeline: Timeline
  outputLabel: string
  outputKey: 'energy' | 'steam'
}

const W = 320
const H = 150
const PAD = { l: 38, r: 44, t: 10, b: 22 }

export const Chart = ({ timeline, outputLabel, outputKey }: Props) => {
  const [hover, setHover] = useState<number | null>(null)
  const data = timeline.samples
  const { maxT, maxOut, heatPath, outPath } = useMemo(() => {
    const maxT = Math.max(1, data[data.length - 1]?.tick ?? 1)
    const maxOut = Math.max(1, ...data.map((d) => d[outputKey]))
    const x = (t: number) => PAD.l + (t / maxT) * (W - PAD.l - PAD.r)
    const yHeat = (f: number) => PAD.t + (1 - Math.min(1, f)) * (H - PAD.t - PAD.b)
    const yOut = (v: number) => PAD.t + (1 - v / maxOut) * (H - PAD.t - PAD.b)
    const heatPath = data.map((d, i) => `${i ? 'L' : 'M'}${x(d.tick).toFixed(1)},${yHeat(d.heatFraction).toFixed(1)}`).join('')
    const outPath = data.map((d, i) => `${i ? 'L' : 'M'}${x(d.tick).toFixed(1)},${yOut(d[outputKey]).toFixed(1)}`).join('')
    return { maxT, maxOut, heatPath, outPath }
  }, [data, outputKey])

  if (!data.length) return null
  const sample = hover !== null ? data[hover] : null
  const plotW = W - PAD.l - PAD.r

  return (
    <div className="chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        onPointerMove={(e) => {
          const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect()
          const px = ((e.clientX - rect.left) / rect.width) * W
          const t = ((px - PAD.l) / plotW) * maxT
          let best = 0
          for (let i = 0; i < data.length; i++) if (Math.abs(data[i].tick - t) < Math.abs(data[best].tick - t)) best = i
          setHover(best)
        }}
        onPointerLeave={() => setHover(null)}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const y = PAD.t + (1 - f) * (H - PAD.t - PAD.b)
          return (
            <g key={f}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y} y2={y} className="grid" />
              <text x={PAD.l - 4} y={y + 3} className="axis heat" textAnchor="end">
                {Math.round(f * 100)}%
              </text>
              <text x={W - PAD.r + 4} y={y + 3} className="axis out">
                {compact(maxOut * f)}
              </text>
            </g>
          )
        })}
        <text x={PAD.l} y={H - 6} className="axis">
          0
        </text>
        <text x={W - PAD.r} y={H - 6} className="axis" textAnchor="end">
          {formatDuration(maxT)}
        </text>
        <path d={outPath} className="line out" />
        <path d={heatPath} className="line heat" />
        {sample && (
          <line x1={PAD.l + (sample.tick / maxT) * plotW} x2={PAD.l + (sample.tick / maxT) * plotW} y1={PAD.t} y2={H - PAD.b} className="cursor" />
        )}
      </svg>
      <div className="chart-legend">
        <span className="heat">Heat stored</span>
        <span className="out">{outputLabel}</span>
        {sample && (
          <span className="mono hover">
            {formatDuration(sample.tick)}: {Math.round(sample.heatFraction * 1000) / 10}% heat, {fmt(sample[outputKey])}
          </span>
        )}
      </div>
    </div>
  )
}

const compact = (v: number): string => {
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`
  if (v >= 1e3) return `${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)}k`
  return String(Math.round(v))
}
