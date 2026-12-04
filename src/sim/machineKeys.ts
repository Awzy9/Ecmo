// Keyboard path for every machine control (MASTER_PLAN Phase 4). Pure logic over a minimal controller interface so it can be tested without the DOM.
// The 3D machine is the control surface; these functions are the keyboard equivalent of dragging a knob, tapping a touchscreen button or clicking a clamp.
import type { MachineControls } from '../engine/types.ts';

export interface ControlSurface { getControls(): MachineControls; setControls(c: Partial<MachineControls>): void; acknowledge(): void }
export type MachineControlId = 'rpm-knob' | 'sweep-knob' | 'fdo2-knob' | 'temp-knob' | 'clamp-drain' | 'clamp-return';
interface Spec { id: MachineControlId; label: string; kind: 'knob' | 'clamp'; min?: number; max?: number; step?: number; fine?: number }
/** Same limits and increments as the 3D knobs / touchscreen in Machine.tsx. */
export const MACHINE_CONTROLS: Spec[] = [
  { id: 'rpm-knob', label: 'Pump speed', kind: 'knob', min: 0, max: 5000, step: 100, fine: 10 },
  { id: 'sweep-knob', label: 'Sweep gas flow', kind: 'knob', min: 0, max: 15, step: 0.5, fine: 0.1 },
  { id: 'fdo2-knob', label: 'FdO₂', kind: 'knob', min: 0.21, max: 1, step: 0.05, fine: 0.01 },
  { id: 'temp-knob', label: 'Water temperature', kind: 'knob', min: 10, max: 42, step: 1, fine: 0.5 },
  { id: 'clamp-drain', label: 'Drainage clamp', kind: 'clamp' },
  { id: 'clamp-return', label: 'Return clamp', kind: 'clamp' },
];
const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);
const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

export function cycleControl(current: MachineControlId | null, dir: 1 | -1): MachineControlId {
  const n = MACHINE_CONTROLS.length, i = current ? MACHINE_CONTROLS.findIndex((c) => c.id === current) : -1;
  const next = i < 0 ? (dir > 0 ? 0 : n - 1) : (i + dir + n) % n;
  return MACHINE_CONTROLS[next].id;
}
/** Step the selected control. dir +1/-1; fine = small step (Shift). Clamps toggle on any direction. Returns the new human-readable value. */
export function adjustControl(s: ControlSurface, id: MachineControlId, dir: 1 | -1, fine = false): string {
  const c = s.getControls();
  const spec = MACHINE_CONTROLS.find((x) => x.id === id)!;
  if (spec.kind === 'clamp') { const key = id === 'clamp-drain' ? 'clampDrain' : 'clampReturn'; s.setControls({ [key]: !c[key] } as Partial<MachineControls>); return !c[key] ? 'closed' : 'open'; }
  const step = (fine ? spec.fine! : spec.step!) * dir;
  switch (id) {
    case 'rpm-knob': { const v = clamp(Math.round((c.rpm + step) / 10) * 10, spec.min!, spec.max!); s.setControls({ rpm: v }); return `${v} rpm`; }
    case 'sweep-knob': { const v = clamp(round(c.sweepLpm + step, 1), spec.min!, spec.max!); s.setControls({ sweepLpm: v }); return `${v.toFixed(1)} L/min`; }
    case 'fdo2-knob': { const v = clamp(round(c.fdo2 + step, 2), spec.min!, spec.max!); s.setControls({ fdo2: v }); return `${(v * 100).toFixed(0)} %`; }
    default: { const v = clamp(round((c.waterTempC + step) * 2, 0) / 2, spec.min!, spec.max!); s.setControls({ waterTempC: v }); return `${v.toFixed(1)} °C`; }
  }
}
export const acknowledgeAlarms = (s: ControlSurface) => s.acknowledge();

/** Touchscreen button action -> same control change as the keyboard path (identical steps). Returns false for page-navigation actions. */
export function applyTouchAction(s: ControlSurface, action: string): boolean {
  const m = /^(rpm|sweep|fdo2|temp)([+-])$/.exec(action);
  if (m) { const id = ({ rpm: 'rpm-knob', sweep: 'sweep-knob', fdo2: 'fdo2-knob', temp: 'temp-knob' } as const)[m[1] as 'rpm' | 'sweep' | 'fdo2' | 'temp']; adjustControl(s, id, m[2] === '+' ? 1 : -1); return true; }
  if (action === 'ack') { acknowledgeAlarms(s); return true; }
  return false;
}
