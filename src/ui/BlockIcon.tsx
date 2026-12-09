import type { CSSProperties } from 'react'
import { blockById } from '../sim/gameData'

const FALLBACK: Record<string, string> = {
  fuel_cell: '#4a7d3a',
  moderator: '#3b3b44',
  irradiator: '#6a4a8a',
  heat_sink: '#5a6670',
}

export const textureStyle = (texture: string | null | undefined, kind?: string): CSSProperties =>
  texture
    ? { backgroundImage: `url(${texture})`, backgroundSize: '100% auto', backgroundPosition: 'top left', imageRendering: 'pixelated' }
    : { background: FALLBACK[kind ?? ''] ?? '#555' }

export const BlockIcon = ({ id, size = 24, title }: { id: string | null; size?: number; title?: string }) => {
  if (!id) return <span className="block-icon empty" style={{ width: size, height: size }} title={title} />
  const b = blockById(id)
  return <span className="block-icon" style={{ width: size, height: size, ...textureStyle(b?.texture, b?.kind) }} title={title ?? b?.name ?? id} />
}

export const TextureIcon = ({ texture, size = 24, title }: { texture: string | null | undefined; size?: number; title?: string }) => (
  <span className="block-icon" style={{ width: size, height: size, ...textureStyle(texture) }} title={title} />
)
