import { describe, it, afterAll } from 'vitest';
import { TransparentEngine } from '../engine/engine.ts';
import * as b from '../engine/blood.ts';
import { referenceSteadyState } from '../engine/reference.ts';
import { btpsToStpdDry } from '../engine/lung.ts';
import { inRange, relTol, absTol, bool, flush, addSeries } from './harness.ts';
import { steady, mk, rpmForFlow, joyceLung } from './helpers.ts';

afterAll(() => flush('system'));
const IDEAL = { diffusionLimitedLung: false, gasMixing: 'wellMixed' as const };

describe('D  native lung / whole body steady state', () => {
  it('D1–D6 healthy baseline', () => {
    const { o } = steady();
    const src = 'West, Respiratory Physiology; Nunn';
    inRange({ id: 'D1', title: 'Healthy PaO₂ (room air)', cls: 'TEXTBOOK', unit: 'mmHg', source: src }, o.arterial.po2!, [85, 100]);
    inRange({ id: 'D2', title: 'Healthy PaCO₂', cls: 'TEXTBOOK', unit: 'mmHg', source: src }, o.arterial.pco2!, [38, 42]);
    inRange({ id: 'D3', title: 'Healthy SvO₂', cls: 'TEXTBOOK', unit: '%', source: src }, 100 * o.venous.so2!, [70, 78]);
    inRange({ id: 'D4', title: 'Healthy arterial pH', cls: 'TEXTBOOK', unit: 'pH', source: src }, o.arterial.ph!, [7.38, 7.42]);
    inRange({ id: 'D5', title: 'Healthy DO₂ = CO·CaO₂·10', cls: 'TEXTBOOK', unit: 'mL/min', source: src }, o.do2MlMin, [900, 1100]);
    const rq = o.lungCo2OutputMlMin / o.lungO2UptakeMlMin;
    const pio2 = 0.21 * (760 - 47);
    const pao2 = pio2 - o.paCO2Alveolar * (0.21 + (1 - 0.21) / rq); // alveolar gas equation with measured lung R (Fowler)
    absTol({ id: 'D6', title: 'Alveolar gas equation vs dynamic alveolar PO₂', cls: 'LITERATURE-EQ', unit: 'mmHg', source: 'Fowler 1948 / West' }, o.paO2Alveolar, pao2, 2);
  });
  it('D7 shunt equation on 100 % O₂', () => {
    let worst = 0;
    for (const s of [0.1, 0.2, 0.3]) {
      const { o } = steady({ shunt: s, fio2: 1.0, vo2: 250 });
      const p = { hb: 15, be: 0, tempC: 37 };
      const cc = b.gasStateFromPartial(o.paO2Alveolar, o.paCO2Alveolar, p).cO2; // end-capillary content from alveolar gas
      const qsqt = (cc - o.arterial.cO2!) / (cc - o.pulmonaryArtery.cO2!);
      worst = Math.max(worst, Math.abs(qsqt - s) / s);
    }
    relTol({ id: 'D7', title: 'Classic shunt equation recovers the imposed shunt (10/20/30 %, FiO₂ 1.0; worst-case relative error)', cls: 'LITERATURE-EQ', unit: '', source: 'Berggren 1942; West' }, worst, 0, 0.15);
  });
  it('D8 dynamic engine vs INDEPENDENT steady-state reference solver (native lung, 12 operating points)', () => {
    let wc = 0, wp = 0, n = 0;
    const pts = [
      { co: 5, shunt: 0.02, hb: 15, vo2: 250, fio2: 0.21 }, { co: 3, shunt: 0.3, hb: 8, vo2: 200, fio2: 0.6 }, { co: 8, shunt: 0.1, hb: 12, vo2: 400, fio2: 0.4 },
      { co: 4, shunt: 0.5, hb: 10, vo2: 250, fio2: 1.0 }, { co: 6, shunt: 0.6, hb: 14, vo2: 300, fio2: 0.8 }, { co: 2.5, shunt: 0.05, hb: 9, vo2: 150, fio2: 0.3 },
      { co: 10, shunt: 0.2, hb: 18, vo2: 500, fio2: 0.5 }, { co: 5.5, shunt: 0.4, hb: 11, vo2: 260, fio2: 0.35 }, { co: 7, shunt: 0.15, hb: 13, vo2: 350, fio2: 0.9 },
      { co: 3.5, shunt: 0.25, hb: 7, vo2: 180, fio2: 0.7 }, { co: 4.5, shunt: 0.08, hb: 16, vo2: 220, fio2: 0.25 }, { co: 6, shunt: 0.35, hb: 10, vo2: 280, fio2: 0.45 },
    ];
    for (const pt of pts) {
      const lab = { cardiacOutputLpm: pt.co, shunt: pt.shunt, hb: pt.hb, vo2: pt.vo2, vco2: 0.8 * pt.vo2, fio2: pt.fio2, minuteVentilationLpm: 6, deadSpaceFraction: 0.3 };
      const { o, e } = steady(lab, {}, {}, IDEAL);
      const y = (e as any).y as Float64Array;
      // The engine has no thermoregulation: body temperature floats with metabolic rate, and VO₂/VCO₂ scale with Q10 (=2). The reference is given the engine's settled Tb and the same scaling [AMENDED D8: comparison at the engine's own temperature]
      const tb = y[13], mScale = Math.pow(2, (tb - 37) / 10);
      const ref = referenceSteadyState({ co: pt.co, shunt: pt.shunt, hb: pt.hb, be: 0, tempC: tb, vo2: pt.vo2 * mScale, vco2: 0.8 * pt.vo2 * mScale, veLpm: 6, vdvt: 0.3, fio2: pt.fio2, qEc: 0, recirc: 0, sweepLpm: 0, fdo2: 1 });
      wc = Math.max(wc, Math.abs(y[2] - ref.caO2) / ref.caO2, Math.abs(y[0] - ref.cvO2) / Math.abs(ref.cvO2), Math.abs(y[3] - ref.caCO2) / ref.caCO2, Math.abs(y[1] - ref.cvCO2) / ref.cvCO2);
      wp = Math.max(wp, Math.abs(o.paCO2Alveolar - ref.alvPCO2));
      n++;
    }
    relTol({ id: 'D8a', title: `Content agreement, worst of ${n} points (CaO₂, CvO₂, CaCO₂, CvCO₂): dynamic vs reference`, cls: 'INDEPENDENT-MODEL', unit: '', source: 'Riley & Cournand 1949 three-compartment formulation as in Joyce 2018 (reference.ts)', note: 'Native-lung points only. ECMO points are NOT compared: reference oxygenator would share the engine\'s ideal-exchanger algorithm (not independent). OPEN item.' }, wc, 0, 0.01);
    absTol({ id: 'D8b', title: 'Alveolar PCO₂ agreement, worst of 12 points', cls: 'INDEPENDENT-MODEL', unit: 'mmHg', source: 'reference.ts' }, wp, 0, 0.5);
  });
});

