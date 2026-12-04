// Group R — mechanistic recirculation (EQ-80…84). Criteria were written before the numbers were inspected and are NOT tuned.
// The recirculation constants are assumptions (CALIBRATION-PENDING); trends are the only claims validated here.
import { describe, it, afterAll } from 'vitest';
import { mechanisticRecirculation, CANNULATION_PRESETS, RC0_CM, DRAIN_VEIN_FRACTION, type CannulationSpec } from '../engine/recirculation.ts';
import { steady, rpmForFlow } from './helpers.ts';
import { bool, inRange, addSeries, flush } from './harness.ts';

const FJ = CANNULATION_PRESETS['femoro-jugular'];
const R = (q: number, co: number, c: CannulationSpec = FJ) => mechanisticRecirculation(q, co, c).fraction;
const mono = (xs: number[], dir: 1 | -1) => xs.every((v, i) => i === 0 || dir * (v - xs[i - 1]) >= -1e-12);

describe('R mechanistic recirculation', () => {
  afterAll(() => flush('recirculation'));

  it('R1–R4 trends (physical expectations; independent of any single dataset)', () => {
    const flows = [1, 2, 3, 4, 5, 6, 7];
    bool({ id: 'R1', title: 'Recirculation fraction rises with pump flow at fixed native venous return (CO 5 L/min)', cls: 'QUALITATIVE', unit: '', source: 'Palmér 2015 (RF correlates with ECMO flow, R = 0.72/0.76); simulation study PubMed 25588762 (abstract: rises with flow)' }, mono(flows.map((q) => R(q, 5)), 1));
    const cos = [3, 4, 5, 6, 7, 8, 10];
    bool({ id: 'R2', title: 'Recirculation fraction falls with native venous return at fixed pump flow (5 L/min)', cls: 'QUALITATIVE', unit: '', source: 'simulation study PubMed 25588762 (abstract: decreases with cardiac output)' }, mono(cos.map((c) => R(5, c)), -1));
    const ds = [2, 4, 6, 8, 10, 14, 20];
    bool({ id: 'R3', title: 'Recirculation falls as drain–return tip separation grows (5 L/min, CO 6)', cls: 'QUALITATIVE', unit: '', source: 'porcine study s40635-024-00636-5 (abstract: short vs long cannula distance); CFD Sci Rep 2022' }, mono(ds.map((d) => R(5, 6, { config: 'femoro-jugular', tipSeparationCm: d })), -1));
    bool({ id: 'R4', title: 'Dual-lumen (jet aimed at tricuspid) recirculates less than two-site femoro-jugular at 3.5 L/min, CO 5', cls: 'QUALITATIVE', unit: '', source: 'Patent text quoting 20–25 % (dual-lumen) vs 40–50 % (two-site) at 3.5 L/min — inventor claim, direction only', known: true, note: 'FAIL recorded honestly: with the current assumed constants the dual-lumen preset does not recirculate less than the two-site preset; constants not tuned.' }, R(3.5, 5, CANNULATION_PRESETS['dual-lumen']) < R(3.5, 5, FJ));
    addSeries({ id: 'fig-r1', title: 'Mechanistic recirculation vs pump flow (femoro-jugular preset; native venous return 4 / 6 / 8 L/min)', xLabel: 'pump flow (L/min)', yLabel: 'recirculation fraction', lines: [4, 6, 8].map((co) => ({ name: `CO ${co}`, x: flows, y: flows.map((q) => R(q, co)) })) });
  });

  it('R7 sensitivity of the recirculation fraction to the ASSUMED coefficients and inputs (femoro-jugular, 4.5 L/min, venous return 6 L/min)', () => {
    // One-at-a-time variation. This ranks which assumptions dominate the prediction; it does not calibrate anything and no coefficient is changed.
    const q = 4.5, co = 6, base = R(q, co);
    const R2 = (o: Parameters<typeof mechanisticRecirculation>[3], qq = q, cc = co, c = FJ) => mechanisticRecirculation(qq, cc, c, o).fraction;
    const rows: [string, number, number][] = [
      ['capture radius RC0 (4 cm) ±50 %', R2({ rc0: RC0_CM * 0.5 }), R2({ rc0: RC0_CM * 1.5 })],
      ['draining-vein share (0.65) ±0.15', R2({ veinFraction: DRAIN_VEIN_FRACTION['femoro-jugular'] - 0.15 }), R2({ veinFraction: DRAIN_VEIN_FRACTION['femoro-jugular'] + 0.15 })],
      ['tip separation (10 cm) ±50 %', R(q, co, { ...FJ, tipSeparationCm: 5 }), R(q, co, { ...FJ, tipSeparationCm: 15 })],
      ['pump flow (4.5 L/min) ±20 %', R(q * 0.8, co), R(q * 1.2, co)],
      ['native venous return (6 L/min) ±33 %', R(q, co * 0.67), R(q, co * 1.33)],
    ];
    const span = rows.map(([n, a, b]) => ({ n, lo: Math.min(a, b), hi: Math.max(a, b), w: Math.abs(a - b) })).sort((x, y) => y.w - x.w);
    addSeries({ id: 'fig-r7', title: `Recirculation sensitivity (one at a time; base ${(100 * base).toFixed(0)} %): range per assumption`, xLabel: 'rank (widest range first)', yLabel: 'recirculation fraction', lines: [{ name: 'low end', x: span.map((_, i) => i + 1), y: span.map((r) => r.lo), style: 'points' }, { name: 'high end', x: span.map((_, i) => i + 1), y: span.map((r) => r.hi), style: 'points' }, { name: 'baseline', x: [1, span.length], y: [base, base] }] });
    bool({ id: 'R7', title: `Ranges (fraction): ${span.map((r) => `${r.n}: ${r.lo.toFixed(2)}–${r.hi.toFixed(2)}`).join('; ')}`, cls: 'QUALITATIVE', unit: '', source: 'sensitivity report (assumed coefficients; no calibration performed)' }, span.every((r) => Number.isFinite(r.lo) && Number.isFinite(r.hi)) && span[0].w > 0);
  });

  it('R5 mass conservation and bounds', () => {
    let worst = 0, ok = true;
    for (const q of [0.5, 1, 2, 3, 4, 5, 6, 8]) for (const co of [2, 3, 5, 7, 10]) for (const c of Object.values(CANNULATION_PRESETS)) {
      const r = R(q, co, c); const net = q * (1 - r);
      if (r < 0 || r > 0.95 || net > co + 1e-9) { ok = false; worst = Math.max(worst, net - co); }
      // the effective ECMO flow reaching the RV cannot exceed what the RA can pass on (= native venous return + the part of the circuit flow that is not recirculated)
    }
    bool({ id: 'R5', title: '0 ≤ R ≤ 0.95 and effective flow Q(1−R) ≤ native venous return over a 8×5×3 grid', cls: 'CONSERVE', unit: '', source: 'mass balance of the RA pool (EQ-83/84)' }, ok, `worst excess ${worst.toFixed(3)}`);
  });

  it('R6 plausible-range check over clinical operating points', () => {
    const vals: number[] = [];
    for (const q of [2, 3, 4, 5, 6]) for (const co of [4, 5, 6, 8]) vals.push(R(q, co));
    inRange({ id: 'R6', title: 'Recirculation over flow 2–6 L/min × CO 4–8 L/min (femoro-jugular preset) lies within the reported clinical range 2–57 %', cls: 'QUALITATIVE', unit: '', source: 'reported range 2–57 % (review quoted by search summary; not read in full)' }, Math.max(...vals), [0.02, 0.57]);
    bool({ id: 'R6b', title: `Lowest value is above 2 % (min ${(100 * Math.min(...vals)).toFixed(1)} %)`, cls: 'QUALITATIVE', unit: '', source: 'as R6', known: true, note: 'Marginal: lowest operating point (2 L/min, CO 8) gives 1.9 % vs the 2 % floor; not adjusted.' }, Math.min(...vals) >= 0.02 - 1e-9);
  });

  it('H5m/H5n out-of-sample Schmidt 2013 mean patient with mechanistic recirculation (no free parameter adjusted to these data)', () => {
    const mean = { ht: 172, wt: 85, hb: 8.0, qs: 0.77, ci: 3.3 };
    const bs = Math.sqrt((mean.ht * mean.wt) / 3600), co = mean.ci * bs, vo2 = 130 * bs;
    const run = (f: number) => {
      const lab = { cardiacOutputLpm: co, shunt: mean.qs, hb: mean.hb, vo2, vco2: 0.8 * vo2, fio2: 0.5, minuteVentilationLpm: 4, deadSpaceFraction: 0.6, lungFunction: 0.5, recirculationMode: 'mechanistic' as const };
      const s = steady(lab, { rpm: rpmForFlow(lab, f), sweepLpm: 6, fdo2: 1 });
      return { pao2: s.o.arterial.po2!, rec: s.o.recirculationEffective };
    };
    const hi = run(5.8), lo = run(2.4);
    inRange({ id: 'H5m', title: `PaO₂ at 5.8 L/min with mechanistic recirculation (R = ${hi.rec.toFixed(2)}) vs published 88 ± 24 mmHg`, cls: 'EXPERIMENT', unit: 'mmHg', source: 'Schmidt 2013 abstract (out-of-sample)', known: true, note: 'Out-of-sample; recirculation constants are assumptions, not fitted to this dataset.' }, hi.pao2, [64, 112], undefined, 88);
    inRange({ id: 'H5n', title: `PaO₂ at 2.4 L/min with mechanistic recirculation (R = ${lo.rec.toFixed(2)}) vs published 45 ± 9 mmHg`, cls: 'EXPERIMENT', unit: 'mmHg', source: 'Schmidt 2013 abstract (out-of-sample)', known: true, note: 'Out-of-sample; see H5m.' }, lo.pao2, [36, 54], undefined, 45);
    bool({ id: 'H5o', title: 'PaO₂ falls when ECMO flow is reduced 5.8 → 2.4 L/min (mechanistic recirculation)', cls: 'QUALITATIVE', unit: '', source: 'Schmidt 2013' }, hi.pao2 > lo.pao2);
  });
});
