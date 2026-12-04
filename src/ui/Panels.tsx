import { useState } from 'react';
import { useSim, useSimVersion, useView, setView } from '../sim/context.tsx';
import { PRESETS } from '../sim/presets.ts';
import { fmt } from '../format.ts';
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

function MachineTab() {
  const sim = useSim(); useSimVersion(); const o = sim.latest, c = sim.engine.getInputs().controls, s = o.sensed;
  const pc = (v: number | null) => (v == null ? '—' : (100 * v).toFixed(0) + ' %');
  return (
    <div className="pane">
      <h3>Controls</h3>
      <Slider label="Pump speed" value={c.rpm} min={0} max={5000} step={10} unit="rpm" digits={0} onChange={(v) => sim.setControls({ rpm: v })} />
      <Slider label="Sweep gas flow" value={c.sweepLpm} min={0} max={15} step={0.1} unit="L/min" onChange={(v) => sim.setControls({ sweepLpm: v })} />
      <Slider label="FdO₂" value={100 * c.fdo2} min={21} max={100} step={1} unit="%" digits={0} onChange={(v) => sim.setControls({ fdo2: v / 100 })} />
      <Slider label="Water temperature" value={c.waterTempC} min={10} max={42} step={0.5} unit="°C" onChange={(v) => sim.setControls({ waterTempC: v })} />
      <div className="row"><label>Clamps</label><span><label><input type="checkbox" checked={c.clampDrain} onChange={(e) => sim.setControls({ clampDrain: e.target.checked })} /> drainage</label>{' '}<label><input type="checkbox" checked={c.clampReturn} onChange={(e) => sim.setControls({ clampReturn: e.target.checked })} /> return</label></span><span /></div>
      <h3>Circuit (sensed values)</h3>
      <KV rows={[['Blood flow', fmt(s.flowLpm, 2, 'L/min')], ['Pump speed (actual)', fmt(o.rpmActual, 0, 'rpm')], ['P1 drainage', fmt(s.drainagePressure, 0, 'mmHg')], ['P2 pre-oxygenator', fmt(s.preOxPressure, 0, 'mmHg')], ['P3 post-oxygenator', fmt(s.postOxPressure, 0, 'mmHg')], ['Oxygenator ΔP', fmt(s.oxygenatorDp, 1, 'mmHg')], ['Pre-ox / post-ox SO₂', `${pc(o.preOx.so2)} / ${pc(o.postOx.so2)}`], ['Post-ox PO₂', fmt(o.postOx.po2, 0, 'mmHg')], ['Membrane O₂ transfer', fmt(o.o2TransferMlMin, 0, 'mL/min')], ['Membrane CO₂ removal', fmt(o.co2RemovalMlMin, 0, 'mL/min')], ['Exhaust gas PCO₂', fmt(o.sweepExhaustPco2, 0, 'mmHg')], ['Recirculation (Fick est.)', fmt(o.recirculationFick, 2)], ['ECMO flow / CO', fmt(o.ecmoFlowOverCO, 2)], ['Vein patency', fmt(o.venousPatency, 2)]]} />
      <h3>Modelled body (fictional)</h3>
      <KV rows={[['PaO₂', fmt(o.arterial.po2, 0, 'mmHg')], ['PaCO₂', fmt(o.arterial.pco2, 1, 'mmHg')], ['Arterial pH', fmt(o.arterial.ph, 3)], ['SaO₂', pc(o.arterial.so2)], ['HCO₃⁻', fmt(o.hco3, 1, 'mmol/L')], ['Mixed venous SO₂', pc(o.venous.so2)], ['Mixed venous PO₂', fmt(o.venous.po2, 0, 'mmHg')], ['Cardiac output', fmt(o.cardiacOutputLpm, 2, 'L/min')], ['MAP', fmt(o.mapMmHg, 0, 'mmHg')], ['CVP', fmt(o.cvpMmHg, 1, 'mmHg')], ['DO₂', fmt(o.do2MlMin, 0, 'mL/min')], ['O₂ extraction', pc(o.o2ExtractionRatio)], ['Lactate', fmt(o.lactate, 1)], ['Body temperature', fmt(o.bodyTempC, 2, '°C')]]} />
      <p className="note">“—” means the quantity is not modelled or cannot be reliably calculated in this state.</p>
      <h3>Alarms</h3>
      {o.alarms.filter((a) => a.active).length === 0 && <p className="note">No active alarms.</p>}
      {o.alarms.filter((a) => a.active).map((a) => <div key={a.id} className={`alarm ${a.severity} ${a.acknowledged ? 'ack' : ''}`}><b>{a.severity.toUpperCase()}</b> {a.label}{a.acknowledged ? ' (acknowledged)' : ''}</div>)}
      <button className="btn" onClick={() => sim.acknowledge()}>Acknowledge alarms</button>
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

function InspectTab() {
  const sim = useSim(); useSimVersion(); const v = useView(); const info = v.selected ? INFO[v.selected] : null;
  if (!info) return <div className="pane"><p className="note">Click any component in the 3D view (pump, oxygenator, knobs, sensors, clamps, tubing, vein model …) to see its function, internals, equations, expected values, limitations and references. Use <b>Exploded</b> and <b>Cutaway</b> to look inside.</p></div>;
  const ctl = sim.engine.getInputs().controls;
  return (
    <div className="pane">
      <h3>{info.title}<span className={`pill ${info.status === 'A' ? 'S' : info.status}`} title={STATUS_TEXT[info.status]}>{info.status === 'V' ? 'validated eq.' : info.status === 'S' ? 'simplified' : info.status === 'E' ? 'experimental' : info.status === 'C' ? 'calibrated' : 'asset'}</span></h3>
      <p>{info.function}</p>
      {info.live(sim.latest, ctl).length > 0 && (<><h3>Live values</h3><KV rows={info.live(sim.latest, ctl)} /></>)}
      <h3>Internals</h3><p>{info.internals}</p>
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

export function SidePanel() {
  const [tab, setTab] = useState<'machine' | 'inspect' | 'lab' | 'fault' | 'valid'>('machine'); const v = useView();
  const t = v.selected && tab !== 'inspect' ? undefined : undefined; void t;
  const Tab = ({ id, label }: { id: typeof tab; label: string }) => <button className={`tab ${tab === id ? 'on' : ''}`} onClick={() => setTab(id)}>{label}</button>;
  return (
    <div className="side">
      <div className="tabs"><Tab id="machine" label="Machine" /><Tab id="inspect" label={v.selected ? 'Inspect •' : 'Inspect'} /><Tab id="lab" label="Physiology" /><Tab id="fault" label="Faults" /><Tab id="valid" label="Validation" /></div>
      {tab === 'machine' && <MachineTab />}{tab === 'inspect' && <InspectTab />}{tab === 'lab' && <LabTab />}{tab === 'fault' && <FaultTab />}{tab === 'valid' && <ValidationTab />}
    </div>
  );
}
export { setView };
