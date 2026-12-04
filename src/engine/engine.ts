// Transparent mathematical VV-ECMO physiology engine. No rendering code. Documented in PHYSIOLOGY_MODEL.md / CIRCUIT_MODEL.md.
import {
  PB_DEFAULT, PH2O, gasStateFromContents, type BloodParams, type GasState,
} from './blood.ts';
import { clamp, MMHG_MIN_L_TO_DYN_S_CM5 } from './units.ts';
import { solveHemo, type HemoResult } from './hemo.ts';
import {
  PUMP_DEFAULT, makeGeometry, solveCircuit, waterfallLimit, openEntryDp, patencyTarget, VEIN_PATENCY_TAU, EXTERNAL_PRESSURE,
  type CircuitSolution,
} from './hydraulics.ts';
import { solveOxygenator, DL_O2_NOMINAL, DL_CO2_NOMINAL, type OxResult } from './oxygenator.ts';
import { mechanisticRecirculation, CANNULATION_PRESETS, captureRadiusCm } from './recirculation.ts';
import type { RaModel } from './recirculation.ts';
import { btpsToStpdDry, endCapillary, FRC_BTPS_ML, DL_O2_NORMAL } from './lung.ts';
import type {
  AlarmState, AlarmThresholds, BloodReading, EngineInputs, EngineOutputs, FaultKey, FaultState, LabParameters,
  Ledger, MachineControls, PhysiologyEngine,
} from './types.ts';

export const DEFAULT_CONTROLS: MachineControls = { rpm: 3200, sweepLpm: 4, fdo2: 1.0, waterTempC: 37, clampDrain: false, clampReturn: false };
export const HEALTHY_LAB: LabParameters = {
  hemodynamicMode: 'fixed', cardiacOutputLpm: 5.0, contractility: 1.0, svrDyn: 1400, bloodVolumeMl: 5000, venousReturnResistance: 0.8,
  hb: 15, vo2: 250, vco2: 200, shunt: 0.02, lungFunction: 1.0, minuteVentilationLpm: 6.0, fio2: 0.21, deadSpaceFraction: 0.3,
  baseExcess: 0, recirculation: 0.0, drainFr: 24, returnFr: 18, oxygenatorEfficiency: 1.0,
};
export const DEFAULT_ALARMS: AlarmThresholds = {
  inletPressureLow: -100, outletPressureHigh: 300, oxygenatorDpHigh: 60, flowLow: 1.5, flowHigh: 8, tempHigh: 39, tempLow: 34, sweepLow: 0.2,
};
export const ZERO_FAULTS: FaultState = {
  circuitResistance: 0, reducedVenousReturn: 0, recirculation: 0, oxygenatorObstruction: 0, membraneTransfer: 0, sweepInterruption: 0,
  pumpInterruption: 0, drainCannulaObstruction: 0, airInCircuit: 0, pressureSensorDrift: 0, flowSensorFailure: 0,
};

// ---- model constants (registered in PHYSIOLOGY_MODEL.md) ----
const ART_FRACTION = 0.25;           // arterial share of circulating volume (assumption A-3)
/** Alveolar gas capacity at constant lung volume (FRC, STPD dry mL). Partial pressure = n/N_REF·(PB−PH2O) (EQ-31b): equals the mixture fraction while ventilated; falls below it when the airway is closed and gas is absorbed. */
export const N_REF = FRC_BTPS_ML * btpsToStpdDry();
export const TISSUE_CO2_EQ_L = 1.2;  // fast tissue CO2 store as equivalent blood volume (parameter P-7, CALIBRATED to I1)
const Q10 = 2.0;                     // metabolic Q10 (EQ-70)
const J_PER_ML_O2 = 20.1;            // J/mL O2 (EQ-71)
const RHO_C_BLOOD_W = 1.06 * 3617 / 60; // W per (L/min·K) (EQ-72)
const C_BODY = 243e3;                // J/K (70 kg × 3.47 kJ/kg/K)
const G_LOSS = 10;                   // W/K lumped surface loss (assumption A-8)
const T_ENV_EFF = 37 - (250 / 60 * J_PER_ML_O2) / G_LOSS; // effective ambient so that 37 °C is the unsupported steady state
const HX_EFFECTIVENESS = 0.5;        // heat-exchanger effectiveness (ISO 7199 performance factor 0.4–0.6) (EQ-73)
const V_PRE_ML = 126, V_OX_ML = 250, V_RET_ML = 80; // Pulse VV-ECMO paper Table 1 volumes (cannula+limb+pump+probe, oxygenator, return side)
const TAU_WATER = 40;                // s, heater–cooler response (assumption A-9)
const N_STATE = 26;
const S = { cvO2: 0, cvCO2: 1, caO2: 2, caCO2: 3, nO2: 4, nCO2: 5, nN2: 6, preO2: 7, preCO2: 8, oxO2: 9, oxCO2: 10, retO2: 11, retCO2: 12,
  Tb: 13, Tw: 14, omega: 15, patency: 16, lO2Lung: 17, lO2Mem: 18, lO2Cons: 19, lCO2Lung: 20, lCO2Mem: 21, lCO2Prod: 22, lHeatIn: 23, lHeatMet: 24, lHeatLoss: 25 };

