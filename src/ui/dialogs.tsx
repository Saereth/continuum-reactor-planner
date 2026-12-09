import { useEffect, useMemo, useRef, useState } from 'react'
import { GAME, PROFILES, blockById, fuelById, paletteFor, type ProfileId, type ReactorConfig } from '../sim/gameData'
import { MAX_INTERIOR, MIN_INTERIOR, clampSize, emptyDesign, resizeDesign, swapProfileBlocks, type Design } from '../sim/design'
import { analyze, fmt, type Analysis } from '../sim/reactor'
import { defaultAllowed } from '../sim/optimizer'
import type { OptimizeMessage, OptimizeRequest } from '../sim/optimizer.worker'
import { PRESETS, loadPreset } from '../io/presets'
import { deleteSaved, listSaved, loadSaved, saveDesign, type SavedDesign } from '../io/storage'
import { decodeShare, designFromJson, designToJson, shareUrl } from '../io/share'
import { CHAT_LIMIT, COMMAND_BLOCK_LIMIT, giveCommand, parsePlan } from '../io/plan'
import { Modal } from './Modal'
import { BlockIcon, TextureIcon } from './BlockIcon'
import { groupLabel } from './FuelPicker'

const copy = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

const download = (name: string, text: string, type = 'application/json') => {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const fileSafe = (s: string) => s.replace(/[^a-z0-9\-_ ]/gi, '').trim().replace(/\s+/g, '_') || 'reactor'

export const SizeDialog = ({ design, onClose, onApply }: { design: Design; onClose: () => void; onApply: (d: Design) => void }) => {
  const [x, setX] = useState(design.x)
  const [y, setY] = useState(design.y)
  const [z, setZ] = useState(design.z)
  const field = (label: string, v: number, set: (n: number) => void) => (
    <label className="field inline">
      {label}
      <input type="number" min={MIN_INTERIOR} max={MAX_INTERIOR} value={v} onChange={(e) => set(Number(e.target.value))} onBlur={() => set(clampSize(v))} />
    </label>
  )
  return (
    <Modal title="Reactor size" onClose={onClose}>
      <p className="muted">
        Interior size, not counting the casing. NuclearCraft allows {MIN_INTERIOR} to {MAX_INTERIOR} blocks per side inside ({GAME.config.minSize} to {GAME.config.maxSize} with the casing).
      </p>
      <div className="row">
        {field('Width (X)', x, setX)}
        {field('Height (layers)', y, setY)}
        {field('Depth (Z)', z, setZ)}
      </div>
      <p className="muted">
        Outer size {clampSize(x) + 2} × {clampSize(y) + 2} × {clampSize(z) + 2}.
      </p>
      <div className="actions">
        <button onClick={() => onApply(resizeDesign(design, x, y, z))}>Resize, keep blocks</button>
        <button
          className="primary"
          onClick={() => {
            const d = emptyDesign(x, y, z, design.profile)
            onApply({ ...d, fuel: design.fuel, mode: design.mode, boiling: design.boiling })
          }}
        >
          New empty reactor
        </button>
      </div>
    </Modal>
  )
}

export const PresetsDialog = ({ profile, onClose, onLoad, currentFuel }: { profile: ProfileId; currentFuel: string; onClose: () => void; onLoad: (d: Design) => void }) => {
  const [query, setQuery] = useState('')
  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return PRESETS.map((p) => ({ p, fuel: fuelById(p.fuel)! }))
      .filter(({ fuel }) => fuel && (!q || `${fuel.name} ${fuel.group}`.toLowerCase().includes(q)))
  }, [query])
  const current = PRESETS.find((p) => p.fuel === currentFuel)
  const load = (p: (typeof PRESETS)[number]) => {
    const d = loadPreset(p)
    onLoad(profile === d.profile ? d : swapProfileBlocks(d, profile))
  }
  return (
    <Modal title="Stable presets" onClose={onClose} wide>
      <p className="muted">
        One stable design per fuel, found by the auto-designer: {PRESETS[0] ? `${PRESETS[0].x} × ${PRESETS[0].y} × ${PRESETS[0].z} interior` : 'none generated yet'}, passive heat sinks only so
        they need no coolant plumbing, and net heat at or below zero so they never melt down. Use them as a starting point.
      </p>
      {current && (
        <div className="actions left">
          <button className="primary" onClick={() => load(current)}>
            Load the preset for the selected fuel ({fuelById(current.fuel)?.name})
          </button>
        </div>
      )}
      <input className="search" placeholder="Search fuels" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="preset-list">
        {list.map(({ p, fuel }) => (
          <button key={p.fuel} className="preset-row" onClick={() => load(p)}>
            <TextureIcon texture={fuel.texture} size={20} />
            <span className="pr-name">{fuel.name}</span>
            <span className="pr-group">{groupLabel(fuel.group)}</span>
            <span className="pr-stat">{fmt(p.energy)} FE/t</span>
          </button>
        ))}
        {!list.length && <div className="muted">No presets match.</div>}
      </div>
    </Modal>
  )
}

