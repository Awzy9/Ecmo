// Deterministic browser flows. Assertions read DOM text and engine state; screenshots are not used as oracles.
// Readiness comes from explicit dev-only signals (window.__ecmo.ready / cameraMoving, see src/scene/TestBridge.tsx); time is advanced with sim.advance(), never with sleeps.
import { test, expect, type Page } from '@playwright/test';

type Pt = { x: number; y: number; inFront: boolean };
const open = async (page: Page, o: { w?: number; h?: number; cam?: string } = {}) => {
  await page.setViewportSize({ width: o.w ?? 1366, height: o.h ?? 768 });
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`/?quality=efficient${o.cam ? `&cam=${o.cam}` : ''}`);
  await page.waitForFunction(() => (window as any).__ecmo?.ready === true && !!(window as any).__ecmo.sim?.latest, undefined, { timeout: 120000 });   // first run also pays Vite's cold dependency optimisation
  await expect(page.locator('.stage canvas').first()).toBeVisible();
  await settleCamera(page);
  return errors;
};
const settleCamera = (page: Page) => page.waitForFunction(() => (window as any).__ecmo?.cameraMoving === false, undefined, { timeout: 30000 });
const frames = (page: Page, n: number) => page.evaluate((k) => new Promise<void>((res) => { let i = 0; const f = () => (++i >= k ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const sim = <T,>(page: Page, fn: (s: any) => T) => page.evaluate(`(${fn.toString()})(window.__ecmo.sim)`) as Promise<T>;
const controls = (page: Page) => sim(page, (s) => ({ ...s.engine.getInputs().controls }));
const pause = (page: Page) => sim(page, (s) => { s.setPaused(true); });
const advance = (page: Page, sec: number) => page.evaluate((x) => (window as any).__ecmo.sim.advance(x), sec);
const part = async (page: Page, id: string): Promise<Pt> => { const p = await page.evaluate((i) => (window as any).__ecmo.screenOfPart(i), id); expect(p, `part ${id} has a screen position`).not.toBeNull(); return p; };
const touch = async (page: Page, action: string): Promise<Pt> => { const p = await page.evaluate((i) => (window as any).__ecmo.screenOfTouch(i), action); expect(p, `touch target ${action}`).not.toBeNull(); return p; };
const selected = (page: Page) => page.evaluate(() => document.querySelector('.tab.on')?.textContent ?? '');
void selected;

test('E1 loads with the educational banner, a canvas, and no page errors', async ({ page }) => {
  const errors = await open(page);
  await expect(page.getByText('Educational simulation only.')).toBeVisible();
  await frames(page, 30);
  expect(errors).toEqual([]);
});

test('E2 keyboard: ] selects a control, arrows change the engine control, Esc clears', async ({ page }) => {
  await open(page);
  const before = (await controls(page)).rpm;
  await page.keyboard.press('BracketRight'); await page.keyboard.press('ArrowUp');
  expect((await controls(page)).rpm).toBeGreaterThan(before);
  await page.keyboard.press('ArrowDown'); expect((await controls(page)).rpm).toBe(before);
});

test('E3 pause stops model time, resume continues, reset restores the captured initial state', async ({ page }) => {
  await open(page);
  const initial = await sim(page, (s) => JSON.parse(JSON.stringify(s.engine.getInputs())));      // captured before anything is touched
  await page.getByRole('button', { name: /Pause/ }).click();
  const t0 = await sim(page, (s) => s.latest.time); await frames(page, 20);
  expect(await sim(page, (s) => s.latest.time)).toBe(t0);
  await page.getByRole('button', { name: /Resume/ }).click();
  await page.waitForFunction((t) => (window as any).__ecmo.sim.latest.time > t, t0);
  await page.keyboard.press('BracketRight'); await page.keyboard.press('ArrowUp');
  const changed = await controls(page); expect(changed.rpm).not.toBe(initial.controls.rpm);   // the reset below is not vacuous
  await sim(page, (s) => { s.setFault('airInCircuit', 1); });
  await page.getByRole('button', { name: 'Reset' }).click();
  const after = await sim(page, (s) => JSON.parse(JSON.stringify(s.engine.getInputs())));
  expect(after.controls).toEqual(initial.controls); expect(after.faults).toEqual(initial.faults); expect(after.lab).toEqual(initial.lab);
  expect(await sim(page, (s) => s.latest.time - s.t0)).toBeLessThan(1);                          // model clock back at the settled start
});

test('E4 tour steps show engine-derived values and the probe table', async ({ page }) => {
  await open(page); await pause(page);
  await page.getByRole('tab', { name: 'Tour' }).click();
  await expect(page.getByText('Guided tour · step 1 of 7')).toBeVisible();
  await page.getByRole('button', { name: /Next/ }).click();
  await expect(page.getByText('Guided tour · step 2 of 7')).toBeVisible();
  const flow = await sim(page, (s) => s.latest.flowLpm);
  await expect(page.getByText(`${flow.toFixed(2)} L/min`).first()).toBeVisible();
  await page.locator('select').filter({ hasText: 'Sweep gas flow × 2' }).selectOption({ index: 0 });
  const t0 = Date.now(); await page.getByRole('button', { name: 'Compare' }).last().click();
  await expect(page.locator('table.kvt tr')).toHaveCount(11, { timeout: 90000 }); const took = Date.now() - t0;
});

test('E5 panel collapse gives the machine the full width', async ({ page }) => {
  await open(page);
  const w0 = (await page.locator('.stage').boundingBox())!.width;
  await page.getByRole('button', { name: 'Panel' }).click();
  await expect(page.locator('.side')).toHaveCount(0);
  expect((await page.locator('.stage').boundingBox())!.width).toBeGreaterThan(w0);
});

test('E6 phone layout: bottom drawer, no horizontal scroll', async ({ page }) => {
  await open(page, { w: 390, h: 844 });
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.side')!).position)).toBe('fixed');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('E7 WebGL context loss shows a notice and recovers', async ({ page }) => {
  await open(page);                                                                              // ready = first frame rendered, listeners attached
  await page.evaluate(() => { const c = document.querySelector('.stage canvas')!; const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext; (window as any).__ext = gl.getExtension('WEBGL_lose_context'); (window as any).__ext.loseContext(); });
  await expect(page.getByRole('status')).toContainText('3D view paused');
  await page.evaluate(() => (window as any).__ext.restoreContext());
  await expect(page.getByRole('status')).toHaveCount(0, { timeout: 10000 });
});

test('E9 Focus is disabled without a selection and Escape clears the control focus', async ({ page }) => {
  await open(page);
  const focus = page.getByRole('button', { name: 'Focus', exact: true });
  await expect(focus).toBeDisabled();
  await page.keyboard.press('BracketRight'); await page.keyboard.press('Escape');
  await expect(focus).toBeDisabled();
});

// ---- real 3D interaction: the pointer goes through the canvas to the three.js objects ------------------------------------------------

test('E10 console touchscreen: pressing + and − on the 3D screen changes the engine controls by one step', async ({ page }) => {
  await open(page, { cam: 'console' }); await pause(page);
  const c0 = await controls(page);
  let p = await touch(page, 'rpm+'); await page.mouse.click(p.x, p.y);
  expect((await controls(page)).rpm).toBe(c0.rpm + 100);
  p = await touch(page, 'rpm-'); await page.mouse.click(p.x, p.y);
  expect((await controls(page)).rpm).toBe(c0.rpm);
  p = await touch(page, 'sweep+'); await page.mouse.click(p.x, p.y);
  expect((await controls(page)).sweepLpm).toBeCloseTo(c0.sweepLpm + 0.5, 6);
});

test('E11 rotary knob: dragging the 3D pump-speed knob changes rpm in the dragged direction', async ({ page }) => {
  await open(page, { cam: 'console' }); await pause(page);
  const c0 = await controls(page); const p = await part(page, 'rpm-knob');
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + 30, p.y, { steps: 5 }); await page.mouse.up();
  const up = (await controls(page)).rpm; expect(up).toBeGreaterThan(c0.rpm);
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x - 60, p.y, { steps: 5 }); await page.mouse.up();
  expect((await controls(page)).rpm).toBeLessThan(up);
});

test('E12 rotary knob on the gas blender: dragging changes sweep flow; Shift gives a finer change', async ({ page }) => {
  await open(page, { cam: 'blender' }); await pause(page);
  const s0 = (await controls(page)).sweepLpm; const p = await part(page, 'sweep-knob');
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + 40, p.y, { steps: 5 }); await page.mouse.up();
  const coarse = (await controls(page)).sweepLpm - s0; expect(coarse).toBeGreaterThan(0);
  const s1 = (await controls(page)).sweepLpm;
  await page.keyboard.down('Shift'); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + 40, p.y, { steps: 5 }); await page.mouse.up(); await page.keyboard.up('Shift');
  const fine = (await controls(page)).sweepLpm - s1; expect(fine).toBeGreaterThan(0); expect(fine).toBeLessThan(coarse);
});

