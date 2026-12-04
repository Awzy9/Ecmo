// Membrane oxygenator gas transfer: blood-side slices, counter-current plug-flow sweep gas, finite diffusing capacity.
// EQ-60…EQ-66 in CIRCUIT_MODEL.md. Diffusing capacities are device parameters (calibrated, see VALIDATION G1/G2).
import { PB_DEFAULT, PH2O, gasStateFromContents, type BloodParams, type GasState } from './blood.ts';

export interface OxInlet { cO2: number; cCO2: number; qLpm: number; params: BloodParams }
export interface OxSettings { dlO2: number; dlCO2: number; sweepLpm: number; fdo2: number; pb?: number; slices?: number }
export interface OxResult {
  cO2out: number; cCO2out: number;
  o2Transfer: number;   // mL/min STPD into blood (+)
  co2Removal: number;   // mL/min STPD out of blood (+)
  exhaustPco2: number | null; exhaustFo2: number | null;
  outState: GasState;
  gasO2Balance: number; gasCO2Balance: number; // gas-side bookkeeping residuals (mL/min) for test G6
}
/** ATPD (24 °C, dry) → STPD conversion for sweep gas flow set at ambient (EQ-60). */
export const SWEEP_ATPD_TO_STPD = 273.15 / (273.15 + 24);
export const AMBIENT_FCO2 = 0.0004;

export const DL_O2_NOMINAL = 0.55; // mL/min/mmHg, calibrated so ISO-7199-type inlet gives 325 mL/min at 5 L/min (VALIDATION G1, CALIBRATION)
export const DL_CO2_NOMINAL = 14;  // mL/min/mmHg, Quadrox-class value reported by Pulse VV-ECMO paper Table 1; G2 verifies

export function solveOxygenator(inlet: OxInlet, s: OxSettings): OxResult {
  const N = s.slices ?? 10;
  const pb = s.pb ?? PB_DEFAULT;
  const pw = pb - PH2O;
  const q10 = inlet.qLpm * 10; // dL/min
  const vgIn = Math.max(s.sweepLpm, 0) * SWEEP_ATPD_TO_STPD * 1000; // mL/min STPD dry
  const fo2in = s.fdo2;
  const fco2In = s.fdo2 >= 0.999 ? 0 : AMBIENT_FCO2; // medical O2 has no CO2; blended air carries ambient CO2 (as Pulse)
  // No blood flow, or no sweep gas (stagnant gas phase equilibrates with blood → no net transfer): EQ-61
  if (inlet.qLpm < 0.05 || s.sweepLpm < 0.005) {
    const st = gasStateFromContents(inlet.cO2, inlet.cCO2, inlet.params);
    return { cO2out: inlet.cO2, cCO2out: inlet.cCO2, o2Transfer: 0, co2Removal: 0, exhaustPco2: null, exhaustFo2: null, outState: st, gasO2Balance: 0, gasCO2Balance: 0 };
  }
  // gas-phase fractions per slice (dry). Counter-current: gas enters at slice N−1 end, flows toward slice 0.
  let fO2 = new Array(N).fill(fo2in);
  let fCO2 = new Array(N).fill(fco2In);
  const tO2 = new Array(N).fill(0), tCO2 = new Array(N).fill(0);
  let guess: { po2: number; pco2: number } | undefined;
  let outSt: GasState = gasStateFromContents(inlet.cO2, inlet.cCO2, inlet.params);
  let cO2 = inlet.cO2, cCO2 = inlet.cCO2;
  for (let iter = 0; iter < 8; iter++) {
    cO2 = inlet.cO2; cCO2 = inlet.cCO2; guess = undefined;
    for (let j = 0; j < N; j++) {
      // Heun predictor–corrector on the slice
      const st0 = gasStateFromContents(cO2, cCO2, inlet.params, guess);
      const dO2a = (s.dlO2 / N) * (fO2[j] * pw - st0.po2);
      const dCO2a = (s.dlCO2 / N) * (st0.pco2 - fCO2[j] * pw);
      const c1O2 = cO2 + dO2a / q10, c1CO2 = cCO2 - dCO2a / q10;
      const st1 = gasStateFromContents(Math.max(c1O2, 0), Math.max(c1CO2, 0), inlet.params, { po2: st0.po2, pco2: st0.pco2 });
      const dO2b = (s.dlO2 / N) * (fO2[j] * pw - st1.po2);
      const dCO2b = (s.dlCO2 / N) * (st1.pco2 - fCO2[j] * pw);
      tO2[j] = 0.5 * (dO2a + dO2b);
      tCO2[j] = 0.5 * (dCO2a + dCO2b);
      cO2 += tO2[j] / q10; cCO2 -= tCO2[j] / q10;
      guess = { po2: st1.po2, pco2: st1.pco2 };
    }
    // gas side, counter-current: start at the gas inlet (slice N−1) and move to slice 0
    const nO2 = new Array(N), nCO2 = new Array(N);
    let vO2 = vgIn * fo2in, vCO2 = vgIn * fco2In, vTot = vgIn;
    for (let j = N - 1; j >= 0; j--) {
      vO2 -= tO2[j]; vCO2 += tCO2[j]; vTot += -tO2[j] + tCO2[j];
      // mean composition inside the slice (well mixed within slice)
      const vm = Math.max(vTot + 0.5 * (tO2[j] - tCO2[j]), 1e-6);
      nO2[j] = clamp01((vO2 + 0.5 * tO2[j]) / vm);
      nCO2[j] = clamp01((vCO2 - 0.5 * tCO2[j]) / vm);
    }
    let maxd = 0;
    for (let j = 0; j < N; j++) {
      const d1 = 0.5 * (nO2[j] - fO2[j]), d2 = 0.5 * (nCO2[j] - fCO2[j]);
      maxd = Math.max(maxd, Math.abs(d1), Math.abs(d2));
      fO2[j] += d1; fCO2[j] += d2;
    }
    if (maxd < 2e-5) break;
  }
  outSt = gasStateFromContents(cO2, cCO2, inlet.params, guess);
  const totO2 = tO2.reduce((a, b) => a + b, 0), totCO2 = tCO2.reduce((a, b) => a + b, 0);
  const vOut = vgIn - totO2 + totCO2;
  const exhaustFco2 = vOut > 1e-6 ? (vgIn * fco2In + totCO2) / vOut : null;
  const exhaustFo2 = vOut > 1e-6 ? (vgIn * fo2in - totO2) / vOut : null;
  return {
    cO2out: cO2, cCO2out: cCO2, o2Transfer: totO2, co2Removal: totCO2,
    exhaustPco2: exhaustFco2 == null ? null : exhaustFco2 * pw, exhaustFo2,
    outState: outSt,
    gasO2Balance: (vgIn * fo2in - (exhaustFo2 ?? 0) * vOut) - totO2,
    gasCO2Balance: ((exhaustFco2 ?? 0) * vOut - vgIn * fco2In) - totCO2,
  };
}
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
