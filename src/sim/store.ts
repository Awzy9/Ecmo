// Simulation controller: owns the physiology engine (behind the PhysiologyEngine interface), model time, history and a reference twin.
// The renderer and UI only READ outputs from here; nothing visual is driven by anything other than engine state.
import { TransparentEngine, DEFAULT_CONTROLS, HEALTHY_LAB } from '../engine/engine.ts';
import type { EngineOutputs, FaultKey, FaultState, LabParameters, MachineControls, PhysiologyEngine } from '../engine/types.ts';
import { PRESETS, type Preset } from './presets.ts';

export interface Sample {
  t: number; paO2: number | null; paCO2: number | null; pH: number | null; saO2: number | null; svO2: number | null;
  flow: number; rpm: number; drainP: number; preOxP: number; postOxP: number; oxDp: number; o2T: number; co2R: number; do2: number; map: number; recirc: number | null;
}
const HIST = 1800; // model seconds kept
const sampleOf = (o: EngineOutputs, off: number): Sample => ({
  t: o.time - off, paO2: o.arterial.po2, paCO2: o.arterial.pco2, pH: o.arterial.ph, saO2: o.arterial.so2 == null ? null : 100 * o.arterial.so2,
  svO2: o.venous.so2 == null ? null : 100 * o.venous.so2, flow: o.flowLpm, rpm: o.rpmActual, drainP: o.sensed.drainagePressure, preOxP: o.sensed.preOxPressure,
  postOxP: o.sensed.postOxPressure, oxDp: o.sensed.oxygenatorDp, o2T: o.o2TransferMlMin, co2R: o.co2RemovalMlMin, do2: o.do2MlMin, map: o.mapMmHg, recirc: o.recirculationFick,
});

export class SimController {
  engine!: PhysiologyEngine; twin: PhysiologyEngine | null = null;
  latest!: EngineOutputs; latestTwin: EngineOutputs | null = null;
  history: Sample[] = []; historyTwin: Sample[] = []; twinOff = 0;
  speed = 1; paused = false; preset: Preset = PRESETS[0]; t0 = 0; // model time at the end of the initial settle: displayed time is measured from here
  private listeners = new Set<() => void>(); private raf = 0; private last = 0; private acc = 0; private lastSample = -1; private lastNotify = 0;
  version = 0;

  constructor() { this.load(PRESETS[0]); }

  load(p: Preset) {
    this.preset = p; this.twin = null; this.latestTwin = null; this.historyTwin = [];
    this.engine = new TransparentEngine({ ...HEALTHY_LAB, ...p.lab }, { ...DEFAULT_CONTROLS, ...p.controls });
    this.engine.settle(); this.t0 = this.engine.getOutputs().time; // settle from the engine's initial state to its steady state
    this.history = []; this.lastSample = -1; this.latest = this.engine.getOutputs(); this.push(); this.bump();
  }
  /** Return to the preset's initial settings and settled state. */
  reset() { this.load(this.preset); }
  start() { if (this.raf) return; this.last = performance.now(); const loop = (now: number) => { this.raf = requestAnimationFrame(loop); this.tick(now); }; this.raf = requestAnimationFrame(loop); }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  private tick(now: number) {
    const real = Math.min((now - this.last) / 1000, 0.1); this.last = now;
    if (!this.paused) {
      this.acc += real * this.speed;
      let n = 0;
      while (this.acc > 1 / 60 && n < 8) { const dt = Math.min(this.acc, this.speed >= 10 ? 1 : 0.25); this.engine.step(dt); this.twin?.step(dt); this.acc -= dt; n++; }
      this.latest = this.engine.getOutputs(); if (this.twin) this.latestTwin = this.twin.getOutputs();
      this.push();
    }
    if (now - this.lastNotify > 100) { this.lastNotify = now; this.bump(); }
  }
  private push() {
    if (this.latest.time - this.lastSample >= 1 || this.lastSample < 0) {
      this.lastSample = this.latest.time; this.history.push(sampleOf(this.latest, this.t0)); if (this.history.length > HIST) this.history.shift();
      if (this.latestTwin) { this.historyTwin.push(sampleOf(this.latestTwin, this.twinOff)); if (this.historyTwin.length > HIST) this.historyTwin.shift(); }
    }
  }
  /** Advance model time by `seconds` immediately and deterministically (same fixed steps as the frame loop, no wall clock). Used by tests and by stepping tools. */
  advance(seconds: number) {
    let left = Math.max(seconds, 0);
    while (left > 1e-9) { const dt = Math.min(left, 0.25); this.engine.step(dt); this.twin?.step(dt); left -= dt; this.latest = this.engine.getOutputs(); if (this.twin) this.latestTwin = this.twin.getOutputs(); this.push(); }
    this.bump();
  }
  setControls(c: Partial<MachineControls>) { this.engine.setControls(c); this.refresh(); }
  setLab(l: Partial<LabParameters>) { this.engine.setLab(l); this.refresh(); }
  setFault(k: FaultKey, v: number) { this.engine.setFault(k, v); this.refresh(); }
  acknowledge() { this.engine.acknowledgeAlarms(); this.refresh(); }
  get faults(): FaultState { return this.engine.getInputs().faults; }
  setSpeed(s: number) { this.speed = s; this.bump(); }
  setPaused(p: boolean) { this.paused = p; this.bump(); }
  /** Reference twin: a second engine started from the settled state of the settings at this moment; it then keeps those settings while the main engine is changed. */
  enableCompare() {
    const i = this.engine.getInputs();
    this.twin = new TransparentEngine({ ...i.lab }, { ...i.controls });
    for (const [k, v] of Object.entries(i.faults)) this.twin.setFault(k as FaultKey, v);
    this.twin.settle(); this.latestTwin = this.twin.getOutputs(); this.twinOff = this.latestTwin.time - (this.latest.time - this.t0); this.historyTwin = []; this.push(); this.bump();
  }
  disableCompare() { this.twin = null; this.latestTwin = null; this.historyTwin = []; this.bump(); }
  private refresh() { this.latest = this.engine.getOutputs(); this.bump(); }
  private bump() { this.version++; this.listeners.forEach((l) => l()); }
  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  getVersion = () => this.version;
}