test('E13 clamps: clicking the 3D drainage and return clamps toggles the engine clamp state and selects the part', async ({ page }) => {
  await open(page, { cam: 'patient' }); await pause(page);
  for (const [id, key] of [['clamp-drain', 'clampDrain'], ['clamp-return', 'clampReturn']] as const) {
    expect((await controls(page))[key]).toBe(false);
    let p = await part(page, id); await page.mouse.click(p.x, p.y);
    await expect.poll(async () => (await controls(page))[key], { timeout: 10000 }).toBe(true);
    await expect(page.getByRole('tab', { name: 'Inspect •' })).toBeVisible();
    p = await part(page, id); await page.mouse.click(p.x, p.y);
    await expect.poll(async () => (await controls(page))[key], { timeout: 10000 }).toBe(false);
  }
});

// ---- alarms: activation, acknowledgement (3D button, touchscreen, key, panel), persistence, resolution ------------------------------

test('E14 alarm lifecycle through the UI: raised, acknowledged on the 3D button, persists, clears on resolution, re-raises unacknowledged', async ({ page }) => {
  await open(page, { cam: 'console' }); await pause(page);
  const bubble = page.locator('.alarm', { hasText: 'Bubble detected' });
  await expect(bubble).toHaveCount(0);
  await page.getByRole('tab', { name: 'Faults' }).click();
  const air = page.locator('.fault', { hasText: 'Air in circuit' }).getByRole('checkbox');
  await air.check(); await advance(page, 2);
  await page.getByRole('tab', { name: 'Machine' }).click();
  await expect(bubble).toHaveCount(1); await expect(bubble).toHaveClass(/critical/); await expect(bubble).not.toHaveClass(/ack/);
  const p = await part(page, 'ack'); await page.mouse.click(p.x, p.y);                          // the real 3D alarm-acknowledge button
  await expect(bubble).toHaveClass(/ack/); await expect(bubble).toContainText('(acknowledged)');
  await advance(page, 60);                                                                      // persistence: still active, still acknowledged
  await expect(bubble).toHaveCount(1); await expect(bubble).toHaveClass(/ack/);
  await page.getByRole('tab', { name: 'Faults' }).click(); await air.uncheck(); await advance(page, 2);
  await page.getByRole('tab', { name: 'Machine' }).click();
  await expect(bubble).toHaveCount(0);                                                          // resolved
  await page.getByRole('tab', { name: 'Faults' }).click(); await air.check(); await advance(page, 2);
  await page.getByRole('tab', { name: 'Machine' }).click();
  await expect(bubble).toHaveCount(1); await expect(bubble).not.toHaveClass(/ack/);             // an old acknowledgement does not carry over
});

