import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FUEL_CELL, GAME, PROFILES, type ProfileId, type ReactorConfig } from './sim/gameData'
import { blockCounts, cellIndex, emptyDesign, swapProfileBlocks, type Design } from './sim/design'
import { analyze } from './sim/reactor'
import { decodeShare } from './io/share'
import { presetFor, loadPreset } from './io/presets'
import { rememberCurrent, restoreCurrent } from './io/storage'
import { useDesignHistory } from './ui/useDesignHistory'
import { Palette } from './ui/Palette'
import { LayerGrid, type PaintHandlers } from './ui/LayerGrid'
import { Iso3D } from './ui/Iso3D'
import { StatsPanel } from './ui/StatsPanel'
import { Inspector } from './ui/Inspector'
import { AutoDesignDialog, GameDialog, LibraryDialog, PresetsDialog, SettingsDialog, ShareDialog, SizeDialog } from './ui/dialogs'

type View = 'layer' | 'all' | '3d'
type DialogId = 'size' | 'presets' | 'library' | 'share' | 'game' | 'auto' | 'settings' | null

const CFG_KEY = 'continuum-reactor-planner.config'

const initialDesign = (): Design => {
  const restored = restoreCurrent()
  if (restored) return restored
  const p = presetFor('nuclearcraft:fuel_uranium_leu_235')
  return p ? loadPreset(p) : emptyDesign()
}

const initialConfig = (): ReactorConfig => {
  try {
    const raw = localStorage.getItem(CFG_KEY)
    return raw ? { ...GAME.config, ...JSON.parse(raw) } : GAME.config
  } catch {
    return GAME.config
  }
}

