// Blood gas chemistry: O2–Hb dissociation, CO2 transport, acid–base.
// Every equation and coefficient is registered in PHYSIOLOGY_MODEL.md (IDs EQ-xx) and SOURCES.md.
import { clamp } from './units.ts';

export const PB_DEFAULT = 760; // mmHg, barometric pressure (sea level)
export const PH2O = 47; // mmHg, saturated water vapour at 37 °C (EQ-30)
export const HUFNER = 1.34; // mL O2 / g Hb  (EQ-02)
export const O2_SOLUBILITY = 0.0031; // mL O2 / dL / mmHg at 37 °C (EQ-02)

/** Parameters describing the blood being evaluated. */
export interface BloodParams {
  hb: number; // g/dL
  be: number; // mmol/L, standard base excess (metabolic acid–base state, held constant by default)
  tempC: number; // °C
}

export interface GasState {
  po2: number; pco2: number; pH: number; so2: number;
  hco3: number; cO2: number; cCO2: number; // contents mL/dL
}

/** Haldane coefficient: mol H+ buffered per mol haem deoxygenated. Literature range 0.2–0.7 (EQ-16). */
export const HALDANE_H = 0.5;
/** Standard-BE buffer haemoglobin (mmol/L): Siggaard-Andersen's ECF convention (BE(ecf), cHb = 3 mmol/L) so that
 *  pH(PCO2) mimics in-vivo whole-body buffering rather than isolated-blood titration (EQ-14). */
export const ECF_BUFFER_HB_MMOL = 3.0;

// ---------- EQ-01  Severinghaus O2 dissociation (1979) ----------
export function severinghausFactor(pH: number, pco2: number, tempC: number): number {
  // virtual PO2 = PO2 * 10^(0.024(37−T) + 0.40(pH−7.40) + 0.06 log10(40/PCO2))
  return Math.pow(10, 0.024 * (37 - tempC) + 0.40 * (pH - 7.4) + 0.06 * Math.log10(40 / Math.max(pco2, 1)));
}
export function satFromPo2(po2: number, pH: number, pco2: number, tempC: number): number {
  const x = Math.max(po2, 0) * severinghausFactor(pH, pco2, tempC);
  return 1 / (23400 / (x * x * x + 150 * x) + 1);
}
/** Closed-form inverse (Cardano) of x³+150x = 23400·S/(1−S). */
export function po2FromSat(s: number, pH: number, pco2: number, tempC: number): number {
  const sc = clamp(s, 1e-9, 1 - 1e-9);
  const K = (23400 * sc) / (1 - sc);
  const d = Math.sqrt((K * K) / 4 + 125000); // 50³ = 125000
  const x = Math.cbrt(K / 2 + d) + Math.cbrt(K / 2 - d);
  return x / severinghausFactor(pH, pco2, tempC);
}

// ---------- EQ-02  O2 content ----------
export const o2Content = (po2: number, so2: number, hb: number) => HUFNER * hb * so2 + O2_SOLUBILITY * po2;

// ---------- EQ-10..13  CO2 solubility, pK', HCO3 ----------
export const co2Solubility = (tempC: number) => 0.0307 + 0.00057 * (37 - tempC) + 0.00002 * (37 - tempC) ** 2; // mmol/L/mmHg (Douglas 1988)
export const pKprime = (pH: number) => 6.125 - Math.log10(1 + Math.pow(10, pH - 8.7));
export const bicarbonate = (pco2: number, pH: number, tempC: number) =>
  co2Solubility(tempC) * pco2 * Math.pow(10, pH - pKprime(pH)); // mmol/L plasma

const hemeMmolL = (hb: number) => hb * 0.6206; // g/dL → mmol/L (monomer, 16.114 g/mol)

