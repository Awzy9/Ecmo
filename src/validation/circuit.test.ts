// Section F — circuit mechanics. Acceptance criteria frozen in VALIDATION.md §F.
import { describe, it, afterAll } from 'vitest';
import { inRange, relTol, absTol, bool, flush, addSeries } from './harness.ts';
import { mk } from './helpers.ts';
import { PUMP_DEFAULT, pumpDp, makeGeometry, solveCircuit, tubeDp, bloodViscosity, oxygenatorDp, waterfallLimit, EXTERNAL_PRESSURE, type CircuitCondition } from '../engine/hydraulics.ts';

afterAll(() => flush('circuit'));
const geo = makeGeometry(24, 18);
const cond = (o: Partial<CircuitCondition> = {}): CircuitCondition => ({ omegaKrpm: 3.2, pSite: 8, pReturn: 4, patency: 1, hb: 12, tubeResistanceScale: 1, drainDiameterScale: 1, oxObstruction: 0, clampDrain: false, clampReturn: false, pump: PUMP_DEFAULT, geo, ...o });

describe('F  circuit mechanics', () => {
  it('F1 pump shut-off pressure ∝ RPM²', () => {
    let worst = 0;
    for (const w of [1, 2, 3, 4, 5]) worst = Math.max(worst, Math.abs(pumpDp(PUMP_DEFAULT, w, 0) / (pumpDp(PUMP_DEFAULT, 1, 0) * w * w) - 1));
    absTol({ id: 'F1', title: 'Shut-off ΔP / (ΔP(1 krpm)·ω²) − 1 over 1–5 krpm', cls: 'IDENT', unit: '', source: 'Pump affinity laws (EQ-44)' }, worst, 0, 1e-6);
  });
  it('F2 operating point: flow monotone in RPM, circuit ΔP = pump ΔP', () => {
    let mono = true, prev = -1, worst = 0; const xs: number[] = [], ys: number[] = [];
    for (let rpm = 1000; rpm <= 5000; rpm += 250) {
      const s = solveCircuit(cond({ omegaKrpm: rpm / 1000 }));
      if (s.q < prev - 1e-9) mono = false; prev = s.q; worst = Math.max(worst, Math.abs(s.residual));
      xs.push(rpm); ys.push(s.q);
      worst = Math.max(worst, Math.abs(s.pumpDp - (s.pPumpOut - s.pPumpIn)));
    }
    addSeries({ id: 'fig-rpm-flow', title: 'Circuit operating point: flow vs pump speed (24 Fr drain, 18 Fr return, Hb 12)', xLabel: 'RPM', yLabel: 'flow (L/min)', lines: [{ name: 'model', x: xs, y: ys }] });
    bool({ id: 'F2a', title: 'Flow strictly increases with RPM (1000–5000)', cls: 'IDENT', unit: '', source: 'EQ-44 pump, EQ-41 tubing' }, mono);
    absTol({ id: 'F2b', title: 'Pump ΔP equals circuit ΔP at the operating point (residual)', cls: 'IDENT', unit: 'mmHg', source: 'EQ-44' }, worst, 0, 1e-6);
  });
  it('F3 reverse flow only when outlet pressure exceeds inlet and pump is below threshold', () => {
    const lowHigh = solveCircuit(cond({ omegaKrpm: 0.3, pSite: 4, pReturn: 30 })); // return pressure ≫ site pressure, slow pump
    const lowOk = solveCircuit(cond({ omegaKrpm: 0.3, pSite: 8, pReturn: 4 }));
    const fastHigh = solveCircuit(cond({ omegaKrpm: 4, pSite: 4, pReturn: 30 }));
    bool({ id: 'F3', title: 'Reverse flow: slow pump + pReturn>pSite → q<0; slow pump + pSite>pReturn → q≥0; fast pump → q>0', cls: 'IDENT', unit: '', source: 'pressure-balance physics', }, lowHigh.q < 0 && lowOk.q >= 0 && fastHigh.q > 0, `q=${lowHigh.q.toFixed(2)}, ${lowOk.q.toFixed(2)}, ${fastHigh.q.toFixed(2)}`);
  });
  it('F4 effective resistances at 5 L/min vs published circuit (Pulse VV-ECMO paper Table 1)', () => {
    const mu = bloodViscosity(12);
    const res = (dp: number) => dp / 5;
    const drain = res(tubeDp(geo.drainCannula, 5, mu) + tubeDp(geo.drainTube, 5, mu));
    const ret = res(tubeDp(geo.returnCannula, 5, mu) + tubeDp(geo.returnTube, 5, mu));
    const ox = res(oxygenatorDp(geo.oxygenator, 5, 0));
    const src = 'Pulse VV-ECMO paper (Sci Rep 2026) Table 1; model parameters from Hagen–Poiseuille + minor-loss geometry, NOT fitted';
    relTol({ id: 'F4a', title: '24 Fr drainage cannula + limb resistance at 5 L/min', cls: 'LITERATURE-EQ', unit: 'mmHg·min/L', source: src, known: true, note: 'KNOWN FAIL (+40.4 % vs ±40 % frozen criterion). Geometry (cannula 0.55 m, ID = Fr/3−1.2 mm, 9.5 mm limb 0.8 m) was fixed from catalogue-type dimensions before the comparison and is deliberately NOT tuned to the published point estimate.' }, drain, 8, 0.4);
    relTol({ id: 'F4b', title: '18 Fr return cannula + limb resistance at 5 L/min', cls: 'LITERATURE-EQ', unit: 'mmHg·min/L', source: src }, ret, 22, 0.4);
    relTol({ id: 'F4c', title: 'Oxygenator resistance at 5 L/min', cls: 'LITERATURE-EQ', unit: 'mmHg·min/L', source: src }, ox, 10, 0.4);
  });
  it('F5 return clamp: flow → 0, post-pump pressure rises towards shut-off', () => {
    const open = solveCircuit(cond({ omegaKrpm: 3 })), cl = solveCircuit(cond({ omegaKrpm: 3, clampReturn: true }));
    bool({ id: 'F5a', title: `Return-limb clamp at 3000 RPM: flow ${cl.q.toFixed(4)} L/min < 0.05`, cls: 'IDENT', unit: '', source: 'occlusion physics' }, Math.abs(cl.q) < 0.05);
    bool({ id: 'F5b', title: `Post-pump pressure rises with clamp (${open.pPumpOut.toFixed(0)} → ${cl.pPumpOut.toFixed(0)} mmHg) towards the shut-off head (${(pumpDp(PUMP_DEFAULT, 3, 0) + cl.pPumpIn).toFixed(0)})`, cls: 'IDENT', unit: '', source: 'EQ-44' }, cl.pPumpOut > open.pPumpOut + 100);
  });
  it('F6 sustained flow never exceeds the waterfall limit', () => {
    let worst = 0;
    for (const rpm of [3000, 3500, 4000, 4500, 5000]) {
      const e = mk({ hemodynamicMode: 'coupled', bloodVolumeMl: 4300, cardiacOutputLpm: 5 }, { rpm, sweepLpm: 4 }); e.settle();
      const o = e.getOutputs(); const ctx = (e as any).lastCtx;
      const limit = waterfallLimit(geo, ctx.hemo.pSite, EXTERNAL_PRESSURE);
      worst = Math.max(worst, o.flowLpm / Math.max(limit, 1e-9) - 1);
    }
    bool({ id: 'F6', title: `Flow ≤ waterfall limit·1.02 over 5 pump speeds (worst excess ${(100 * worst).toFixed(1)} %)`, cls: 'IDENT', unit: '', source: 'Starling-resistor physics (EQ-48); experimental collapse model', known: true, note: 'KNOWN FAIL: the smooth (logistic, width 0.7 mmHg) patency transition lets the sustained flow exceed the sharp-waterfall limit when P_site is only a few mmHg. Simplified collapse model; limitation declared in VALIDATION.md §2.' }, worst <= 0.02);
  });
  it('F7 collapse chatter appears when demand exceeds supply and is absent with margin (QUALITATIVE, experimental model)', () => {
    const run = (vol: number, rpm: number) => { const e = mk({ hemodynamicMode: 'coupled', bloodVolumeMl: vol, cardiacOutputLpm: 5 }, { rpm, sweepLpm: 4 }); e.settle(); let min = 1, max = 0; for (let t = 0; t < 60; t += 0.25) { e.step(0.25); const p = e.getOutputs().venousPatency; min = Math.min(min, p); max = Math.max(max, p); } return max - min; };
    const margin = run(5200, 2000), starved = run(4100, 4800);
    bool({ id: 'F7', title: `Patency oscillation amplitude: ample supply ${margin.toFixed(3)} (<0.05) vs starved drainage ${starved.toFixed(3)}`, cls: 'QUALITATIVE', unit: '', source: 'ELSO VV guideline (chatter); simplified model EQ-49/50', note: 'Experimental: amplitude only, no frequency claims.', known: false }, margin < 0.05, `starved amplitude ${starved.toFixed(3)} is reported, not asserted`);
  });
  it('F8 pre-/post-oxygenator pressure difference equals oxygenator ΔP', () => {
    let worst = 0;
    for (const q of [1, 2, 3, 4, 5, 6]) { const rpm = 1500 + 400 * q; const s = solveCircuit(cond({ omegaKrpm: rpm / 1000 })); worst = Math.max(worst, Math.abs((s.pPumpOut - s.pPostOx) - oxygenatorDp(geo.oxygenator, s.q, 0))); }
    inRange({ id: 'F8', title: 'Pre-ox minus post-ox pressure − ΔP_ox(Q)', cls: 'IDENT', unit: 'mmHg', source: 'EQ-43' }, worst, [0, 1e-6]);
  });
});
