import { readFile } from 'node:fs/promises';
import { Group, Raycaster, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONTROLS, HEALTHY_LAB, TransparentEngine } from '../engine/engine.ts';
import { drawScreen, PAGES, SCREEN_HEIGHT, SCREEN_WIDTH, SCREEN_MOUNT, targetsFor, touchHitUv } from '../scene/touchscreen.ts';

const outputs = new TransparentEngine(HEALTHY_LAB, DEFAULT_CONTROLS).getOutputs();

function screenText(render: (context: CanvasRenderingContext2D) => void) {
  const lines: string[] = [];
  render({
    fillRect() {}, beginPath() {}, roundRect() {}, fill() {}, stroke() {},
    fillText(text: string) { lines.push(text); },
  } as unknown as CanvasRenderingContext2D);
  return lines;
}

describe('Workstation touchscreen display', () => {
  it('keeps all padded touch targets in bounds and maps their corners in UV space', () => {
    for (const { id } of PAGES) {
      const targets = targetsFor(id);
      for (const target of targets) {
        const padding = target.glyph ? { x: 4, y: 2 } : { x: 0, y: 0 };
        for (const x of [target.x - padding.x + 0.2, target.x + target.w + padding.x - 0.2]) {
          for (const y of [target.y - padding.y + 0.2, target.y + target.h + padding.y - 0.2]) {
            expect(x).toBeGreaterThanOrEqual(0);
            expect(x).toBeLessThanOrEqual(SCREEN_WIDTH);
            expect(y).toBeGreaterThanOrEqual(0);
            expect(y).toBeLessThanOrEqual(SCREEN_HEIGHT);
            expect(touchHitUv(x / SCREEN_WIDTH, 1 - y / SCREEN_HEIGHT, id)).toBe(target.id);
          }
        }
      }
    }
  });

  it('keeps the touchscreen header and controls visible past the housing and bezel', async () => {
    const loader = new GLTFLoader();
    async function load(name: string) {
      const contents = await readFile(new URL(`../../public/models/${name}.glb`, import.meta.url));
      const bytes = contents.buffer.slice(contents.byteOffset, contents.byteOffset + contents.byteLength) as ArrayBuffer;
      return (await loader.parseAsync(bytes, '')).scene;
    }
    const [body, fascia, frame] = await Promise.all([load('console_body'), load('console_fascia'), load('screen_frame')]);
    const console = new Group(), mount = new Group();
    console.position.set(-0.35, 1.3, -0.06);
    mount.position.set(SCREEN_MOUNT.x, SCREEN_MOUNT.y, SCREEN_MOUNT.z);
    mount.rotation.x = SCREEN_MOUNT.tilt;
    console.add(body, fascia, mount);
    mount.add(frame);
    console.updateMatrixWorld(true);

    const cameras = [new Vector3(-0.32, 1.40, 0.92), new Vector3(-0.08, 1.47, 1.15)];
    const targets = PAGES.flatMap(({ id }) => targetsFor(id).map(({ x, y, w, h }) => [x + w / 2, y + h / 2]));
    for (const from of cameras) {
      for (const [x, y] of [[24, 17], [706, 17], ...targets]) {
        const point = mount.localToWorld(new Vector3((x / SCREEN_WIDTH - 0.5) * SCREEN_MOUNT.width,
          (0.5 - y / SCREEN_HEIGHT) * SCREEN_MOUNT.height, SCREEN_MOUNT.faceOffset));
        const ray = new Raycaster(from, point.clone().sub(from).normalize(), 0, from.distanceTo(point) - 0.001);
        expect(ray.intersectObjects([body, fascia, frame], true), `blocked pixel ${x},${y}`).toHaveLength(0);
      }
      const exposedControls = [new Vector3(-0.41, 1.115, 0.133), new Vector3(-0.18, 1.115, 0.111)];
      for (const point of exposedControls) {
        const ray = new Raycaster(from, point.clone().sub(from).normalize(), 0, from.distanceTo(point) - 0.001);
        expect(ray.intersectObjects([body, fascia, frame], true)).toHaveLength(0);
      }
    }
  });

  it('keeps sensed values separate from requested settings and preserves missing values', () => {
    const readings = {
      ...outputs,
      sensed: { ...outputs.sensed, flowLpm: 3.18 },
      rpmActual: 3120,
      postOx: { ...outputs.postOx, so2: null },
    };
    const home = screenText((context) => drawScreen(context, readings, { ...DEFAULT_CONTROLS, rpm: 3300 }, 17, true, false));
    expect(home).toContain('3.18');
    expect(home).toContain('3120');
    expect(home).toContain('Set 3300');
    const postOx = home.indexOf('Post-oxygenator SO₂');
    expect(home[postOx + 1]).toBe('—');
    expect(home).toContain('17 s');
  });

  it('orders active alarms by severity and shows acknowledgement without hiding the alarm', () => {
    const readings = { ...outputs, alarms: [
      { id: 'a', label: 'Advisory fixture', severity: 'advisory' as const, active: true, acknowledged: false },
      { id: 'b', label: 'Critical fixture', severity: 'critical' as const, active: true, acknowledged: true },
      { id: 'c', label: 'Inactive fixture', severity: 'critical' as const, active: false, acknowledged: false },
    ] };
    const lines = screenText((context) => drawScreen(context, readings, DEFAULT_CONTROLS, 20, false, true, 'alarms'));
    expect(lines).toContain('Paused');
    expect(lines).toContain('2 active alarms');
    expect(lines).toContain('Critical fixture · acknowledged');
    expect(lines.indexOf('CRITICAL')).toBeLessThan(lines.indexOf('ADVISORY'));
    expect(lines).not.toContain('Inactive fixture');
    expect(lines).toContain('Acknowledge alarms');
  });
});
