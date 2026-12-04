// Unit conversion constants. Every engine quantity is documented with its unit in PHYSIOLOGY_MODEL.md.
// Internal conventions: pressure mmHg, blood flow L/min, gas flow L/min, volume mL unless stated,
// content mL gas (STPD) per dL blood, time s, temperature °C.
export const MMHG_TO_PA = 133.322387415;
export const LPM_TO_M3S = 1e-3 / 60;
/** 1 mmHg·min/L = 80 dyn·s·cm⁻⁵  (derived: 1333.22 dyn/cm² ·60 s /1000 cm³ = 79.99) */
export const MMHG_MIN_L_TO_DYN_S_CM5 = (MMHG_TO_PA * 10 /* dyn/cm² per Pa */ * 60) / 1000;
export const pa = (mmHg: number) => mmHg * MMHG_TO_PA;
export const mmHg = (Pa: number) => Pa / MMHG_TO_PA;
export const m3s = (lpm: number) => lpm * LPM_TO_M3S;
export const lpm = (q: number) => q / LPM_TO_M3S;
export const dynToMmHgMinL = (dyn: number) => dyn / MMHG_MIN_L_TO_DYN_S_CM5;
export const mmHgMinLToDyn = (r: number) => r * MMHG_MIN_L_TO_DYN_S_CM5;
export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