interface Ctx { hemo: HemoResult; sol: CircuitSolution; qp: number; qNet: number; reff: number }
interface Forc { ccO2: number; ccCO2: number; jO2: number; jCO2: number; ox: OxResult | null; tOut: number }

export interface EngineOptions { maxSubstep?: number; diffusionLimitedLung?: boolean; gasMixing?: 'crossflow' | 'wellMixed' }

export class TransparentEngine implements PhysiologyEngine {
  readonly id = 'transparent';
  readonly name = 'Transparent mathematical engine v0.1';
  private y = new Float64Array(N_STATE);
  private t = 0;
  private inputs: EngineInputs;
  private maxSub: number;
  private diffLimited: boolean;
  private gasMixing: 'crossflow' | 'wellMixed';
  private ack = new Set<string>();
  private flowHist: { t: number; q: number }[] = [];
  private lastCtx: Ctx | null = null;
  private lastForc: Forc | null = null;
  private forcCache: { t: number; sig: string; qp: number; forc: Forc } | null = null;
  private cacheInterval = 0.5; // s of MODEL time between lung/membrane re-solves (operator splitting, see CIRCUIT_MODEL §Numerics)

  constructor(lab: Partial<LabParameters> = {}, controls: Partial<MachineControls> = {}, opts: EngineOptions = {}) {
    this.inputs = { controls: { ...DEFAULT_CONTROLS, ...controls }, lab: { ...HEALTHY_LAB, ...lab }, faults: { ...ZERO_FAULTS } };
    this.maxSub = opts.maxSubstep ?? 0.1;
    this.diffLimited = opts.diffusionLimitedLung ?? true;
    this.gasMixing = opts.gasMixing ?? 'crossflow';
    this.initState();
  }

  // ---------------- public API ----------------
  getInputs() { return this.inputs; }
  setControls(c: Partial<MachineControls>) { Object.assign(this.inputs.controls, c); }
  setLab(l: Partial<LabParameters>) { Object.assign(this.inputs.lab, l); }
  setFault(k: FaultKey, v: number) { this.inputs.faults[k] = v; }
  reset() { this.t = 0; this.initState(); this.flowHist = []; this.ack.clear(); }
  acknowledgeAlarms() { for (const a of this.alarmList(this.currentSensed())) if (a.active) this.ack.add(a.id); }

  step(dt: number) {
    let remaining = dt;
    while (remaining > 1e-12) {
      const h = Math.min(this.maxSub, remaining);
      this.substep(h);
      remaining -= h;
    }
    const al = this.alarmList(this.currentSensed());
    for (const id of [...this.ack]) if (!al.find((a) => a.id === id)?.active) this.ack.delete(id);
  }

  /** Advance with coarse steps until the slow states stop changing (used by tests and 'reset'). */
  settle(maxSeconds = 3600) {
    const prev = this.maxSub, prevCache = this.cacheInterval;
    this.cacheInterval = 5;
    let last = this.snapshotKey();
    for (let el = 0; el < maxSeconds; el += 50) {
      this.maxSub = 5;
      for (let k = 0; k < 10; k++) {
        this.pinFast();
        this.substep(5);
        this.pinFast(); // re-pin fast states: 5 s RK4 steps are unstable for the 0.35 s vein-patency lag
        this.pinCircuit();
      }
      const now = this.snapshotKey();
      if (now.every((v, i) => Math.abs(v - last[i]) < 2e-6 * (1 + Math.abs(v)))) break;
      last = now;
    }
    this.maxSub = prev; this.cacheInterval = prevCache;
  }
  /** During settling the fast mechanical states (rotor speed, vein calibre) are pinned to their algebraic equilibrium. */
  private pinFast() {
    this.y[S.omega] = this.targetOmega();
    const lab = this.inputs.lab, geo = makeGeometry(lab.drainFr, lab.returnFr);
    for (let i = 0; i < 12; i++) {
      const ctx = this.flowContext(this.y[S.omega], clamp(this.y[S.patency], 0, 1));
      const ptm = ctx.hemo.pSite - openEntryDp(geo, Math.max(ctx.qp, 0)) - EXTERNAL_PRESSURE;
      this.y[S.patency] = 0.5 * this.y[S.patency] + 0.5 * patencyTarget(ptm);
    }
  }
  /** Quasi-steady circuit lags during settling: pre/ox/ret contents set to their algebraic steady state (fast states, τ ≈ 1–3 s). */
  private pinCircuit() {
    const y = this.y, ctx = this.flowContext(y[S.omega], clamp(y[S.patency], 0, 1)), f = this.lastForc;
    if (ctx.qp <= 0.05 || !f) return;
    const q10 = ctx.qp * 10;
    for (let i = 0; i < 4; i++) {
      const cdO2 = (1 - ctx.reff) * y[S.cvO2] + ctx.reff * y[S.retO2], cdCO2 = (1 - ctx.reff) * y[S.cvCO2] + ctx.reff * y[S.retCO2];
      y[S.preO2] = cdO2; y[S.preCO2] = cdCO2;
      y[S.oxO2] = cdO2 + f.jO2 / q10; y[S.oxCO2] = cdCO2 - f.jCO2 / q10;
      y[S.retO2] = y[S.oxO2]; y[S.retCO2] = y[S.oxCO2];
    }
  }
  private snapshotKey() { return [this.y[S.cvO2], this.y[S.cvCO2], this.y[S.caO2], this.y[S.caCO2], this.y[S.Tb], this.y[S.nO2], this.y[S.nCO2]]; }

