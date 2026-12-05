// The generic display draws only existing simulator outputs and control settings.
import type { AlarmState, EngineOutputs, MachineControls } from '../engine/types.ts';
import { fmt, pct } from '../format.ts';

export const SCREEN_WIDTH = 730;
export const SCREEN_HEIGHT = 500;
/** Metres in console-local space; the tilt and setback keep the active area clear of the physical bezel. */
export const SCREEN_MOUNT = {
  x: 0, y: 0.07, z: 0.176, tilt: -0.2, faceOffset: 0.0155, width: 0.385, height: 0.2634,
};
export type Page = 'home' | 'settings' | 'alarms';
export const PAGES: { id: Page; label: string }[] = [
  { id: 'home', label: 'Overview' }, { id: 'settings', label: 'Settings' }, { id: 'alarms', label: 'Alarms' },
];
type Adjustment = 'rpm' | 'sweep' | 'fdo2' | 'temp';
export type TouchAction = `${Adjustment}${'-' | '+'}` | 'ack' | `page-${Page}`;
export interface Target { id: TouchAction; x: number; y: number; w: number; h: number; glyph?: string }

const TABS: Target[] = PAGES.map((page, index) => ({ id: `page-${page.id}`, x: 12 + index * 238, y: 441, w: 230, h: 48 }));
const HOME_ACK: Target = { id: 'ack', x: 12, y: 382, w: 706, h: 51 };
const ALARMS_ACK: Target = { id: 'ack', x: 12, y: 355, w: 706, h: 78 };
const HOME: Target[] = [
  { id: 'rpm+', x: 405, y: 65, w: 74, h: 59, glyph: '+' },
  { id: 'rpm-', x: 405, y: 130, w: 74, h: 59, glyph: '−' },
  { id: 'sweep+', x: 642, y: 65, w: 74, h: 59, glyph: '+' },
  { id: 'sweep-', x: 642, y: 130, w: 74, h: 59, glyph: '−' },
  HOME_ACK, ...TABS,
];
const SETTINGS_ROWS = [
  { key: 'rpm', label: 'Pump speed', unit: 'rpm', change: '±100 rpm', value: (c: MachineControls) => fmt(c.rpm, 0) },
  { key: 'sweep', label: 'Sweep gas flow', unit: 'L/min', change: '±0.5 L/min', value: (c: MachineControls) => fmt(c.sweepLpm, 1) },
  { key: 'fdo2', label: 'Blender FdO₂', unit: '%', change: '±5 percentage points', value: (c: MachineControls) => fmt(c.fdo2 * 100, 0) },
  { key: 'temp', label: 'Water temperature', unit: '°C', change: '±1 °C', value: (c: MachineControls) => fmt(c.waterTempC, 1) },
] as const;
const settingsY = (index: number) => 62 + index * 93;
const SETTINGS: Target[] = SETTINGS_ROWS.flatMap(({ key }, index): Target[] => [
  { id: `${key}-`, x: 438, y: settingsY(index), w: 135, h: 84, glyph: '−' },
  { id: `${key}+`, x: 583, y: settingsY(index), w: 135, h: 84, glyph: '+' },
]).concat(TABS);
const ALARMS: Target[] = [ALARMS_ACK, ...TABS];
export const targetsFor = (page: Page) => page === 'home' ? HOME : page === 'settings' ? SETTINGS : ALARMS;
/** Kept for callers that render the home page target map. */
export const TOUCH_TARGETS = HOME;

export function touchHit(px: number, py: number, page: Page = 'home') {
  return targetsFor(page).find(({ x, y, w, h, glyph }) => {
    const dx = glyph ? 4 : 0;
    const dy = glyph ? 2 : 0;
    return px >= x - dx && px <= x + w + dx && py >= y - dy && py <= y + h + dy;
  })?.id ?? null;
}

