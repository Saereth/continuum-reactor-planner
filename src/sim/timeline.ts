import { collectedHeatMultiplier, energyPerTick, heatMultiplier, steamPerTick, type Analysis, type Rates } from './reactor'

export interface TimelineSample {
  tick: number
  heat: number
  heatFraction: number
  energy: number
  steam: number
  reactivity: number
}

export interface Timeline {
  samples: TimelineSample[]
  meltdownTick: number | null
  stable: boolean
  steadyEnergy: number
  peakEnergy: number
  totalEnergy: number
  fuelItemsBurned: number
  horizonTicks: number
}

export interface TimelineOptions {
  coolantSupplied?: boolean
  horizonTicks?: number
  maxSamples?: number
  startHeat?: number
}

export const TICKS_PER_SECOND = 20

export const simulateTimeline = (a: Analysis, opts: TimelineOptions = {}): Timeline => {
  const cfg = a.cfg
  const coolantSupplied = opts.coolantSupplied ?? a.op.coolantSupplied
  const rates: Rates = coolantSupplied ? a.rates : a.ratesNoCoolant
  const s = a.structure
  const op = a.op
  const processing = !!op.fuel && s.fuelCells > 0
  const horizon = opts.horizonTicks ?? 72000 * 24
  const maxSamples = opts.maxSamples ?? 400
  const cap = rates.capacity
  const hpt = rates.heatPerTick
  const cooling = rates.cooling
  const hm = heatMultiplier(hpt, cooling, cfg)
  const processTime = (op.fuel?.processTime ?? 0) * cfg.depletionMultiplier
  const steam = steamPerTick(rates, op, cfg, s).steam

  let heat = Math.max(0, opts.startHeat ?? 0)
  let reactivity = 0
  let ticksProcessed = 0
  let fuelItemsBurned = 0
  let totalEnergy = 0
  let peakEnergy = 0
  let meltdownTick: number | null = null
  const samples: TimelineSample[] = []

  const netAtFull = hpt - cooling
  const stable = !processing || netAtFull <= 0
  let endTick = horizon
  if (processing && netAtFull > 0) {
    const est = 100 + Math.ceil(cap / netAtFull) + 2
    endTick = Math.min(horizon, est)
  } else if (heat <= 0) {
    endTick = Math.min(horizon, 72000)
  }
  const step = Math.max(1, Math.floor(endTick / maxSamples))

  for (let t = 1; t <= endTick; t++) {
    let energy = 0
    if (processing) {
      reactivity = Math.min(100, reactivity + 1)
      const factor = hm + collectedHeatMultiplier(heat, cap, cfg) - 1
      ticksProcessed += Math.max(0, (s.fuelCells * factor * reactivity) / 100)
      energy = energyPerTick(s, op, cfg, factor, reactivity)
      heat = Math.max(0, heat + hpt * Math.max(0.5, reactivity / 100))
      heat = Math.max(0, heat - cooling)
      if (processTime > 0 && ticksProcessed >= processTime) {
        ticksProcessed = 0
        fuelItemsBurned++
      }
    } else {
      reactivity = Math.max(0, reactivity - 1)
      heat = Math.max(0, heat - cooling)
    }
    totalEnergy += energy
    if (energy > peakEnergy) peakEnergy = energy
    const over = cap > 0 && heat > cap
    if (t % step === 0 || t === 1 || over || t === endTick) {
      samples.push({
        tick: t,
        heat,
        heatFraction: cap > 0 ? heat / cap : 0,
        energy,
        steam: processing ? steam : 0,
        reactivity,
      })
    }
    if (over) {
      meltdownTick = t
      break
    }
  }

  if (meltdownTick === null && processing && netAtFull > 0 && endTick >= horizon) {
    meltdownTick = Math.ceil(100 + cap / netAtFull)
  }

  const steadyFactor = hm + collectedHeatMultiplier(0, cap, cfg) - 1
  return {
    samples,
    meltdownTick,
    stable,
    steadyEnergy: energyPerTick(s, op, cfg, steadyFactor),
    peakEnergy,
    totalEnergy,
    fuelItemsBurned,
    horizonTicks: endTick,
  }
}

export const formatDuration = (ticks: number | null): string => {
  if (ticks === null || !Number.isFinite(ticks)) return 'never'
  const seconds = ticks / TICKS_PER_SECOND
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)} s`
  const minutes = seconds / 60
  if (minutes < 60) return `${Math.floor(minutes)} min ${Math.round(seconds % 60)} s`
  const hours = minutes / 60
  if (hours < 48) return `${Math.floor(hours)} h ${Math.round(minutes % 60)} min`
  return `${(hours / 24).toFixed(1)} days`
}
