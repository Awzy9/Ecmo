// Membrane oxygenator gas transfer: blood-side slices with finite diffusing capacity D_L and a sweep-gas model.
// Default gas topology = CROSSFLOW (each blood slice sees fresh sweep gas, V̇/N, well mixed inside the slice), which is the
// geometry of hollow-fibre oxygenators (blood around fibres, gas inside). 'wellMixed' = one gas compartment for the whole device
// (Pulse 'oxygenator gas compartment', Joyce 2018 'ideal oxygenator'), used for like-for-like comparison with those models.
// Counter-current was tried and removed: unstable at low sweep and not representative (see PROGRESS.md). EQ-60…EQ-66.
import { PB_DEFAULT, PH2O, gasStateFromContents, o2Content, satFromPo2, co2Content, pHFrom, type BloodParams, type GasState } from './blood.ts';

export interface OxInlet { cO2: number; cCO2: number; qLpm: number; params: BloodParams }
export interface OxSettings { dlO2: number; dlCO2: number; sweepLpm: number; fdo2: number; pb?: number; slices?: number; gasMixing?: 'crossflow' | 'wellMixed' }
export interface OxResult {
  cO2out: number; cCO2out: number;
  o2Transfer: number;   // mL/min STPD into blood (+)
  co2Removal: number;   // mL/min STPD out of blood (+)
  exhaustPco2: number | null; exhaustFo2: number | null;
  outState: GasState;
  sliceO2?: number[]; sliceCO2?: number[]; // per-slice transfer (mL/min STPD), blood flowing through the N slices in series: used for the blood gas profile along the membrane
  gasO2Balance: number; gasCO2Balance: number; // gas-side bookkeeping residuals (mL/min) for test G6
}
/** ATPD (24 °C, dry) → STPD conversion for sweep gas flow set at ambient (EQ-60). */
export const SWEEP_ATPD_TO_STPD = 273.15 / (273.15 + 24);
export const AMBIENT_FCO2 = 0.0004;
export const DL_O2_NOMINAL = 0.55; // mL/min/mmHg — set by G1 calibration (ISO-7199-type inlet → 325 mL/min at 5 L/min)
export const DL_CO2_NOMINAL = 40;  // mL/min/mmHg — CALIBRATION to ISO-type rated CO2 removal (~250 mL/min at 5 L/min blood, 5 L/min sweep; gives 230, −8.1 %). The Pulse paper value (14) belongs to its well-mixed gas model and gives 184 under crossflow gas topology.
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function solveOxygenator(inlet: OxInlet, s: OxSettings): OxResult {
  const N = s.slices ?? 10;
  const pb = s.pb ?? PB_DEFAULT, pw = pb - PH2O;
  const q10 = inlet.qLpm * 10; // dL/min
  const vgIn = Math.max(s.sweepLpm, 0) * SWEEP_ATPD_TO_STPD * 1000; // mL/min STPD dry
  const fo2in = s.fdo2, fco2In = s.fdo2 >= 0.999 ? 0 : AMBIENT_FCO2; // medical O2 has no CO2; blended air carries ambient CO2 (as Pulse)
  const P = inlet.params;
  // No blood flow, or no sweep gas (stagnant gas phase equilibrates with blood → no net transfer): EQ-61
  if (inlet.qLpm < 0.05 || s.sweepLpm < 0.005) {
    const st = gasStateFromContents(inlet.cO2, inlet.cCO2, P);
    return { cO2out: inlet.cO2, cCO2out: inlet.cCO2, o2Transfer: 0, co2Removal: 0, exhaustPco2: null, exhaustFo2: null, outState: st, gasO2Balance: 0, gasCO2Balance: 0 };
  }
  /** One blood slice exchanging with gas of composition (fO2,fCO2); Heun predictor–corrector; transfer capped at diffusion equilibrium (EQ-62). */
  const exch = (c: number, cc: number, st: GasState, fO2: number, fCO2: number, capO2: number) => {
    let dO = (s.dlO2 / N) * (fO2 * pw - st.po2);
    let dC = (s.dlCO2 / N) * (st.pco2 - fCO2 * pw);
    const ceO = o2Content(fO2 * pw, satFromPo2(fO2 * pw, st.pH, st.pco2, P.tempC), P.hb);
    const pgC = Math.max(fCO2 * pw, 0.1);
    const so2End = Math.min(1, Math.max(0.01, (c + dO / q10 - 0.0031 * st.po2) / (1.34 * P.hb))); // Haldane: use post-loading saturation
    const ceC = co2Content(pgC, pHFrom(pgC, so2End, P), so2End, P.hb, P.tempC);
    const limO = (ceO - c) * q10, limC = (cc - ceC) * q10;
    dO = dO >= 0 ? Math.min(dO, Math.max(limO, 0), capO2 / N) : Math.max(dO, Math.min(limO, 0)); // gas cannot supply more O2 than it carries (EQ-62b)
    dC = dC >= 0 ? Math.min(dC, Math.max(limC, 0)) : Math.max(dC, Math.min(limC, 0));
    return [dO, dC] as const;
  };
  const slice = (c: number, cc: number, fO2: number, fCO2: number, capO2: number, guess?: { po2: number; pco2: number }) => {
    const st0 = gasStateFromContents(c, cc, P, guess);
    const [a1, b1] = exch(c, cc, st0, fO2, fCO2, capO2);
    const st1 = gasStateFromContents(Math.max(c + a1 / q10, 0), Math.max(cc - b1 / q10, 0), P, { po2: st0.po2, pco2: st0.pco2 });
    const [a2, b2] = exch(c + a1 / q10, cc - b1 / q10, st1, fO2, fCO2, capO2);
    return { tO: 0.5 * (a1 + a2), tC: 0.5 * (b1 + b2), pcIn: st0.pco2, guess: { po2: st1.po2, pco2: st1.pco2 } };
  };
  const tO2 = new Array<number>(N).fill(0), tCO2 = new Array<number>(N).fill(0);
  let cO2 = inlet.cO2, cCO2 = inlet.cCO2;
  let guess: { po2: number; pco2: number } | undefined;
  let exhaustFo2 = fo2in, exhaustFco2 = fco2In;

  if (s.gasMixing === 'wellMixed') {
    let fO2 = fo2in, fCO2 = Math.max(fco2In, 0.01), relax = 0.5, prev = Infinity;
    for (let iter = 0; iter < 30; iter++) {
      cO2 = inlet.cO2; cCO2 = inlet.cCO2; guess = undefined;
      for (let j = 0; j < N; j++) { const r = slice(cO2, cCO2, fO2, fCO2, 0.97 * vgIn * fo2in, guess); tO2[j] = r.tO; tCO2[j] = r.tC; cO2 += r.tO / q10; cCO2 -= r.tC / q10; guess = r.guess; }
      const totO = tO2.reduce((a, b) => a + b, 0), totC = tCO2.reduce((a, b) => a + b, 0), vo = Math.max(vgIn - totO + totC, 1e-6);
      const nO = clamp01((vgIn * fo2in - totO) / vo), nC = clamp01((vgIn * fco2In + totC) / vo);
      const resid = Math.abs(nO - fO2) + Math.abs(nC - fCO2);
      if (resid > prev) relax = Math.max(relax * 0.5, 0.02);
      prev = resid;
      fO2 += relax * (nO - fO2); fCO2 += relax * (nC - fCO2);
      if (resid < 1e-7) break;
    }
    exhaustFo2 = fO2; exhaustFco2 = fCO2;
  } else {
    // crossflow: independent slices, each with fresh gas V/N (no global iteration)
    const v = vgIn / N;
    let vTot = 0, vO = 0, vC = 0;
    for (let j = 0; j < N; j++) {
      let fO2 = fo2in, fCO2 = Math.max(fco2In, 0.005), relax = 0.6, prev = Infinity, r = { tO: 0, tC: 0, pcIn: 45, guess: guess as { po2: number; pco2: number } | undefined };
      for (let it = 0; it < 24; it++) {
        r = slice(cO2, cCO2, fO2, fCO2, 0.97 * v * fo2in * N, guess);
        const ve = Math.max(v - r.tO + r.tC, 1e-9);
        const nO = clamp01((v * fo2in - r.tO) / ve), nC = Math.min(clamp01((v * fco2In + r.tC) / ve), Math.max(r.pcIn, fco2In * pw) / pw); // passive exchange: gas PCO2 cannot exceed inlet blood PCO2 (EQ-62c)
        const resid = Math.abs(nO - fO2) + Math.abs(nC - fCO2);
        if (resid > prev) relax = Math.max(relax * 0.5, 0.05);
        prev = resid; fO2 += relax * (nO - fO2); fCO2 += relax * (nC - fCO2);
        if (resid < 1e-6) break;
      }
      tO2[j] = r.tO; tCO2[j] = r.tC; cO2 += r.tO / q10; cCO2 -= r.tC / q10; guess = r.guess;
      vTot += v - r.tO + r.tC; vO += v * fo2in - r.tO; vC += v * fco2In + r.tC;
    }
    exhaustFo2 = vTot > 1e-9 ? vO / vTot : fo2in; exhaustFco2 = vTot > 1e-9 ? vC / vTot : fco2In;
  }
  const outSt = gasStateFromContents(cO2, cCO2, P, guess);
  const totO2 = tO2.reduce((a, b) => a + b, 0), totCO2 = tCO2.reduce((a, b) => a + b, 0);
  const vOut = vgIn - totO2 + totCO2;
  return {
    cO2out: cO2, cCO2out: cCO2, o2Transfer: totO2, co2Removal: totCO2,
    exhaustPco2: exhaustFco2 * pw, exhaustFo2, outState: outSt,
    sliceO2: tO2.slice(), sliceCO2: tCO2.slice(),
    gasO2Balance: (vgIn * fo2in - exhaustFo2 * vOut) - totO2, gasCO2Balance: (exhaustFco2 * vOut - vgIn * fco2In) - totCO2,
  };
}