  // ---------------- initial state ----------------
  private initState() {
    const y = this.y; y.fill(0);
    const lab = this.inputs.lab, c = this.inputs.controls;
    y[S.cvO2] = 15; y[S.cvCO2] = 50; y[S.caO2] = 19.5; y[S.caCO2] = 46;
    const vA = FRC_BTPS_ML * btpsToStpdDry();
    y[S.nO2] = vA * 0.14; y[S.nCO2] = vA * 0.055; y[S.nN2] = vA * 0.805;
    y[S.preO2] = y[S.cvO2]; y[S.preCO2] = y[S.cvCO2]; y[S.oxO2] = 19; y[S.oxCO2] = 44; y[S.retO2] = 19; y[S.retCO2] = 44;
    y[S.Tb] = 37; y[S.Tw] = c.waterTempC;
    y[S.omega] = this.targetOmega(); y[S.patency] = 1;
    void lab;
  }
  private targetOmega() { return this.inputs.faults.pumpInterruption > 0.5 ? 0 : this.inputs.controls.rpm / 1000; }

  // ---------------- derived parameters ----------------
  private bloodParams(tempC: number): BloodParams { return { hb: this.inputs.lab.hb, be: this.inputs.lab.baseExcess, tempC }; }
  private volumes() {
    const f = this.inputs.faults;
    const bv = this.inputs.lab.bloodVolumeMl * (1 - 0.5 * f.reducedVenousReturn);
    return { bv, va: ART_FRACTION * bv / 1000, vv: (1 - ART_FRACTION) * bv / 1000 };
  }
  private metabolicScale(tb: number) { return Math.pow(Q10, (tb - 37) / 10); }
  private sweepEffective() { return this.inputs.faults.sweepInterruption > 0.5 ? 0 : this.inputs.controls.sweepLpm; }
  private oxParams() {
    const f = this.inputs.faults, lab = this.inputs.lab;
    const eff = lab.oxygenatorEfficiency * (1 - 0.9 * f.membraneTransfer) * (1 - 0.5 * f.oxygenatorObstruction);
    return { dlO2: DL_O2_NOMINAL * eff, dlCO2: DL_CO2_NOMINAL * eff };
  }

