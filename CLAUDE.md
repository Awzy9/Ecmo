# CLAUDE.md — project rules for ECMO 3D Lab

Exclusively **educational**. Fictional physiology. Generic (non-proprietary) machine. **Never**: clinical cases/histories, quizzes/scores/timers/games, medications, patient-specific recommendations, connection to real equipment, manufacturer branding/interfaces, public deployment without authorization, claims of clinical validation.

## Hard design rules
1. Every control and every displayed number derives from engine state. No random or decorative animation. Unavailable quantities are `null` → shown as "—".
2. Physiology engine is independent of the renderer behind `PhysiologyEngine` (`src/engine/types.ts`). Engines: transparent (implemented); native Pulse / Pulse-WASM adapters are future (see ROADMAP.md).
3. Do not tune parameters to reproduce a few published numbers. Anything set from a target is class CALIBRATION and is reported as such. Acceptance criteria live in `VALIDATION.md` and are frozen; changes go in its amendment log, never silently.
4. Distinguish validated / simplified / experimental / calibrated in UI and docs. Fault models are labelled simplified.
5. VV-ECMO first. Do not start VA-ECMO until VV validation requirements are met and reviewed.
6. Independent ECMO physician and perfusionist review is required before public release. Passing software tests ≠ physiological accuracy.

## Layout
- `src/engine/` blood chemistry, lung, hemodynamics, hydraulics, oxygenator, `engine.ts` (26-state RK4 model), `reference.ts` (independent steady-state solver).
- `src/validation/` tests that write `docs/validation/results/*.json`; `scripts/validation-report.ts` generates `docs/validation/VALIDATION_REPORT.md` + SVG figures.
- `src/sim/` simulation controller (time scale, pause, history, reference twin) and presets (parameter sets, not cases).
- `src/scene/` procedural R3F machine; `src/ui/` panels and graphs; `src/info/components.ts` click-panel content.
- Docs: PHYSIOLOGY_MODEL.md (EQ register), CIRCUIT_MODEL.md, SOURCES.md, VALIDATION.md, ASSET_REGISTER.md, ROADMAP.md, PROGRESS.md.

## Commands
- `npm run dev` / `npx vite build` / `npx tsc --noEmit`
- `npx vitest run` (full validation, ≈ 25–30 min; run in background and poll) ; `npm run validate` regenerates the report.
- Ad-hoc scripts: `node --experimental-strip-types file.ts` (imports use `.ts` extensions).
- `?cam=pump&explode=1&cutaway=1&select=oxygenator` deep-links a view (used for screenshots).

## 3D asset workflow (Forma + Blender) — follow for ANY visual/3D change
Project skills in `.claude/skills/`: **ecmo-forma-modeling**, **ecmo-blender-refinement**, **ecmo-visual-qa** — invoke them before touching geometry, materials, lighting or scene code.
- **Forma (`forma` MCP)** = precision mechanical geometry (pump housing/impeller, oxygenator, console chassis, connectors). Source of truth: `tools/forma/ecmo_parts.forma` → `tools/forma/out_*.glb` (committed).
- **Blender (headless 5.3, or `blender` MCP when connected)** = bevels, normals, PBR materials, detail, mesh budget, GLB export: `tools/blender/refine_forma.py` (+ legacy `build_assets.py`, `render_previews.py`). One command: `node tools/build-assets.mjs`.
- Material *names* in GLBs map to runtime materials via `MAT_KEY` in `src/scene/materials.tsx`. Keep the part interface contract (origins, axes, radii) so `Machine.tsx` animation/placement stays valid; geometry never carries physiological numbers — all readings come from `sim.latest`.
- Visual QA before reporting done: `tsc --noEmit`, `vite build`, run the app (`.claude/launch.json` → `ecmo-dev`), screenshot Overview/Pump/Oxygenator/Console, record in `docs/screenshots/`.
- Geometry is generic and original (no manufacturer shapes/branding); new dimensions are assumptions → `ASSET_REGISTER.md`. VV-ECMO only until the validation gate in rule 5 is met.

## Conventions
Equation IDs `EQ-xx` in code comments map to the registers. Any new coefficient needs a register row (source or assumption + status). Commit on branch `claude/ecmo-3d-learning-lab-m93z8k`; no PRs unless asked.
