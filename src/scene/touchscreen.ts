// Draws the generic (non-proprietary) console display from LIVE engine outputs. Unavailable values are "—".
import type { EngineOutputs } from '../engine/types.ts';
import { fmt } from '../format.ts';

/** Console screen pages. Page state is UI state of the display only; every value shown comes from engine state, every action changes a control input. */
export type Page = 'home' | 'settings' | 'alarms';
export const PAGES: { id: Page; label: string }[] = [{ id: 'home', label: 'HOME' }, { id: 'settings', label: 'SETTINGS' }, { id: 'alarms', label: 'ALARMS' }];
export type TouchAction = 'rpm-' | 'rpm+' | 'sweep-' | 'sweep+' | 'fdo2-' | 'fdo2+' | 'temp-' | 'temp+' | 'ack' | 'page-home' | 'page-settings' | 'page-alarms';
export interface Target { id: TouchAction; x: number; y: number; w: number; h: number; glyph?: string }
/** Touch targets in canvas pixels (730 x 500). */
const TABS: Target[] = PAGES.map((p, i) => ({ id: `page-${p.id}` as TouchAction, x: 10 + i * 240, y: 446, w: 230, h: 48 }));
const HOME: Target[] = [
  // stacked 70 x 50 buttons at the right of the PUMP SPEED and SWEEP GAS tiles
  { id: 'rpm+', x: 404, y: 58, w: 70, h: 50, glyph: '+' }, { id: 'rpm-', x: 404, y: 112, w: 70, h: 50, glyph: '−' },
  { id: 'sweep+', x: 644, y: 58, w: 70, h: 50, glyph: '+' }, { id: 'sweep-', x: 644, y: 112, w: 70, h: 50, glyph: '−' },
  { id: 'ack', x: 10, y: 392, w: 710, h: 48 }, ...TABS,
];
const SETTINGS: Target[] = ['rpm', 'sweep', 'fdo2', 'temp'].flatMap((k, i): Target[] => [
  { id: `${k}-` as TouchAction, x: 440, y: 58 + i * 96, w: 130, h: 84, glyph: '−' }, { id: `${k}+` as TouchAction, x: 580, y: 58 + i * 96, w: 130, h: 84, glyph: '+' },
]).concat(TABS);
const ALARMS: Target[] = [{ id: 'ack', x: 10, y: 340, w: 710, h: 96 }, ...TABS];
export const targetsFor = (page: Page): Target[] => (page === 'home' ? HOME : page === 'settings' ? SETTINGS : ALARMS);
/** back-compat: the home page targets */
export const TOUCH_TARGETS = HOME;
/** hit rectangles of buttons are padded by 4 canvas px (2 vertically) so near-misses between stacked buttons still land on the closer one */
const PAD = 4;
export const touchHit = (px: number, py: number, page: Page = 'home') => targetsFor(page).find((t) => px >= t.x - (t.glyph ? PAD : 0) && px <= t.x + t.w + (t.glyph ? PAD : 0) && py >= t.y - (t.glyph ? 2 : 0) && py <= t.y + t.h + (t.glyph ? 2 : 0))?.id ?? null;
const SEV = { critical: '#ff4d4d', caution: '#ffc233', advisory: '#4cc3ff' } as const;
export function drawScreen(g: CanvasRenderingContext2D, W: number, H: number, o: EngineOutputs, setRpm: number, sweepSet: number, fdo2: number, tempSet: number, blink: boolean, paused: boolean, page: Page = 'home') {
  g.fillStyle = '#05090d'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#0d1a24'; g.fillRect(0, 0, W, 44);
  g.fillStyle = '#7fd1ff'; g.font = '600 20px sans-serif'; g.textBaseline = 'middle';
  g.fillText('EDUCATIONAL SIMULATION — NOT A MEDICAL DEVICE', 14, 22);
  g.fillStyle = paused ? '#ffc233' : '#7bd88f'; g.textAlign = 'right'; g.fillText(paused ? 'PAUSED' : `t = ${o.time.toFixed(0)} s`, W - 14, 22); g.textAlign = 'left';
  const tile = (x: number, y: number, w: number, h: number, label: string, value: string, unit: string, color: string, sub = '', padR = 0) => {
    g.fillStyle = '#0f1d29'; g.fillRect(x, y, w, h); g.strokeStyle = '#1e3a4f'; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    g.fillStyle = '#7e93a5'; g.font = '16px sans-serif'; g.fillText(label, x + 10, y + 18);
    g.fillStyle = color; g.font = '700 46px sans-serif'; g.fillText(value, x + 10, y + h / 2 + 12);
    g.fillStyle = '#9fb3c4'; g.font = '16px sans-serif'; g.fillText(unit, x + 12, y + h - 14);
    if (sub) { g.textAlign = 'right'; g.fillStyle = '#7e93a5'; g.fillText(sub, x + w - 10 - padR, y + h - 14); g.textAlign = 'left'; }
  };
  const s = o.sensed;
  const btn = (t: Target) => { g.fillStyle = '#16314a'; g.fillRect(t.x, t.y, t.w, t.h); g.strokeStyle = '#2b5d86'; g.strokeRect(t.x + 0.5, t.y + 0.5, t.w - 1, t.h - 1); g.fillStyle = '#9ad7ff'; g.font = `700 ${t.h > 60 ? 48 : 34}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.glyph!, t.x + t.w / 2, t.y + t.h / 2 + 1); g.textAlign = 'left'; };
  const act = o.alarms.filter((a) => a.active);
  const alarmLine = (a: (typeof act)[number], x: number, y: number, size: number) => {
    const on = a.acknowledged || blink; g.fillStyle = on ? SEV[a.severity] : '#33414d'; g.fillRect(x, y - size / 2, size * 0.7, size * 0.7);
    g.fillStyle = a.acknowledged ? '#8fa2b3' : '#fff'; g.font = `${size}px sans-serif`; g.fillText(`${a.label}${a.acknowledged ? '  (acknowledged)' : ''}`, x + size + 6, y);
  };
  if (page === 'home') {
    tile(10, 54, 230, 112, 'BLOOD FLOW', fmt(s.flowLpm, 2), 'L/min', '#4be0a0', `set ${(setRpm / 1000).toFixed(2)} krpm`);
    tile(250, 54, 230, 112, 'PUMP SPEED', fmt(o.rpmActual, 0), 'rev/min', '#7fd1ff', `set ${setRpm.toFixed(0)}`, 80);
    tile(490, 54, 230, 112, 'SWEEP GAS', fmt(sweepSet, 1), 'L/min', '#e6edf3', `FdO₂ ${(fdo2 * 100).toFixed(0)} %`, 80);
    tile(10, 176, 230, 100, 'P1  DRAINAGE', fmt(s.drainagePressure, 0), 'mmHg', s.drainagePressure < -100 ? '#ff4d4d' : '#e6edf3');
    tile(250, 176, 230, 100, 'P2  PRE-OXYGENATOR', fmt(s.preOxPressure, 0), 'mmHg', '#e6edf3');
    tile(490, 176, 230, 100, 'ΔP  OXYGENATOR', fmt(s.oxygenatorDp, 0), 'mmHg', s.oxygenatorDp > 60 ? '#ffc233' : '#e6edf3', `P3 ${fmt(s.postOxPressure, 0)}`);
    tile(10, 286, 230, 96, 'SAT. PRE-OX (model)', o.preOx.so2 == null ? '—' : (100 * o.preOx.so2).toFixed(0), '%', '#e6edf3');
    tile(250, 286, 230, 96, 'SAT. POST-OX (model)', o.postOx.so2 == null ? '—' : (100 * o.postOx.so2).toFixed(0), '%', '#e6edf3');
    tile(490, 286, 230, 96, 'BLOOD TEMP', fmt(o.bloodTempPost, 1), '°C', '#e6edf3', `bath set ${tempSet.toFixed(1)}`);
    for (const t of HOME) if (t.glyph) btn(t);
    g.fillStyle = '#0d1a24'; g.fillRect(10, 392, W - 20, 48);   // alarm strip: tap to acknowledge
    if (!act.length) { g.fillStyle = '#5a7183'; g.font = '18px sans-serif'; g.fillText('No active alarms', 24, 416); }
    else act.slice(0, 2).forEach((a, i) => alarmLine(a, 24, 404 + i * 22, 17));
  } else if (page === 'settings') {
    const rows: [string, string, string][] = [['PUMP SPEED', setRpm.toFixed(0), 'rev/min  ·  ±100'], ['SWEEP GAS FLOW', sweepSet.toFixed(1), 'L/min  ·  ±0.5'], ['FdO₂ (BLENDER)', (fdo2 * 100).toFixed(0), '%  ·  ±5'], ['WATER TEMPERATURE', tempSet.toFixed(1), '°C  ·  ±1']];
    rows.forEach(([label, value, unit], i) => {
      const y = 58 + i * 96; g.fillStyle = '#0f1d29'; g.fillRect(10, y, 420, 84); g.strokeStyle = '#1e3a4f'; g.strokeRect(10.5, y + 0.5, 419, 83);
      g.fillStyle = '#7e93a5'; g.font = '16px sans-serif'; g.fillText(label, 22, y + 18); g.fillStyle = '#7fd1ff'; g.font = '700 46px sans-serif'; g.fillText(value, 22, y + 56); g.fillStyle = '#9fb3c4'; g.font = '16px sans-serif'; g.fillText(unit, 230, y + 66);
    });
    for (const t of SETTINGS) if (t.glyph) btn(t);
  } else {
    g.fillStyle = '#0f1d29'; g.fillRect(10, 54, W - 20, 276);
    if (!act.length) { g.fillStyle = '#5a7183'; g.font = '22px sans-serif'; g.fillText('No active alarms', 28, 90); }
    else act.slice(0, 7).forEach((a, i) => alarmLine(a, 28, 80 + i * 36, 22));
    g.fillStyle = act.some((a) => !a.acknowledged) ? '#5a3a00' : '#16314a'; g.fillRect(10, 340, W - 20, 96); g.strokeStyle = '#8a6a20'; g.strokeRect(10.5, 340.5, W - 21, 95);
    g.fillStyle = '#ffd98a'; g.font = '700 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ACKNOWLEDGE ALARMS', W / 2, 388); g.textAlign = 'left';
  }
  for (const t of TABS) { const on = t.id === `page-${page}`; g.fillStyle = on ? '#1d4a6b' : '#0d1a24'; g.fillRect(t.x, t.y, t.w, t.h); g.strokeStyle = on ? '#4dd0ff' : '#1e3a4f'; g.strokeRect(t.x + 0.5, t.y + 0.5, t.w - 1, t.h - 1); g.fillStyle = on ? '#e6f6ff' : '#8fa8bb'; g.font = '700 20px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(PAGES.find((p) => `page-${p.id}` === t.id)!.label, t.x + t.w / 2, t.y + t.h / 2 + 1); g.textAlign = 'left'; }
  g.textBaseline = 'middle';
}