/** Canvas texture resolution can change independently of the button coordinate system. */
export const touchHitUv = (u: number, v: number, page: Page) => touchHit(u * SCREEN_WIDTH, (1 - v) * SCREEN_HEIGHT, page);

const COLOR = {
  base: '#071310', header: '#0d201c', panel: '#122823', border: '#30554c',
  body: '#f0f8f5', secondary: '#add1c8', accent: '#a3f3db', button: '#1b4d41',
};
const PRIORITY = { critical: 0, caution: 1, advisory: 2 };
const SEVERITY = { critical: '#ffabab', caution: '#ffce88', advisory: '#93def8' };

export function drawScreen(g: CanvasRenderingContext2D, o: EngineOutputs, controls: MachineControls, elapsed: number, blink: boolean, paused: boolean, page: Page = 'home') {
  const rect = (x: number, y: number, w: number, h: number, fill: string, border = '') => {
    g.beginPath();
    g.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 9);
    g.fillStyle = fill; g.fill();
    if (border) { g.strokeStyle = border; g.stroke(); }
  };
  const text = (value: string, x: number, y: number, size: number, color: string, width: number, weight = 500, align: CanvasTextAlign = 'left') => {
    g.fillStyle = color; g.font = `${weight} ${size}px sans-serif`;
    g.textAlign = align; g.textBaseline = 'middle';
    g.fillText(value, x, y, width);
  };
  const button = (t: Target, label = t.glyph ?? '', active = false) => {
    rect(t.x, t.y, t.w, t.h, active ? COLOR.button : COLOR.header, active ? COLOR.accent : COLOR.border);
    text(label, t.x + t.w / 2, t.y + t.h / 2, t.glyph ? 34 : 21, active ? COLOR.accent : COLOR.body, t.w - 14, 700, 'center');
  };
  const reading = (x: number, y: number, w: number, label: string, value: string, unit: string, aux = '') => {
    rect(x, y, w, 77, COLOR.panel, COLOR.border);
    text(label, x + 12, y + 17, 16, COLOR.secondary, w - 23, 600);
    text(value, x + 12, y + 48, 29, COLOR.body, 88, 700);
    text(unit, x + 103, y + 50, 15, COLOR.secondary, 60);
    if (aux) text(aux, x + w - 10, y + 68, 13, COLOR.secondary, w - 20, 500, 'right');
  };
  const primary = (x: number, w: number, label: string, value: string, unit: string, note: string, sharedWithButtons: boolean) => {
    const width = w - (sharedWithButtons ? 91 : 24);
    rect(x, 62, w, 130, COLOR.panel, COLOR.border);
    text(label, x + 12, 81, 18, COLOR.secondary, width, 600);
    text(value, x + 12, 124, sharedWithButtons ? 42 : 57, COLOR.accent, width, 700);
    text(unit, x + 12, 163, 17, COLOR.body, width);
    text(note, x + 12, 181, 13, COLOR.secondary, width);
  };

  g.fillStyle = COLOR.base; g.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  g.fillStyle = COLOR.header; g.fillRect(0, 0, SCREEN_WIDTH, 54);
  text('VV ECMO', 13, 17, 20, COLOR.body, 200, 700);
  text('EDUCATIONAL SIMULATION', 13, 40, 14, COLOR.accent, 270, 650);
  text(paused ? 'Paused' : fmt(elapsed, 0, 's'), 716, 17, 20, paused ? '#ffce88' : COLOR.body, 132, 700, 'right');
  text('Model time', 716, 40, 14, COLOR.secondary, 132, 500, 'right');

  const alarms = o.alarms.filter((alarm) => alarm.active).sort((a, b) =>
    PRIORITY[a.severity] - PRIORITY[b.severity] || +a.acknowledged - +b.acknowledged);
  const pending = alarms.some((alarm) => !alarm.acknowledged);
  const alarmLine = (a: AlarmState, x: number, y: number, maxWidth: number) => {
    const color = SEVERITY[a.severity];
    g.fillStyle = a.acknowledged || blink ? color : COLOR.border;
    g.fillRect(x, y - 5, 8, 10);
    text(a.severity.toUpperCase(), x + 18, y, 13, color, 82, 750);
    text(`${a.label}${a.acknowledged ? ' · acknowledged' : ''}`, x + 108, y, 17, COLOR.body, maxWidth - 108, 600);
  };

  if (page === 'home') {
    const s = o.sensed;
    primary(12, 224, 'Blood flow', fmt(s.flowLpm, 2), 'L/min', 'Sensed flow', false);
    primary(244, 237, 'Pump speed', fmt(o.rpmActual, 0), 'rpm', `Set ${fmt(controls.rpm, 0)}`, true);
    primary(489, 229, 'Sweep gas', fmt(controls.sweepLpm, 1), 'L/min', `FdO₂ ${pct(controls.fdo2)}`, true);
    reading(12, 200, 230, 'P1  Drainage', fmt(s.drainagePressure, 0), 'mmHg');
    reading(250, 200, 230, 'P2  Pre-oxygenator', fmt(s.preOxPressure, 0), 'mmHg');
    reading(488, 200, 230, 'Oxygenator ΔP', fmt(s.oxygenatorDp, 0), 'mmHg', `P3 ${fmt(s.postOxPressure, 0, 'mmHg')}`);
    reading(12, 285, 230, 'Pre-oxygenator SO₂', pct(o.preOx.so2), '');
    reading(250, 285, 230, 'Post-oxygenator SO₂', pct(o.postOx.so2), '');
    reading(488, 285, 230, 'Post-oxygenator temp.', fmt(o.bloodTempPost, 1), '°C', `Bath ${fmt(controls.waterTempC, 1, '°C')}`);
    for (const target of HOME) if (target.glyph) button(target);
    rect(HOME_ACK.x, HOME_ACK.y, HOME_ACK.w, HOME_ACK.h, COLOR.header, COLOR.border);
    if (alarms.length) {
      alarmLine(alarms[0], 24, 408, 545);
      const summary = pending ? 'ACK' : `${alarms.length} active`;
      text(summary, 702, 408, 15, pending ? '#ffce88' : COLOR.secondary, 114, 750, 'right');
    } else text('No active alarms', 25, 408, 18, COLOR.secondary, 650, 600);
  } else if (page === 'settings') {
    SETTINGS_ROWS.forEach(({ label, value, unit, change }, index) => {
      const y = settingsY(index);
      rect(12, y, 416, 84, COLOR.panel, COLOR.border);
      text(label, 25, y + 19, 17, COLOR.secondary, 390, 650);
      text(value(controls), 25, y + 56, 34, COLOR.accent, 120, 700);
      text(unit, 150, y + 56, 17, COLOR.body, 70);
      text(change, 410, y + 56, 15, COLOR.secondary, 187, 500, 'right');
    });
    for (const target of SETTINGS) if (target.glyph) button(target);
  } else {
    rect(12, 62, 706, 285, COLOR.panel, COLOR.border);
    text(`${alarms.length} active ${alarms.length === 1 ? 'alarm' : 'alarms'}`, 26, 82, 18, COLOR.secondary, 666, 700);
    if (alarms.length) alarms.slice(0, 7).forEach((alarm, index) => alarmLine(alarm, 28, 115 + index * 34, 660));
    else text('No active alarms', 26, 120, 23, COLOR.body, 666, 700);
    rect(ALARMS_ACK.x, ALARMS_ACK.y, ALARMS_ACK.w, ALARMS_ACK.h, pending ? '#4b3119' : COLOR.header, pending ? '#edbc75' : COLOR.border);
    text('Acknowledge alarms', SCREEN_WIDTH / 2, 394, 25, pending ? '#ffe3b1' : COLOR.secondary, 620, 750, 'center');
  }

  TABS.forEach((target, index) => button(target, PAGES[index].label, target.id === `page-${page}`));
}