export const LibraryDialog = ({ design, onClose, onLoad, savedId, onSaved }: { design: Design; savedId: string | null; onClose: () => void; onLoad: (d: Design, id: string | null) => void; onSaved: (id: string) => void }) => {
  const [items, setItems] = useState<SavedDesign[]>(() => listSaved())
  const [name, setName] = useState(design.name)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const refresh = () => setItems(listSaved())
  return (
    <Modal title="Save and load" onClose={onClose} wide>
      <div className="row">
        <input className="grow" value={name} onChange={(e) => setName(e.target.value)} placeholder="Design name" />
        {savedId && (
          <button
            onClick={() => {
              const s = saveDesign({ ...design, name }, savedId)
              onSaved(s.id)
              refresh()
            }}
          >
            Update saved copy
          </button>
        )}
        <button
          className="primary"
          onClick={() => {
            const s = saveDesign({ ...design, name })
            onSaved(s.id)
            refresh()
          }}
        >
          Save as new
        </button>
      </div>
      <h3>Saved in this browser</h3>
      <div className="saved-list">
        {items.length === 0 && <div className="muted">Nothing saved yet. Designs are kept in this browser's local storage.</div>}
        {items.map((s) => (
          <div key={s.id} className={`saved-row ${s.id === savedId ? 'current' : ''}`}>
            <span className="sr-name">{s.name}</span>
            <span className="sr-meta">
              {s.compact.s.join('×')} · {fuelById(s.compact.f)?.name ?? s.compact.f} · {new Date(s.updated).toLocaleString()}
            </span>
            <button onClick={() => onLoad(loadSaved(s), s.id)}>Load</button>
            <button
              className="danger"
              onClick={() => {
                if (confirm(`Delete "${s.name}"?`)) {
                  deleteSaved(s.id)
                  refresh()
                }
              }}
            >
              Delete
            </button>
          </div>
        ))}
      </div>
      <h3>Files</h3>
      <div className="row">
        <button onClick={() => download(`${fileSafe(design.name)}.reactor.json`, designToJson(design))}>Download as file</button>
        <button onClick={() => fileRef.current?.click()}>Open a file</button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f) return
            try {
              onLoad(designFromJson(await f.text()), null)
            } catch (err) {
              setError(String((err as Error).message ?? err))
            }
            e.target.value = ''
          }}
        />
      </div>
      {error && <div className="error">{error}</div>}
    </Modal>
  )
}