export const App = () => {
  const hist = useDesignHistory(useMemo(initialDesign, []))
  const { design, update, replace, beginStroke, endStroke, undo, redo, canUndo, canRedo } = hist
  const [cfg, setCfg] = useState<ReactorConfig>(initialConfig)
  const [selected, setSelected] = useState<string | null>(FUEL_CELL)
  const [layer, setLayer] = useState(0)
  const [view, setView] = useState<View>('layer')
  const [zoom, setZoom] = useState(100)
  const [fitBox, setFitBox] = useState({ w: 600, h: 500 })
  const observerRef = useRef<ResizeObserver | null>(null)
  const measureMain = useCallback((el: HTMLDivElement | null) => {
    observerRef.current?.disconnect()
    if (!el) return
    const ro = new ResizeObserver(([e]) => setFitBox({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    observerRef.current = ro
  }, [])
  const [hovered, setHovered] = useState<number | null>(null)
  const [dialog, setDialog] = useState<DialogId>(null)
  const [clipboard, setClipboard] = useState<{ x: number; z: number; cells: (string | null)[] } | null>(null)
  const [savedId, setSavedId] = useState<string | null>(null)
  const [toast, setToast] = useState('')
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const designRef = useRef(design)
  designRef.current = design

  const analysis = useMemo(() => analyze(design, cfg), [design, cfg])
  const counts = useMemo(() => blockCounts(design), [design])

  useEffect(() => {
    const t = setTimeout(() => rememberCurrent(design), 300)
    return () => clearTimeout(t)
  }, [design])

  useEffect(() => {
    if (cfg === GAME.config) localStorage.removeItem(CFG_KEY)
    else localStorage.setItem(CFG_KEY, JSON.stringify(cfg))
  }, [cfg])

  useEffect(() => {
    if (layer >= design.y) setLayer(design.y - 1)
  }, [design.y, layer])

  const flash = useCallback((msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2200)
  }, [])

  useEffect(() => {
    const fromHash = async () => {
      if (!location.hash.includes('design=')) return
      try {
        const d = await decodeShare(location.hash)
        replace(d)
        setSavedId(null)
        flash(`Opened shared design "${d.name}"`)
      } catch (e) {
        flash(`Could not open the shared design: ${(e as Error).message}`)
      }
      window.history.replaceState(null, '', location.pathname + location.search)
    }
    fromHash()
    window.addEventListener('hashchange', fromHash)
    return () => window.removeEventListener('hashchange', fromHash)
  }, [replace, flash])

  useEffect(() => {
    const up = () => endStroke()
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [endStroke])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (dialog || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return
      const k = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && k === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if ((e.ctrlKey || e.metaKey) && k === 'y') {
        e.preventDefault()
        redo()
      } else if (k === 'e') setSelected(null)
      else if (k === 'f') setSelected(FUEL_CELL)
      else if (k === 'm') setSelected(PROFILES[design.profile].moderators[0] ?? null)
      else if (e.key === ']' || e.key === 'PageUp') setLayer((l) => Math.min(design.y - 1, l + 1))
      else if (e.key === '[' || e.key === 'PageDown') setLayer((l) => Math.max(0, l - 1))
      else if (k === '1') setView('layer')
      else if (k === '2') setView('all')
      else if (k === '3') setView('3d')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialog, undo, redo, design.y, design.profile])

  const setCell = useCallback(
    (index: number, id: string | null) =>
      update((d) => {
        if (d.cells[index] === id) return d
        const cells = d.cells.slice()
        cells[index] = id
        return { ...d, cells }
      }),
    [update],
  )

  const handlers: PaintHandlers = useMemo(
    () => ({
      onStrokeStart: beginStroke,
      onPaint: (i, erase) => setCell(i, erase ? null : selectedRef.current),
      onDropBlock: (i, id) => {
        setSelected(id)
        setCell(i, id)
      },
      onPick: (i) => setSelected(designRef.current.cells[i] ?? null),
      onHover: setHovered,
    }),
    [beginStroke, setCell],
  )

  const patch = useCallback((p: Partial<Design>) => update((d) => ({ ...d, ...p })), [update])

  const layerOp = (op: 'clear' | 'fill' | 'copy' | 'paste' | 'all') => {
    if (op === 'copy') {
      const cells: (string | null)[] = []
      for (let z = 0; z < design.z; z++) for (let x = 0; x < design.x; x++) cells.push(design.cells[cellIndex(design, x, layer, z)])
      setClipboard({ x: design.x, z: design.z, cells })
      flash(`Copied layer ${layer + 1}`)
      return
    }
    update((d) => {
      const cells = d.cells.slice()
      for (let z = 0; z < d.z; z++)
        for (let x = 0; x < d.x; x++) {
          const i = cellIndex(d, x, layer, z)
          if (op === 'clear') cells[i] = null
          else if (op === 'fill' && !cells[i]) cells[i] = selectedRef.current
          else if (op === 'paste' && clipboard && x < clipboard.x && z < clipboard.z) cells[i] = clipboard.cells[z * clipboard.x + x]
          else if (op === 'all') for (let y = 0; y < d.y; y++) cells[cellIndex(d, x, y, z)] = d.cells[i]
        }
      return { ...d, cells }
    })
  }

  const loadDesign = (d: Design, id: string | null = null, msg?: string) => {
    replace(d)
    setSavedId(id)
    setDialog(null)
    setLayer(0)
    if (msg) flash(msg)
  }

  const changeProfile = (p: ProfileId) => update((d) => swapProfileBlocks(d, p))

  const fitCell = Math.floor(Math.min((fitBox.w - 60) / design.x, (fitBox.h - 70) / design.z))
  const cellSize =
    view === 'all'
      ? Math.max(8, Math.round(Math.max(10, Math.min(30, Math.floor(300 / Math.max(design.x, design.z)))) * (zoom / 100)))
      : Math.max(10, Math.round(Math.max(12, Math.min(64, fitCell)) * (zoom / 100)))
  const thumbCell = Math.max(5, Math.min(10, Math.floor(110 / Math.max(design.x, design.z))))

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <img src={GAME.icons.controller ?? ''} alt="" />
          <div>
            <div className="brand-title">Continuum Reactor Planner</div>
            <div className="brand-sub">NuclearCraft fission · {PROFILES[design.profile].label}</div>
          </div>
        </div>
        <input className="design-name" value={design.name} onChange={(e) => patch({ name: e.target.value })} aria-label="Design name" />
        <nav className="toolbar">
          <button onClick={() => setDialog('size')}>
            Size <span className="mono dim">{design.x}×{design.y}×{design.z}</span>
          </button>
          <button onClick={() => setDialog('presets')}>Presets</button>
          <button onClick={() => setDialog('auto')}>Auto-design</button>
          <span className="sep" />
          <button onClick={() => setDialog('library')}>Save / Load</button>
          <button onClick={() => setDialog('share')}>Share</button>
          <button onClick={() => setDialog('game')}>In-game plan</button>
          <span className="sep" />
          <button onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
            ↶
          </button>
          <button onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)">
            ↷
          </button>
          <button onClick={() => setDialog('settings')} title="Settings">
            ⚙
          </button>
        </nav>
      </header>

      <div className="main">
        <Palette profile={design.profile} selected={selected} onSelect={setSelected} counts={counts} />

        <section className="workspace">
          <div className="ws-toolbar">
            <div className="seg">
              <button className={view === 'layer' ? 'on' : ''} onClick={() => setView('layer')} title="1">
                Layer
              </button>
              <button className={view === 'all' ? 'on' : ''} onClick={() => setView('all')} title="2">
                All layers
              </button>
              <button className={view === '3d' ? 'on' : ''} onClick={() => setView('3d')} title="3">
                3D
              </button>
            </div>
            {view !== '3d' && (
              <>
                <div className="layer-stepper">
                  <button onClick={() => setLayer((l) => Math.max(0, l - 1))} disabled={layer === 0} title="Layer down ([)">
                    ▼
                  </button>
                  <span className="mono">
                    Layer {layer + 1} / {design.y}
                  </span>
                  <button onClick={() => setLayer((l) => Math.min(design.y - 1, l + 1))} disabled={layer >= design.y - 1} title="Layer up (])">
                    ▲
                  </button>
                </div>
                <div className="layer-tools">
                  <button onClick={() => layerOp('fill')} title="Fill empty cells on this layer with the selected block">
                    Fill
                  </button>
                  <button onClick={() => layerOp('clear')}>Clear</button>
                  <button onClick={() => layerOp('copy')}>Copy</button>
                  <button onClick={() => layerOp('paste')} disabled={!clipboard}>
                    Paste
                  </button>
                  <button onClick={() => layerOp('all')} title="Copy this layer onto every layer">
                    To all layers
                  </button>
                </div>
                <label className="zoom">
                  Zoom
                  <input type="range" min={40} max={200} step={5} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} onDoubleClick={() => setZoom(100)} />
                  <span className="mono dim">{zoom}%</span>
                </label>
              </>
            )}
          </div>

          <div className={`ws-body view-${view}`}>
            {view === 'layer' && (
              <div className="layer-view">
                <div className="layer-main" ref={measureMain}>
                  <div className="compass">N</div>
                  <LayerGrid design={design} layer={layer} structure={analysis.structure} cell={cellSize} hovered={hovered} {...handlers} />
                </div>
                <div className="layer-strip">
                  {Array.from({ length: design.y }, (_, y) => design.y - 1 - y).map((y) => (
                    <LayerGrid
                      key={y}
                      design={design}
                      layer={y}
                      structure={analysis.structure}
                      cell={thumbCell}
                      hovered={hovered}
                      label={`${y + 1}`}
                      active={y === layer}
                      onActivate={() => setLayer(y)}
                      {...handlers}
                    />
                  ))}
                </div>
              </div>
            )}
            {view === 'all' && (
              <div className="all-layers">
                {Array.from({ length: design.y }, (_, y) => (
                  <LayerGrid
                    key={y}
                    design={design}
                    layer={y}
                    structure={analysis.structure}
                    cell={cellSize}
                    hovered={hovered}
                    label={`Layer ${y + 1}${y === 0 ? ' (bottom)' : y === design.y - 1 ? ' (top)' : ''}`}
                    active={y === layer}
                    onActivate={() => setLayer(y)}
                    {...handlers}
                  />
                ))}
              </div>
            )}
            {view === '3d' && <Iso3D design={design} structure={analysis.structure} activeLayer={layer} onPickLayer={setLayer} />}
          </div>
          <Inspector design={design} analysis={analysis} index={hovered} selected={selected} />
        </section>

        <StatsPanel design={design} analysis={analysis} onChange={patch} />
      </div>

      {toast && <div className="toast">{toast}</div>}

      {dialog === 'size' && (
        <SizeDialog
          design={design}
          onClose={() => setDialog(null)}
          onApply={(d) => {
            replace(d)
            setDialog(null)
          }}
        />
      )}
      {dialog === 'presets' && <PresetsDialog profile={design.profile} currentFuel={design.fuel} onClose={() => setDialog(null)} onLoad={(d) => loadDesign(d, null, `Loaded ${d.name}`)} />}
      {dialog === 'library' && (
        <LibraryDialog
          design={design}
          savedId={savedId}
          onClose={() => setDialog(null)}
          onLoad={(d, id) => loadDesign(d, id, `Loaded ${d.name}`)}
          onSaved={(id) => {
            setSavedId(id)
            flash('Saved')
          }}
        />
      )}
      {dialog === 'share' && <ShareDialog design={design} onClose={() => setDialog(null)} onLoad={(d) => loadDesign(d, null, `Opened ${d.name}`)} />}
      {dialog === 'game' && <GameDialog design={design} analysis={analysis} onClose={() => setDialog(null)} onLoad={(d) => loadDesign(d, null, 'Imported plan')} />}
      {dialog === 'auto' && (
        <AutoDesignDialog
          design={design}
          cfg={cfg}
          onClose={() => setDialog(null)}
          onApply={(d) => {
            replace(d)
            setDialog(null)
            flash('Applied auto-design')
          }}
        />
      )}
      {dialog === 'settings' && <SettingsDialog design={design} cfg={cfg} onClose={() => setDialog(null)} onProfile={changeProfile} onConfig={setCfg} />}
    </div>
  )
}
