import { optimize } from './optimizer'
import type { Design } from './design'
import type { ReactorConfig } from './gameData'

export interface OptimizeRequest {
  design: Design
  allowed: string[]
  iterations: number
  seed: number
  fillEmptyOnly: boolean
  cfg: ReactorConfig
  restarts: number
}

export type OptimizeMessage =
  | { type: 'progress'; fraction: number; best: Design }
  | { type: 'done'; design: Design; stable: boolean; output: number }

self.onmessage = (e: MessageEvent<OptimizeRequest>) => {
  const req = e.data
  let best: { design: Design; stable: boolean; output: number } | null = null
  const restarts = Math.max(1, req.restarts)
  for (let r = 0; r < restarts; r++) {
    const result = optimize({
      design: req.design,
      allowed: req.allowed,
      iterations: req.iterations,
      seed: req.seed + r * 7919,
      fillEmptyOnly: req.fillEmptyOnly,
      cfg: req.cfg,
      onProgress: (f, d) => (self as unknown as Worker).postMessage({ type: 'progress', fraction: (r + f) / restarts, best: d } satisfies OptimizeMessage),
    })
    const better = !best || (result.stable && !best.stable) || (result.stable === best.stable && result.output > best.output)
    if (better) best = { design: result.design, stable: result.stable, output: result.output }
  }
  ;(self as unknown as Worker).postMessage({ type: 'done', ...best! } satisfies OptimizeMessage)
}
