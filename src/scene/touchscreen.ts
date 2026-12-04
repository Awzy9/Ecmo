// Draws the generic (non-proprietary) console display from LIVE engine outputs. Unavailable values are "—".
import type { EngineOutputs } from '../engine/types.ts';
import { fmt } from '../format.ts';

/** Touch targets in canvas pixels (730 x 500). Every action only changes a control input; displayed numbers still come from engine state. */
export type TouchAction = 'rpm-' | 'rpm+' | 'sweep-' | 'sweep+' | 'ack';
export const TOUCH_TARGETS: { id: TouchAction; x: number; y: number; w: number; h: number; glyph?: string }[] = [
  { id: 'rpm-', x: 400, y: 58, w: 38, h: 30, glyph: '−' }, { id: 'rpm+', x: 440, y: 58, w: 38, h: 30, glyph: '+' },
  { id: 'sweep-', x: 640, y: 58, w: 38, h: 30, glyph: '−' }, { id: 'sweep+', x: 680, y: 58, w: 38, h: 30, glyph: '+' },
  { id: 'ack', x: 10, y: 392, w: 710, h: 98 },
];
export const touchHit = (px: number, py: number) => TOUCH_TARGETS.find((t) => px >= t.x && px <= t.x + t.w && py >= t.y && py <= t.y + t.h)?.id ?? null;
const SEV = { critical: '#ff4d4d', caution: '#ffc233', advisory: '#4cc3ff' } as const;
export function drawScreen(g: CanvasRenderingContext2D, W: number, H: number, o: EngineOutputs, setRpm: number, sweepSet: number, fdo2: number, tempSet: number, blink: boolean, paused: boolean) {
  g.fillStyle = '#05090d'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#0d1a24'; g.fillRect(0, 0, W, 44);
  g.fillStyle = '#7fd1ff'; g.font = '600 20px sans-serif'; g.textBaseline = 'middle';
  g.fillText('EDUCATIONAL SIMULATION — NOT A MEDICAL DEVICE', 14, 22);
  g.fillStyle = paused ? '#ffc233' : '#7bd88f'; g.textAlign = 'right'; g.fillText(paused ? 'PAUSED' : `t = ${o.time.toFixed(0)} s`, W - 14, 22); g.textAlign = 'left';
  const tile = (x: number, y: number, w: number, h: number, label: string, value: string, unit: string, color: string, sub = '') => {
    g.fillStyle = '#0f1d29'; g.fillRect(x, y, w, h); g.strokeStyle = '#1e3a4f'; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    g.fillStyle = '#7e93a5'; g.font = '16px sans-serif'; g.fillText(label, x + 10, y + 18);
    g.fillStyle = color; g.font = '700 46px sans-serif'; g.fillText(value, x + 10, y + h / 2 + 12);
    g.fillStyle = '#9fb3c4'; g.font = '16px sans-serif'; g.fillText(unit, x + 12, y + h - 14);
    if (sub) { g.textAlign = 'right'; g.fillStyle = '#7e93a5'; g.fillText(sub, x + w - 10, y + h - 14); g.textAlign = 'left'; }
  };
  const s = o.sensed;
  tile(10, 54, 230, 112, 'BLOOD FLOW', fmt(s.flowLpm, 2), 'L/min', '#4be0a0', `set ${(setRpm / 1000).toFixed(2)} krpm`);
  tile(250, 54, 230, 112, 'PUMP SPEED', fmt(o.rpmActual, 0), 'rev/min', '#7fd1ff', `set ${setRpm.toFixed(0)}`);
  tile(490, 54, 230, 112, 'SWEEP GAS', fmt(sweepSet, 1), 'L/min', '#e6edf3', `FdO₂ ${(fdo2 * 100).toFixed(0)} %`);
  tile(10, 176, 230, 100, 'P1  DRAINAGE', fmt(s.drainagePressure, 0), 'mmHg', s.drainagePressure < -100 ? '#ff4d4d' : '#e6edf3');
  tile(250, 176, 230, 100, 'P2  PRE-OXYGENATOR', fmt(s.preOxPressure, 0), 'mmHg', '#e6edf3');
  tile(490, 176, 230, 100, 'ΔP  OXYGENATOR', fmt(s.oxygenatorDp, 0), 'mmHg', s.oxygenatorDp > 60 ? '#ffc233' : '#e6edf3', `P3 ${fmt(s.postOxPressure, 0)}`);
  tile(10, 286, 230, 96, 'SAT. PRE-OX (model)', o.preOx.so2 == null ? '—' : (100 * o.preOx.so2).toFixed(0), '%', '#e6edf3');
  tile(250, 286, 230, 96, 'SAT. POST-OX (model)', o.postOx.so2 == null ? '—' : (100 * o.postOx.so2).toFixed(0), '%', '#e6edf3');
  tile(490, 286, 230, 96, 'BLOOD TEMP', fmt(o.bloodTempPost, 1), '°C', '#e6edf3', `bath set ${tempSet.toFixed(1)}`);
  // touch buttons (rpm +/-100, sweep +/-0.5 L/min); tap the alarm strip to acknowledge
  for (const t of TOUCH_TARGETS) if (t.glyph) { g.fillStyle = '#16314a'; g.fillRect(t.x, t.y, t.w, t.h); g.fillStyle = '#9ad7ff'; g.font = '700 26px sans-serif'; g.textAlign = 'center'; g.fillText(t.glyph, t.x + t.w / 2, t.y + t.h / 2 + 1); g.textAlign = 'left'; }
  // alarm strip
  const act = o.alarms.filter((a) => a.active);
  g.fillStyle = '#0d1a24'; g.fillRect(10, 392, W - 20, H - 402);
  if (!act.length) { g.fillStyle = '#5a7183'; g.font = '18px sans-serif'; g.fillText('No active alarms', 24, 392 + (H - 402) / 2); }
  else act.slice(0, 3).forEach((a, i) => {
    const on = a.acknowledged || blink; g.fillStyle = on ? SEV[a.severity] : '#33414d'; g.fillRect(14, 396 + i * 24, 14, 14);
    g.fillStyle = a.acknowledged ? '#8fa2b3' : '#fff'; g.font = '18px sans-serif'; g.fillText(`${a.label}${a.acknowledged ? '  (acknowledged)' : ''}`, 40, 404 + i * 24);
  });
}