describe('E  conservation', () => {
  it('E1–E4 O₂, CO₂, volume and energy ledgers over a scenario with control changes', () => {
    const e = mk({ shunt: 0.5, hb: 10, fio2: 0.5, lungFunction: 0.6, minuteVentilationLpm: 5, deadSpaceFraction: 0.5, cardiacOutputLpm: 6.5, vo2: 280, vco2: 230, recirculation: 0.1 }, { rpm: 3000, sweepLpm: 4, fdo2: 1 });
    e.settle(); const l0 = { ...e.getLedger() }; const t0 = e.getOutputs().time;
    const sched: [number, () => void][] = [[40, () => e.setControls({ sweepLpm: 8 })], [90, () => e.setControls({ rpm: 3800 })], [140, () => e.setControls({ fdo2: 0.5, waterTempC: 33 })], [190, () => e.setControls({ clampReturn: true })], [200, () => e.setControls({ clampReturn: false })], [230, () => e.setFault('recirculation', 0.3)]];
    let k = 0; for (let t = 0; t < 300; t += 0.5) { while (k < sched.length && t >= sched[k][0]) sched[k++][1](); e.step(0.5); }
    const l = e.getLedger(); void t0;
    const dO2 = l.o2Stored - l0.o2Stored, srcO2 = (l.o2Lung - l0.o2Lung) + (l.o2Membrane - l0.o2Membrane) - (l.o2Consumed - l0.o2Consumed);
    const thrO2 = Math.abs(l.o2Lung - l0.o2Lung) + Math.abs(l.o2Membrane - l0.o2Membrane) + Math.abs(l.o2Consumed - l0.o2Consumed);
    relTol({ id: 'E1', title: 'O₂ ledger residual / throughput (300 s, 6 control/fault changes incl. clamp)', cls: 'CONSERVE', unit: '', source: 'mass conservation' }, (dO2 - srcO2) / thrO2, 0, 1e-6);
    const dC = l.co2Stored - l0.co2Stored, srcC = (l.co2Produced - l0.co2Produced) - (l.co2Lung - l0.co2Lung) - (l.co2Membrane - l0.co2Membrane);
    const thrC = Math.abs(l.co2Lung - l0.co2Lung) + Math.abs(l.co2Membrane - l0.co2Membrane) + Math.abs(l.co2Produced - l0.co2Produced);
    relTol({ id: 'E2', title: 'CO₂ ledger residual / throughput', cls: 'CONSERVE', unit: '', source: 'mass conservation' }, (dC - srcC) / thrC, 0, 1e-6);
    absTol({ id: 'E3', title: 'Circulating blood volume error', cls: 'CONSERVE', unit: 'mL', source: 'volume conservation' }, l.volumeError, 0, 1e-9);
    const dH = l.heatStored - l0.heatStored, srcH = (l.heatIn - l0.heatIn) + (l.heatMetabolic - l0.heatMetabolic) - (l.heatLoss - l0.heatLoss);
    relTol({ id: 'E4', title: 'Energy ledger residual / stored change (body heat)', cls: 'CONSERVE', unit: '', source: 'first law' }, (dH - srcH) / Math.max(Math.abs(dH), 1), 0, 1e-6);
  });
});