export const ShareDialog = ({ design, onClose, onLoad }: { design: Design; onClose: () => void; onLoad: (d: Design) => void }) => {
  const [url, setUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const [paste, setPaste] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    shareUrl(design).then(setUrl)
  }, [design])
  return (
    <Modal title="Share" onClose={onClose}>
      <p className="muted">The link holds the whole design, so it works without any server. Anyone who opens it gets a copy.</p>
      <div className="row">
        <input className="grow mono" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
        <button
          className="primary"
          onClick={async () => {
            setCopied(await copy(url))
            setTimeout(() => setCopied(false), 1500)
          }}
        >
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
      <h3>Open a shared design</h3>
      <div className="row">
        <input className="grow mono" placeholder="Paste a link or code" value={paste} onChange={(e) => setPaste(e.target.value)} />
        <button
          onClick={async () => {
            try {
              onLoad(await decodeShare(paste))
            } catch (err) {
              setError(String((err as Error).message ?? err))
            }
          }}
        >
          Open
        </button>
      </div>
      {error && <div className="error">{error}</div>}
    </Modal>
  )
}

export const GameDialog = ({ design, analysis, onClose, onLoad }: { design: Design; analysis: Analysis; onClose: () => void; onLoad: (d: Design) => void }) => {
  const cmd = useMemo(() => giveCommand(design, analysis), [design, analysis])
  const [copied, setCopied] = useState(false)
  const [paste, setPaste] = useState('')
  const [error, setError] = useState('')
  const tooLong = cmd.length > COMMAND_BLOCK_LIMIT
  return (
    <Modal title="In-game Fission Reactor Plan" onClose={onClose} wide>
      <p className="muted">
        This command gives a Fission Reactor Plan holding this design, the same item the in-game Reactor Designer saves. Load it into a Reactor Builder with the blocks in a chest beside it and it builds the
        reactor, casing and controller included.
      </p>
      <textarea className="mono code" readOnly value={tooLong ? 'This design is too large for one command.' : cmd} rows={5} onFocus={(e) => e.currentTarget.select()} />
      <div className="row">
        <span className="muted grow">
          {fmt(cmd.length)} characters.{' '}
          {cmd.length > CHAT_LIMIT ? `Chat accepts ${CHAT_LIMIT}, so paste it into a command block (needs cheats or operator).` : 'Short enough for chat.'}
        </span>
        <button
          className="primary"
          disabled={tooLong}
          onClick={async () => {
            setCopied(await copy(cmd))
            setTimeout(() => setCopied(false), 1500)
          }}
        >
          {copied ? 'Copied' : 'Copy command'}
        </button>
        <button disabled={tooLong} onClick={() => download(`${fileSafe(design.name)}.mcfunction`, cmd.slice(1) + '\n', 'text/plain')}>
          Download .mcfunction
        </button>
      </div>
      <h3>Import a plan from the game</h3>
      <p className="muted">
        Hold a filled Fission Reactor Plan and run <code>/data get entity @s SelectedItem</code>, then paste the chat output here. A <code>/give</code> command works too.
      </p>
      <textarea className="mono code" rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="{count: 1, components: {&quot;minecraft:custom_data&quot;: {FissionDesign: {...}}}, id: ...}" />
      <div className="actions">
        <button
          onClick={() => {
            try {
              onLoad(parsePlan(paste))
            } catch (err) {
              setError(String((err as Error).message ?? err))
            }
          }}
        >
          Import plan
        </button>
      </div>
      {error && <div className="error">{error}</div>}
    </Modal>
  )
}

const EFFORT = {
  quick: { iterations: 25000, restarts: 1, label: 'Quick' },
  normal: { iterations: 80000, restarts: 2, label: 'Normal' },
  thorough: { iterations: 200000, restarts: 3, label: 'Thorough' },
}