// ---------- EQ-14/15  Van Slyke / Siggaard-Andersen base excess with Haldane term ----------
/** Solve pH from PCO2, base excess, Hb, saturation. Monotonic in pH → safeguarded Newton. */
export function pHFrom(pco2: number, so2: number, p: BloodParams): number {
  const c = ECF_BUFFER_HB_MMOL;
  const beta = 2.3 * c + 7.7;
  const k = 1 - 0.023 * c;
  const hald = HALDANE_H * hemeMmolL(p.hb) * (1 - so2);
  const target = p.be / k + hald;
  // f(pH) = HCO3(pH) − 24.4 + beta(pH−7.4) − target
  const f = (pH: number) => bicarbonate(pco2, pH, p.tempC) - 24.4 + beta * (pH - 7.4) - target;
  let lo = 6.0, hi = 8.1;
  let pH = 7.4;
  for (let i = 0; i < 60; i++) {
    const fv = f(pH);
    if (fv > 0) hi = pH; else lo = pH;
    const h = 1e-5;
    const d = (f(pH + h) - fv) / h;
    let next = pH - fv / (d > 1e-9 ? d : 1);
    if (!(next > lo && next < hi)) next = 0.5 * (lo + hi);
    if (Math.abs(next - pH) < 1e-10) { pH = next; break; }
    pH = next;
  }
  return pH;
}
/** Inverse: standard base excess from measured pH/PCO2 (used for the round-trip test C8). */
export function baseExcessFrom(pco2: number, pH: number, so2: number, hb: number, tempC: number): number {
  const c = ECF_BUFFER_HB_MMOL;
  const beta = 2.3 * c + 7.7;
  const k = 1 - 0.023 * c;
  const hald = HALDANE_H * hemeMmolL(hb) * (1 - so2);
  return k * (bicarbonate(pco2, pH, tempC) - 24.4 + beta * (pH - 7.4) - hald);
}

// ---------- EQ-12  Whole-blood CO2 content (Douglas 1988) ----------
export function co2Content(pco2: number, pH: number, so2: number, hb: number, tempC: number): number {
  const cPlasma = 2.226 * co2Solubility(tempC) * pco2 * (1 + Math.pow(10, pH - pKprime(pH))); // mL/dL plasma
  // The red-cell factor has a pole at pH 8.142; the fit is only valid below ≈7.8, so pH is clamped there (flagged out-of-domain by the engine).
  const pHf = clamp(pH, 6.0, 7.9);
  return cPlasma * (1 - (0.0289 * hb) / ((3.352 - 0.456 * so2) * (8.142 - pHf)));
}

/** Forward: partial pressures → full gas state. */
export function gasStateFromPartial(po2: number, pco2: number, p: BloodParams): GasState {
  // saturation depends on pH, pH depends (Haldane) on saturation: fixed-point (contracting, 3 iterations suffice)
  let so2 = satFromPo2(po2, 7.4, pco2, p.tempC), pH = 7.4;
  for (let i = 0; i < 6; i++) {
    pH = pHFrom(pco2, so2, p);
    so2 = satFromPo2(po2, pH, pco2, p.tempC);
  }
  return {
    po2, pco2, pH, so2,
    hco3: bicarbonate(pco2, pH, p.tempC),
    cO2: o2Content(po2, so2, p.hb),
    cCO2: co2Content(pco2, pH, so2, p.hb, p.tempC),
  };
}

/**
 * Inverse: contents (mL/dL) → partial pressures. Joint solve of the coupled O2/CO2 system
 * (Bohr + Haldane). Outer fixed-point on PCO2; PO2 from content by Newton on the monotone curve.
 */
