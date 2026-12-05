import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CircuitGuide } from '../ui/CircuitGuide.tsx';
import { SensorGuide } from '../ui/SensorGuide.tsx';

const view = vi.hoisted(() => ({ camera: 'circuit', focus: true, selected: 'oxygenator' }));
const latest = vi.hoisted(() => ({
  flowLpm: 3.15,
  preOx: { so2: 0.73 as number | null },
  postOx: { so2: 0.98 as number | null },
}));
vi.mock('../sim/context.tsx', () => ({
  useView: () => view,
  useSim: () => ({ latest }),
  useSimVersion: () => 0,
  setView: vi.fn(),
}));

describe('Circuit guide', () => {
  beforeEach(() => {
    view.camera = 'circuit';
    latest.preOx.so2 = 0.73;
    latest.postOx.so2 = 0.98;
  });

  it.each([
    [3.15, 'Forward flow', '3.15 L/min'],
    [-1.25, 'Reverse flow', '1.25 L/min'],
    [-0.001, 'Reverse flow', '&lt; 0.01 L/min'],
    [0, 'No flow', '0.00 L/min'],
    [NaN, 'Flow unavailable', '—'],
  ])('formats the engine model flow %s', (flow, direction, value) => {
    latest.flowLpm = flow;
    const content = renderToStaticMarkup(createElement(CircuitGuide));
    expect(content).toContain(direction);
    expect(content).toContain(`<b>${value}</b>`);
    expect(content).toContain('aria-pressed="true">Oxygenator');
    expect(content.indexOf('>Drainage')).toBeLessThan(content.indexOf('>Pump'));
    expect(content.indexOf('>Oxygenator')).toBeLessThan(content.indexOf('>Return'));
  });

  it('shows available saturation and leaves unavailable saturation unfilled', () => {
    latest.postOx.so2 = null;
    const content = renderToStaticMarkup(createElement(CircuitGuide));
    expect(content).toContain('Pre-oxygenator SO₂</dt><dd>73 %');
    expect(content).toContain('Post-oxygenator SO₂</dt><dd>—');
  });

  it('leaves the stage uncluttered in other camera views', () => {
    view.camera = 'overview';
    expect(renderToStaticMarkup(createElement(CircuitGuide))).toBe('');
  });
});

describe('Sensor inspection guide', () => {
  it('shows all five sensors and marks the focused sensor', () => {
    view.camera = 'sensors';
    view.focus = true;
    view.selected = 'bubble';
    const content = renderToStaticMarkup(createElement(SensorGuide));
    for (const label of ['P1', 'P2', 'P3', 'Flow']) expect(content).toContain(`aria-pressed="false">${label}`);
    expect(content).toContain('aria-pressed="true">Bubble');
    view.camera = 'circuit';
    expect(renderToStaticMarkup(createElement(SensorGuide))).toBe('');
    view.focus = true;
    view.selected = 'oxygenator';
  });
});