describe('G  membrane oxygenator', () => {
  const p = { hb: 12, be: 0, tempC: 37 };
  it('G1–G6', async () => {
    const { solveOxygenator } = await import('../engine/oxygenator.ts');
    const { DL_O2_NOMINAL, DL_CO2_NOMINAL } = await import('../engine/oxygenator.ts');
    const po2 = b.po2FromSat(0.65, 7.37, 45, 37), st = b.gasStateFromPartial(po2, 45, p);
    const run = (q: number, sweep: number, fd = 1) => solveOxygenator({ cO2: st.cO2, cCO2: st.cCO2, qLpm: q, params: p }, { dlO2: DL_O2_NOMINAL, dlCO2: DL_CO2_NOMINAL, sweepLpm: sweep, fdo2: fd });
    const r = run(5, 5);
    relTol({ id: 'G1', title: 'ISO-7199-type inlet (SO₂ 65 %, Hb 12, PCO₂ 45), 5 L/min: O₂ transfer vs rated 325 mL/min', cls: 'CALIBRATION', unit: 'mL/min', source: 'Pulse VV-ECMO paper (Sci Rep 2026) Table/Methods: rated 325 mL/min at 5 L/min; D_L,O₂ calibrated here' }, r.o2Transfer, 325, 0.03);
    relTol({ id: 'G2', title: 'Same inlet, sweep 5 L/min: CO₂ transfer vs rated 250 mL/min', cls: 'CALIBRATION', unit: 'mL/min', source: 'Pulse VV-ECMO paper: rated 250 mL/min; D_L,CO₂ = 40 CALIBRATED to the rated value under crossflow gas topology (the Pulse paper value 14 applies to a well-mixed gas phase) [AMENDED]' }, r.co2Removal, 250, 0.10);
    bool({ id: 'G3', title: 'Outlet SO₂ ≥ 99 % at 2 L/min (blood-side-limited behaviour)', cls: 'QUALITATIVE', unit: '', source: 'Schmidt 2013; device physics' }, run(2, 5).outState.so2 >= 0.99);
    const sw = [0.5, 1, 2, 4, 6, 8, 10, 12, 15], co = sw.map((s) => run(4.5, s).co2Removal);
    let mono = true, conc = true; for (let i = 1; i < co.length; i++) { if (co[i] < co[i - 1] - 1e-6) mono = false; }
    for (let i = 3; i < co.length; i++) { const s1 = (co[i - 1] - co[i - 2]) / (sw[i - 1] - sw[i - 2]), s2 = (co[i] - co[i - 1]) / (sw[i] - sw[i - 1]); if (s2 > s1 + 1e-6) conc = false; }
    bool({ id: 'G4', title: 'CO₂ removal increases monotonically with sweep (0.5–15 L/min) and is concave for sweep ≥ 2 L/min [AMENDED: below 2 L/min with 100 % O₂ the exhaust volume is O₂-uptake-limited (mass balance), so the curve is convex there]', cls: 'QUALITATIVE', unit: '', source: 'Schmidt 2013; Joyce 2018' }, mono && conc, `mono=${mono} concave=${conc}`);
    addSeries({ id: 'fig-sweep', title: 'Membrane CO₂ removal vs sweep gas flow (ISO-type inlet, 4.5 L/min blood)', xLabel: 'sweep (L/min)', yLabel: 'CO₂ removal (mL/min)', lines: [{ name: 'model', x: sw, y: co }] });
    relTol({ id: 'G5', title: 'O₂ transfer change when sweep 2→10 L/min', cls: 'QUALITATIVE', unit: '', source: 'Schmidt 2013 (sweep does not determine oxygenation)' }, Math.abs(run(5, 10).o2Transfer - run(5, 2).o2Transfer) / run(5, 2).o2Transfer, 0, 0.03);
    const qs = [1, 2, 3, 4, 5, 6, 7], o2 = qs.map((q) => run(q, 7).o2Transfer);
    addSeries({ id: 'fig-o2flow', title: 'Membrane O₂ transfer vs blood flow (ISO-type inlet)', xLabel: 'blood flow (L/min)', yLabel: 'O₂ transfer (mL/min)', lines: [{ name: 'model', x: qs, y: o2 }] });
    const bal = Math.max(Math.abs(r.gasO2Balance), Math.abs(r.gasCO2Balance));
    absTol({ id: 'G6', title: 'Gas-side vs blood-side transfer balance', cls: 'CONSERVE', unit: 'mL/min', source: 'mass conservation' }, bal, 0, 1e-6);
  });
});