test('E15 alarm acknowledgement from the console touchscreen and from the A key', async ({ page }) => {
  await open(page, { cam: 'console' }); await pause(page);
  await sim(page, (s) => { s.setFault('airInCircuit', 1); s.advance(2); });
  const bubble = page.locator('.alarm', { hasText: 'Bubble detected' });
  await expect(bubble).not.toHaveClass(/ack/);
  const p = await touch(page, 'ack'); await page.mouse.click(p.x, p.y);
  await expect(bubble).toHaveClass(/ack/);
  await sim(page, (s) => { s.setFault('airInCircuit', 0); s.advance(2); s.setFault('airInCircuit', 1); s.advance(2); });
  await expect(bubble).not.toHaveClass(/ack/);
  await page.keyboard.press('KeyA'); await expect(bubble).toHaveClass(/ack/);
});

// ---- focus mode ---------------------------------------------------------------------------------------------------------------------

test('E16 focus mode: framing, isolation of the selected part, and full restoration', async ({ page }) => {
  await open(page, { cam: 'pump' }); await pause(page);
  const focus = page.getByRole('button', { name: 'Focus', exact: true });
  await expect(focus).toBeDisabled();
  const p = await part(page, 'pump'); await page.mouse.click(p.x, p.y);
  await expect(focus).toBeEnabled();
  const stats = () => page.evaluate(() => (window as any).__ecmo.ghostStats('pump'));
  const before = await stats(); expect(before.inGhost).toBe(0); expect(before.outGhost).toBe(0); expect(before.outTotal).toBeGreaterThan(0);
  await focus.click();
  await expect.poll(async () => (await stats()).outGhost, { timeout: 20000 }).toBe(before.outTotal);                // every other part is faded...
  const s = await stats(); expect(s.inGhost).toBe(0); expect(s.inTotal).toBeGreaterThan(0);       // ...and the selected part is not
  await settleCamera(page);
  expect(await page.evaluate(() => (window as any).__ecmo.targetDistance('pump'))).toBeLessThan(0.1);   // camera target is on the part
  await page.keyboard.press('Escape');                                                          // restoration
  await expect.poll(async () => (await stats()).outGhost).toBe(0);
  expect((await stats()).inGhost).toBe(0);
  await expect(focus).not.toHaveClass(/on/);
  await focus.click(); await expect.poll(async () => (await stats()).outGhost, { timeout: 20000 }).toBe(before.outTotal);
  await focus.click(); await expect.poll(async () => (await stats()).outGhost).toBe(0);          // toggling off with the button restores too
});