export const AutoDesignDialog = ({ design, cfg, onClose, onApply }: { design: Design; cfg: ReactorConfig; onClose: () => void; onApply: (d: Design) => void }) => {
  const palette = useMemo(() => paletteFor(design.profile), [design.profile])
  const [allowed, setAllowed] = useState<Set<string>>(() => new Set(defaultAllowed(design.profile, false)))
  const [start, setStart] = useState<'scratch' | 'improve' | 'fill'>('scratch')
  const [effort, setEffort] = useState<keyof typeof EFFORT>('normal')
  const [progress, setProgress] = useState<number | null>(null)
  const [preview, setPreview] = useState<Design | null>(null)
  const [result, setResult] = useState<{ design: Design; stable: boolean } | null>(null)
  const workerRef = useRef<Worker | null>(null)

  useEffect(() => () => workerRef.current?.terminate(), [])

  const previewAnalysis = useMemo(() => (preview ? analyze(preview, cfg) : null), [preview, cfg])
  const hasCells = design.cells.some(Boolean)

  const run = () => {
    workerRef.current?.terminate()
    const w = new Worker(new URL('../sim/optimizer.worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = w
    setProgress(0)
    setResult(null)
    w.onmessage = (e: MessageEvent<OptimizeMessage>) => {
      if (e.data.type === 'progress') {
        setProgress(e.data.fraction)
        setPreview(e.data.best)
      } else {
        setProgress(null)
        setPreview(e.data.design)
        setResult({ design: e.data.design, stable: e.data.stable })
        w.terminate()
      }
    }
    const base = start === 'scratch' ? { ...design, cells: design.cells.map(() => null) } : design
    const req: OptimizeRequest = {
      design: base,
      allowed: [...allowed],
      iterations: EFFORT[effort].iterations,
      restarts: EFFORT[effort].restarts,
      seed: Math.floor(Math.random() * 1e9),
      fillEmptyOnly: start === 'fill',
      cfg,
    }
    w.postMessage(req)
  }

  const toggle = (id: string) =>
    setAllowed((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const setGroup = (ids: string[], on: boolean) =>
    setAllowed((s) => {
      const n = new Set(s)
      for (const id of ids) {
        if (on) n.add(id)
        else n.delete(id)
      }
      return n
    })

  const groups = [
    { title: 'Core', ids: palette.filter((b) => b.kind === 'fuel_cell' || b.kind === 'moderator').map((b) => b.id) },
    { title: 'Heat sinks', ids: palette.filter((b) => b.kind === 'heat_sink' && !b.active).map((b) => b.id) },
    { title: 'Active heat sinks', ids: palette.filter((b) => b.kind === 'heat_sink' && b.active).map((b) => b.id) },
  ]

  return (
    <Modal title="Auto-design" onClose={onClose} wide>
      <p className="muted">
        Searches for the highest output this size can reach with {fuelById(design.fuel)?.name ?? 'the selected fuel'} while staying stable (net heat at or below zero). Untick blocks you do not have or do
        not want. Results vary between runs, so run it a few times and keep the best.
      </p>
      <div className="row">
        <div className="seg">
          {(Object.keys(EFFORT) as (keyof typeof EFFORT)[]).map((k) => (
            <button key={k} className={effort === k ? 'on' : ''} onClick={() => setEffort(k)}>
              {EFFORT[k].label}
            </button>
          ))}
        </div>
        <div className="seg" title={hasCells ? '' : 'The design is empty, so it starts from scratch'}>
          <button className={start === 'scratch' ? 'on' : ''} onClick={() => setStart('scratch')}>
            From scratch
          </button>
          <button className={start === 'improve' ? 'on' : ''} disabled={!hasCells} onClick={() => setStart('improve')}>
            Improve current
          </button>
          <button className={start === 'fill' ? 'on' : ''} disabled={!hasCells} onClick={() => setStart('fill')}>
            Keep mine, fill gaps
          </button>
        </div>
      </div>
      <div className="allow-groups">
        {groups.map((g) => (
          <div key={g.title} className="allow-group">
            <div className="allow-head">
              <b>{g.title}</b>
              <button className="link" onClick={() => setGroup(g.ids, true)}>
                all
              </button>
              <button className="link" onClick={() => setGroup(g.ids, false)}>
                none
              </button>
            </div>
            <div className="allow-items">
              {g.ids.map((id) => (
                <label key={id} className={`allow-item ${allowed.has(id) ? 'on' : ''}`} title={blockById(id)?.name}>
                  <input type="checkbox" checked={allowed.has(id)} onChange={() => toggle(id)} />
                  <BlockIcon id={id} size={20} />
                  <span>{blockById(id)?.name.replace(/ Heat Sink$/, '').replace(/^Fission Reactor /, '').replace(/^Block of /, '')}</span>
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      {progress !== null && (
        <div className="progress">
          <div style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      )}
      {previewAnalysis && (
        <div className="preview-stats">
          <span>{previewAnalysis.structure.fuelCells} fuel cells</span>
          <span>{fmt(previewAnalysis.energy)} FE/t</span>
          {design.mode === 'steam' && <span>{fmt(previewAnalysis.steam)} mB/t steam</span>}
          <span>
            net {fmt(previewAnalysis.rates.netHeat, 1)} H/t {previewAnalysis.rates.netHeat <= 0 ? '(stable)' : '(unstable)'}
          </span>
        </div>
      )}
      <div className="actions">
        <button className="primary" onClick={run} disabled={progress !== null || !allowed.size}>
          {result ? 'Run again' : 'Run'}
        </button>
        <button disabled={!result} onClick={() => result && onApply({ ...result.design, name: design.name })}>
          Use this design
        </button>
      </div>
      {result && !result.stable && <div className="error">No stable layout was found with these blocks. Allow more heat sinks or a larger reactor.</div>}
    </Modal>
  )
}

export const SettingsDialog = ({ design, cfg, onClose, onProfile, onConfig }: { design: Design; cfg: ReactorConfig; onClose: () => void; onProfile: (p: ProfileId) => void; onConfig: (c: ReactorConfig) => void }) => {
  const fields: [keyof ReactorConfig, string][] = [
    ['heatCapacity', 'Base heat capacity'],
    ['heatMultiplier', 'Heat multiplier coefficient'],
    ['heatMultiplierCap', 'Collected heat multiplier cap'],
    ['moderatorFeMultiplier', 'Moderator FE bonus (%)'],
    ['moderatorHeatMultiplier', 'Moderator heat bonus (%)'],
    ['feGenerationMultiplier', 'FE generation multiplier'],
    ['generationMultiplier', 'Global generation multiplier (common.toml)'],
    ['boilingMult', 'Boiling rate (%)'],
    ['activeCoolantPerTick', 'Active sink coolant (mB/t)'],
    ['fuelHeatMultiplier', 'Fuel heat multiplier'],
    ['depletionMultiplier', 'Fuel depletion multiplier'],
  ]
  const changed = fields.some(([k]) => cfg[k] !== GAME.config[k])
  return (
    <Modal title="Settings" onClose={onClose} wide>
      <h3>Block set</h3>
      <div className="profiles">
        {(Object.keys(PROFILES) as ProfileId[]).map((p) => (
          <label key={p} className={`profile ${design.profile === p ? 'on' : ''}`}>
            <input type="radio" name="profile" checked={design.profile === p} onChange={() => onProfile(p)} />
            <div>
              <b>{PROFILES[p].label}</b>
              <div className="muted">{PROFILES[p].description}</div>
            </div>
          </label>
        ))}
      </div>
      <h3>NuclearCraft config</h3>
      <p className="muted">
        Defaults are read from the pack's <code>config/nuclearcraft</code> files. Change them here to plan for a server with different settings.
      </p>
      <div className="config-grid">
        {fields.map(([k, label]) => (
          <label key={k} className={`field ${cfg[k] !== GAME.config[k] ? 'changed' : ''}`}>
            {label}
            <input type="number" step="any" value={Number(cfg[k])} onChange={(e) => onConfig({ ...cfg, [k]: Number(e.target.value) })} />
          </label>
        ))}
      </div>
      <div className="actions">
        <button disabled={!changed} onClick={() => onConfig(GAME.config)}>
          Reset to pack values
        </button>
      </div>
      <h3>About</h3>
      <p className="muted">
        Rules and numbers come from {GAME.source.nuclearcraftJar} as installed in {GAME.source.pack}: heat sink placement rules, the validation order, fuel recipes, boiling recipes and the controller's heat,
        power and meltdown maths. Block textures are from NuclearCraft (MIT) and Modern Industrialization (MIT).
      </p>
    </Modal>
  )
}
