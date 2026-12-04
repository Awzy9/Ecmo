import { test } from '@playwright/test';
test('shots', async ({ browser }) => {
  test.setTimeout(240000);
  const d = await browser.newContext({ viewport: { width: 1366, height: 768 } }); let p = await d.newPage();
  await p.goto('/'); await p.waitForFunction(() => (window as any).__ecmo?.ready === true && (window as any).__ecmo.cameraMoving === false);
  await p.screenshot({ path: 'docs/screenshots/v2/desktop.png' });
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }); p = await m.newPage();
  await p.goto('/'); await p.waitForFunction(() => (window as any).__ecmo?.ready === true && (window as any).__ecmo.cameraMoving === false);
  console.log('tier dpr', await p.evaluate(() => ({ dpr: devicePixelRatio, w: document.querySelector('.stage canvas')!.getAttribute('width'), cssw: (document.querySelector('.stage canvas') as HTMLCanvasElement).clientWidth })));
  await p.screenshot({ path: 'docs/screenshots/v2/phone.png' });
});