  // ---------------- circuit + hemodynamic coupling (algebraic, solved every derivative evaluation) ----------------
  private flowContext(omega: number, patency: number): Ctx {
    const lab = this.inputs.lab, f = this.inputs.faults, ctl = this.inputs.controls;
    const { bv } = this.volumes();
    const geo = makeGeometry(lab.drainFr, lab.returnFr);
    let qNet = 0, hemo!: HemoResult, sol!: CircuitSolution, reff = 0, qp = 0;
    for (let it = 0; it < 4; it++) {
      hemo = solveHemo({ mode: lab.hemodynamicMode, coSet: lab.cardiacOutputLpm, contractility: lab.contractility, vMl: bv, rvr: lab.venousReturnResistance, svrDyn: lab.svrDyn, qNet });
      sol = solveCircuit({
        omegaKrpm: omega, pSite: hemo.pSite, pReturn: hemo.pra, patency, hb: lab.hb,
        tubeResistanceScale: 1 + 5 * f.circuitResistance, drainDiameterScale: 1 - 0.6 * f.drainCannulaObstruction,
        oxObstruction: f.oxygenatorObstruction, clampDrain: ctl.clampDrain, clampReturn: ctl.clampReturn, pump: PUMP_DEFAULT, geo, qCap: waterfallLimit(geo, hemo.pSite, EXTERNAL_PRESSURE),
      });
      qp = sol.q;
      const rLab = lab.recirculationMode === 'mechanistic'
        ? mechanisticRecirculation(qp, hemo.co, lab.cannulation ?? CANNULATION_PRESETS['femoro-jugular']).fraction
        : lab.recirculation;
      const rBase = clamp(rLab + f.recirculation, 0, 0.95);
      // EQ-34: net drainage cannot exceed venous return at the drainage site → forced recirculation
      reff = qp > 1e-6 ? clamp(Math.max(rBase, 1 - hemo.co / qp), 0, 0.98) : 0;
      // below 0.05 L/min the circuit is treated as stagnant everywhere (mixing AND compartments) so mass is conserved exactly
      const qNext = qp > 0.05 ? qp * (1 - reff) : 0;
      const done = Math.abs(qNext - qNet) < 1e-10;
      qNet = qNext;
      if (done && it > 0) break;
    }
    return { hemo, sol, qp, qNet, reff };
  }

  private raModel(qp: number, co: number, flowing: boolean): RaModel | null {
    const lab = this.inputs.lab; if (lab.recirculationMode !== 'mechanistic' || !flowing || !(qp > 0.05)) return null;
    const c = lab.cannulation ?? CANNULATION_PRESETS['femoro-jugular']; const r = mechanisticRecirculation(qp, co, c);
    return { config: c.config, tipSeparationCm: c.tipSeparationCm, captureRadiusCm: captureRadiusCm(qp), directCapture: r.directCapture, poolShare: r.poolShare, drainVeinFlowLpm: r.drainFromVein, recirculation: r.fraction };
  }

