// Circuit mechanics: centrifugal pump, cannulae, tubing, oxygenator pressure drop, drainage collapse.
// All pressures mmHg, flows L/min, RPM in rev/min. Equations registered as EQ-40…EQ-59 in CIRCUIT_MODEL.md.
import { MMHG_TO_PA, LPM_TO_M3S } from './units.ts';

export const RHO_BLOOD = 1060; // kg/m³
/** Apparent viscosity (Pa·s) of blood at high shear vs. Hct: Einstein–Taylor-type empirical fit μ = μp(1+2.5H+7.35H²) (EQ-40). Plasma 1.3 mPa·s. */
export const bloodViscosity = (hb: number) => {
  const hct = Math.min(0.7, 3 * hb / 100);
  return 1.3e-3 * (1 + 2.5 * hct + 7.35 * hct * hct);
};

// ---------- tube with Hagen–Poiseuille + minor-loss term (EQ-41) ----------
export interface TubeSpec { idMm: number; lengthM: number; k: number /* entrance/exit/turbulence loss coefficient */ }
/** ΔP in mmHg for signed flow Q (L/min). */
export function tubeDp(spec: TubeSpec, qLpm: number, mu: number): number {
  const d = spec.idMm * 1e-3;
  const q = Math.abs(qLpm) * LPM_TO_M3S;
  const area = Math.PI * d * d / 4;
  const lam = (128 * mu * spec.lengthM) / (Math.PI * d ** 4) * q;
  const minor = spec.k * RHO_BLOOD / 2 * (q / area) ** 2;
  return Math.sign(qLpm) * (lam + minor) / MMHG_TO_PA;
}
/** Cannula inner diameter from French size: OD(mm)=Fr/3, wall ≈ 0.6 mm (EQ-42; typical thin-wall ECMO cannula). */
export const cannulaIdMm = (fr: number) => fr / 3 - 1.2;

// ---------- oxygenator ΔP (EQ-43): ΔP = k1 Q + k2 Q² , fouled: ×(1 + 7·obstruction) ----------
export interface OxygenatorSpec { k1: number; k2: number }
export const OXYGENATOR_DEFAULT: OxygenatorSpec = { k1: 5.0, k2: 1.0 }; // → 10 mmHg·min/L at 5 L/min (Pulse VV-ECMO paper Table 1)
export const oxygenatorDp = (s: OxygenatorSpec, q: number, obstruction: number) =>
  Math.sign(q) * (s.k1 * Math.abs(q) + s.k2 * q * q) * (1 + 7 * obstruction);

// ---------- generic centrifugal pump (EQ-44) ----------
// ΔP = a ω² − b ω Q − c Q²   (ω in krpm, Q in L/min, ΔP in mmHg). Affinity-law-consistent by construction:
// under homologous scaling (Q∝ω) every term ∝ ω².
export interface PumpSpec { a: number; b: number; c: number; maxKrpm: number; inertiaTau: number }
export const PUMP_DEFAULT: PumpSpec = { a: 45, b: 14.9, c: 2.5, maxKrpm: 5.0, inertiaTau: 0.8 };
export const pumpDp = (s: PumpSpec, krpm: number, q: number) => s.a * krpm * krpm - s.b * krpm * q - s.c * q * Math.abs(q);

export interface CircuitGeometry {
  drainCannula: TubeSpec; returnCannula: TubeSpec; drainTube: TubeSpec; returnTube: TubeSpec;
  entry: { kOpen: number /* mmHg per (L/min)² for the fully-open vein entry loss */ };
  oxygenator: OxygenatorSpec;
}
export function makeGeometry(drainFr: number, returnFr: number): CircuitGeometry {
  return {
    drainCannula: { idMm: cannulaIdMm(drainFr), lengthM: 0.55, k: 1.0 },
    returnCannula: { idMm: cannulaIdMm(returnFr), lengthM: 0.18, k: 1.0 },
    drainTube: { idMm: 9.5, lengthM: 0.8, k: 0.3 },
    returnTube: { idMm: 9.5, lengthM: 0.8, k: 0.3 },
    entry: { kOpen: 0.02 },
    oxygenator: OXYGENATOR_DEFAULT,
  };
}

