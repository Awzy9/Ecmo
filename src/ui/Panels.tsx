import { assemblyView, type Assembly, type AssemblyView } from '../scene/inspection.ts';
import { useState, useEffect, useRef } from 'react';
import { Graphs } from './Graphs.tsx';
import { useSim, useSimVersion, useView, setView } from '../sim/context.tsx';
import { PRESETS } from '../sim/presets.ts';
import { fmt } from '../format.ts';
import { MACHINE_CONTROLS } from '../sim/machineKeys.ts';
import { TOUR } from '../info/tour.ts';
import { NODES, EDGES } from '../info/schematic.ts';
import { PROBES, STATUS_LABEL, runProbe, direction, type Row } from '../info/causeEffect.ts';
import { INFO, STATUS_TEXT } from '../info/components.ts';
import type { FaultKey } from '../engine/types.ts';
import { CANNULATION_PRESETS, type CannulationConfig } from '../engine/recirculation.ts';
import chem from '../../docs/validation/results/chemistry.json';
import circ from '../../docs/validation/results/circuit.json';
import syst from '../../docs/validation/results/system.json';

function Slider({ label, value, min, max, step, unit, onChange, digits = 1, disabled = false, hint }: { label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void; digits?: number; disabled?: boolean; hint?: string }) {
  return (
    <div className="row" title={hint}>
      <label>{label}</label>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(parseFloat(e.target.value))} aria-label={label} />
      <output>{value.toFixed(digits)} {unit ?? ''}</output>
    </div>
  );
}
const KV = ({ rows }: { rows: [string, string][] }) => <div className="kv">{rows.map(([k, v]) => [<span key={k + 'k'}>{k}</span>, <span key={k + 'v'}>{v}</span>])}</div>;

function MachineTab({ alarmRequest }: { alarmRequest: number }) {
  const alarms = useRef<HTMLElement>(null);
  useEffect(() => { if (alarmRequest) alarms.current?.scrollIntoView({ block: 'start' }); }, [alarmRequest]);
  const sim = useSim(); useSimVersion(); const o = sim.latest, c = sim.engine.getInputs().controls, s = o.sensed;
  const focus = useView().focusCtl; const focusLabel = MACHINE_CONTROLS.find((x) => x.id === focus)?.label;
  const pc = (v: number | null) => (v == null ? '—' : (100 * v).toFixed(0) + ' %');
  return (
    <div className="pane">
      <h3>Controls (read-only)</h3>
      <KV rows={[['Pump speed', fmt(c.rpm, 0, 'rpm')], ['Sweep gas flow', fmt(c.sweepLpm, 1, 'L/min')], ['FdO₂', fmt(100 * c.fdo2, 0, '%')], ['Water temperature', fmt(c.waterTempC, 1, '°C')], ['Drainage clamp', c.clampDrain ? 'closed' : 'open'], ['Return clamp', c.clampReturn ? 'closed' : 'open']]} />
      <p className="note">Drag a knob (Shift = fine), use the touchscreen, or tap a clamp. The Controls menu beside playback also adjusts the workstation. Keyboard: <kbd>[</kbd> <kbd>]</kbd> choose a control ({focusLabel ?? 'none selected'}), <kbd>↑</kbd><kbd>↓</kbd> adjust (Shift = fine), <kbd>Space</kbd> toggles a clamp, <kbd>A</kbd> acknowledges alarms, <kbd>Esc</kbd> clears.</p>
      <h3>Circuit (sensed values)</h3>
      <KV rows={[['Blood flow', fmt(s.flowLpm, 2, 'L/min')], ['Pump speed (actual)', fmt(o.rpmActual, 0, 'rpm')], ['P1 drainage', fmt(s.drainagePressure, 0, 'mmHg')], ['P2 pre-oxygenator', fmt(s.preOxPressure, 0, 'mmHg')], ['P3 post-oxygenator', fmt(s.postOxPressure, 0, 'mmHg')], ['Oxygenator ΔP', fmt(s.oxygenatorDp, 1, 'mmHg')], ['Pre-ox / post-ox SO₂', `${pc(o.preOx.so2)} / ${pc(o.postOx.so2)}`], ['Post-ox PO₂', fmt(o.postOx.po2, 0, 'mmHg')], ['Membrane O₂ transfer', fmt(o.o2TransferMlMin, 0, 'mL/min')], ['Membrane CO₂ removal', fmt(o.co2RemovalMlMin, 0, 'mL/min')], ['Exhaust gas PCO₂', fmt(o.sweepExhaustPco2, 0, 'mmHg')], ['Recirculation (Fick est.)', fmt(o.recirculationFick, 2)], ['ECMO flow / CO', fmt(o.ecmoFlowOverCO, 2)], ['Vein patency', fmt(o.venousPatency, 2)]]} />
      <h3>Modelled body (fictional)</h3>
      <KV rows={[['PaO₂', fmt(o.arterial.po2, 0, 'mmHg')], ['PaCO₂', fmt(o.arterial.pco2, 1, 'mmHg')], ['Arterial pH', fmt(o.arterial.ph, 3)], ['SaO₂', pc(o.arterial.so2)], ['CaO₂ (O₂ content)', fmt(o.arterial.cO2, 1, 'mL/dL')], ['HCO₃⁻', fmt(o.hco3, 1, 'mmol/L')], ['Mixed venous SO₂', pc(o.venous.so2)], ['Mixed venous PO₂', fmt(o.venous.po2, 0, 'mmHg')], ['Cardiac output', fmt(o.cardiacOutputLpm, 2, 'L/min')], ['MAP', fmt(o.mapMmHg, 0, 'mmHg')], ['CVP', fmt(o.cvpMmHg, 1, 'mmHg')], ['DO₂', fmt(o.do2MlMin, 0, 'mL/min')], ['O₂ extraction', pc(o.o2ExtractionRatio)], ['Lactate', fmt(o.lactate, 1)], ['Body temperature', fmt(o.bodyTempC, 2, '°C')]]} />
      <p className="note">“—” means the quantity is not modelled or cannot be reliably calculated in this state.</p>
      <section ref={alarms} aria-label="Alarms"><h3>Alarms</h3>
      {o.alarms.filter((a) => a.active).length === 0 && <p className="note">No active alarms.</p>}
      {o.alarms.filter((a) => a.active).map((a) => <div key={a.id} className={`alarm ${a.severity} ${a.acknowledged ? 'ack' : ''}`}><b>{a.severity.toUpperCase()}</b> {a.label}{a.acknowledged ? ' (acknowledged)' : ''}</div>)}
      <button className="btn" onClick={() => sim.acknowledge()}>Acknowledge alarms</button></section>
      {o.outOfDomain.length > 0 && (<><h3>Model-domain warnings</h3>{o.outOfDomain.map((w) => <div className="warnbox" key={w}>{w}</div>)}</>)}
    </div>
  );
}

