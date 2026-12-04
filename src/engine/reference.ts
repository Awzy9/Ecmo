// INDEPENDENT steady-state reference solver (Riley three-compartment lung + ideal oxygenator, Joyce 2018 formulation).
// Coded separately from the dynamic engine: no ODEs, no operator splitting, no finite diffusion, no compartment lags.
// It shares ONLY the blood-chemistry primitives (blood.ts), which are verified independently by tests A/B/C.
import { PB_DEFAULT, PH2O, gasStateFromPartial, type BloodParams } from './blood.ts';
import { SWEEP_ATPD_TO_STPD, AMBIENT_FCO2 } from './oxygenator.ts';
import { btpsToStpdDry } from './lung.ts';

export interface RefInput {
  co: number; shunt: number; hb: number; be: number; tempC: number; vo2: number; vco2: number;
  veLpm: number; vdvt: number; fio2: number;           // native ventilation (BTPS)
  qEc: number; recirc: number; sweepLpm: number; fdo2: number; // ECMO (qEc = 0 → no ECMO)
}
export interface RefOutput { cpaO2: number; cpaCO2: number; caO2: number; caCO2: number; cvO2: number; cvCO2: number; retO2: number; retCO2: number; paO2: number; paCO2: number; pvO2: number; pvCO2: number; alvPO2: number; alvPCO2: number; memO2: number; memCO2: number; lungO2: number; lungCO2: number; iterations: number }

interface Ex { cO2: number; cCO2: number; tO2: number; tCO2: number; fO2: number; fCO2: number }
/** Ideal well-mixed exchanger: blood leaves in equilibrium with exhaust gas whose composition is set by mass balance. */
function idealExchanger(cO2in: number, cCO2in: number, qLpm: number, vIn: number, fO2in: number, fCO2in: number, p: BloodParams, pw: number): Ex {
  const q10 = qLpm * 10;
  if (q10 <= 1e-9 || vIn <= 1e-9) return { cO2: cO2in, cCO2: cCO2in, tO2: 0, tCO2: 0, fO2: fO2in, fCO2: fCO2in };
  // Nested bisection (a plain fixed-point iteration is unstable here: blood CO2 capacity ≫ gas capacity).
  // For trial exhaust fractions the blood leaves in equilibrium; the mass-balance fractions must reproduce the trial ones.
  const eq = (fO2: number, fCO2: number) => {
    const st = gasStateFromPartial(Math.max(fO2, 1e-6) * pw, Math.max(fCO2 * pw, 0.5), p);
    const tO2 = q10 * (st.cO2 - cO2in), tCO2 = q10 * (cCO2in - st.cCO2), vOut = Math.max(vIn - tO2 + tCO2, 1e-9);
    return { st, tO2, tCO2, nf2: (vIn * fO2in - tO2) / vOut, nfc: (vIn * fCO2in + tCO2) / vOut };
  };
  const solveO2 = (fCO2: number) => { // root of nf2(fO2) − fO2 (decreasing in fO2)
    let lo = 1e-6, hi = Math.max(fO2in, 0.21) + 1e-6;
    for (let k = 0; k < 45; k++) { const m = 0.5 * (lo + hi); if (eq(m, fCO2).nf2 - m > 0) lo = m; else hi = m; }
    return 0.5 * (lo + hi);
  };
  let lo = 1e-6, hi = 0.25;
  for (let k = 0; k < 45; k++) { const m = 0.5 * (lo + hi); const r = eq(solveO2(m), m); if (r.nfc - m > 0) lo = m; else hi = m; }
  const fCO2 = 0.5 * (lo + hi), fO2 = solveO2(fCO2), r = eq(fO2, fCO2);
  return { cO2: r.st.cO2, cCO2: r.st.cCO2, tO2: r.tO2, tCO2: r.tCO2, fO2, fCO2 };
}

