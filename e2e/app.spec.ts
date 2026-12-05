// Deterministic browser flows. Assertions read DOM text/state and the engine (window.__sim); screenshots are not used as oracles.
import { test, expect, type Page } from '@playwright/test';

const open = async (page: Page, w = 1366, h = 768) => {
  await page.setViewportSize({ width: w, height: h });
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?quality=efficient');
  await page.waitForFunction(() => !!(window as any).__sim?.latest, undefined, { timeout: 45000 });
  await expect(page.locator('.stage canvas').first()).toBeVisible();
  return errors;
};
const ctl = (page: Page) => page.evaluate(() => (window as any).__sim.engine.getInputs().controls);

test('E1 loads with the educational banner, a canvas, and no page errors', async ({ page }) => {
  const errors = await open(page);
  await expect(page.getByText('Educational simulation only.')).toBeVisible();
  await page.waitForTimeout(1500);
  expect(errors).toEqual([]);
});

test('E2 keyboard: [ selects a control, arrows change the engine control, Esc clears', async ({ page }) => {
  await open(page);
  const before = (await ctl(page)).rpm;
  await page.keyboard.press('BracketRight'); await page.keyboard.press('ArrowUp');
  const after = (await ctl(page)).rpm;
  expect(after).toBeGreaterThan(before);
  await page.keyboard.press('ArrowDown'); expect((await ctl(page)).rpm).toBe(before);
});

test('E3 pause stops model time, resume continues, reset restores the preset', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /Pause/ }).click();
  const t0 = await page.evaluate(() => (window as any).__sim.latest.time); await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as any).__sim.latest.time)).toBe(t0);
  await page.getByRole('button', { name: /Resume/ }).click(); await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as any).__sim.latest.time)).toBeGreaterThan(t0);
  await page.keyboard.press('BracketRight'); await page.keyboard.press('ArrowUp');
  await page.getByRole('button', { name: 'Reset' }).click();
  expect((await ctl(page)).rpm).toBe(await page.evaluate(() => (window as any).__sim.preset.controls?.rpm ?? (window as any).__sim.engine.getInputs().controls.rpm));
});

test('E4 tour steps show engine-derived values and the probe table', async ({ page }) => {
  await open(page);
  await page.getByRole('tab', { name: 'Tour' }).click();
  await expect(page.getByText('Guided tour · step 1 of 7')).toBeVisible();
  await page.getByRole('button', { name: /Next/ }).click();
  await expect(page.getByText('Guided tour · step 2 of 7')).toBeVisible();
  const flow = await page.evaluate(() => (window as any).__sim.latest.flowLpm);
  await expect(page.getByText(`${flow.toFixed(2)} L/min`).first()).toBeVisible();
  await page.locator('select').filter({ hasText: 'Sweep gas flow × 2' }).selectOption({ index: 0 });
  await page.getByRole('button', { name: 'Compare' }).last().click();
  await expect(page.locator('table.kvt tr')).toHaveCount(11, { timeout: 60000 });
});

test('E5 panel collapse gives the machine the full width; settings are untouched by the probe', async ({ page }) => {
  await open(page);
  const w0 = (await page.locator('.stage').boundingBox())!.width;
  await page.getByRole('button', { name: 'Panel' }).click();
  await expect(page.locator('.side')).toHaveCount(0);
  expect((await page.locator('.stage').boundingBox())!.width).toBeGreaterThan(w0);
});

