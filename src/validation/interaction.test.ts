// Group I — machine interaction contract (MASTER_PLAN Phase 4). Software-integrity checks, not physiological validation.
import { describe, it, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { bool, flush } from './harness.ts';
import { mk } from './helpers.ts';
import { targetsFor, touchHit, PAGES, type Page } from '../scene/touchscreen.ts';
import { applyTouchAction, MACHINE_CONTROLS, adjustControl, cycleControl, acknowledgeAlarms, type ControlSurface, type MachineControlId } from '../sim/machineKeys.ts';

afterAll(() => flush('interaction'));
const surface = () => { const e = mk({ hemodynamicMode: 'coupled' }, { rpm: 3000, sweepLpm: 2, fdo2: 0.6, waterTempC: 36, clampDrain: false, clampReturn: false });
  let acks = 0; const s: ControlSurface = { getControls: () => e.getInputs().controls, setControls: (c) => e.setControls(c), acknowledge: () => { acks++; e.acknowledgeAlarms(); } };
  return { e, s, acks: () => acks }; };

describe('I  machine interaction', () => {
  it('I1 every keyboard-controllable setting has a matching control in the 3D machine', () => {
    const src = readFileSync('src/scene/Machine.tsx', 'utf8');
    const missing = MACHINE_CONTROLS.filter((c) => !src.includes(`id="${c.id}"`)).map((c) => c.id);
    bool({ id: 'I1', title: `All ${MACHINE_CONTROLS.length} keyboard controls (${MACHINE_CONTROLS.map((c) => c.id).join(', ')}) exist as 3D machine controls`, cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 4 (each control has a keyboard path)' }, missing.length === 0, missing.join(', '));
  });

  it('I2 scripted interaction: rpm, sweep, FdO2, temperature, clamps, alarm acknowledge via the keyboard path', () => {
    const { e, s, acks } = surface(); const log: string[] = []; const c = () => e.getInputs().controls;
    log.push(adjustControl(s, 'rpm-knob', 1)); const rpmUp = c().rpm === 3100;
    adjustControl(s, 'rpm-knob', -1, true); const rpmFine = c().rpm === 3090;
    adjustControl(s, 'sweep-knob', 1); const sweepUp = Math.abs(c().sweepLpm - 2.5) < 1e-9;
    adjustControl(s, 'fdo2-knob', -1); const fdo2Down = Math.abs(c().fdo2 - 0.55) < 1e-9;
    adjustControl(s, 'temp-knob', 1); const tempUp = Math.abs(c().waterTempC - 37) < 1e-9;
    adjustControl(s, 'clamp-drain', 1); const clampOn = c().clampDrain === true; adjustControl(s, 'clamp-drain', 1); const clampOff = c().clampDrain === false;
    adjustControl(s, 'clamp-return', 1); const retOn = c().clampReturn === true;
    acknowledgeAlarms(s); const acked = acks() === 1;
    const ok = rpmUp && rpmFine && sweepUp && fdo2Down && tempUp && clampOn && clampOff && retOn && acked;
    bool({ id: 'I2', title: 'Scripted keyboard interaction changes every machine setting and acknowledges alarms', cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 4 acceptance (scripted interaction test)' }, ok, JSON.stringify({ rpmUp, rpmFine, sweepUp, fdo2Down, tempUp, clampOn, clampOff, retOn, acked }));
  });

  it('I3 keyboard adjustments respect the knob limits and never leave the allowed range', () => {
    const { e, s } = surface(); let ok = true; const c = () => e.getInputs().controls;
    for (let i = 0; i < 80; i++) adjustControl(s, 'rpm-knob', 1); ok &&= c().rpm === 5000;
    for (let i = 0; i < 80; i++) adjustControl(s, 'rpm-knob', -1); ok &&= c().rpm === 0;
    for (let i = 0; i < 40; i++) adjustControl(s, 'sweep-knob', 1); ok &&= c().sweepLpm === 15;
    for (let i = 0; i < 40; i++) adjustControl(s, 'fdo2-knob', -1); ok &&= Math.abs(c().fdo2 - 0.21) < 1e-9;
    for (let i = 0; i < 40; i++) adjustControl(s, 'temp-knob', 1); ok &&= c().waterTempC === 42;
    for (let i = 0; i < 40; i++) adjustControl(s, 'temp-knob', -1); ok &&= c().waterTempC === 10;
    bool({ id: 'I3', title: 'rpm 0–5000, sweep 0–15, FdO₂ 21–100 %, temperature 10–42 °C bounds hold under repeated key presses', cls: 'IDENT', unit: '', source: 'Machine.tsx knob limits' }, ok);
  });

  it('I4 control cycling visits every control exactly once in both directions', () => {
    let a: MachineControlId | null = null; const fwd: string[] = []; for (let i = 0; i < MACHINE_CONTROLS.length; i++) { a = cycleControl(a, 1); fwd.push(a); }
    let b: MachineControlId | null = null; const back: string[] = []; for (let i = 0; i < MACHINE_CONTROLS.length; i++) { b = cycleControl(b, -1); back.push(b); }
    const all = new Set(MACHINE_CONTROLS.map((c) => c.id));
    bool({ id: 'I4', title: 'Cycling forward/back visits all controls once and wraps', cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 4' }, new Set(fwd).size === all.size && new Set(back).size === all.size && cycleControl(a, 1) === fwd[0]);
  });

  it('I5 touchscreen targets on every page: centre taps resolve to their own action, no button overlap, buttons >= 60 x 44 canvas px, every page reachable', () => {
    let own = true, overlap = false, big = true, reach = true, n = 0;
    for (const { id: page } of PAGES) {
      const T = targetsFor(page as Page); n += T.length;
      own &&= T.every((t) => touchHit(t.x + t.w / 2, t.y + t.h / 2, page as Page) === t.id);
      for (const a of T) for (const b of T) if (a !== b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlap = true;
      big &&= T.every((t) => t.w >= 60 && t.h >= 44);
      reach &&= PAGES.every((q) => T.some((t) => t.id === `page-${q.id}`));
    }
    bool({ id: 'I5', title: `Touch targets (${n} over ${PAGES.length} pages): own centres hit, no overlap, all ≥ 60×44 canvas px, every page reachable from every page`, cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 4 (touchscreen pages, touch-friendly hit targets); a 70×50 canvas button is ≈ 35×26 CSS px at the tablet Console view — improved, still below 44 px' }, own && !overlap && big && reach, JSON.stringify({ own, overlap, big, reach }));
  });

  it('I6 touchscreen actions apply exactly the keyboard steps (settings page: rpm, sweep, FdO2, temperature, alarm acknowledge)', () => {
    const { e, s, acks } = surface(); const c = () => e.getInputs().controls;
    applyTouchAction(s, 'rpm+'); applyTouchAction(s, 'sweep-'); applyTouchAction(s, 'fdo2+'); applyTouchAction(s, 'temp-'); applyTouchAction(s, 'ack');
    const ok = c().rpm === 3100 && Math.abs(c().sweepLpm - 1.5) < 1e-9 && Math.abs(c().fdo2 - 0.65) < 1e-9 && Math.abs(c().waterTempC - 35) < 1e-9 && acks() === 1 && applyTouchAction(s, 'page-home') === false;
    bool({ id: 'I6', title: 'Touch +/- steps equal keyboard steps (rpm 100, sweep 0.5, FdO₂ 5 %, temperature 1 °C) and page buttons do not change controls', cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 4' }, ok, JSON.stringify(c()));
  });
});

import { TOUR } from '../info/tour.ts';
import { readFileSync as rf } from 'node:fs';
describe('I  education layer (Phase 5)', () => {
  it('I7 every tour value is an engine output (finite or null) and every tour part and camera exists', () => {
    const e = mk({ hemodynamicMode: 'coupled', cardiacOutputLpm: 5 }, { rpm: 3000, sweepLpm: 3 }); e.settle(); const o = e.getOutputs();
    const machine = rf('src/scene/Machine.tsx', 'utf8'), scene = rf('src/scene/Scene.tsx', 'utf8');
    const bad: string[] = [];
    for (const s of TOUR) {
      if (!machine.includes(`id="${s.part}"`)) bad.push(`part ${s.part}`);
      if (!scene.includes(`  ${s.camera}: {`)) bad.push(`camera ${s.camera}`);
      for (const w of s.watch) { const v = w.get(o); if (!(v === null || Number.isFinite(v))) bad.push(`${s.id}/${w.label}=${v}`); if (v === null) bad.push(`${s.id}/${w.label} null at default`); }
    }
    bool({ id: 'I7', title: `${TOUR.length} tour steps: ${TOUR.reduce((n, s) => n + s.watch.length, 0)} displayed values all derive from engine outputs; parts and cameras exist`, cls: 'IDENT', unit: '', source: 'CLAUDE.md rule 1; MASTER_PLAN Phase 5 acceptance' }, bad.length === 0, bad.join('; '));
  });
});

import { runProbe, PROBES, direction } from '../info/causeEffect.ts';
describe('I  cause-effect probes (Phase 5)', () => {
  it('I8 probe results are deterministic, leave the inputs untouched and follow the engine (not a hard-coded direction)', () => {
    const e = mk({ hemodynamicMode: 'coupled', cardiacOutputLpm: 5 }, { rpm: 3000, sweepLpm: 3 }); e.settle();
    const before = JSON.stringify(e.getInputs());
    const sweepUp = runProbe(e.getInputs(), PROBES[0]), again = runProbe(e.getInputs(), PROBES[0]);
    const row = (n: string) => sweepUp.find((r) => r.label === n)!;
    const co2 = row('Membrane CO₂ removal'), pco2 = row('Arterial PCO₂'), flow = row('Blood flow');
    const ok = JSON.stringify(sweepUp) === JSON.stringify(again) && JSON.stringify(e.getInputs()) === before
      && direction(co2) !== '—' && direction(pco2) !== '—' && direction(flow) === '≈' && sweepUp.every((r) => r.delta == null || Number.isFinite(r.delta));
    bool({ id: 'I8', title: `Sweep ×2 probe: CO₂ removal ${direction(co2)}, arterial PCO₂ ${direction(pco2)}, flow ${direction(flow)}; repeat identical; inputs unchanged`, cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 5 (displayed causal relations come from engine state)' }, ok);
  });
});

describe('I  oxygenator profile (Phase 5)', () => {
  it('I9 the blood gas profile along the membrane comes from the engine solve: ends at the post-oxygenator reading, net CO2 fall and O2 rise, null without flow', () => {
    const e = mk({ hemodynamicMode: 'coupled', cardiacOutputLpm: 5 }, { rpm: 3000, sweepLpm: 3 }); e.settle(); const o = e.getOutputs(); const p = o.oxProfile!;
    const endPo2 = Math.abs(p.po2[p.po2.length - 1] - (o.postOx.po2 ?? NaN)), endPco2 = Math.abs(p.pco2[p.pco2.length - 1] - (o.postOx.pco2 ?? NaN));
    const net = p.pco2[p.pco2.length - 1] < p.pco2[0] && p.po2[p.po2.length - 1] > p.po2[0]; // not monotone: PCO2 first rises as Hb oxygenates (Haldane), then falls — the engine's own result
    const stopped = mk({}, { rpm: 0 }); stopped.settle();
    bool({ id: 'I9', title: `Profile has ${p.po2.length} points; PO₂ ${p.po2[0].toFixed(0)}→${p.po2[p.po2.length - 1].toFixed(0)}, PCO₂ ${p.pco2[0].toFixed(1)}→${p.pco2[p.pco2.length - 1].toFixed(1)} mmHg; end-point differs from post-ox reading by ${endPo2.toFixed(2)} / ${endPco2.toFixed(2)} mmHg`, cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 5 (spatial values only if the engine computes them); EQ-62' }, p.po2.length === 11 && endPo2 < 1 && endPco2 < 0.5 && net && stopped.getOutputs().oxProfile === null);
  });
});

import { NODES, EDGES } from '../info/schematic.ts';
describe('I  cause-effect schematic (Phase 5)', () => {
  it('I10 every schematic node is an engine output or control, every edge joins existing nodes and cites an equation', () => {
    const e = mk({ hemodynamicMode: 'coupled', cardiacOutputLpm: 5 }, { rpm: 3000, sweepLpm: 3 }); e.settle(); const o = e.getOutputs(), c = e.getInputs().controls;
    const ids = new Set(NODES.map((n) => n.id)); const bad: string[] = [];
    for (const n of NODES) { const v = n.get(o, c); if (!(v !== null && Number.isFinite(v))) bad.push(`node ${n.id}=${v}`); }
    for (const x of EDGES) { if (!ids.has(x.from) || !ids.has(x.to) || !x.eq) bad.push(`edge ${x.from}->${x.to}`); }
    bool({ id: 'I10', title: `${NODES.length} schematic nodes and ${EDGES.length} edges: all values engine-derived, all edges valid`, cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 5 acceptance' }, bad.length === 0, bad.join('; '));
  });
});

import { CANNULATION_PRESETS, mechanisticRecirculation } from '../engine/recirculation.ts';
describe('I  right-atrium schematic data (Phase 5)', () => {
  it('I11 raModel is null in fixed mode; in mechanistic mode it equals EQ-80…84 and the capture radius scales as √Q', () => {
    const fixed = mk({ hemodynamicMode: 'coupled', cardiacOutputLpm: 6, recirculationMode: 'fixed' }, { rpm: 3000, sweepLpm: 3 }); fixed.settle();
    const bad: string[] = []; if (fixed.getOutputs().raModel !== null) bad.push('not null in fixed mode');
    const radii: number[] = [], flows: number[] = [];
    for (const rpm of [2200, 3200]) {
      const e = mk({ hemodynamicMode: 'coupled', cardiacOutputLpm: 6, recirculationMode: 'mechanistic', cannulation: CANNULATION_PRESETS['femoro-jugular'] }, { rpm, sweepLpm: 3 }); e.settle();
      const o = e.getOutputs(), m = o.raModel; if (!m) { bad.push(`null at ${rpm}`); continue; }
      const ref = mechanisticRecirculation(o.flowLpm, o.cardiacOutputLpm, CANNULATION_PRESETS['femoro-jugular']);
      if (Math.abs(m.directCapture - ref.directCapture) > 1e-9 || Math.abs(m.recirculation - ref.fraction) > 1e-9) bad.push(`mismatch at ${rpm}`);
      radii.push(m.captureRadiusCm); flows.push(o.flowLpm);
    }
    if (radii.length === 2 && Math.abs(radii[1] / radii[0] - Math.sqrt(flows[1] / flows[0])) > 1e-6) bad.push('radius not ∝ √Q');
    const off = mk({ hemodynamicMode: 'coupled', recirculationMode: 'mechanistic' }, { rpm: 0, sweepLpm: 0 }); off.settle(); if (off.getOutputs().raModel !== null) bad.push('not null without flow');
    bool({ id: 'I11', title: 'Right-atrium schematic data: null without the mechanistic model or flow; otherwise identical to EQ-80…84, radius ∝ √Q', cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 5; EQ-81/82/84' }, bad.length === 0, bad.join('; '));
  });
});

describe('I  alarm lifecycle (Phase 4)', () => {
  it('I12 alarms activate, can be acknowledged, stay acknowledged while active, and clear on resolution (an acknowledgement does not outlive its condition)', () => {
    const e = mk({ hemodynamicMode: 'coupled', cardiacOutputLpm: 5 }, { rpm: 3000, sweepLpm: 3 }); e.settle();
    const al = (id: string) => e.getOutputs().alarms.find((a) => a.id === id)!;
    const bad: string[] = [];
    if (al('bubble').active) bad.push('bubble active at baseline');
    e.setFault('airInCircuit', 1); e.step(1);
    if (!(al('bubble').active && !al('bubble').acknowledged && al('bubble').severity === 'critical')) bad.push('bubble not an unacknowledged critical alarm after the fault');
    e.acknowledgeAlarms(); e.step(0.5);
    if (!(al('bubble').active && al('bubble').acknowledged)) bad.push('acknowledgement not recorded');
    e.step(30);
    if (!(al('bubble').active && al('bubble').acknowledged)) bad.push('acknowledgement lost while the condition persists');
    e.setControls({ sweepLpm: 0 }); e.step(1);
    if (!(al('sweepLow').active && !al('sweepLow').acknowledged)) bad.push('a new alarm raised after an acknowledgement must start unacknowledged');
    if (!al('bubble').acknowledged) bad.push('acknowledging one alarm set must not un-acknowledge the earlier one');
    e.setFault('airInCircuit', 0); e.step(1);
    if (al('bubble').active || al('bubble').acknowledged) bad.push('alarm or acknowledgement persists after resolution');
    e.setFault('airInCircuit', 1); e.step(1);
    if (!(al('bubble').active && !al('bubble').acknowledged)) bad.push('re-triggered alarm must be unacknowledged again');
    bool({ id: 'I12', title: 'Alarm lifecycle: activation, acknowledgement, persistence, resolution, re-trigger', cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 4 (console alarms); engine alarm list' }, bad.length === 0, bad.join('; '));
  });
});

import { readdirSync } from 'node:fs';
describe('I  validation panel completeness', () => {
  it('I13 the in-app Validation tab reads every results file the report generator reads (no partial counts)', () => {
    const files = readdirSync('docs/validation/results').filter((f) => f.endsWith('.json'));
    const panel = readFileSync('src/ui/Panels.tsx', 'utf8'), gen = readFileSync('scripts/validation-report.ts', 'utf8');
    const missingPanel = files.filter((f) => !panel.includes(`results/${f}`)), missingGen = files.filter((f) => !gen.includes(f.replace(/\.json$/, '')));
    bool({ id: 'I13', title: `Validation tab and report generator both cover all ${files.length} result files`, cls: 'IDENT', unit: '', source: 'Review request 8 (counts must match the report)' }, missingPanel.length === 0 && missingGen.length === 0, `panel misses: ${missingPanel.join(', ')}; generator misses: ${missingGen.join(', ')}`);
  });
});

import { buildReport, REPO_URL } from '../ui/reportIssue.ts';
describe('I  problem-report builder', () => {
  it('I14 the report links to the project issue tracker, clips long text, attaches only technical context and a no-patient-data notice', () => {
    const ctx = { build: 'abc1234', time: '2026-12-05T00:00:00Z', userAgent: 'UA', viewport: '390x844', pixelRatio: 3, camera: 'overview', selected: null, look: 'a', simTimeS: 12, controls: { rpm: 3200, clampDrain: false } };
    const r = buildReport('Visual or 3D problem', 'x'.repeat(5000), 'y', ctx);
    const bad: string[] = [];
    if (!r.url.startsWith(`${REPO_URL}/issues/new?`)) bad.push('url target');
    if (r.body.length > 4000) bad.push('text not clipped');
    if (!/rpm=3200/.test(r.body) || !/390x844/.test(r.body)) bad.push('context missing');
    if (!/do not include patient information/i.test(r.body)) bad.push('notice missing');
    if (/[\w.]+@[\w.]+|password/i.test(r.body)) bad.push('unexpected personal-data field');
    bool({ id: 'I14', title: 'Problem report: right destination, bounded size, technical context only, no-patient-data notice', cls: 'IDENT', unit: '', source: 'Owner request (user problem-report area)' }, bad.length === 0, bad.join('; '));
  });
});