export function gasStateFromContents(cO2: number, cCO2: number, p: BloodParams, guess?: { po2: number; pco2: number }): GasState {
  const cap = HUFNER * p.hb;
  let pco2 = guess?.pco2 ?? 45;
  let po2 = guess?.po2 ?? 60;
  let pH = 7.4, so2 = 0.9;
  for (let outer = 0; outer < 25; outer++) {
    // --- O2: solve content(PO2) = cO2 at current pH/PCO2 ---
    const cMax = cap * (1 - 1e-9);
    const sTarget = clamp((cO2 - O2_SOLUBILITY * po2) / cap, 1e-9, 1 - 1e-9);
    let x = po2;
    for (let it = 0; it < 60; it++) {
      // g(x) = cap*S(x) + sol*x − cO2 ; solve with Newton + bisection fallback via sat inverse as seed
      const s = satFromPo2(x, pH, pco2, p.tempC);
      const g = cap * s + O2_SOLUBILITY * x - cO2;
      const e = 1e-4 * Math.max(1, x);
      const dg = (cap * satFromPo2(x + e, pH, pco2, p.tempC) + O2_SOLUBILITY * (x + e) - (cap * s + O2_SOLUBILITY * x)) / e;
      const nx = x - g / Math.max(dg, 1e-6);
      const bounded = clamp(nx, x * 0.25, x * 4 + 1);
      if (Math.abs(bounded - x) < 1e-7 * Math.max(1, x)) { x = bounded; break; }
      x = it < 3 && sTarget > 0 && sTarget < 1 ? po2FromSat(sTarget, pH, pco2, p.tempC) : bounded;
    }
    if (cO2 >= cMax + O2_SOLUBILITY * 700) x = 700; // beyond physical range, flagged by caller
    const po2New = Math.max(x, 0.01);
    so2 = satFromPo2(po2New, pH, pco2, p.tempC);
    // --- CO2: solve content(PCO2) = cCO2 with pH(PCO2,BE,S) ---
    const cc = (pc: number) => co2Content(pc, pHFrom(pc, so2, p), so2, p.hb, p.tempC) - cCO2;
    let lo = 0.5, hi = 400;
    let pcNew = clamp(pco2, lo, hi);
    for (let it = 0; it < 70; it++) {
      const v = cc(pcNew);
      if (v > 0) hi = pcNew; else lo = pcNew;
      const e = 1e-3 * pcNew;
      const d = (cc(pcNew + e) - v) / e;
      let n = pcNew - v / Math.max(d, 1e-6);
      if (!(n > lo && n < hi)) n = 0.5 * (lo + hi);
      if (Math.abs(n - pcNew) < 1e-7 * Math.max(1, pcNew)) { pcNew = n; break; }
      pcNew = n;
    }
    const pHNew = pHFrom(pcNew, so2, p);
    const done = Math.abs(pcNew - pco2) < 2e-6 * Math.max(1, pcNew) && Math.abs(po2New - po2) < 2e-6 * Math.max(1, po2New) && Math.abs(pHNew - pH) < 1e-8;
    po2 = po2New; pco2 = pcNew; pH = pHNew;
    so2 = satFromPo2(po2, pH, pco2, p.tempC);
    if (done) break;
  }
  return { po2, pco2, pH, so2, hco3: bicarbonate(pco2, pH, p.tempC), cO2, cCO2 };
}

/** PO2 for a given O2 content at a *prescribed* PCO2 (capillary equilibrium with alveolar CO2). */
export function po2FromO2Content(cO2: number, pco2: number, so2Guess: number, p: BloodParams): { po2: number; so2: number; pH: number } {
  const cap = HUFNER * p.hb;
  let so2 = so2Guess, pH = pHFrom(pco2, so2, p), x = 40;
  for (let k = 0; k < 4; k++) {
    // Newton on g(x)=cap*S(x)+sol*x−c
    x = po2FromSat(clamp((cO2) / cap, 1e-6, 1 - 1e-9), pH, pco2, p.tempC);
    for (let it = 0; it < 40; it++) {
      const s = satFromPo2(x, pH, pco2, p.tempC);
      const g = cap * s + O2_SOLUBILITY * x - cO2;
      const e = 1e-4 * Math.max(1, x);
      const dg = (cap * satFromPo2(x + e, pH, pco2, p.tempC) + O2_SOLUBILITY * (x + e) - (cap * s + O2_SOLUBILITY * x)) / e;
      const nx = clamp(x - g / Math.max(dg, 1e-6), x * 0.3, x * 3 + 1);
      if (Math.abs(nx - x) < 1e-9 * Math.max(1, x)) { x = nx; break; }
      x = nx;
    }
    so2 = satFromPo2(x, pH, pco2, p.tempC);
    pH = pHFrom(pco2, so2, p);
  }
  return { po2: x, so2, pH };
}