export interface CircuitCondition {
  omegaKrpm: number;
  pSite: number;         // venous pressure upstream of drain cannula (mmHg)
  pReturn: number;       // pressure at the return site (right atrium) (mmHg)
  patency: number;       // 0..1 vein patency around drainage cannula (1 = open)
  hb: number;
  /** optional structural Starling-resistor cap on drainable flow (L/min, EQ-48b): a collapsing vein cannot deliver more than the waterfall limit whatever the pump demands */
  qCap?: number;
  tubeResistanceScale: number;   // fault: ×(1 + 5 f)
  drainDiameterScale: number;    // fault: 1 − 0.6 f
  oxObstruction: number;         // 0..1
  clampDrain: boolean; clampReturn: boolean;
  pump: PumpSpec; geo: CircuitGeometry;
}
export interface CircuitSolution {
  q: number; pPumpIn: number; pPumpOut: number; pPostOx: number; oxDp: number;
  pumpDp: number; residual: number; entryDp: number;
}
const CLAMP_R = 2.0e4; // mmHg·min/L when clamped (effectively occlusive)
const entryDpFor = (cond: CircuitCondition, q: number) =>
  Math.sign(q) * cond.geo.entry.kOpen * q * q / (cond.patency * cond.patency + 1e-4);

/** Pressure loss on the drain side (site → pump inlet) for flow q. */
function drainSideDp(cond: CircuitCondition, q: number, mu: number) {
  const dc: TubeSpec = { ...cond.geo.drainCannula, idMm: cond.geo.drainCannula.idMm * cond.drainDiameterScale };
  const tScale = cond.tubeResistanceScale;
  return entryDpFor(cond, q) + tubeDp(dc, q, mu) + tScale * tubeDp(cond.geo.drainTube, q, mu) + (cond.clampDrain ? CLAMP_R * q : 0);
}
function returnSideDp(cond: CircuitCondition, q: number, mu: number) {
  const tScale = cond.tubeResistanceScale;
  return tubeDp(cond.geo.returnCannula, q, mu) + tScale * tubeDp(cond.geo.returnTube, q, mu) + (cond.clampReturn ? CLAMP_R * q : 0);
}

/** Solve pump-circuit operating point: pumpDp(ω,Q) = [pReturn + ret(Q) + ox(Q)] − [pSite − drain(Q)]. Monotone in Q → bisection. */
export function solveCircuit(cond: CircuitCondition): CircuitSolution {
  const mu = bloodViscosity(cond.hb);
  const g = (q: number) => {
    const pump = pumpDp(cond.pump, cond.omegaKrpm, q);
    const pin = cond.pSite - drainSideDp(cond, q, mu);
    const pout = cond.pReturn + returnSideDp(cond, q, mu) + oxygenatorDp(cond.geo.oxygenator, q, cond.oxObstruction);
    return pump - (pout - pin);
  };
  let lo = -12, hi = 14; // L/min physical search bracket
  let glo = g(lo), ghi = g(hi);
  if (glo < 0 && ghi < 0) { hi = lo; } // pump too weak even for max reverse flow (should not occur)
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (g(mid) > 0) lo = mid; else hi = mid;
    if (hi - lo < 1e-11) break;
  }
  let q = 0.5 * (lo + hi);
  if (cond.qCap !== undefined && q > cond.qCap) q = Math.max(cond.qCap, 0); // EQ-48b; pump then runs off its unconstrained operating point (residual ≠ 0 flags the collapse-limited state)
  const pin = cond.pSite - drainSideDp(cond, q, mu);
  const ox = oxygenatorDp(cond.geo.oxygenator, q, cond.oxObstruction);
  const pout = cond.pReturn + returnSideDp(cond, q, mu) + ox;
  return { q, pPumpIn: pin, pPumpOut: pout, pPostOx: pout - ox, oxDp: ox, pumpDp: pumpDp(cond.pump, cond.omegaKrpm, q), residual: g(q), entryDp: entryDpFor(cond, q) };
}

/** Fully-open entry loss at flow q, used to compute vein transmural pressure (EQ-47). */
export const openEntryDp = (geo: CircuitGeometry, q: number) => geo.entry.kOpen * q * Math.abs(q);

/** Waterfall (Starling-resistor) upper bound on drainable flow (EQ-48): Q ≤ (pSite − pExt)/R_up with entry loss open. */
export function waterfallLimit(geo: CircuitGeometry, pSite: number, pExt: number): number {
  const avail = Math.max(0, pSite - pExt);
  return Math.sqrt(avail / geo.entry.kOpen);
}

/** Target vein patency from transmural pressure (EQ-49): logistic, midpoint 0.5 mmHg, width 0.7 mmHg (experimental). */
export const patencyTarget = (ptm: number) => 1 / (1 + Math.exp(-(ptm - 0.5) / 0.7));
export const VEIN_PATENCY_TAU = 0.35; // s, first-order relaxation of vein calibre (experimental, EQ-50)
export const EXTERNAL_PRESSURE = 0; // mmHg (extramural, intra-abdominal/pleural lumped)
