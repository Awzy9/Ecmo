// Mechanistic VV-ECMO recirculation (EQ-80…EQ-84). Replaces the user-set constant when `recirculationMode === 'mechanistic'`.
// Steady mass-balance of the right atrium (RA) with direct jet capture. NOT fitted to the Schmidt 2013 oxygenation data
// (that comparison is an out-of-sample test). Every constant below is an ASSUMPTION, class CALIBRATION-PENDING: the
// independent datasets that could fix them (Palmér 2015/2016 recirculation-vs-flow figures; Abrams 2014 simulation) were not
// retrievable as full text — see SOURCES.md. Trends are validated qualitatively only (VALIDATION.md, group R).

export type CannulationConfig = 'femoro-jugular' | 'jugulo-femoral' | 'dual-lumen';
export interface CannulationSpec {
  config: CannulationConfig;
  /** distance (cm) between the drainage-cannula inflow ports and the return-jet outlet along the vena cava–RA axis */
  tipSeparationCm: number;
}
/** Documented presets (distances are assumptions; adjustable in the UI). */
export const CANNULATION_PRESETS: Record<CannulationConfig, CannulationSpec> = {
  'femoro-jugular': { config: 'femoro-jugular', tipSeparationCm: 10 },   // drain tip at IVC/RA junction, return tip in mid-RA
  'jugulo-femoral': { config: 'jugulo-femoral', tipSeparationCm: 12 },   // drain in SVC/RA, return up the IVC (return jet points at drain inflow)
  'dual-lumen': { config: 'dual-lumen', tipSeparationCm: 6 },            // single cannula; return jet directed at the tricuspid valve
};
/** Fraction of RA inflow that arrives through the vein hosting the drain ports (IVC ≈ 0.65 of venous return, SVC ≈ 0.35; assumption). */
export const DRAIN_VEIN_FRACTION: Record<CannulationConfig, number> = { 'femoro-jugular': 0.65, 'jugulo-femoral': 0.35, 'dual-lumen': 0.35 };
/** Capture-radius scale (cm) at 5 L/min: r_c = RC0·√(Q/5) (suction velocity field ∝ Q/r², EQ-81). Assumption. */
export const RC0_CM = 4;
/** Fraction of the jet that is geometrically directed away from the drain by the cannula design (dual-lumen: jet aimed at tricuspid). */
export const JET_DIVERSION: Record<CannulationConfig, number> = { 'femoro-jugular': 0, 'jugulo-femoral': 0, 'dual-lumen': 0.5 };

export interface RecirculationResult { fraction: number; directCapture: number; poolShare: number; drainFromVein: number }

/** Geometry-free description of the mechanistic RA model for display: every field is an input or intermediate of EQ-80…84. */
export interface RaModel { config: CannulationConfig; tipSeparationCm: number; captureRadiusCm: number; directCapture: number; poolShare: number; drainVeinFlowLpm: number; recirculation: number }
/** Capture radius used by EQ-81 for a given pump flow. */
export const captureRadiusCm = (qp: number, rc0 = RC0_CM) => rc0 * Math.sqrt(Math.max(qp, 0) / 5);

/** EQ-80…84. qp: pump flow (L/min); coVenous: native venous return to the RA (L/min). Returns R = recirculated / pump flow. */
/** `over` overrides the assumed coefficients for sensitivity analysis only (defaults = the documented assumptions; the engine never passes it). */
export interface RecirculationOverrides { rc0?: number; veinFraction?: number; jetDiversion?: number }
export function mechanisticRecirculation(qp: number, coVenous: number, c: CannulationSpec, over: RecirculationOverrides = {}): RecirculationResult {
  if (!(qp > 1e-6) || !(coVenous > 1e-6)) return { fraction: 0, directCapture: 0, poolShare: 0, drainFromVein: 0 };
  const rc = (over.rc0 ?? RC0_CM) * Math.sqrt(qp / 5);                                         // EQ-81 capture radius (cm)
  const e = (1 - (over.jetDiversion ?? JET_DIVERSION[c.config])) * Math.exp(-Math.max(c.tipSeparationCm, 0) / rc);   // EQ-82 direct jet capture fraction
  const qVein = (over.veinFraction ?? DRAIN_VEIN_FRACTION[c.config]) * coVenous;                       // native inflow through the draining vein
  const qDirect = e * qp;
  const demand = qp - qDirect;                                                   // flow still to be drained after the direct capture
  const fromVein = Math.min(qVein, demand);                                      // EQ-83 native blood drained first from the draining vein
  const fromPool = demand - fromVein;                                            // remainder drawn from the well-mixed RA pool
  const pool = coVenous - fromVein + (qp - qDirect);                             // RA pool inflow: remaining native + jet not captured directly
  const x = pool > 1e-9 ? (qp - qDirect) / pool : 0;                             // return-blood fraction in the pool
  const qRec = qDirect + fromPool * x;                                           // EQ-84
  return { fraction: Math.min(Math.max(qRec / qp, 0), 0.95), directCapture: e, poolShare: x, drainFromVein: fromVein };
}
