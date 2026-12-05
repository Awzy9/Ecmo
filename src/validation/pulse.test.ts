// Group U: comparison with an INDEPENDENT model, Kitware Pulse 4.4.0 (Schmidt-2013 pump-flow scenario, native build; data in docs/validation/pulse_reference.json).
// Pulse's virtual patient differs from ours (its ARDS shunt/Hb are not matched), so ABSOLUTE agreement is NOT claimed or tuned for.
// Criteria (written before our values at these points were computed): the DIRECTION of change when pump flow is reduced 5.8 → 2.4 L/min, and the trend being monotone.
import { describe, it, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { bool, flush, addSeries } from './harness.ts';
import { steady, rpmForFlow } from './helpers.ts';

afterAll(() => flush('pulse'));
const ref = JSON.parse(readFileSync('docs/validation/pulse_reference.json', 'utf8')).scenarios.SchmidtEtAl_PumpFlow as { ecmo_flow_lpm: number; aorta_po2: number; aorta_pco2: number; sao2: number }[];
const pf = ref.filter((r) => r.ecmo_flow_lpm > 0);   // 5.8, 4.6, 3.5, 2.4 L/min
// Sweep 10 L/min, sweep FdO2 1.0 = the settings in the Pulse scenario file (corrected from 6 after the first run; see VALIDATION.md amendment log 2026-12-05).
const mean = { ht: 172, wt: 85, hb: 8.0, qs: 0.77, ci: 3.3 };   // same published-cohort mean patient and nominal recirculation 0.10 as H5 (not tuned)
const model = (flow: number) => {
  const bs = Math.sqrt((mean.ht * mean.wt) / 3600), co = mean.ci * bs, vo2 = 130 * bs;
  const lab = { cardiacOutputLpm: co, shunt: mean.qs, hb: mean.hb, vo2, vco2: 0.8 * vo2, fio2: 0.5, minuteVentilationLpm: 4, deadSpaceFraction: 0.6, lungFunction: 0.5, recirculation: 0.1 };
  return steady(lab, { rpm: rpmForFlow(lab, flow), sweepLpm: 10, fdo2: 1 }).o.arterial;
};
describe('U  independent-model trend comparison (Pulse 4.4.0)', () => {
  it('U1–U3 pump-flow reduction: same direction as Pulse', () => {
    const m = pf.map((r) => model(r.ecmo_flow_lpm));
    const dec = (a: number[]) => a.every((v, i) => i === 0 || v < a[i - 1]), inc = (a: number[]) => a.every((v, i) => i === 0 || v > a[i - 1]);
    const mo = m.map((a) => a.po2!), mc = m.map((a) => a.pco2!), ms = m.map((a) => 100 * a.so2!);
    const fmt = (a: number[]) => a.map((v) => v.toFixed(1)).join(' → ');
    const src = 'Pulse 4.4.0 SchmidtEtAl_PumpFlow scenario (independent model, different virtual patient)';
    bool({ id: 'U1', title: 'PaO₂ falls monotonically as pump flow is reduced 5.8→2.4 L/min (both models)', cls: 'INDEPENDENT-MODEL', unit: '', source: src }, dec(pf.map((r) => r.aorta_po2)) && dec(mo), `Pulse ${fmt(pf.map((r) => r.aorta_po2))}; ours ${fmt(mo)} mmHg`);
    bool({ id: 'U2', title: 'PaCO₂ rises monotonically as pump flow is reduced (both models)', cls: 'INDEPENDENT-MODEL', unit: '', source: src }, inc(pf.map((r) => r.aorta_pco2)) && inc(mc), `Pulse ${fmt(pf.map((r) => r.aorta_pco2))}; ours ${fmt(mc)} mmHg`);
    bool({ id: 'U3', title: 'SaO₂ falls monotonically as pump flow is reduced (both models)', cls: 'INDEPENDENT-MODEL', unit: '', source: src }, dec(pf.map((r) => 100 * r.sao2)) && dec(ms), `Pulse ${fmt(pf.map((r) => 100 * r.sao2))}; ours ${fmt(ms)} %`);
    const x = pf.map((r) => r.ecmo_flow_lpm);
    addSeries({ id: 'fig-u1', title: 'PaO₂ vs ECMO flow: this model vs Pulse 4.4.0 (different virtual patients; trend comparison only)', xLabel: 'ECMO blood flow (L/min)', yLabel: 'PaO₂ (mmHg)', lines: [{ name: 'this model (mean cohort patient)', x, y: mo }, { name: 'Pulse 4.4.0', x, y: pf.map((r) => r.aorta_po2) }] });
    addSeries({ id: 'fig-u2', title: 'PaCO₂ vs ECMO flow: this model vs Pulse 4.4.0 (trend comparison only)', xLabel: 'ECMO blood flow (L/min)', yLabel: 'PaCO₂ (mmHg)', lines: [{ name: 'this model (mean cohort patient)', x, y: mc }, { name: 'Pulse 4.4.0', x, y: pf.map((r) => r.aorta_pco2) }] });
  });
});