  // ---------------- derivatives ----------------
  private deriv(y: Float64Array, forc: Forc, dy: Float64Array) {
    dy.fill(0);
    const lab = this.inputs.lab, f = this.inputs.faults, ctl = this.inputs.controls;
    const ctx = this.flowContext(Math.max(y[S.omega], 0), clamp(y[S.patency], 0, 1));
    this.lastCtx = ctx;
    const { hemo, sol, qp, qNet, reff } = ctx;
    const co = Math.max(hemo.co, 1e-6), co10 = co * 10;
    const { va, vv } = this.volumes();
    const mScale = this.metabolicScale(y[S.Tb]);
    // Tissue O2 uptake becomes supply-limited when venous O2 content approaches zero (simplified; anaerobic metabolism/lactate NOT modelled, EQ-37b)
    const supply = Math.min(1, Math.max(y[S.cvO2], 0) / 1.0);
    const vo2 = lab.vo2 * mScale * supply, vco2 = lab.vco2 * mScale * (0.3 + 0.7 * supply);
    const s = lab.shunt;
    // mixed venous + ECMO return → pulmonary artery
    const cpaO2 = ((co - qNet) * y[S.cvO2] + qNet * y[S.retO2]) / co;
    const cpaCO2 = ((co - qNet) * y[S.cvCO2] + qNet * y[S.retCO2]) / co;
    const caInO2 = (1 - s) * forc.ccO2 + s * cpaO2;
    const caInCO2 = (1 - s) * forc.ccCO2 + s * cpaCO2;
    const uptakeO2 = co10 * (1 - s) * (forc.ccO2 - cpaO2);     // mL/min STPD into blood (lung)
    const outCO2 = co10 * (1 - s) * (cpaCO2 - forc.ccCO2);      // mL/min out of blood
    // blood pools (per second)
    dy[S.caO2] = (co / va) * (caInO2 - y[S.caO2]) / 60;
    dy[S.caCO2] = (co / va) * (caInCO2 - y[S.caCO2]) / 60;
    dy[S.cvO2] = (co10 * (y[S.caO2] - y[S.cvO2]) - vo2) / (vv * 10) / 60;
    dy[S.cvCO2] = (co10 * (y[S.caCO2] - y[S.cvCO2]) + vco2) / ((vv + TISSUE_CO2_EQ_L) * 10) / 60;
    // alveolar gas (STPD dry mL)
    const vaIn = lab.minuteVentilationLpm * (1 - lab.deadSpaceFraction) * 1000 * btpsToStpdDry();
    const nTot = y[S.nO2] + y[S.nCO2] + y[S.nN2];
    const fO2 = y[S.nO2] / nTot, fCO2 = y[S.nCO2] / nTot, fN2 = y[S.nN2] / nTot;
    const vaOut = Math.max(vaIn + outCO2 - uptakeO2, 0);
    dy[S.nO2] = (vaIn * lab.fio2 - vaOut * fO2 - uptakeO2) / 60;
    dy[S.nCO2] = (-vaOut * fCO2 + outCO2) / 60;
    dy[S.nN2] = (vaIn * (1 - lab.fio2) - vaOut * fN2) / 60;
    // ECMO circuit compartments
    let jO2 = 0, jCO2 = 0;
    if (qp > 0.05) {
      const q10 = qp * 10;
      const cdO2 = (1 - reff) * y[S.cvO2] + reff * y[S.retO2];
      const cdCO2 = (1 - reff) * y[S.cvCO2] + reff * y[S.retCO2];
      jO2 = forc.jO2 * (qp > 0 ? 1 : 0); jCO2 = forc.jCO2;
      dy[S.preO2] = q10 * (cdO2 - y[S.preO2]) / (V_PRE_ML / 100) / 60;
      dy[S.preCO2] = q10 * (cdCO2 - y[S.preCO2]) / (V_PRE_ML / 100) / 60;
      dy[S.oxO2] = (q10 * (y[S.preO2] - y[S.oxO2]) + jO2) / (V_OX_ML / 100) / 60;
      dy[S.oxCO2] = (q10 * (y[S.preCO2] - y[S.oxCO2]) - jCO2) / (V_OX_ML / 100) / 60;
      dy[S.retO2] = q10 * (y[S.oxO2] - y[S.retO2]) / (V_RET_ML / 100) / 60;
      dy[S.retCO2] = q10 * (y[S.oxCO2] - y[S.retCO2]) / (V_RET_ML / 100) / 60;
    }
    // temperature
    const tOut = y[S.Tb] + HX_EFFECTIVENESS * (y[S.Tw] - y[S.Tb]);
    const pDel = RHO_C_BLOOD_W * qNet * HX_EFFECTIVENESS * (y[S.Tw] - y[S.Tb]);
    const qMet = vo2 / 60 * J_PER_ML_O2;
    const qLoss = G_LOSS * (y[S.Tb] - T_ENV_EFF);
    dy[S.Tb] = (qMet - qLoss + pDel) / C_BODY;
    dy[S.Tw] = (clamp(ctl.waterTempC, 10, 42) - y[S.Tw]) / TAU_WATER;
    void tOut;
    // pump rotor and vein patency
    dy[S.omega] = (this.targetOmega() - y[S.omega]) / PUMP_DEFAULT.inertiaTau;
    const geo = makeGeometry(lab.drainFr, lab.returnFr);
    const ptm = hemo.pSite - openEntryDp(geo, Math.max(qp, 0)) - EXTERNAL_PRESSURE;
    dy[S.patency] = (patencyTarget(ptm) - y[S.patency]) / VEIN_PATENCY_TAU;
    // ledger (per second)
    dy[S.lO2Lung] = uptakeO2 / 60; dy[S.lO2Mem] = jO2 / 60; dy[S.lO2Cons] = vo2 / 60;
    dy[S.lCO2Lung] = outCO2 / 60; dy[S.lCO2Mem] = jCO2 / 60; dy[S.lCO2Prod] = vco2 / 60;
    dy[S.lHeatIn] = pDel; dy[S.lHeatMet] = qMet; dy[S.lHeatLoss] = qLoss;
    void sol; void f;
  }

  // ---------------- one integration substep ----------------
  private substep(h: number) {
    const y = this.y, lab = this.inputs.lab;
    // 1. frozen-within-interval forcings (operator splitting): native-lung capillary and membrane transfer
    const ctx0 = this.flowContext(Math.max(y[S.omega], 0), clamp(y[S.patency], 0, 1));
    const sig = JSON.stringify([this.inputs.controls, this.inputs.lab, this.inputs.faults]);
    const fc = this.forcCache;
    let forc: Forc;
    if (fc && fc.sig === sig && this.t - fc.t < this.cacheInterval - 1e-9 && Math.abs(ctx0.qp - fc.qp) <= 0.03 * Math.max(Math.abs(fc.qp), 1)) {
      forc = fc.forc;
    } else {
      forc = this.solveForcings(ctx0);
      this.forcCache = { t: this.t, sig, qp: ctx0.qp, forc };
    }
    this.lastForc = forc;
    this.rk4(h, forc);
    this.t += h;
    this.flowHist.push({ t: this.t, q: ctx0.qp });
    while (this.flowHist.length && this.t - this.flowHist[0].t > 5) this.flowHist.shift();
  }