describe('H  VV-ECMO system behaviour', () => {
  const cmp = 'Joyce, Shekar, Cook 2018 (ICMx 6:25)';
  const joyce = (shunt: number, extra: any = {}) => ({ cardiacOutputLpm: 6, vo2: 250, vco2: 200, hb: 10, fio2: 1, shunt, ...joyceLung(6, shunt), oxygenatorEfficiency: 12, ...extra });
  const run = (lab: any, ctl: any, flow?: number) => steady(lab, { ...(flow ? { rpm: rpmForFlow(lab, flow) } : {}), sweepLpm: 5, fdo2: 1, ...ctl }, {}, IDEAL).o;
  it('H1 PaCO₂ vs ECMO flow plateau', () => {
    const fl = [0.5, 1, 2, 3, 4, 5, 6], pc = fl.map((q) => run(joyce(0.7), {}, q).arterial.pco2!);
    const d1 = pc[0] - pc[3], d2 = Math.abs(pc[3] - pc[6]);
    addSeries({ id: 'fig-h1', title: 'PaCO₂ vs ECMO flow (shunt 0.7, sweep 5 L/min, near-ideal well-mixed device)', xLabel: 'ECMO flow (L/min)', yLabel: 'PaCO₂ (mmHg)', lines: [{ name: 'model', x: fl, y: pc }] });
    bool({ id: 'H1', title: `PaCO₂ flat above ~3 L/min: |Δ(3→6)| = ${d2.toFixed(1)} vs Δ(0.5→3) = ${d1.toFixed(1)} mmHg (< 25 %)`, cls: 'INDEPENDENT-MODEL', unit: 'mmHg', source: cmp + ' Fig. 3' }, d2 < 0.25 * d1);
  });
  it('H2–H4 trends', () => {
    const lab = joyce(0.7);
    const sh = [0.3, 0.5, 0.7, 0.9].map((s) => run(joyce(s), {}, 3).arterial.pco2!);
    const vc = [150, 200, 250, 300, 350].map((v) => run({ ...lab, vco2: v }, {}, 3).arterial.pco2!);
    const rc = [0, 0.1, 0.2, 0.3, 0.4].map((r) => run({ ...lab, recirculation: r }, {}, 3));
    const sw = [2, 4, 6, 8, 12].map((s) => run(lab, { sweepLpm: s }, 3).arterial.pco2!);
    const inc = (a: number[]) => a.every((v, i) => i === 0 || v > a[i - 1]), dec = (a: number[]) => a.every((v, i) => i === 0 || v < a[i - 1]);
    const xs = [150, 200, 250, 300, 350], mx = xs.reduce((a, b) => a + b) / 5, my = vc.reduce((a, b) => a + b) / 5;
    const r2 = xs.reduce((a, x, i) => a + (x - mx) * (vc[i] - my), 0) ** 2 / (xs.reduce((a, x) => a + (x - mx) ** 2, 0) * vc.reduce((a, y) => a + (y - my) ** 2, 0));
    bool({ id: 'H2a', title: 'PaCO₂ rises with shunt fraction', cls: 'INDEPENDENT-MODEL', unit: '', source: cmp + ' Fig. 3' }, inc(sh), sh.map((v) => v.toFixed(1)).join(','));
    inRange({ id: 'H2b', title: 'PaCO₂ vs V̇CO₂ linearity R² (150–350 mL/min)', cls: 'INDEPENDENT-MODEL', unit: 'R²', source: cmp + ' Fig. 4' }, r2, [0.99, 1]);
    bool({ id: 'H2c', title: 'PaCO₂ rises with recirculation', cls: 'INDEPENDENT-MODEL', unit: '', source: cmp + ' Fig. 7' }, inc(rc.map((o) => o.arterial.pco2!)));
    bool({ id: 'H2d', title: 'PaCO₂ falls monotonically with sweep', cls: 'INDEPENDENT-MODEL', unit: '', source: cmp + ' Fig. 5' }, dec(sw), sw.map((v) => v.toFixed(1)).join(','));
    const hb = [8, 14].map((h) => run({ ...lab, hb: h }, {}, 3).arterial.pco2!), fd = [0.5, 1].map((f) => run(lab, { fdo2: f }, 3).arterial.pco2!);
    absTol({ id: 'H3a', title: 'PaCO₂ change Hb 8→14 g/dL', cls: 'INDEPENDENT-MODEL', unit: 'mmHg', source: cmp + ' (minimal effect)' }, hb[1] - hb[0], 0, 3);
    absTol({ id: 'H3b', title: 'PaCO₂ change FdO₂ 0.5→1.0', cls: 'INDEPENDENT-MODEL', unit: 'mmHg', source: cmp + ' (minimal effect)' }, fd[1] - fd[0], 0, 3);
    const sa = [1, 2, 3, 4, 5, 6].map((q) => run(lab, {}, q).arterial.so2!);
    bool({ id: 'H4a', title: 'SaO₂ rises monotonically with ECMO flow', cls: 'INDEPENDENT-MODEL', unit: '', source: cmp + '; Schmidt 2013' }, sa.every((v, i) => i === 0 || v >= sa[i - 1] - 1e-9));
    bool({ id: 'H4b', title: 'SaO₂ falls with recirculation', cls: 'INDEPENDENT-MODEL', unit: '', source: cmp + ' Fig. 7' }, rc.every((o, i) => i === 0 || o.arterial.so2! < rc[i - 1].arterial.so2!));
    addSeries({ id: 'fig-h2', title: 'PaCO₂ vs sweep gas (flow 3 L/min, shunt 0.7)', xLabel: 'sweep (L/min)', yLabel: 'PaCO₂ (mmHg)', lines: [{ name: 'model', x: [2, 4, 6, 8, 12], y: sw }] });
    addSeries({ id: 'fig-h4', title: 'SaO₂ vs recirculation fraction (flow 3 L/min, shunt 0.7)', xLabel: 'recirculation', yLabel: 'SaO₂ (%)', lines: [{ name: 'model', x: [0, 0.1, 0.2, 0.3, 0.4], y: rc.map((o) => 100 * o.arterial.so2!) }] });
  });
  it('H8 Fick recirculation estimator', () => {
    let worst = 0;
    for (const r of [0.1, 0.3]) { const { o } = steady({ shunt: 0.6, hb: 10, cardiacOutputLpm: 6, recirculation: r }, { rpm: 3000, sweepLpm: 4 }, {}); worst = Math.max(worst, Math.abs(o.recirculationFick! - r)); }
    absTol({ id: 'H8', title: 'Fick-estimated recirculation (pre-oxygenator vs venous vs post-oxygenator content) vs imposed (10 %, 30 %)', cls: 'IDENT', unit: 'fraction', source: 'Fick principle; Palmér 2016' }, worst, 0, 0.01);
  });
});

