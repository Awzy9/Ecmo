// Native lung: alveolar gas, finite/equilibrium capillary transfer. EQ-20…EQ-29 in PHYSIOLOGY_MODEL.md.
import { PB_DEFAULT, PH2O, gasStateFromPartial, po2FromO2Content, co2Content, pHFrom, satFromPo2, o2Content, type BloodParams } from './blood.ts';

/** Conversion: BTPS volume → STPD dry volume (EQ-20): ×(273.15/310.15)×(PB−47)/760 */
export const btpsToStpdDry = (pb = PB_DEFAULT) => (273.15 / 310.15) * ((pb - PH2O) / 760);
export const FRC_BTPS_ML = 2400;
export const DL_O2_NORMAL = 25; // mL/min/mmHg, resting adult (West; Roughton-Forster lumped) (EQ-24)

export interface CapillaryResult { cO2: number; cCO2: number; po2: number; pco2: number }

/** End-capillary contents for ideal (non-shunt) perfused alveoli. dlO2 = Infinity → diffusion equilibrium. */
export function endCapillary(cpaO2: number, faO2: number, faCO2: number, p: BloodParams, dlO2: number, qCapLpm: number, pb = PB_DEFAULT): CapillaryResult {
  const pw = pb - PH2O;
  const pAO2 = faO2 * pw, pACO2 = Math.max(faCO2 * pw, 0.5);
  if (!isFinite(dlO2) || qCapLpm < 1e-3) {
    const st = gasStateFromPartial(pAO2, pACO2, p);
    return { cO2: st.cO2, cCO2: st.cCO2, po2: pAO2, pco2: pACO2 };
  }
  const n = 10, q10 = qCapLpm * 10;
  let c = cpaO2, so2 = 0.7, po2 = 40;
  for (let j = 0; j < n; j++) {
    const a = po2FromO2Content(c, pACO2, so2, p);
    po2 = a.po2; so2 = a.so2;
    // implicit-limited explicit step (Bohr integration; stable because exchange limited to equilibrium)
    const d = (dlO2 / n) * (pAO2 - po2) / q10;
    const eq = o2Content(pAO2, satFromPo2(pAO2, a.pH, pACO2, p.tempC), p.hb);
    c = Math.min(c + d, eq);
  }
  const a = po2FromO2Content(c, pACO2, so2, p);
  const cCO2 = co2Content(pACO2, pHFrom(pACO2, a.so2, p), a.so2, p.hb, p.tempC);
  return { cO2: c, cCO2, po2: a.po2, pco2: pACO2 };
}