  private solveForcings(ctx0: Ctx): Forc {
    const y = this.y, lab = this.inputs.lab;
    const co = Math.max(ctx0.hemo.co, 1e-6);
    const bpBody = this.bloodParams(y[S.Tb]);
    const cpaO2 = ((co - ctx0.qNet) * y[S.cvO2] + ctx0.qNet * y[S.retO2]) / co;
    const nRef = N_REF;
    const dl = this.diffLimited ? DL_O2_NORMAL * lab.lungFunction : Infinity;
    const cap = endCapillary(cpaO2, y[S.nO2] / nRef, y[S.nCO2] / nRef, bpBody, dl, co * (1 - lab.shunt));
    let ox: OxResult | null = null;
    const tOut = y[S.Tb] + HX_EFFECTIVENESS * (y[S.Tw] - y[S.Tb]);
    if (ctx0.qp > 0.05) {
      const { dlO2, dlCO2 } = this.oxParams();
      ox = solveOxygenator({ cO2: y[S.preO2], cCO2: y[S.preCO2], qLpm: ctx0.qp, params: this.bloodParams(tOut) },
        { dlO2, dlCO2, sweepLpm: this.sweepEffective(), fdo2: this.inputs.controls.fdo2, gasMixing: this.gasMixing });
    }
    return { ccO2: cap.cO2, ccCO2: cap.cCO2, jO2: ox?.o2Transfer ?? 0, jCO2: ox?.co2Removal ?? 0, ox, tOut };
  }

  /** Blood gas partial pressures along the membrane model: contents after each slice from the solver's own per-slice transfers (EQ-62). */
  private oxProfile(ox: OxResult, cO2: number, cCO2: number, tOut: number, q: number) {
    const P = this.bloodParams(tOut), q10 = q * 10, po2: number[] = [], pco2: number[] = []; let g: { po2: number; pco2: number } | undefined;
    for (let j = 0; j <= ox.sliceO2!.length; j++) {
      if (j > 0) { cO2 += ox.sliceO2![j - 1] / q10; cCO2 -= ox.sliceCO2![j - 1] / q10; }
      const st = gasStateFromContents(Math.max(cO2, 0), Math.max(cCO2, 0), P, g); g = { po2: st.po2, pco2: st.pco2 }; po2.push(st.po2); pco2.push(st.pco2);
    }
    return { po2, pco2 };
  }

