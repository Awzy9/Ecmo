import { TransparentEngine, type EngineOptions } from '../engine/engine.ts';
import type { FaultState, LabParameters, MachineControls, EngineOutputs } from '../engine/types.ts';

export const NOECMO: Partial<MachineControls> = { rpm: 0, sweepLpm: 0 };
export function mk(lab: Partial<LabParameters> = {}, ctl: Partial<MachineControls> = {}, faults: Partial<FaultState> = {}, opts?: EngineOptions) {
  const e = new TransparentEngine(lab, { ...NOECMO, ...ctl }, opts);
  for (const [k, v] of Object.entries(faults)) e.setFault(k as keyof FaultState, v as number);
  return e;
}
export function steady(lab: Partial<LabParameters> = {}, ctl: Partial<MachineControls> = {}, faults: Partial<FaultState> = {}, opts?: EngineOptions) {
  const e = mk(lab, ctl, faults, opts); e.settle(); return { e, o: e.getOutputs() };
}
/** RPM that gives a target pump flow in the engine's own circuit (bisection on the algebraic circuit solution). */
export function rpmForFlow(lab: Partial<LabParameters>, target: number) {
  const e = mk(lab, {}); let lo = 300, hi = 6000;
  for (let i = 0; i < 40; i++) {
    const mid = 0.5 * (lo + hi); e.setControls({ rpm: mid }); (e as any).pinFast();
    const q = (e as any).lastCtx?.qp ?? (e as any).flowContext(mid / 1000, (e as any).y[16]).qp;
    if (q > target) hi = mid; else lo = mid;
  }
  return 0.5 * (lo + hi);
}
export const f2 = (x: number | null) => (x == null ? NaN : x);
export type O = EngineOutputs;

/** Joyce 2018 'baby-lung' ventilation: VA/QL fixed at 0.7183, VD fixed at 1.847 L/min. */
export function joyceLung(co: number, shunt: number) {
  const va = 0.7183 * co * (1 - shunt), ve = va + 1.847;
  return { minuteVentilationLpm: Math.max(ve, 1.85), deadSpaceFraction: 1.847 / Math.max(ve, 1.85) };
}
