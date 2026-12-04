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
  let fO2 = fO2in, fCO2 = Math.max(fCO2in, 0.02);
  let out = { cO2: cO2in, cCO2: cCO2in, tO2: 0, tCO2: 0 };
  for (let it = 0; it < 2000; it++) {
    const st = gasStateFromPartial(fO2 * pw, Math.max(fCO2 * pw, 0.5), p);
    const tO2 = q10 * (st.cO2 - cO2in), tCO2 = q10 * (cCO2in - st.cCO2);
    const vOut = Math.max(vIn - tO2 + tCO2, 1e-9);
    const nf2 = (vIn * fO2in - tO2) / vOut, nfc = (vIn * fCO2in + tCO2) / vOut;
    out = { cO2: st.cO2, cCO2: st.cCO2, tO2, tCO2 };
    if (Math.abs(nf2 - fO2) < 1e-13 && Math.abs(nfc - fCO2) < 1e-13) { fO2 = nf2; fCO2 = nfc; break; }
    fO2 = Math.min(Math.max(fO2 + 0.5 * (nf2 - fO2), 1e-6), 0.999); fCO2 = Math.min(Math.max(fCO2 + 0.5 * (nfc - fCO2), 1e-6), 0.5);
  }
  return { ...out, fO2, fCO2 };
}

export function referenceSteadyState(i: RefInput): RefOutput {
  const pb = PB_DEFAULT, pw = pb - PH2O;
  const p: BloodParams = { hb: i.hb, be: i.be, tempC: i.tempC };
  const vaStpd = i.veLpm * (1 - i.vdvt) * 1000 * btpsToStpdDry();
  const vsw = i.sweepLpm * SWEEP_ATPD_TO_STPD * 1000;
  const fcoAmb = i.fdo2 >= 0.999 ? 0 : AMBIENT_FCO2;
  const qL = i.co * (1 - i.shunt);
  let cpaO2 = 15, cpaCO2 = 50, iters = 0;
  let res: Partial<RefOutput> = {};
  for (let k = 0; k < 400; k++) {
    iters = k;
    const lung = idealExchanger(cpaO2, cpaCO2, qL, vaStpd, i.fio2, 0, p, pw);
    const caO2 = (1 - i.shunt) * lung.cO2 + i.shunt * cpaO2;
    const caCO2 = (1 - i.shunt) * lung.cCO2 + i.shunt * cpaCO2;
    // tissue (Fick)
    const cvO2 = caO2 - i.vo2 / (i.co * 10), cvCO2 = caCO2 + i.vco2 / (i.co * 10);
    // ECMO loop with recirculation: Cd = (1−R) cv + R ret ; ret = oxygenator(Cd)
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
    const err = Math.abs(nO2 - cpaO2) + Math.abs(nCO2 - cpaCO2);
    cpaO2 += 0.7 * (nO2 - cpaO2); cpaCO2 += 0.7 * (nCO2 - cpaCO2);
    if (err < 1e-11) {
      const a = gasStateFromPartial(0, 0.5, p); void a;
      res = { caO2, caCO2, cvO2, cvCO2, retO2: ret.cO2, retCO2: ret.cCO2, memO2: ox.tO2, memCO2: ox.tCO2, lungO2: lung.tO2, lungCO2: lung.tCO2, alvPO2: lung.fO2 * pw, alvPCO2: lung.fCO2 * pw };
      break;
    }
  }
  return { cpaO2, cpaCO2, paO2: NaN, paCO2: NaN, pvO2: NaN, pvCO2: NaN, iterations: iters, ...res } as RefOutput;
}