  private rk4(h: number, forc: Forc) {
    const y = this.y;
    const k1 = new Float64Array(N_STATE), k2 = new Float64Array(N_STATE), k3 = new Float64Array(N_STATE), k4 = new Float64Array(N_STATE), tmp = new Float64Array(N_STATE);
    this.deriv(y, forc, k1);
    for (let i = 0; i < N_STATE; i++) tmp[i] = y[i] + 0.5 * h * k1[i];
    this.deriv(tmp, forc, k2);
    for (let i = 0; i < N_STATE; i++) tmp[i] = y[i] + 0.5 * h * k2[i];
    this.deriv(tmp, forc, k3);
    for (let i = 0; i < N_STATE; i++) tmp[i] = y[i] + h * k3[i];
    this.deriv(tmp, forc, k4);
    for (let i = 0; i < N_STATE; i++) y[i] += (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
    y[S.patency] = clamp(y[S.patency], 0, 1);
  }

  // ---------------- outputs ----------------
  private reading(st: GasState, tempC: number): BloodReading {
    return { po2: st.po2, pco2: st.pco2, ph: st.pH, so2: st.so2, cO2: st.cO2, cCO2: st.cCO2, tempC };
  }
  private currentSensed() {
    const o = this.computeCore();
    return o;
  }
  private computeCore() {
    const y = this.y, f = this.inputs.faults;
    const ctx = this.flowContext(Math.max(y[S.omega], 0), clamp(y[S.patency], 0, 1));
    const drift = 50 * f.pressureSensorDrift;
    const flowSensed = f.flowSensorFailure > 0.5 ? 0 : ctx.qp;
    return {
      ctx,
      sensed: {
        flowLpm: flowSensed,
        drainagePressure: ctx.sol.pPumpIn + drift, preOxPressure: ctx.sol.pPumpOut + drift,
        postOxPressure: ctx.sol.pPostOx + drift, oxygenatorDp: ctx.sol.oxDp, // ΔP is a difference of two drifting sensors → drift cancels only if equal; we apply the same drift
      },
    };
  }
  private alarmList(core: ReturnType<TransparentEngine['computeCore']>): AlarmState[] {
    const th = { ...DEFAULT_ALARMS, ...(this.inputs.lab.alarmThresholds ?? {}) };
    const y = this.y, f = this.inputs.faults, c = this.inputs.controls;
    const sens = core.sensed;
    const chatter = this.chatterIndex();
    const tOut = y[S.Tb] + HX_EFFECTIVENESS * (y[S.Tw] - y[S.Tb]);
    const mk = (id: string, label: string, severity: AlarmState['severity'], active: boolean): AlarmState => ({ id, label, severity, active, acknowledged: active && this.ack.has(id) });
    return [
      mk('inletPressureLow', 'Drainage pressure very negative', 'critical', sens.drainagePressure < th.inletPressureLow),
      mk('outletPressureHigh', 'Pre-oxygenator pressure high', 'critical', sens.preOxPressure > th.outletPressureHigh),
      mk('oxDpHigh', 'Oxygenator pressure drop high', 'caution', sens.oxygenatorDp > th.oxygenatorDpHigh),
      mk('flowLow', 'Blood flow low', 'caution', sens.flowLpm < th.flowLow && c.rpm > 500),
      mk('flowHigh', 'Blood flow high', 'advisory', sens.flowLpm > th.flowHigh),
      mk('reverseFlow', 'Reverse flow in circuit', 'critical', core.ctx.qp < -0.05),
      mk('pumpStopped', 'Pump stopped', 'critical', y[S.omega] < 0.05 && c.rpm > 500),
      mk('bubble', 'Bubble detected', 'critical', f.airInCircuit > 0.5 || core.ctx.sol.pPumpIn < -400),
      mk('sweepLow', 'Sweep gas flow low', 'caution', this.sweepEffective() < th.sweepLow),
      mk('tempHigh', 'Blood temperature high', 'critical', tOut > th.tempHigh),
      mk('tempLow', 'Blood temperature low', 'caution', tOut < th.tempLow),
      mk('chatter', 'Drainage instability (line chatter)', 'caution', chatter > 0.12 && y[S.patency] < 0.9),
      mk('sensorDisagree', 'Flow sensor disagrees with pump speed', 'advisory', f.flowSensorFailure > 0.5 && c.rpm > 500 && y[S.omega] > 1),
    ];
  }
  private chatterIndex() {
    const h = this.flowHist;
    if (h.length < 10) return 0;
    const m = h.reduce((a, b) => a + b.q, 0) / h.length;
    const v = h.reduce((a, b) => a + (b.q - m) ** 2, 0) / h.length;
    return Math.sqrt(v) / Math.max(Math.abs(m), 0.5);
  }

  getOutputs(): EngineOutputs {
    const y = this.y, lab = this.inputs.lab, f = this.inputs.faults;
    const core = this.computeCore();
    const { ctx } = core;
    const tb = y[S.Tb];
    const tOut = tb + HX_EFFECTIVENESS * (y[S.Tw] - tb);
    const bp = this.bloodParams(tb), bpOx = this.bloodParams(tOut);
    const art = gasStateFromContents(y[S.caO2], y[S.caCO2], bp);
    const ven = gasStateFromContents(y[S.cvO2], y[S.cvCO2], bp);
    const co = Math.max(ctx.hemo.co, 1e-6);
    const cpaO2 = ((co - ctx.qNet) * y[S.cvO2] + ctx.qNet * y[S.retO2]) / co;
    const cpaCO2 = ((co - ctx.qNet) * y[S.cvCO2] + ctx.qNet * y[S.retCO2]) / co;
    const pa = gasStateFromContents(cpaO2, cpaCO2, bp);
    const pre = gasStateFromContents(y[S.preO2], y[S.preCO2], bp);
    const post = gasStateFromContents(y[S.oxO2], y[S.oxCO2], bpOx);
    const pw = PB_DEFAULT - PH2O;
    const nRef = N_REF;
    const pAO2 = y[S.nO2] / nRef * pw, pACO2 = y[S.nCO2] / nRef * pw;
    const sensed = core.sensed;
    const forc = this.lastForc;
    const flowing = ctx.qp > 0.05;
    const mScale = this.metabolicScale(tb);
    const do2 = ctx.hemo.co * art.cO2 * 10;
    const alarms = this.alarmList(core);
    const ood: string[] = [];
    if (ctx.hemo.venousReturnLimited) ood.push('Set cardiac output exceeds what the venous-return curve can supply (right-atrial pressure below −2 mmHg).');
    if (ctx.hemo.pms <= 0) ood.push('Mean systemic filling pressure is zero: circulating volume is below the unstressed volume.');
    if (art.so2 < 0.4 || ven.so2 < 0.15) ood.push('Saturation below the range where the dissociation-curve fit is trusted (SO₂ < 40 % arterial / < 15 % venous).');
    if (art.pH < 6.8 || art.pH > 7.8) ood.push('pH outside 6.8–7.8: acid–base equations are extrapolated.');
    if (lab.hb < 4 || lab.hb > 20) ood.push('Hemoglobin outside 4–20 g/dL.');
    if (tb < 30 || tb > 41) ood.push('Body temperature outside 30–41 °C: temperature corrections are extrapolated.');
    if (ctx.qp < -0.05) ood.push('Retrograde pump flow: gas-exchange and mixing bookkeeping assumes forward flow.');
    const rFick = flowing && Math.abs(y[S.retO2] - y[S.cvO2]) > 0.5 ? (y[S.preO2] - y[S.cvO2]) / (y[S.retO2] - y[S.cvO2]) : null;
    const recircHonest = flowing && ctx.qp > 0 && Math.abs(ctx.qp - ctx.qNet / Math.max(1 - ctx.reff, 1e-9)) < 1e-9 ? ctx.reff : ctx.reff;
    return {
      time: this.t,
      rpmActual: y[S.omega] * 1000, flowLpm: ctx.qp, flowDemandLpm: ctx.qp, reverseFlow: ctx.qp < -0.05,
      drainagePressure: ctx.sol.pPumpIn, preOxPressure: ctx.sol.pPumpOut, postOxPressure: ctx.sol.pPostOx, oxygenatorDp: ctx.sol.oxDp,
      venousPatency: y[S.patency], collapseFlag: y[S.patency] < 0.6, chatterIndex: this.chatterIndex(),
      recirculationEffective: recircHonest, recirculationFick: rFick,
      preOx: this.reading(pre, tb), postOx: this.reading(post, tOut), bloodTempPre: tb, bloodTempPost: tOut,
      o2TransferMlMin: flowing ? (forc?.jO2 ?? 0) : 0, co2RemovalMlMin: flowing ? (forc?.jCO2 ?? 0) : 0, sweepExhaustPco2: flowing ? forc?.ox?.exhaustPco2 ?? null : null,
      oxProfile: flowing && forc?.ox?.sliceO2 ? this.oxProfile(forc.ox, y[S.preO2], y[S.preCO2], tOut, ctx.qp) : null,
      raModel: this.raModel(ctx.qp, ctx.hemo.co, flowing),
      sensed,
      arterial: this.reading(art, tb), venous: this.reading(ven, tb), pulmonaryArtery: this.reading(pa, tb),
      cardiacOutputLpm: ctx.hemo.co, mapMmHg: ctx.hemo.map, cvpMmHg: ctx.hemo.pra, svrDyn: lab.svrDyn,
      do2MlMin: do2, vo2MlMin: lab.vo2 * mScale, vco2MlMin: lab.vco2 * mScale,
      o2ExtractionRatio: art.cO2 > 1 ? (art.cO2 - ven.cO2) / art.cO2 : null,
      lungO2UptakeMlMin: ctx.hemo.co * 10 * (1 - lab.shunt) * ((forc?.ccO2 ?? 0) - cpaO2), lungCo2OutputMlMin: ctx.hemo.co * 10 * (1 - lab.shunt) * (cpaCO2 - (forc?.ccCO2 ?? 0)),
      paO2Alveolar: pAO2, paCO2Alveolar: pACO2, aaGradient: pAO2 - art.po2,
      hco3: art.hco3, baseExcess: lab.baseExcess, lactate: null,
      bodyTempC: tb, ecmoFlowOverCO: ctx.qp / co,
      outOfDomain: ood, alarms,
    };
  }

  getLedger(): Ledger {
    const y = this.y;
    const { va, vv } = this.volumes();
    const o2Stored = va * 10 * y[S.caO2] + vv * 10 * y[S.cvO2] + (V_PRE_ML / 100) * y[S.preO2] + (V_OX_ML / 100) * y[S.oxO2] + (V_RET_ML / 100) * y[S.retO2];
    const co2Stored = va * 10 * y[S.caCO2] + (vv + TISSUE_CO2_EQ_L) * 10 * y[S.cvCO2] + (V_PRE_ML / 100) * y[S.preCO2] + (V_OX_ML / 100) * y[S.oxCO2] + (V_RET_ML / 100) * y[S.retCO2];
    return {
      o2Lung: y[S.lO2Lung], o2Membrane: y[S.lO2Mem], o2Consumed: y[S.lO2Cons], co2Lung: y[S.lCO2Lung], co2Membrane: y[S.lCO2Mem], co2Produced: y[S.lCO2Prod],
      o2Stored, co2Stored, heatIn: y[S.lHeatIn], heatStored: C_BODY * y[S.Tb], heatMetabolic: y[S.lHeatMet], heatLoss: y[S.lHeatLoss], volumeError: (va + vv) * 1000 - this.volumes().bv,
    };
  }
}
export { MMHG_MIN_L_TO_DYN_S_CM5 };
