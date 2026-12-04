---
name: ecmo-visual-qa
description: Use after changing any 3D asset, material, lighting or scene code in the ECMO simulator, to run the app and visually verify it before reporting done.
---

# Visual QA for the ECMO scene

1. `npx tsc --noEmit` and `npx vite build` must pass.
2. Start the dev server with `preview_start name=ecmo-dev` (`.claude/launch.json`). The first scene paint takes ~15 s (GLB parse); wait before screenshotting.
3. Resize the browser tab to 1600×900 and take screenshots for: Overview, `?cam=pump`, `?cam=pump&cutaway=1`, `?cam=oxygenator&explode=1`, `?cam=console`, patient/access, gas blender. Deep links: `?cam=…&explode=1&cutaway=1&select=…`.
4. Check: no console errors; impeller turns only when `rpmActual > 0` (stop the pump via the RPM slider and verify it stops); blood colour follows SO₂; clamps close/open; touchscreen values equal the side-panel values; click-to-inspect still works.
5. Save the final shots to `docs/screenshots/` and mention what was *not* checked (real-GPU performance, other browsers).
6. Never leave decorative readings: any displayed number must trace to `sim.latest` / engine state.