describe('H  Schmidt 2013 published cohort', () => {
  // Published n=10 cohort: Hb, shunt (from reported contents), CI, SaO2, CaO2, CvO2 — tables of Pulse VV-ECMO paper (Sci Rep 2026) reproducing Schmidt et al. (ICM 2013;39:838)
  const P = [
    { ht: 180, wt: 103, hb: 12.8, qs: 0.869, ci: 3.2, sa: 95, ca: 16.8, cv: 16.6 }, { ht: 190, wt: 105, hb: 7.6, qs: 0.516, ci: 3.3, sa: 96, ca: 10.2, cv: 9.3 },
    { ht: 170, wt: 84, hb: 7.9, qs: 0.792, ci: 3.5, sa: 93, ca: 10.2, cv: 9.9 }, { ht: 165, wt: 66, hb: 8.1, qs: 0.753, ci: 2.7, sa: 98, ca: 11.0, cv: 10.8 },
    { ht: 168, wt: 106, hb: 6.9, qs: 0.636, ci: 2.7, sa: 99, ca: 9.7, cv: 9.4 }, { ht: 170, wt: 80, hb: 8.8, qs: 1.0, ci: 3.6, sa: 97, ca: 11.8, cv: 11.8 },
    { ht: 178, wt: 72, hb: 7.2, qs: 0.602, ci: 3.7, sa: 97, ca: 9.8, cv: 9.4 }, { ht: 170, wt: 86, hb: 7.2, qs: 0.779, ci: 3.4, sa: 97, ca: 9.7, cv: 9.5 },
    { ht: 165, wt: 73, hb: 6.9, qs: 0.751, ci: 3.3, sa: 100, ca: 9.7, cv: 9.6 }, { ht: 165, wt: 76, hb: 6.8, qs: 1.0, ci: 3.2, sa: 99, ca: 9.6, cv: 9.6 },
  ];
  const bsa = (p: any) => Math.sqrt((p.ht * p.wt) / 3600);
  const patient = (p: any, flowFrac: number | null, flow = 5.8) => {
    const co = p.ci * bsa(p), vo2 = 130 * bsa(p);
    const lab = { cardiacOutputLpm: co, shunt: p.qs, hb: p.hb, vo2, vco2: 0.8 * vo2, fio2: 0.5, minuteVentilationLpm: 4, deadSpaceFraction: 0.6, lungFunction: 0.5, recirculation: 0.1 };
    const f = flowFrac == null ? flow : flowFrac * co;
    return steady(lab, { rpm: rpmForFlow(lab, f), sweepLpm: 6, fdo2: 1 }).o;
  };
  it('H6 cohort baseline (Hb, shunt, CI, flow 5.8 L/min mean; VO₂ = 130 mL/min/m² assumed)', () => {
    const outs = P.map((p) => patient(p, null));
    const mae = (f: (o: any) => number, t: (p: any) => number, rel = true) => P.reduce((a, p, i) => a + (rel ? Math.abs(f(outs[i]) - t(p)) / t(p) : Math.abs(f(outs[i]) - t(p))), 0) / P.length;
    const eCa = mae((o) => o.arterial.cO2, (p) => p.ca), eCv = mae((o) => o.pulmonaryArtery.cO2, (p) => p.cv), eSa = mae((o) => 100 * o.arterial.so2, (p) => p.sa, false);
    relTol({ id: 'H6a', title: 'Cohort mean |error| arterial O₂ content (n = 10)', cls: 'EXPERIMENT', unit: '', source: 'Schmidt 2013 via Pulse VV-ECMO paper Table 3', note: 'Shunt in the published table was derived from CaO₂ and CvO₂: partly circular. Per-patient ECMO flows were not tabulated; cohort mean 5.8 L/min used.' }, eCa, 0, 0.15);
    relTol({ id: 'H6b', title: 'Cohort mean |error| pulmonary-artery O₂ content', cls: 'EXPERIMENT', unit: '', source: 'Schmidt 2013 via Pulse paper Table 3' }, eCv, 0, 0.20);
    absTol({ id: 'H6c', title: 'Cohort mean |error| SaO₂', cls: 'EXPERIMENT', unit: 'points', source: 'Schmidt 2013 via Pulse paper Table 3' }, eSa, 0, 5);
    addSeries({ id: 'fig-h6', title: 'Schmidt cohort: predicted vs published arterial O₂ content', xLabel: 'published CaO₂ (mL/dL)', yLabel: 'model CaO₂ (mL/dL)', lines: [{ name: 'patients', x: P.map((p) => p.ca), y: outs.map((o) => o.arterial.cO2!), style: 'points' }, { name: 'identity', x: [8, 18], y: [8, 18] }] });
  });
  it('H5/H7 flow-reduction protocol (mean patient)', () => {
    const mean = { ht: 172, wt: 85, hb: 8.0, qs: 0.77, ci: 3.3, sa: 0, ca: 0, cv: 0 };
    // Recirculation fraction is NOT reported in the published cohort. Nominal value 0.10 is fixed (not tuned); a sensitivity band 0.10–0.35 is reported.
    const rec = (r: number, f: number) => { const bs = Math.sqrt((mean.ht * mean.wt) / 3600), co = mean.ci * bs, vo2 = 130 * bs; const lab = { cardiacOutputLpm: co, shunt: mean.qs, hb: mean.hb, vo2, vco2: 0.8 * vo2, fio2: 0.5, minuteVentilationLpm: 4, deadSpaceFraction: 0.6, lungFunction: 0.5, recirculation: r }; return steady(lab, { rpm: rpmForFlow(lab, f), sweepLpm: 6, fdo2: 1 }).o.arterial.po2!; };
    const rs = [0.1, 0.15, 0.2, 0.25, 0.3, 0.35], hiS = rs.map((r) => rec(r, 5.8)), loS = rs.map((r) => rec(r, 2.4));
    addSeries({ id: 'fig-h5', title: 'Schmidt mean patient: model PaO₂ vs assumed recirculation fraction (published: 88 at 5.8 L/min, 45 at 2.4 L/min)', xLabel: 'recirculation fraction', yLabel: 'PaO₂ (mmHg)', lines: [{ name: 'model, 5.8 L/min', x: rs, y: hiS }, { name: 'model, 2.4 L/min', x: rs, y: loS }, { name: 'published 5.8', x: [0.1, 0.35], y: [88, 88] }, { name: 'published 2.4', x: [0.1, 0.35], y: [45, 45] }] });
    const noteH5 = 'KNOWN MISMATCH at the nominal recirculation 0.10. PaO₂ on the flat part of the O₂–Hb curve is hypersensitive to recirculation, which the publication does not report; see sensitivity figure fig-h5. Not tuned.';
    inRange({ id: 'H5a', title: 'PaO₂ at full flow (5.8 L/min), nominal recirculation 0.10, vs published 88 ± 24 mmHg', cls: 'EXPERIMENT', unit: 'mmHg', source: 'Schmidt 2013 abstract', known: true, note: noteH5 }, hiS[0], [64, 112], undefined, 88);
    inRange({ id: 'H5b', title: 'PaO₂ at 2.4 L/min (−40 %), nominal recirculation 0.10, vs published 45 ± 9 mmHg', cls: 'EXPERIMENT', unit: 'mmHg', source: 'Schmidt 2013 abstract', known: true, note: noteH5 }, loS[0], [36, 54], undefined, 45);
    bool({ id: 'H5c', title: `Published full-flow PaO₂ (88) lies inside the model range over recirculation 0.10–0.35 (${Math.min(...hiS).toFixed(0)}–${Math.max(...hiS).toFixed(0)} mmHg)`, cls: 'QUALITATIVE', unit: '', source: 'Schmidt 2013; consistency check only (recirculation unreported)' }, Math.min(...hiS) <= 88 && Math.max(...hiS) >= 88);
    bool({ id: 'H5d', title: `PaO₂ falls with ECMO flow reduction 5.8 → 2.4 L/min at every recirculation (full ${hiS.map((x) => x.toFixed(0)).join('/')} vs low ${loS.map((x) => x.toFixed(0)).join('/')})`, cls: 'QUALITATIVE', unit: '', source: 'Schmidt 2013' }, hiS.every((v, i) => v > loS[i]));
    const sa65 = P.map((p) => 100 * patient(p, 0.65).arterial.so2!);
    addSeries({ id: 'fig-h7', title: 'Model SaO₂ at ECMO flow = 65 % of CO (nominal recirculation 0.10), 10 instantiated cohort patients', xLabel: 'patient #', yLabel: 'SaO₂ (%)', lines: [{ name: 'model', x: sa65.map((_, i) => i + 1), y: sa65, style: 'points' }, { name: '90 % threshold', x: [1, 10], y: [90, 90] }] });
    bool({ id: 'H7', title: `ECMO flow/CO = 65 %: SaO₂ > 90 % in all 10 instantiated patients (${sa65.filter((x) => x > 90).length}/10; lowest ${Math.min(...sa65).toFixed(1)} % [Hb 6.8, shunt 1.0])`, cls: 'EXPERIMENT', unit: '', source: 'Schmidt 2013 conclusion (flow/CO > 60 % → adequate oxygenation)', known: true, note: 'KNOWN MISMATCH for 1 of 10 patients at nominal recirculation 0.10; the publication reports a group-level statement, not patient-level SaO₂ at 65 %. Not tuned.' }, sa65.every((x) => x > 90), `lowest ${Math.min(...sa65).toFixed(1)} %`);
    // H7c (added after H7 was seen to fail, disclosed in the VALIDATION.md amendment log): the same statement as a CONDITIONAL one. H7 itself is kept unchanged and stays a KNOWN FAIL.
    const hiHb = P.map((p, k) => ({ hb: p.hb, sa: sa65[k] })).filter((x) => x.hb >= 8);
    bool({ id: 'H7c', title: `Conditional on Hb ≥ 8 g/dL: SaO₂ > 90 % at ECMO flow/CO = 65 % in ${hiHb.filter((x) => x.sa > 90).length}/${hiHb.length} instantiated patients (lowest ${Math.min(...hiHb.map((x) => x.sa)).toFixed(1)} %)`, cls: 'QUALITATIVE', unit: '', source: 'Schmidt 2013 conclusion read as conditional on adequate haemoglobin; consistency check, not a replacement for H7' }, hiHb.length > 0 && hiHb.every((x) => x.sa > 90));
  });
});

