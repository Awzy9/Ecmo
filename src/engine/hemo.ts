// Hemodynamics: Guyton venous-return / Starling cardiac-function equilibrium and systemic pressure. EQ-30…EQ-39.
import { MMHG_MIN_L_TO_DYN_S_CM5 } from './units.ts';

export const V0_UNSTRESSED_ML = 3950;   // mL (EQ-31) → Pms = 7 mmHg at 5000 mL
export const C_VENOUS_ML_PER_MMHG = 150; // mL/mmHg (EQ-31)
export const CARDIAC_PLATEAU_LPM = 10;  // at contractility 1 (EQ-32)
export const CARDIAC_KAPPA = 7.213;     // mmHg, so that CO(Pra=3)=5 L/min (EQ-32)
export const CARDIAC_P0 = -2;           // mmHg, Pra at which CO→0

export const meanSystemicPressure = (vMl: number) => Math.max(0, (vMl - V0_UNSTRESSED_ML) / C_VENOUS_ML_PER_MMHG);
export const cardiacFunction = (pra: number, contractility: number) =>
  pra <= CARDIAC_P0 ? 0 : CARDIAC_PLATEAU_LPM * contractility * (1 - Math.exp(-(pra - CARDIAC_P0) / CARDIAC_KAPPA));

export interface HemoInput { mode: 'fixed' | 'coupled'; coSet: number; contractility: number; vMl: number; rvr: number; svrDyn: number; qNet: number }
export interface HemoResult { co: number; pra: number; pSite: number; map: number; pms: number; svrMmHg: number; venousReturnLimited: boolean }

/** Split of venous-return resistance between the segment upstream and downstream of the ECMO drainage site (EQ-33, assumption). */
export const R_UP_FRACTION = 0.75;

export function solveHemo(h: HemoInput): HemoResult {
  const pms = meanSystemicPressure(h.vMl);
  const rdown = (1 - R_UP_FRACTION) * h.rvr;
  const rup = R_UP_FRACTION * h.rvr;
  let co: number, pra: number, limited = false;
  if (h.mode === 'fixed') {
    co = h.coSet;
    pra = pms - h.rvr * co + rdown * h.qNet;
    if (pra < CARDIAC_P0) { limited = true; }
  } else {
    // CO = (Pms − Pra + Rdown·Qnet)/Rvr  and CO = cardiacFunction(Pra) → monotone, bisection
    let lo = -10, hi = 30;
    const f = (p: number) => cardiacFunction(p, h.contractility) - Math.max(0, (pms - p + rdown * h.qNet) / h.rvr);
    for (let i = 0; i < 70; i++) { const m = 0.5 * (lo + hi); if (f(m) > 0) hi = m; else lo = m; }
    pra = 0.5 * (lo + hi);
    co = cardiacFunction(pra, h.contractility);
  }
  const svrMmHg = h.svrDyn / MMHG_MIN_L_TO_DYN_S_CM5;
  const pSite = pms - rup * co;
  return { co, pra, pSite, map: co * svrMmHg + pra, pms, svrMmHg, venousReturnLimited: limited };
}
