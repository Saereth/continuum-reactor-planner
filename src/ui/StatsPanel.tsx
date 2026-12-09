import { useMemo } from 'react'
import { GAME, PROFILES, blockById, fluidLabel } from '../sim/gameData'
import { blockCounts, shellCounts, type Design } from '../sim/design'
import { fmt, type Analysis } from '../sim/reactor'
import { formatDuration, simulateTimeline } from '../sim/timeline'
import { BlockIcon, TextureIcon } from './BlockIcon'
import { Chart } from './Chart'
import { FuelPicker } from './FuelPicker'

interface Props {
  design: Design
  analysis: Analysis
  onChange: (patch: Partial<Design>) => void
}

const Stat = ({ label, value, unit, tone, hint }: { label: string; value: string; unit?: string; tone?: string; hint?: string }) => (
  <div className={`stat ${tone ?? ''}`} title={hint}>
    <div className="stat-label">{label}</div>
    <div className="stat-value">
      {value}
      {unit && <span className="unit">{unit}</span>}
    </div>
  </div>
)

export const StatsPanel = ({ design, analysis: a, onChange }: Props) => {
  const timeline = useMemo(() => simulateTimeline(a), [a])
  const outage = useMemo(() => (a.coolantDemand.length ? simulateTimeline(a, { coolantSupplied: false, maxSamples: 2 }) : null), [a])
  const profile = PROFILES[design.profile]
  const running = !!a.op.fuel && a.structure.fuelCells > 0
  const s = a.structure
  const steamMode = design.mode === 'steam'
  const meltdown = timeline.meltdownTick
  const counts = useMemo(() => blockCounts(design), [design])
  const shell = shellCounts(design)

  let banner: { tone: string; title: string; text: string }
  if (!running) banner = { tone: 'idle', title: 'Not running', text: s.fuelCells === 0 ? 'Place at least one fuel cell.' : 'Choose a fuel.' }
  else if (timeline.stable)
    banner = {
      tone: 'ok',
      title: 'Stable',
      text: Math.abs(a.rates.netHeat) < 0.05 ? 'Cooling exactly matches heat, so efficiency is at its peak.' : `${fmt(-a.rates.netHeat, 1)} H/t of spare cooling.`,
    }
  else banner = { tone: 'bad', title: `Meltdown in ${formatDuration(meltdown)}`, text: `Heat builds by ${fmt(a.rates.netHeat, 1)} H/t at full power.` }

  return (
    <aside className="stats">
      <section className="panel">
        <h2>Fuel and operation</h2>
        <FuelPicker value={design.fuel} onChange={(fuel) => onChange({ fuel })} />
        {a.op.fuel && (
          <div className="fuel-facts">
            <span>{a.op.fuel.heat} H/t base heat</span>
            <span>{a.op.fuel.power} FE/t base power</span>
            <span>{formatDuration(a.op.fuel.processTime * a.cfg.depletionMultiplier)} per item in one cell</span>
          </div>
        )}
        <div className="row">
          <div className="seg">
            <button className={!steamMode ? 'on' : ''} onClick={() => onChange({ mode: 'energy' })}>
              Energy
            </button>
            <button className={steamMode ? 'on' : ''} onClick={() => onChange({ mode: 'steam' })} disabled={!a.cfg.supportsBoiling}>
              Boiling
            </button>
          </div>
          <label className="moderation" title="Moderation level, set over a computer (ComputerCraft or OpenComputers). Scales heat and output.">
            Moderation
            <input type="range" min={0} max={100} value={design.moderation} onChange={(e) => onChange({ moderation: Number(e.target.value) })} />
            <span className="mono">{design.moderation}%</span>
          </label>
        </div>
        {steamMode && (
          <label className="field">
            Coolant to boil
            <select value={design.boiling} onChange={(e) => onChange({ boiling: e.target.value })}>
              {profile.boiling.map((r) => (
                <option key={r.id} value={r.id}>
                  {fluidLabel(r.input)} → {fluidLabel(r.output)} ({r.heatRequired} H per {r.inputAmount} mB)
                  {profile.boilingIssues[r.id] ? ' (broken in pack)' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>

      <section className={`banner ${banner.tone}`}>
        <div className="banner-title">{banner.title}</div>
        <div className="banner-text">{banner.text}</div>
      </section>

      <section className="panel">
        <h2>Output</h2>
        <div className="stat-grid">
          {!steamMode ? (
            <Stat label="Power" value={fmt(a.energy)} unit="FE/t" tone="good" hint="Generated while the reactor is cool. Output climbs as stored heat rises." />
          ) : (
            <>
              <Stat label={a.op.boiling ? fluidLabel(a.op.boiling.output) : 'Steam'} value={fmt(a.steam)} unit="mB/t" tone="good" />
              <Stat label={a.op.boiling ? `${fluidLabel(a.op.boiling.input)} in` : 'Coolant in'} value={fmt(a.boilingInput)} unit="mB/t" />
              {a.feFromTurbine > 0 && (
                <Stat label="Turbine power" value={fmt(a.feFromTurbine)} unit="FE/t" hint={`At ${GAME.steamTurbine?.fePerMb} FE per mB in a NuclearCraft Steam Turbine, as the pack sets it.`} />
              )}
            </>
          )}
          <Stat label="Efficiency" value={`${fmt(a.rates.heatMult * 100)}%`} hint="Heat multiplier: 100% when cooling exactly matches heat, lower when over-cooled." />
          {!steamMode && !timeline.stable && running && <Stat label="Peak before meltdown" value={fmt(timeline.peakEnergy)} unit="FE/t" tone="warn" />}
          {!steamMode && !timeline.stable && running && meltdown !== null && meltdown <= timeline.horizonTicks && (
            <Stat label="Total before meltdown" value={compactFe(timeline.totalEnergy)} unit="FE" />
          )}
        </div>
      </section>

      <section className="panel">
        <h2>Heat</h2>
        <div className="stat-grid">
          <Stat label="Heat" value={fmt(a.rates.heatPerTick, 1)} unit="H/t" />
          <Stat label="Cooling" value={fmt(a.rates.cooling, 1)} unit="H/t" />
          <Stat label="Net" value={`${a.rates.netHeat > 0 ? '+' : ''}${fmt(a.rates.netHeat, 1)}`} unit="H/t" tone={a.rates.netHeat > 0 ? 'bad' : 'good'} />
          <Stat label="Heat capacity" value={compactFe(a.rates.capacity)} unit="H" hint="Meltdown happens when stored heat passes this. Larger reactors hold more." />
          <Stat label="Meltdown" value={running ? formatDuration(meltdown) : 'n/a'} tone={meltdown !== null ? 'bad' : 'good'} />
          {outage && running && (
            <Stat
              label="If coolant runs out"
              value={formatDuration(outage.meltdownTick)}
              tone={outage.meltdownTick !== null ? 'warn' : 'good'}
              hint="Active heat sinks give no cooling while their tank holds less than they need each tick."
            />
          )}
        </div>
        {running && <Chart timeline={timeline} outputKey={steamMode ? 'steam' : 'energy'} outputLabel={steamMode ? 'Steam mB/t' : 'Power FE/t'} />}
      </section>

      <section className="panel">
        <h2>Fuel use</h2>
        <div className="stat-grid">
          <Stat label="Each fuel item lasts" value={running ? formatDuration(a.fuelTicksPerItem) : 'n/a'} hint="One item feeds every fuel cell. More cells and a higher multiplier burn it faster." />
          <Stat label="Fuel per hour" value={running ? fmt(a.fuelItemsPerHour, 2) : '0'} unit="items" />
          {!steamMode && <Stat label="Energy per fuel item" value={running && Number.isFinite(a.fuelTicksPerItem) ? compactFe(a.energy * a.fuelTicksPerItem) : 'n/a'} unit="FE" />}
          <Stat label="Fuel cells" value={String(s.fuelCells)} />
          <Stat label="Heat / power mult" value={`${fmt(s.cellsHeatMult + s.moderatorsHeatMult, 2)} / ${fmt(s.cellsEnergyMult + s.moderatorsEnergyMult, 2)}`} />
        </div>
        {a.op.fuel?.depleted && (
          <div className="note">
            Leaves <b>{a.op.fuel.depletedName ?? fluidLabel(a.op.fuel.depleted)}</b> in the output slot.
          </div>
        )}
      </section>

      {(s.irradiators > 0 || s.irradiationLines > 0) && (
        <section className="panel">
          <h2>Irradiation</h2>
          <div className="stat-grid">
            <Stat label="Lines" value={String(s.irradiationLines)} />
            <Stat label="Effective lines" value={String(s.effectiveIrradiation)} hint="Pile-driver chambers count five times per line." />
            <Stat label="Flux" value={fmt(a.flux)} hint="Irradiative flux reported by the controller, used by the irradiator." />
            <Stat label="Added heat" value={fmt(s.irradiationLines * 15)} unit="H/t" />
          </div>
        </section>
      )}

      {a.coolantDemand.length > 0 && (
        <section className="panel">
          <h2>Active coolant</h2>
          <table className="table">
            <tbody>
              {a.coolantDemand.map((c) => (
                <tr key={c.coolant}>
                  <td>{c.fluidName}</td>
                  <td className="num">{c.sinks} sinks</td>
                  <td className="num">{fmt(c.mbPerTick)} mB/t</td>
                  <td className="num">{fmt(c.cooling)} H/t</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="note">Feed each coolant through a Reactor Port. A sink type only cools while its tank holds its full per-tick amount.</div>
        </section>
      )}

      {a.warnings.length > 0 && (
        <section className="panel">
          <h2>Checks</h2>
          <ul className="warnings">
            {a.warnings.map((w, i) => (
              <li key={i} className={w.level}>
                {w.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel">
        <h2>Bill of materials</h2>
        <table className="table bom">
          <tbody>
            {[...counts.entries()]
              .sort((x, y) => y[1] - x[1])
              .map(([id, n]) => (
                <tr key={id}>
                  <td>
                    <BlockIcon id={id} size={16} /> {blockById(id)?.name ?? id}
                  </td>
                  <td className="num">{n}</td>
                </tr>
              ))}
            <tr className="sub">
              <td>
                <TextureIcon texture={GAME.shell.casing} size={16} /> Reactor Casing (edges)
              </td>
              <td className="num">{shell.edges}</td>
            </tr>
            <tr className="sub">
              <td>
                <TextureIcon texture={GAME.shell.glass} size={16} /> Casing or Glass (walls)
              </td>
              <td className="num">{shell.faces - 2}</td>
            </tr>
            <tr className="sub">
              <td>
                <TextureIcon texture={GAME.icons.controller} size={16} /> Controller and Port (on a wall)
              </td>
              <td className="num">1 + 1</td>
            </tr>
          </tbody>
        </table>
        <div className="note">
          Outer size {a.outer.join(' × ')}. Edges must be Reactor Casing; walls can be casing or glass. Ports carry fuel in, depleted fuel out, energy and fluids.
        </div>
      </section>
    </aside>
  )
}

const compactFe = (v: number): string => {
  if (!Number.isFinite(v)) return '∞'
  if (v >= 1e12) return `${(v / 1e12).toFixed(2)}T`
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}G`
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}k`
  return fmt(v)
}