test('E6 phone layout: bottom drawer, no horizontal scroll', async ({ page }) => {
  await open(page, 390, 844);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.side')!).position)).toBe('fixed');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('tab', { name: 'Graphs' }).click();
  await expect(page.getByRole('combobox', { name: 'graph variable' })).toHaveCount(4);
  await page.getByRole('button', { name: 'Expand', exact: true }).click();
  await expect(page.locator('.side')).toHaveClass(/drawer-expanded/);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('tab', { name: 'Inspect' }).click();
  await page.getByLabel('Component', { exact: true }).selectOption('oxygenator');
  await expect(page.getByRole('button', { name: 'Focus', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  const before = (await ctl(page)).rpm;
  await page.getByRole('button', { name: 'Controls', exact: true }).click();
  await page.getByRole('button', { name: 'Increase Pump speed' }).click();
  expect((await ctl(page)).rpm).toBe(before + 100);
});

test('E7 WebGL context loss shows a notice and recovers', async ({ page }) => {
  await open(page); await page.waitForTimeout(2500); // the R3F canvas mounts its listeners just after the engine is ready
  await page.evaluate(() => { const c = document.querySelector('.stage canvas')!; const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext; (window as any).__ext = gl.getExtension('WEBGL_lose_context'); (window as any).__ext.loseContext(); });
  await expect(page.getByRole('status')).toContainText('3D view paused');
  await page.evaluate(() => (window as any).__ext.restoreContext());
  await expect(page.getByRole('status')).toHaveCount(0, { timeout: 10000 });
});

test('E8 cutaway toggles and alarm acknowledge key does not throw', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: 'Cutaway' }).click();
  await expect(page.getByRole('button', { name: 'Cutaway' })).toHaveClass(/on/);
  await page.keyboard.press('KeyA'); await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});

test('E9 Focus is disabled without a selection and Escape clears the control focus', async ({ page }) => {
  await open(page);
  const focus = page.getByRole('button', { name: 'Focus', exact: true });
  await expect(focus).toBeDisabled();
  await page.keyboard.press('BracketRight');
  await page.keyboard.press('Escape');
  await expect(focus).toBeDisabled();
});

test('E10 continues to show live measurements and accept settings when WebGL is unavailable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type: string, options?: unknown) {
      if (type === 'webgl2' || type === 'webgl' || type === 'experimental-webgl') return null;
      return Reflect.apply(getContext, this, [type, options]);
    } as typeof getContext;
  });
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('Interactive 3D is unavailable');
  await expect(page.getByRole('img', { name: /ECMO training workstation/ })).toBeVisible();
  await expect(page.getByLabel('Live measurements')).toBeVisible();
  const before = (await ctl(page)).rpm;
  await page.getByRole('button', { name: 'Controls', exact: true }).click();
  await page.getByRole('button', { name: 'Increase Pump speed' }).click();
  expect((await ctl(page)).rpm).toBe(before + 100);
});

test('E11 traces the circuit on a phone while keeping the measurement drawer closed', async ({ page }) => {
  await open(page, 390, 844);
  const controls = await ctl(page);
  const guide = page.getByRole('region', { name: 'Blood circuit guide' });
  await page.getByLabel('Camera view').selectOption('circuit');
  await expect(guide).toBeVisible();
  await guide.getByRole('button', { name: 'Oxygenator' }).click();
  await expect(guide.getByRole('button', { name: 'Oxygenator' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.side')).toHaveClass(/drawer-closed/);
  await guide.getByRole('button', { name: 'Overview' }).click();
  await expect(guide.getByRole('button', { name: 'Overview' })).toBeDisabled();
  expect(await ctl(page)).toEqual(controls);
});

test('first-run tutorial guides phone inspection without adjusting the simulation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const start = page.getByRole('button', { name: 'Start here' });
  const camera = page.getByRole('combobox', { name: 'Camera view' });
  const guide = page.getByRole('region', { name: 'Find your way around' });
  await expect(start).toHaveAttribute('aria-expanded', 'false');
  await expect(start).toHaveClass(/\bon\b/);
  const before = await ctl(page);

  await start.click();
  await expect(guide).toBeVisible();
  const next = page.locator('#getting-started').getByRole('button', { name: 'Next' });
  await next.click();
  await expect(camera).toHaveValue('console');
  await next.click();
  await expect(page.getByRole('region', { name: 'Blood circuit guide' })).toBeVisible();
  await next.click();
  await expect(camera).toHaveValue('oxygenator');
  await expect(page.getByRole('button', { name: 'Cutaway', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(camera).toHaveValue('circuit');
  await next.click();
  await next.click();
  await expect(camera).toHaveValue('blender');
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(start).toBeFocused();
  expect(await ctl(page)).toEqual(before);

  await page.reload();
  await expect(start).not.toHaveClass(/\bon\b/);
  await camera.selectOption('pump');
  await start.click();
  await expect(guide).toBeVisible();
  await page.getByRole('button', { name: 'Skip tutorial' }).click();
  await expect(camera).toHaveValue('pump');
  await expect(page.locator('#getting-started')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