export function referenceSteadyState(i: RefInput): RefOutput {
  const pb = PB_DEFAULT, pw = pb - PH2O;
  const p: BloodParams = { hb: i.hb, be: i.be, tempC: i.tempC };
  const vaStpd = i.veLpm * (1 - i.vdvt) * 1000 * btpsToStpdDry();
  const vsw = i.sweepLpm * SWEEP_ATPD_TO_STPD * 1000;
  const fcoAmb = i.fdo2 >= 0.999 ? 0 : AMBIENT_FCO2;
  const qL = i.co * (1 - i.shunt);
  let iters = 0;
  let res: Partial<RefOutput> = {};
  /** One pass around the circulation for a trial pulmonary-artery content; returns the content the loop would deliver. */
  const loop = (cpaO2: number, cpaCO2: number) => {
    const lung = idealExchanger(cpaO2, cpaCO2, qL, vaStpd, i.fio2, 0, p, pw);
    const caO2 = (1 - i.shunt) * lung.cO2 + i.shunt * cpaO2;
    const caCO2 = (1 - i.shunt) * lung.cCO2 + i.shunt * cpaCO2;
    const cvO2 = caO2 - i.vo2 / (i.co * 10), cvCO2 = caCO2 + i.vco2 / (i.co * 10); // tissue (Fick)
    let ret = { cO2: cvO2, cCO2: cvCO2 }, ox: Ex = { cO2: 0, cCO2: 0, tO2: 0, tCO2: 0, fO2: 0, fCO2: 0 };
    const R = i.qEc > 0 ? Math.min(Math.max(i.recirc, 1 - i.co / i.qEc), 0.98) : 0;
    if (i.qEc > 0) {
      for (let m = 0; m < 200; m++) {
        const cdO2 = (1 - R) * cvO2 + R * ret.cO2, cdCO2 = (1 - R) * cvCO2 + R * ret.cCO2;
        ox = idealExchanger(cdO2, cdCO2, i.qEc, vsw, i.fdo2, fcoAmb, p, pw);
        const dd = Math.abs(ox.cO2 - ret.cO2) + Math.abs(ox.cCO2 - ret.cCO2);
        ret = { cO2: ox.cO2, cCO2: ox.cCO2 };
        if (dd < 1e-12) break;
      }
    }
    const qNet = i.qEc > 0 ? i.qEc * (1 - R) : 0;
    const nO2 = ((i.co - qNet) * cvO2 + qNet * ret.cO2) / i.co, nCO2 = ((i.co - qNet) * cvCO2 + qNet * ret.cCO2) / i.co;
    res = { caO2, caCO2, cvO2, cvCO2, retO2: ret.cO2, retCO2: ret.cCO2, memO2: ox.tO2, memCO2: ox.tCO2, lungO2: lung.tO2, lungCO2: lung.tCO2, alvPO2: lung.fO2 * pw, alvPCO2: lung.fCO2 * pw };
    return [nO2, nCO2] as const;
  };
  // Newton on F(cpa) = loop(cpa) − cpa with a finite-difference 2×2 Jacobian (the plain fixed-point iteration has loop gain ≈ 1 and stalls).
  let cpaO2 = 15, cpaCO2 = 50;
  for (let k = 0; k < 60; k++) {
    iters = k;
    const [a0, b0] = loop(cpaO2, cpaCO2);
    const f1 = a0 - cpaO2, f2 = b0 - cpaCO2;
    if (Math.abs(f1) + Math.abs(f2) < 1e-10) break;
    const h = 1e-3;
    const [a1, b1] = loop(cpaO2 + h, cpaCO2), [a2, b2] = loop(cpaO2, cpaCO2 + h);
    const j11 = (a1 - cpaO2 - h - f1) / h, j21 = (b1 - cpaCO2 - f2) / h, j12 = (a2 - cpaO2 - f1) / h, j22 = (b2 - cpaCO2 - h - f2) / h;
    const det = j11 * j22 - j12 * j21;
    let dO = 0, dC = 0;
    if (Math.abs(det) > 1e-12) { dO = -(j22 * f1 - j12 * f2) / det; dC = -(-j21 * f1 + j11 * f2) / det; } else { dO = 0.5 * f1; dC = 0.5 * f2; }
    const step = Math.min(1, 5 / Math.max(Math.abs(dO), Math.abs(dC), 1e-9)); // trust region 5 mL/dL
    cpaO2 += step * dO; cpaCO2 += step * dC;
  }
  loop(cpaO2, cpaCO2);
  return { cpaO2, cpaCO2, paO2: NaN, paCO2: NaN, pvO2: NaN, pvCO2: NaN, iterations: iters, ...res } as RefOutput;
}