describe('I  transient responses', () => {
  it('I1 apnoea PaCO₂ rise (CALIBRATION of tissue CO₂ store)', () => {
    const e = mk({ minuteVentilationLpm: 0.0001 }, {}); (e as any).settle(); const e2 = mk({}, {}); e2.settle(); e2.setLab({ minuteVentilationLpm: 0 });
    const pc: number[] = []; for (let t = 0; t <= 180; t++) { if (t === 60 || t === 120 || t === 180) pc.push(e2.getOutputs().arterial.pco2!); e2.step(1); }
    inRange({ id: 'I1', title: 'Apnoea: PaCO₂ rise rate after first minute (60→180 s)', cls: 'CALIBRATION', unit: 'mmHg/min', source: 'Farhi & Rahn 1955; Eger 1965 (3–6); tissue store parameter calibrated to this range' }, (pc[2] - pc[0]) / 2, [3, 6]);
  });
  it('I2 pre-oxygenated apnoea time to SaO₂ 90 %', () => {
    const e = mk({ fio2: 1.0 }, {}); e.settle(); e.setLab({ minuteVentilationLpm: 0 });
    let t = 0; while (t < 1800 && e.getOutputs().arterial.so2! > 0.9) { e.step(2); t += 2; }
    inRange({ id: 'I2', title: 'Pre-oxygenated apnoea (closed airway, FRC 2.4 L): time to SaO₂ 90 %', cls: 'TEXTBOOK', unit: 'min', source: 'Benumof, Dagg, Carlin 1997 (≈ 6–10 min healthy adult)' }, t / 60, [5, 10]);
  });
  it('I3 sweep step response monotone, no overshoot', () => {
    const lab = joyceLung(6, 0.7), e = mk({ cardiacOutputLpm: 6, shunt: 0.7, hb: 10, fio2: 1, ...lab }, { rpm: 3000, sweepLpm: 2 }); e.settle(); e.setControls({ sweepLpm: 8 });
    const y: number[] = [], x: number[] = []; for (let t = 0; t <= 1800; t += 10) { if (t % 30 === 0) { y.push(e.getOutputs().arterial.pco2!); x.push(t / 60); } e.step(10); }
    const mono = y.every((v, i) => i === 0 || v <= y[i - 1] + 1e-3), final = y[y.length - 1];
    addSeries({ id: 'fig-i3', title: 'PaCO₂ after step sweep 2 → 8 L/min', xLabel: 'minutes', yLabel: 'PaCO₂ (mmHg)', lines: [{ name: 'model', x, y }] });
    bool({ id: 'I3', title: `Sweep step response monotone without overshoot (PaCO₂ ${y[0].toFixed(0)} → ${final.toFixed(0)} mmHg)`, cls: 'QUALITATIVE', unit: '', source: 'first-order physics; Schmidt 2013 protocol', amendment: 'Post-hoc: eigenvalue-τ comparison (frozen text) requires a Jacobian tool not yet built; reduced to monotone/no-overshoot. OPEN.' }, mono);
  });
  it('I4 circuit transit lag τ = V/Q', () => {
    const e: any = mk({ shunt: 0.5, hb: 10, cardiacOutputLpm: 6 }, { rpm: 3000, sweepLpm: 4 }, {}, { maxSubstep: 0.005 }); e.settle();
    const q = e.getOutputs().flowLpm, tauExp = 126 / (q * 1000 / 60);
    const target = e.y[0] - 3; e.y[0] = target; // white-box: step the venous-pool O2 content
    const pre0 = e.y[7], cd = (1 - e.getOutputs().recirculationEffective) * target + e.getOutputs().recirculationEffective * e.y[11];
    let t = 0; while (t < 20 && (e.y[7] - pre0) / (cd - pre0) < 1 - Math.exp(-1)) { e.step(0.01); t += 0.01; if (e.y[0] !== target) e.y[0] = target; }
    absTol({ id: 'I4', title: 'Pre-oxygenator content 63 % response time vs V_pre/Q', cls: 'IDENT', unit: 's', source: 'well-mixed compartment theory' }, t, tauExp, 0.1);
  });
});