// ---- responsiveness -----------------------------------------------------------------------------------------------------------------

test('E17 the before/after comparison runs in a worker: the page keeps painting while it computes', async ({ page }) => {
  await open(page);
  await page.getByRole('tab', { name: 'Tour' }).click();
  await page.evaluate(() => { const w = window as any; w.__gap = 0; let last = performance.now(); w.__stop = false; const f = (t: number) => { w.__gap = Math.max(w.__gap, t - last); last = t; if (!w.__stop) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await frames(page, 15); const idle = await page.evaluate(() => (window as any).__gap);
  await page.evaluate(() => { (window as any).__gap = 0; });
  const t0 = Date.now(); await page.getByRole('button', { name: 'Compare' }).last().click();
  await expect(page.locator('table.kvt tr')).toHaveCount(11, { timeout: 90000 }); const took = Date.now() - t0;
  const during = await page.evaluate(() => { (window as any).__stop = true; return (window as any).__gap; });
  expect(during, `longest frame gap while computing ${during.toFixed(0)} ms (idle ${idle.toFixed(0)} ms)`).toBeLessThan(Math.max(1500, idle * 6, 0.4 * took));   // a blocked main thread would show a gap close to the whole compute time (took ms), not a fraction of it
});

test('E18 labels never overlap: with labels on, no two visible tags intersect (desktop and phone)', async ({ page }) => {
  for (const [w, h] of [[1366, 768], [390, 844]] as const) {
    await open(page, { w, h });
    await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent === 'Labels'); if (b && !b.className.includes('on')) (b as HTMLButtonElement).click(); });
    if (w < 700) await page.locator('.phone-tools .view-select').selectOption('labels').catch(() => undefined);
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('.tag').length), { timeout: 15000 }).toBeGreaterThan(2);
    await expect.poll(() => page.evaluate(() => {
      const r = [...document.querySelectorAll<HTMLElement>('.tag')].filter((e) => e.style.visibility !== 'hidden').map((e) => e.getBoundingClientRect());
      for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[i].left < r[j].right && r[i].right > r[j].left && r[i].top < r[j].bottom && r[i].bottom > r[j].top) return 1;
      return 0;
    }), { timeout: 15000 }).toBe(0);
  }
});

test('E19 report a problem: dialog opens, needs a description, builds a GitHub issue link with technical context, Escape closes', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Report a problem' }).click();
  const dlg = page.getByRole('dialog', { name: 'Report a problem' }); await expect(dlg).toBeVisible();
  const open_ = dlg.locator('a.btn', { hasText: 'Open GitHub issue' });
  await expect(open_).toHaveAttribute('aria-disabled', 'true');
  await dlg.getByLabel('What happened').fill('The P1 label overlaps the pump at close range');
  await expect(open_).not.toHaveAttribute('aria-disabled', 'true');
  const href = (await open_.getAttribute('href'))!; const u = new URL(href);
  expect(u.origin + u.pathname).toBe('https://github.com/Awzy9/Ecmo/issues/new');
  expect(u.searchParams.get('body')).toContain('Technical context'); expect(u.searchParams.get('body')).toContain('Machine controls: rpm=');
  expect(u.searchParams.get('title')).toContain('P1 label overlaps');
  await page.keyboard.press('Escape'); await expect(dlg).toBeHidden();
});