function LabTab() {
  const sim = useSim(); useSimVersion(); const l = sim.engine.getInputs().lab, set = (p: Partial<typeof l>) => sim.setLab(p);
  const coupled = l.hemodynamicMode === 'coupled';
  return (
    <div className="pane">
      <p className="note">Physiology laboratory. All settings are fictional model parameters; this is not a patient and nothing here is a recommendation. Changes act on the running model; use Compare to keep a reference twin.</p>
      <h3>Presets (parameter sets, not cases)</h3>
      <select className="sel" value={sim.preset.id} onChange={(e) => sim.load(PRESETS.find((p) => p.id === e.target.value)!)} aria-label="preset">{PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      <p className="note">{sim.preset.description}</p>
      <h3>Circulation</h3>
      <div className="row"><label>Hemodynamic mode</label><select className="sel" value={l.hemodynamicMode} onChange={(e) => set({ hemodynamicMode: e.target.value as 'fixed' | 'coupled' })}><option value="fixed">fixed cardiac output</option><option value="coupled">coupled (Guyton–Starling)</option></select><span /></div>
      <Slider label="Cardiac output" value={l.cardiacOutputLpm} min={2} max={12} step={0.1} unit="L/min" disabled={coupled} onChange={(v) => set({ cardiacOutputLpm: v })} hint="Used in fixed mode" />
      <Slider label="Contractility" value={l.contractility} min={0.3} max={2} step={0.05} digits={2} disabled={!coupled} onChange={(v) => set({ contractility: v })} hint="Coupled mode: scales the cardiac-function plateau" />
      <Slider label="Blood volume" value={l.bloodVolumeMl} min={3500} max={6500} step={50} unit="mL" digits={0} disabled={!coupled} onChange={(v) => set({ bloodVolumeMl: v })} hint="Coupled mode: sets mean systemic filling pressure (venous return) and drainage availability" />
      <Slider label="Venous-return resistance" value={l.venousReturnResistance} min={0.4} max={2} step={0.05} unit="mmHg·min/L" digits={2} disabled={!coupled} onChange={(v) => set({ venousReturnResistance: v })} />
      <Slider label="SVR" value={l.svrDyn} min={600} max={2400} step={50} unit="dyn·s/cm⁵" digits={0} onChange={(v) => set({ svrDyn: v })} hint="Affects mean arterial pressure only" />
      <h3>Metabolism and blood</h3>
      <Slider label="Hemoglobin" value={l.hb} min={5} max={18} step={0.1} unit="g/dL" onChange={(v) => set({ hb: v })} />
      <Slider label="VO₂" value={l.vo2} min={100} max={600} step={5} unit="mL/min" digits={0} onChange={(v) => set({ vo2: v })} />
      <Slider label="VCO₂" value={l.vco2} min={80} max={500} step={5} unit="mL/min" digits={0} onChange={(v) => set({ vco2: v })} />
      <Slider label="Base excess" value={l.baseExcess} min={-15} max={10} step={0.5} unit="mmol/L" onChange={(v) => set({ baseExcess: v })} />
      <h3>Native lung</h3>
      <Slider label="Shunt fraction" value={l.shunt} min={0} max={0.9} step={0.01} digits={2} onChange={(v) => set({ shunt: v })} />
      <Slider label="Lung function" value={l.lungFunction} min={0.05} max={1.2} step={0.01} digits={2} onChange={(v) => set({ lungFunction: v })} hint="Multiplier of normal O₂ diffusing capacity" />
      <Slider label="Minute ventilation" value={l.minuteVentilationLpm} min={0} max={15} step={0.1} unit="L/min" onChange={(v) => set({ minuteVentilationLpm: v })} />
      <Slider label="Dead-space fraction" value={l.deadSpaceFraction} min={0.1} max={0.9} step={0.01} digits={2} onChange={(v) => set({ deadSpaceFraction: v })} />
      <Slider label="Native FiO₂" value={100 * l.fio2} min={21} max={100} step={1} unit="%" digits={0} onChange={(v) => set({ fio2: v / 100 })} />
      <h3>ECMO interface</h3>
      <div className="row"><label>Recirculation model</label><span><select className="sel" style={{ width: 150 }} value={l.recirculationMode ?? 'fixed'} onChange={(e) => set({ recirculationMode: e.target.value as 'fixed' | 'mechanistic' })}><option value="fixed">Fixed fraction (set below)</option><option value="mechanistic">Mechanistic (cannulation, flow, CO)</option></select></span></div>
      {l.recirculationMode === 'mechanistic' && (<>
        <div className="row"><label>Cannulation</label><span><select className="sel" style={{ width: 150 }} value={(l.cannulation ?? CANNULATION_PRESETS['femoro-jugular']).config} onChange={(e) => set({ cannulation: CANNULATION_PRESETS[e.target.value as CannulationConfig] })}><option value="femoro-jugular">Femoro-jugular (two-site)</option><option value="jugulo-femoral">Jugulo-femoral (two-site)</option><option value="dual-lumen">Dual-lumen (single site)</option></select></span></div>
        <Slider label="Drain–return tip separation" value={(l.cannulation ?? CANNULATION_PRESETS['femoro-jugular']).tipSeparationCm} min={1} max={20} step={0.5} unit="cm" digits={1} onChange={(v) => set({ cannulation: { ...(l.cannulation ?? CANNULATION_PRESETS['femoro-jugular']), tipSeparationCm: v } })} hint="Assumed geometry (EQ-82); constants are assumptions, not validated" />
      </>)}
      <Slider label="Recirculation (base)" value={l.recirculation} min={0} max={0.6} step={0.01} digits={2} onChange={(v) => set({ recirculation: v })} hint="Fraction of pump flow re-drained; additionally forced when pump flow exceeds venous return" />
      <div className="row"><label>Drainage / return Fr</label><span><select className="sel" style={{ width: 70 }} value={l.drainFr} onChange={(e) => set({ drainFr: +e.target.value })}>{[17, 19, 21, 23, 25, 27, 29].map((f) => <option key={f}>{f}</option>)}</select>{' '}<select className="sel" style={{ width: 70 }} value={l.returnFr} onChange={(e) => set({ returnFr: +e.target.value })}>{[15, 17, 19, 21, 23].map((f) => <option key={f}>{f}</option>)}</select></span><span /></div>
      <Slider label="Oxygenator efficiency" value={l.oxygenatorEfficiency} min={0.1} max={1.5} step={0.05} digits={2} onChange={(v) => set({ oxygenatorEfficiency: v })} hint="Multiplier on membrane diffusing capacity (UI limited to 0.1–1.5)" />
    </div>
  );
}

const FAULTS: { k: FaultKey; label: string; kind: 'slider' | 'toggle'; desc: string }[] = [
  { k: 'circuitResistance', label: 'Increased circuit resistance', kind: 'slider', desc: 'Tubing resistance up to ×6 (kink/partial occlusion).' },
  { k: 'reducedVenousReturn', label: 'Reduced venous return', kind: 'slider', desc: 'Removes up to 50 % of circulating volume (relevant in coupled mode).' },
  { k: 'recirculation', label: 'Recirculation (cannula malposition)', kind: 'slider', desc: 'Adds to the recirculation fraction; flow, pressures unchanged, oxygenation falls.' },
  { k: 'oxygenatorObstruction', label: 'Oxygenator obstruction', kind: 'slider', desc: 'ΔP up to ×8 and membrane area shrinks.' },
  { k: 'membraneTransfer', label: 'Reduced membrane transfer', kind: 'slider', desc: 'Diffusing capacity down to −90 % with unchanged ΔP.' },
  { k: 'drainCannulaObstruction', label: 'Drainage cannula obstruction', kind: 'slider', desc: 'Lumen diameter down to −60 %: strongly negative P1.' },
  { k: 'sweepInterruption', label: 'Sweep gas interruption', kind: 'toggle', desc: 'Sweep flow forced to zero.' },
  { k: 'pumpInterruption', label: 'Pump interruption', kind: 'toggle', desc: 'Drive stops; rotor coasts down (τ = 0.8 s); reverse flow possible.' },
  { k: 'airInCircuit', label: 'Air in circuit (bubble flag)', kind: 'toggle', desc: 'Sets the bubble-detector alarm; air transport is not modelled.' },
  { k: 'pressureSensorDrift', label: 'Pressure sensor malfunction (drift)', kind: 'slider', desc: 'Adds up to ±50 mmHg to displayed pressures only (−1…+1).' },
  { k: 'flowSensorFailure', label: 'Flow sensor malfunction', kind: 'toggle', desc: 'Flow probe reads zero while the pump still pumps.' },
];
function FaultTab() {
  const sim = useSim(); useSimVersion(); const f = sim.faults;
  return (
    <div className="pane">
      <div className="warnbox">Fault models are <b>simplified, qualitative</b> parameter changes for exploring cause and effect. They are not validated reproductions of real failures.</div>
      {FAULTS.map((x) => (
        <div className="fault" key={x.k}>
          <div className="t"><span>{x.label}</span><span className="pill S">simplified</span></div>
          <div className="note">{x.desc}</div>
          {x.kind === 'toggle' ? <label><input type="checkbox" checked={f[x.k] > 0.5} onChange={(e) => sim.setFault(x.k, e.target.checked ? 1 : 0)} /> active</label>
            : <Slider label="severity" value={f[x.k]} min={x.k === 'pressureSensorDrift' ? -1 : 0} max={1} step={0.05} digits={2} onChange={(v) => sim.setFault(x.k, v)} />}
        </div>
      ))}
      <button className="btn" onClick={() => FAULTS.forEach((x) => sim.setFault(x.k, 0))}>Clear all faults</button>
    </div>
  );
}

const ASSEMBLY_VIEWS: { id: AssemblyView; label: string }[] = [
  { id: 'assembled', label: 'Assembled' }, { id: 'cutaway', label: 'Cutaway' }, { id: 'exploded', label: 'Exploded' },
];

function AssemblyControls({ assembly }: { assembly: Assembly }) {
  const { cutaway, explode } = useView();
  const mode = assemblyView(assembly, assembly, cutaway, explode);
  const notes = assembly === 'pump'
    ? { assembled: 'Follow the inlet into the clear cover and find the outlet on its rim.', cutaway: 'The near wall is cut away to show the complete impeller and its vanes.', exploded: 'The drive, impeller and clear cover are separated along the pump shaft.' }
    : { assembled: 'Find the blood ports, gas ports and water connections on the oxygenator.', cutaway: 'The near wall and caps are cut away to expose the fibres and central heat-exchanger core.', exploded: 'The end caps and potting pull back while the clear housing moves forward, leaving the fibre pack visible.' };
  return <section aria-label="Assembly views">
    <div className="tour-actions" role="group" aria-label="3D assembly view">
      {ASSEMBLY_VIEWS.map(({ id, label }) => <button key={id} className="btn" type="button"
        aria-pressed={mode === id}
        onClick={() => setView({ camera: assembly, focus: true, cutaway: id === 'cutaway', explode: id === 'exploded' })}>{label}</button>)}
    </div>
    <p className="note">{notes[mode]}</p>
  </section>;
}

function InspectTab() {
  const sim = useSim(); useSimVersion(); const v = useView(); const info = v.selected ? INFO[v.selected] : null;
  const picker = <label className="part-picker">Component<select className="sel" value={v.selected ?? ''} onChange={(event) => {
    const selected = event.target.value || null;
    setView({ selected, focus: !!selected });
  }}><option value="">Choose a component</option>
    {Object.entries(INFO).map(([id, part]) => <option key={id} value={id}>{part.title}</option>)}
  </select></label>;
  if (!info) return <div className="pane">{picker}<p className="note">Choose a component here or tap it on the machine to inspect its function, internals and live values.</p></div>;
  const ctl = sim.engine.getInputs().controls;
  return (
    <div className="pane">
      {picker}
      <h3>{info.title}<span className={`pill ${info.status === 'A' ? 'S' : info.status}`} title={STATUS_TEXT[info.status]}>{info.status === 'V' ? 'validated eq.' : info.status === 'S' ? 'simplified' : info.status === 'E' ? 'experimental' : info.status === 'C' ? 'calibrated' : 'asset'}</span></h3>
      <p>{info.function}</p>
      {info.live(sim.latest, ctl).length > 0 && (<><h3>Live values</h3><KV rows={info.live(sim.latest, ctl)} /></>)}
      <h3>Internals</h3><p>{info.internals}</p>
      {(v.selected === 'pump' || v.selected === 'oxygenator') && <AssemblyControls assembly={v.selected} />}
      {info.equations.length > 0 && (<><h3>Equations</h3>{info.equations.map((e) => <code className="eq" key={e.id + e.text}><b>{e.id}</b> {e.text}</code>)}</>)}
      <h3>Relationships</h3><p>{info.relations}</p>
      <h3>Limitations</h3><p>{info.limitations}</p>
      <h3>Abnormal behaviour</h3><p>{info.abnormal}</p>
      {info.refs.length > 0 && (<><h3>References</h3><ul>{info.refs.map((r) => <li key={r}>{r}</li>)}</ul></>)}
      <p className="note">{STATUS_TEXT[info.status]}. Equation IDs: PHYSIOLOGY_MODEL.md, CIRCUIT_MODEL.md.</p>
    </div>
  );
}

function ValidationTab() {
  const all = [...(chem as any).results, ...(circ as any).results, ...(syst as any).results] as { id: string; title: string; cls: string; pass: boolean; known?: boolean; actual: string; expected: string; errPct: number | null }[];
  const np = all.filter((r) => r.pass).length, kf = all.filter((r) => !r.pass && r.known), cal = all.filter((r) => r.cls === 'CALIBRATION');
  return (
    <div className="pane">
      <div className="warnbox"><b>Not clinically validated.</b> These are software checks of a simplified, fictional model against published equations and data. Independent review by an ECMO physician and a perfusionist is required before any public release.</div>
      <KV rows={[['Recorded checks', String(all.length)], ['Pass', String(np)], ['Known fails (declared)', String(kf.length)], ['Calibration items (not validation)', String(cal.length)]]} />
      <h3>Declared discrepancies</h3>
      {kf.map((r) => <div className="fault" key={r.id}><b>{r.id}</b> {r.title}<div className="note">model {r.actual} · expected {r.expected}{r.errPct != null ? ` · error ${r.errPct.toFixed(1)} %` : ''}</div></div>)}
      <h3>Calibrated parameters</h3>
      {cal.map((r) => <div className="fault" key={r.id}><b>{r.id}</b> {r.title}<div className="note">model {r.actual} · target {r.expected}</div></div>)}
      <p className="note">Full actual-vs-expected tables, graphs and sources: <code>docs/validation/VALIDATION_REPORT.md</code>. “Passing” in the IDENT / CONSERVE classes is mathematical consistency, not physiological accuracy.</p>
    </div>
  );
}


function WhatChanges() {
  const sim = useSim(); const [pid, setPid] = useState(PROBES[0].id); const [rows, setRows] = useState<Row[] | null>(null); const [busy, setBusy] = useState(false);
  const run = () => { setBusy(true); setRows(null); window.setTimeout(() => { setRows(runProbe(sim.engine.getInputs(), PROBES.find((p) => p.id === pid)!)); setBusy(false); }, 40); }; // two steady-state solves block the UI for a few seconds: show the busy state first
  return (
    <div>
      <h3>What changes in the model?</h3>
      <p className="note">Pick a change. The model is run to steady state twice from the current settings (with and without the change) and the engine outputs are compared. Nothing is assumed in advance, so plateaus and exceptions show as they occur. Your machine settings are not touched.</p>
      <div className="probe-controls">
        <select className="sel" aria-label="Model change" value={pid} onChange={(e) => { setPid(e.target.value); setRows(null); }}>{PROBES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
        <button className="btn" disabled={busy} onClick={run}>{busy ? 'Computing…' : 'Compare'}</button>
      </div>
      {rows && <table className="kvt" style={{ width: '100%', marginTop: 6, fontSize: 12 }}><tbody>
        {rows.map((r) => <tr key={r.label} title={`${r.stage} — ${STATUS_LABEL[r.status]}`}><td>{r.label}</td><td>{fmt(r.before, r.digits, r.unit)}</td><td>{direction(r)}</td><td>{fmt(r.after, r.digits, r.unit)}</td><td className="note">{r.status}</td></tr>)}
      </tbody></table>}
      {rows && <p className="note">Steady-state values before → after, other settings held. Right column: model status (V checked against a published relation, S simplified, C contains calibrated parameters, E experimental). Hover a row for the model stage. A model result, not a clinical expectation.</p>}
    </div>
  );
}

function OxProfile() {
  const o = useSim().latest; const p = o.oxProfile;
  if (!p) return <p className="note">Blood PO₂/PCO₂ along the membrane: — (no blood flow)</p>;
  const W = 300, H = 110, X = (i: number) => 34 + (i / (p.po2.length - 1)) * (W - 68);
  const line = (v: number[], lo: number, hi: number) => v.map((y, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${(H - 18 - ((y - lo) / Math.max(hi - lo, 1e-6)) * (H - 34)).toFixed(1)}`).join(' ');
  const r = (v: number[]) => [Math.min(...v), Math.max(...v)];
  const [a, b] = r(p.po2), [c, d] = r(p.pco2);
  return (
    <div>
      <h3>Blood gas along the membrane (model slices)</h3>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 360 }} role="img" aria-label="Blood PO2 and PCO2 from oxygenator inlet to outlet">
        <path d={line(p.po2, a, b)} fill="none" stroke="#ad6323" strokeWidth="2" /><path d={line(p.pco2, c, d)} fill="none" stroke="#187681" strokeWidth="2" strokeDasharray="4 3" />
        <text x="2" y="12" fontSize="9" fill="#96520d">PO₂ {b.toFixed(0)}</text><text x="2" y={H - 20} fontSize="9" fill="#96520d">{a.toFixed(0)}</text>
        <text x={W - 2} y="12" fontSize="9" fill="#146d79" textAnchor="end">PCO₂ {d.toFixed(1)}</text><text x={W - 2} y={H - 20} fontSize="9" fill="#146d79" textAnchor="end">{c.toFixed(1)}</text>
        <text x="34" y={H - 4} fontSize="9" fill="#50646a">blood inlet</text><text x={W - 34} y={H - 4} fontSize="9" fill="#50646a" textAnchor="end">blood outlet</text>
      </svg>
      <p className="note">Solid: PO₂, dashed: PCO₂ (mmHg, each on its own scale, min–max shown at the sides). From the engine’s {p.po2.length - 1}-slice crossflow membrane model (calibrated parameters); it describes the model, not real fibre geometry. PCO₂ can rise at first because oxygenating haemoglobin releases CO₂ (Haldane effect) before gas removal lowers it.</p>
    </div>
  );
}

function Schematic() {
  const sim = useSim(); const o = sim.latest; const c = sim.engine.getInputs().controls;
  const W = 330, bw = 74, bh = 40, gx = (W - 4 * bw) / 3, pos = (n: typeof NODES[number]) => ({ x: n.col * (bw + gx), y: 14 + n.row * 54 });
  const at = (id: string) => pos(NODES.find((n) => n.id === id)!);
  return (
    <div>
      <h3>Linked cause–effect map</h3>
      <svg viewBox={`0 0 ${W} 232`} style={{ width: '100%', maxWidth: 380 }} role="img" aria-label="Which model quantities feed which">
        {['Settings', 'Circuit', 'Membrane', 'Blood / body'].map((t, i) => <text key={t} x={i * (bw + gx) + bw / 2} y="8" fontSize="8" fill="#50646a" textAnchor="middle">{t}</text>)}
        {EDGES.map((e) => { const a = at(e.from), b = at(e.to); return <line key={e.from + e.to} x1={a.x + bw} y1={a.y + bh / 2} x2={b.x} y2={b.y + bh / 2} stroke="#5d7a8c" strokeWidth="1"><title>{e.eq}</title></line>; })}
        {NODES.map((n) => { const p = pos(n); return (
          <g key={n.id} transform={`translate(${p.x},${p.y})`}><title>{`${n.label} — model status ${n.status}`}</title>
            <rect width={bw} height={bh} rx="4" fill="#eff5f3" stroke="#9bbdb5" />
            <text x={bw / 2} y="14" fontSize="7.5" fill="#285653" textAnchor="middle">{n.label}</text>
            <text x={bw / 2} y="29" fontSize="10" fontWeight="bold" fill="#203533" textAnchor="middle">{fmt(n.get(o, c), n.digits, n.unit)}</text>
            <text x={bw - 4} y="37" fontSize="7" fill="#96520d" textAnchor="end">{n.status}</text>
          </g>); })}
      </svg>
      <p className="note">Values are live engine outputs. A line means one quantity enters the calculation of the other (hover for the equation); it says nothing about the size or direction of a change. Use “What changes” for the measured response. Status: S simplified, C contains calibrated parameters.</p>
    </div>
  );
}

/** Right-atrium recirculation schematic (EXPERIMENTAL, not anatomy). Distances on the axis are the model's tip separation and capture radius (EQ-81/82) drawn at one common scale;
 *  band widths are the direct-capture fraction and the engine's recirculation. Available only when the mechanistic recirculation model is selected. */
function AccessSchematic() {
  const o = useSim().latest; const m = o.raModel; const pat = o.venousPatency;
  if (!m) return (<div><h3>Right-atrium recirculation schematic (experimental)</h3><p className="note">Shown when “Mechanistic” is selected as the recirculation model in the Lab tab. The fixed-fraction model has no geometry to draw.</p></div>);
  const X0 = 20, X1 = 280, scale = 12, cy = 60;                                  // 12 px per cm
  const dx = X0 + 30, rx = Math.min(dx + m.tipSeparationCm * scale, X1);         // drain tip at dx, return tip at dx + separation
  const capR = Math.min(m.captureRadiusCm * scale, 60);
  const half = 14 + 14 * Math.min(Math.max(pat, 0), 1);
  return (
    <div>
      <h3>Right-atrium recirculation schematic (experimental)</h3>
      <svg viewBox="0 0 300 132" style={{ width: '100%', maxWidth: 360 }} role="img" aria-label="Schematic of drainage and return tip separation and capture radius">
        <rect x={X0} y={cy - half} width={X1 - X0} height={2 * half} rx="10" fill="#f5e6ea" stroke="#ad7488" />
        <circle cx={dx} cy={cy} r={capR} fill="#146d79" opacity="0.12" stroke="#187681" strokeDasharray="3 3" />
        <line x1={X0} y1={cy + 5} x2={dx} y2={cy + 5} stroke="#187681" strokeWidth="5" /><text x={dx} y={cy + half + 12} fontSize="9" fill="#146d79" textAnchor="middle">drain ports</text>
        <line x1={X0} y1={cy - 5} x2={rx} y2={cy - 5} stroke="#ad6323" strokeWidth="5" /><text x={rx} y={cy - half - 4} fontSize="9" fill="#96520d" textAnchor="middle">return jet outlet</text>
        <path d={`M${rx},${cy - 5} C${rx - 10},${cy - 5} ${dx + 10},${cy + 3} ${dx},${cy + 3}`} fill="none" stroke="#ffd36b" strokeWidth={1 + 8 * m.directCapture} opacity="0.85" />
        <line x1={dx} y1="112" x2={rx} y2="112" stroke="#cdd" /><text x={(dx + rx) / 2} y="124" fontSize="9" fill="#cdd" textAnchor="middle">tip separation {fmt(m.tipSeparationCm, 1, 'cm')} · capture radius {fmt(m.captureRadiusCm, 1, 'cm')}</text>
      </svg>
      <div className="kv"><span>Configuration</span><span>{m.config}</span><span>Direct jet capture (EQ-82)</span><span>{fmt(m.directCapture, 2)}</span><span>Return share of RA pool (EQ-83)</span><span>{fmt(m.poolShare, 2)}</span><span>Recirculation (EQ-84)</span><span>{fmt(m.recirculation, 2)}</span></div>
      <p className="note">Experimental, qualitative only; not anatomy and not to scale in the other dimension. Distances, the dashed capture circle and the yellow band come from the engine’s assumed coefficients (RC0, vein share, tip separation; see CIRCUIT_MODEL.md and the R7 sensitivity ranges). The final recirculation also includes any fault and the venous-return limit.</p>
    </div>
  );
}

function TourTab() {
  const sim = useSim(); useSimVersion(); const o = sim.latest;
  const [i, setI] = useState(0); const [snap, setSnap] = useState<(number | null)[] | null>(null); const step = TOUR[i];
  const go = (k: number) => { const n = (k + TOUR.length) % TOUR.length; setI(n); setSnap(null); setView({ camera: TOUR[n].camera, selected: TOUR[n].part, focus: false }); };
  const vals = step.watch.map((w) => w.get(o));
  return (
    <div className="pane">
      <h3>Guided tour · step {i + 1} of {TOUR.length}</h3>
      <progress className="tour-progress" aria-label="Tour progress" value={i + 1} max={TOUR.length} />
      <p className="note">Illustration for learning, using a fictional model and a generic machine. Not clinical guidance.</p>
      <h3>{step.title}</h3>
      <p>{step.text}</p>
      <p className="note"><b>To explore:</b> {step.control}. Press “Snapshot”, change the control on the 3D machine, and compare.</p>
      <h3>Live values from the model</h3>
      <div className="kv">{step.watch.map((w, k) => [<span key={w.label + 'k'}>{w.label}</span>, <span key={w.label + 'v'}>{fmt(vals[k], w.digits, w.unit)}{snap && vals[k] != null && snap[k] != null ? `   (Δ ${((vals[k] as number) - (snap[k] as number) >= 0 ? '+' : '') + ((vals[k] as number) - (snap[k] as number)).toFixed(w.digits)} since snapshot)` : ''}</span>])}</div>
      <div className="tour-actions">
        <button className="btn" onClick={() => go(i - 1)}>◀ Back</button>
        <button className="btn" onClick={() => go(i + 1)}>Next ▶</button>
        <button className={`btn ${snap ? 'on' : ''}`} onClick={() => setSnap(snap ? null : vals)}>{snap ? 'Clear snapshot' : 'Snapshot'}</button>
        <button className="btn" onClick={() => setView({ camera: step.camera, selected: step.part, focus: true })}>Focus part</button>
      </div>
      {step.id === 'oxy' && <OxProfile />}
      {(step.id === 'drain' || step.id === 'return') && <AccessSchematic />}
      <Schematic />
      <WhatChanges />
      <p className="note">“—” means the quantity is not modelled or cannot be reliably calculated in this state. Differences are computed from the same engine outputs; no outcome is assumed.</p>
    </div>
  );
}

/** True at phone width, where the graphs live in a drawer tab instead of under the 3D view. */
export function usePhone(): boolean {
  const q = '(max-width:700px), (pointer:coarse) and (max-height:520px) and (max-width:1000px)'; const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const mq = window.matchMedia(q); const f = () => setM(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); }, []);
  return m;
}
const TABS = [
  { id: 'machine', label: 'Machine' }, { id: 'inspect', label: 'Inspect' }, { id: 'tour', label: 'Tour' },
  { id: 'graphs', label: 'Graphs' }, { id: 'lab', label: 'Physiology' }, { id: 'fault', label: 'Faults' },
  { id: 'valid', label: 'Validation' },
] as const;
type PanelTab = typeof TABS[number]['id'];

export function SidePanel({ alarmRequest, tutorialActive }: { alarmRequest: number; tutorialActive: boolean }) {
  const phone = usePhone();
  const [tab, setTab] = useState<PanelTab>('machine');
  const [drawer, setDrawer] = useState<'closed' | 'half' | 'expanded'>('closed');
  const [more, setMore] = useState(false);
  const [showAlarms, setShowAlarms] = useState(false);
  const { selected, camera } = useView();
  const previous = useRef(selected);
  useEffect(() => {
    if (selected && previous.current !== selected) {
      setTab((current) => current === 'tour' ? current : 'inspect');
      if (phone && !tutorialActive && camera !== 'circuit' && camera !== 'sensors') setDrawer((current) => current === 'closed' ? 'half' : current);
    }
    previous.current = selected;
  }, [selected, phone, camera, tutorialActive]);
  useEffect(() => { if (tutorialActive) setDrawer('closed'); }, [tutorialActive]);
  useEffect(() => {
    if (alarmRequest) {
      setTab('machine');
      setDrawer('half');
      setShowAlarms(true);
    }
  }, [alarmRequest]);
  const changeTab = (id: PanelTab) => {
    setDrawer((current) => phone && current !== 'closed' && tab === id ? 'closed' : 'half');
    setTab(id);
    setMore(false);
    setShowAlarms(false);
  };
  const tabs = TABS.filter(({ id }) => phone ? ['machine', 'inspect', 'tour', 'graphs'].includes(id) : id !== 'graphs');
  return (
    <aside className={`side drawer-${drawer}`} aria-label="Laboratory tools">
      <div className="drawer-heading">
        <span>{TABS.find(({ id }) => id === tab)?.label}</span>
        <button className="btn" onClick={() => setDrawer(drawer === 'expanded' ? 'half' : 'expanded')}>{drawer === 'expanded' ? 'Shrink' : 'Expand'}</button>
        <button className="btn" onClick={() => setDrawer('closed')}>Close</button>
      </div>
      <div className="tabs" role="tablist" aria-label="Side panel">
        {tabs.map(({ id, label }) => <button key={id} role="tab" aria-selected={tab === id} className={`tab ${tab === id ? 'on' : ''}`} onClick={() => changeTab(id)}>{label}</button>)}
        {phone && <button className={`tab ${more || ['lab', 'fault', 'valid'].includes(tab) ? 'on' : ''}`} aria-expanded={more} onClick={() => setMore(!more)}>More</button>}
      </div>
      {phone && more && <div className="mobile-more" role="tablist" aria-label="More laboratory tools">{TABS.slice(4).map(({ id, label }) => <button key={id} className="btn" role="tab" aria-selected={tab === id} onClick={() => changeTab(id)}>{label}</button>)}</div>}
      <div className="panel-body" role="tabpanel" aria-label={TABS.find(({ id }) => id === tab)?.label}>
        {tab === 'machine' && <MachineTab alarmRequest={showAlarms ? alarmRequest : 0} />}{tab === 'tour' && <TourTab />}{tab === 'inspect' && <InspectTab />}{tab === 'lab' && <LabTab />}{tab === 'fault' && <FaultTab />}{tab === 'valid' && <ValidationTab />}{tab === 'graphs' && phone && <div className="pane gpane"><Graphs /></div>}
      </div>
    </aside>
  );
}