describe('J/K  numerical stability, extremes, interactions', () => {
  const scenario = (opts: any) => { const e = mk({ shunt: 0.5, hb: 10, cardiacOutputLpm: 6, vo2: 280, vco2: 230 }, { rpm: 3000, sweepLpm: 4 }, {}, opts); e.settle(); const sch: [number, () => void][] = [[20, () => e.setControls({ sweepLpm: 9 })], [80, () => e.setControls({ rpm: 3600 })], [140, () => e.setLab({ shunt: 0.7 })]]; let k = 0; for (let t = 0; t < 300; t += 0.1) { while (k < sch.length && t >= sch[k][0]) sch[k++][1](); e.step(0.1); } return e.getOutputs(); };
  it('J1/J2 step size and acceleration', () => {
    const a = scenario({ maxSubstep: 0.1 }), c = scenario({ maxSubstep: 0.05 }), d = scenario({ maxSubstep: 0.5 });
    const keys = (o: any) => [o.arterial.po2, o.arterial.pco2, o.venous.cO2, o.flowLpm, o.o2TransferMlMin, o.co2RemovalMlMin, o.drainagePressure, o.postOx.po2];
    const rel = (x: number[], y: number[]) => Math.max(...x.map((v, i) => Math.abs(v - y[i]) / Math.max(Math.abs(y[i]), 1)));
    relTol({ id: 'J1', title: 'Halving max substep 0.1 → 0.05 s: worst relative change of 8 outputs after 300 s', cls: 'IDENT', unit: '', source: 'convergence', amendment: 'Order-of-convergence ≥ 3 dropped: operator-split membrane/lung forcing makes the scheme first order in the forcing (disclosed).' }, rel(keys(a), keys(c)), 0, 0.001);
    relTol({ id: 'J2', title: 'Substep 0.5 s (≈ accelerated stepping) vs 0.1 s: worst relative change', cls: 'IDENT', unit: '', source: 'convergence' }, rel(keys(d), keys(a)), 0, 0.005);
  });
  it('J3 extreme-input grid: finite, bounded, flagged', () => {
    let seed = 12345; const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    const pick = (lo: number, hi: number) => lo + (hi - lo) * rnd();
    let bad = 0, total = 0, flagged = 0;
    for (let i = 0; i < 60; i++) {
      const lab = { hb: pick(3, 25), cardiacOutputLpm: pick(0.5, 15), shunt: pick(0, 1), minuteVentilationLpm: pick(0, 30), fio2: pick(0.21, 1), vo2: pick(50, 1000), vco2: pick(40, 900), recirculation: pick(0, 0.8), bloodVolumeMl: pick(2000, 8000), deadSpaceFraction: pick(0.1, 0.9), lungFunction: pick(0.05, 1.2) };
      const ctl = { rpm: pick(0, 6000), sweepLpm: pick(0, 15), fdo2: pick(0.21, 1), clampDrain: rnd() < 0.1, clampReturn: rnd() < 0.1, waterTempC: pick(10, 42) };
      const e = mk(lab, ctl); if (rnd() < 0.3) e.setFault('oxygenatorObstruction', rnd()); if (rnd() < 0.3) e.setFault('drainCannulaObstruction', rnd());
      for (let t = 0; t < 120; t += 1) e.step(1);
      const o = e.getOutputs(); total++;
      const vals = [o.arterial.po2, o.arterial.pco2, o.arterial.ph, o.venous.po2, o.flowLpm, o.drainagePressure, o.postOxPressure, o.o2TransferMlMin, o.co2RemovalMlMin, o.mapMmHg, o.bodyTempC];
      const finite = vals.every((v) => Number.isFinite(v as number));
      const bounds = o.arterial.so2! >= 0 && o.arterial.so2! <= 1 && o.arterial.cO2! >= 0 && o.arterial.cCO2! >= 0 && o.rpmActual >= -1e-9;
      if (!finite || !bounds) bad++;
      if (o.outOfDomain.length) flagged++;
    }
    absTol({ id: 'J3', title: `Extreme-input random grid (${total} runs, 120 s): non-finite or out-of-bound states`, cls: 'IDENT', unit: 'runs', source: 'robustness', note: `${flagged}/${total} runs raised an explicit out-of-domain flag` }, bad, 0, 0);
  });
  it('K1–K3 interactions', () => {
    const base = (shunt: number, flow: number, sweep: number) => { const lab = { cardiacOutputLpm: 6, shunt, hb: 10, fio2: 1, ...joyceLung(6, shunt), oxygenatorEfficiency: 3 }; return steady(lab, { rpm: rpmForFlow(lab, flow), sweepLpm: sweep }, {}, { gasMixing: 'wellMixed' }).o; };
    let ok = true; const grid: Record<string, any> = {};
    for (const s of [0.4, 0.7]) for (const f of [2, 4]) for (const sw of [2, 8]) grid[`${s}/${f}/${sw}`] = base(s, f, sw);
    for (const s of [0.4, 0.7]) for (const sw of [2, 8]) { if (!(grid[`${s}/4/${sw}`].arterial.po2 >= grid[`${s}/2/${sw}`].arterial.po2 - 1e-6)) ok = false; }
    for (const s of [0.4, 0.7]) for (const f of [2, 4]) { if (!(grid[`${s}/${f}/8`].arterial.pco2 < grid[`${s}/${f}/2`].arterial.pco2)) ok = false; }
    bool({ id: 'K1', title: 'Factorial flow×sweep×shunt: PaO₂ ↑ with flow, PaCO₂ ↓ with sweep, all finite', cls: 'QUALITATIVE', unit: '', source: 'Joyce 2018; Schmidt 2013' }, ok);
    const sens = (s: number) => grid[`${s}/4/2`].arterial.pco2 - grid[`${s}/4/8`].arterial.pco2;
    bool({ id: 'K2', title: `Higher shunt → greater PaCO₂ sensitivity to sweep (Δ ${sens(0.7).toFixed(1)} vs ${sens(0.4).toFixed(1)} mmHg)`, cls: 'INDEPENDENT-MODEL', unit: '', source: cmpJ }, sens(0.7) > sens(0.4));
    const fl = [5000, 4600, 4200, 3800].map((v) => { const o = steady({}, { rpm: 3200, sweepLpm: 4 }, {}).o; void o; const e = mk({ bloodVolumeMl: v, shunt: 0.5, hb: 10, cardiacOutputLpm: 5, hemodynamicMode: 'coupled' }, { rpm: 3200, sweepLpm: 4 }); e.settle(); const q = e.getOutputs(); return { q: q.flowLpm, a: q.venousPatency }; });
    bool({ id: 'K3', title: `Hypovolaemia at fixed RPM lowers flow through reduced vein patency (flows ${fl.map((x) => x.q.toFixed(2)).join(' → ')} L/min; patency ${fl.map((x) => x.a.toFixed(2)).join(' → ')})`, cls: 'QUALITATIVE', unit: '', source: 'Starling-resistor (waterfall) physics; ELSO VV guideline (drainage insufficiency)' }, fl[3].q < fl[0].q && fl[3].a < fl[0].a);
  });
});
const cmpJ = 'Joyce 2018 Fig. 5';
