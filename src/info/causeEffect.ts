// "What changes in the model?" (MASTER_PLAN Phase 5). Cause → effect is MEASURED, never hard-coded: two copies of the engine are settled from the
// current settings, one control is changed in the second, and the differences of the engine outputs are reported. No expected direction is assumed, so
// plateaus, non-linear responses and exceptions appear as they occur. Educational model only; nothing here is a recommendation.
import { TransparentEngine } from '../engine/engine.ts';
import type { EngineInputs, EngineOutputs, MachineControls, FaultKey } from '../engine/types.ts';

export type Status = 'V' | 'S' | 'E' | 'C';
export interface Metric { label: string; unit: string; digits: number; status: Status; stage: string; get: (o: EngineOutputs) => number | null }
export interface Probe { id: string; label: string; apply: (c: MachineControls) => Partial<MachineControls> }
export interface Row { label: string; unit: string; digits: number; status: Status; stage: string; before: number | null; after: number | null; delta: number | null }

export const STATUS_LABEL: Record<Status, string> = { V: 'checked against a published relation', S: 'simplified approximation', E: 'experimental, qualitative', C: 'contains calibrated parameters' };

const clampRange = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const PROBES: Probe[] = [
  { id: 'sweep-up', label: 'Sweep gas flow × 2', apply: (c) => ({ sweepLpm: clampRange(c.sweepLpm * 2, 0, 15) }) },
  { id: 'sweep-down', label: 'Sweep gas flow × 0.5', apply: (c) => ({ sweepLpm: c.sweepLpm * 0.5 }) },
  { id: 'fdo2-up', label: 'FdO₂ to 100 %', apply: () => ({ fdo2: 1 }) },
  { id: 'fdo2-down', label: 'FdO₂ to 40 %', apply: () => ({ fdo2: 0.4 }) },
  { id: 'rpm-up', label: 'Pump speed + 500 rpm', apply: (c) => ({ rpm: clampRange(c.rpm + 500, 0, 5000) }) },
  { id: 'rpm-down', label: 'Pump speed − 500 rpm', apply: (c) => ({ rpm: clampRange(c.rpm - 500, 0, 5000) }) },
  { id: 'temp-down', label: 'Water temperature − 3 °C', apply: (c) => ({ waterTempC: clampRange(c.waterTempC - 3, 10, 42) }) },
];

export const METRICS: Metric[] = [
  { label: 'Blood flow', unit: 'L/min', digits: 2, status: 'S', stage: 'Pump and circuit hydraulics', get: (o) => o.flowLpm },
  { label: 'P1 drainage', unit: 'mmHg', digits: 0, status: 'S', stage: 'Pump and circuit hydraulics', get: (o) => o.drainagePressure },
  { label: 'Oxygenator ΔP', unit: 'mmHg', digits: 1, status: 'S', stage: 'Pump and circuit hydraulics', get: (o) => o.oxygenatorDp },
  { label: 'Membrane O₂ transfer', unit: 'mL/min', digits: 0, status: 'C', stage: 'Membrane transfer model', get: (o) => o.o2TransferMlMin },
  { label: 'Membrane CO₂ removal', unit: 'mL/min', digits: 0, status: 'C', stage: 'Membrane transfer model', get: (o) => o.co2RemovalMlMin },
  { label: 'Post-oxygenator SO₂', unit: '%', digits: 0, status: 'C', stage: 'Membrane transfer model', get: (o) => (o.postOx.so2 == null ? null : 100 * o.postOx.so2) },
  { label: 'Arterial PO₂', unit: 'mmHg', digits: 0, status: 'S', stage: 'Blood and body gas model', get: (o) => o.arterial.po2 },
  { label: 'Arterial PCO₂', unit: 'mmHg', digits: 1, status: 'S', stage: 'Blood and body gas model', get: (o) => o.arterial.pco2 },
  { label: 'Arterial pH', unit: '', digits: 2, status: 'S', stage: 'Blood and body gas model', get: (o) => o.arterial.ph },
  { label: 'Blood temperature (post)', unit: '°C', digits: 1, status: 'S', stage: 'Heat exchange model', get: (o) => o.bloodTempPost },
  { label: 'Recirculation (engine)', unit: '', digits: 2, status: 'E', stage: 'Venous access model', get: (o) => o.recirculationEffective },
];

function settled(i: EngineInputs, change: Partial<MachineControls>): EngineOutputs {
  const e = new TransparentEngine({ ...i.lab }, { ...i.controls, ...change });
  for (const [k, v] of Object.entries(i.faults)) e.setFault(k as FaultKey, v as number);
  e.settle(); return e.getOutputs();
}
/** Settled before/after for one control change, from the given engine inputs. Deterministic. */
export function runProbe(i: EngineInputs, p: Probe): Row[] {
  const a = settled(i, {}), b = settled(i, p.apply(i.controls));
  return METRICS.map((m) => { const x = m.get(a), y = m.get(b); return { label: m.label, unit: m.unit, digits: m.digits, status: m.status, stage: m.stage, before: x, after: y, delta: x == null || y == null ? null : y - x }; });
}
/** Relative-and-absolute dead band so numerical noise is not shown as a change. */
export function direction(r: Row): '↑' | '↓' | '≈' | '—' {
  if (r.delta == null || r.before == null) return '—';
  const tol = Math.max(0.5 * Math.pow(10, -r.digits), 0.003 * Math.abs(r.before));
  return Math.abs(r.delta) <= tol ? '≈' : r.delta > 0 ? '↑' : '↓';
}
