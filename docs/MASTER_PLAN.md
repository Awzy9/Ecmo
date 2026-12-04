# ECMO 3D Lab — Master Development Plan (DRAFT FOR APPROVAL, rev 2)

Rev 2 adds the independent ChatGPT review (default preset, accent colour, phase order, extra criteria, risks). Its scientific claims remain unverified until the sources are read.

Status: proposal only. No phase starts until approved. Educational, fictional physiology, generic VV-ECMO machine. No clinical cases, scoring, VA-ECMO, public release or manufacturer likeness (CLAUDE.md rules 1-6 still apply).

## 0. Decisions taken in the consultation
| Area | Decision |
|---|---|
| Machine | Hybrid: integrated drive/console tower, exposed circuit (pump head, oxygenator, tubing visible); generic, original design |
| Fidelity | Engineering-accurate internals on the hero parts; any unsourced dimension is a labelled assumption in `ASSET_REGISTER.md` |
| Look | **Default = A Clinical laboratory; B Dark studio is a fully supported alternative; C is an educational overlay.** Accent = muted teal #147D73 on both presets (equipment accents, navigation, selection only; alarm colours stay separate and are never conveyed by colour alone). Realistic PBR plus an illustration-overlay mode; switchable lab / studio presets; pale console, dark drive, clear fluid path |
| Control | The machine is the control surface (touchscreen, knobs, clamps); the side panel is read-only; focus mode; direct manipulation |
| Learning | Optional guided tour + "what changes in the model" prompts (no scoring, no advice); linked cause-effect schematic + before/after comparison |
| Visual teaching | Oxygenator cutaway + PO2/PCO2 profile plot (engine values only); transparent, cutaway, exploded, x-ray flow-path views; schematic vena cava / RA with cannula tips |
| Layout | ~65 % machine, collapsible/resizable panels, full-screen machine mode, up to 4 pinned graphs; same features on desktop, tablet, phone (desktop first); adaptive quality |
| Tech | Keep React Three Fiber + Forma -> Blender -> GLB; HDRI + baked AO + contact shadows + materials first; selective transmission; Meshopt + KTX2; Capacitor-first mobile test; engine as a standalone package, fixed timestep |
| Science | Transparent engine stays; independent validation first; Pulse is an offline reference only; no tolerance widening |

## 1. Three visual concepts (rendered in the live app: `?concept=a|b|c`)
Look-only variants of the current model (lighting, backdrop, material tints). The hybrid layout itself needs new geometry and is not shown yet. Renders: `docs/screenshots/concepts/`.

| | A · Clinical laboratory | B · Dark studio | C · Illustration overlay |
|---|---|---|---|
| Mood | Bright, neutral, trustworthy | Dramatic, premium, screen and blood stand out | Diagram-like, flat, colour-coded |
| Materials | Pale body, dark drive, teal accent | Graphite and silver, amber accent | Flat grey-blue, orange accent, blue-tinted fluid path |
| Strengths | Best legibility; cheap to render; avoids clinical implication | Highest visual impact; hides floor clutter; lamps/display glow | Clearest for teaching flow paths; lightest on mobile |
| Weaknesses | Least dramatic | Detail lost in shadow; harder to read labels | Not realistic on its own |
| Cost | Lowest | Low (lights + HDRI) | Low (one shader mode) |
| Role | **Default preset** | **Studio preset** | **Overlay mode** (toggle on top of A or B) |

Recommendation: ship A and B as the two switchable presets and C as the overlay mode, as already decided; the concepts confirm they cost little because they are lighting and material changes. What to pick now is the **default** preset and the **accent colour**.

## 2. Phases and acceptance criteria
Changes after the independent review: (a) scientific validation runs **continuously from Phase 1**, not as a late milestone; (b) a minimal Capacitor prototype is tested on a real iOS and Android device **during Phase 2-3** to find transparency, shader and memory problems early; (c) Phase 3 delivers **one complete high-quality hybrid-machine vertical slice** before every part is finished; (d) design tokens and a regression-screenshot baseline are added to Phase 1.

Each phase ends with typecheck + build clean, the validation suite unchanged or better (no silent criteria changes), screenshots in `docs/screenshots/`, and an update of `ASSET_REGISTER.md` / `PROGRESS.md`.

### Phase 1 — Foundations (engine package, asset contract, quality tiers)
- Move `src/engine` behind a package boundary with no React/DOM/three imports. AC: an import-lint check fails the build if the engine imports a forbidden module.
- Fixed simulation timestep independent of frame rate; UI snapshots at 5-10 Hz. AC: a replay test gives identical outputs at 30 and 120 fps render rates.
- Asset contract (units, axes, ports, pivots, material names, component ids) validated during GLB export. AC: `node tools/build-assets.mjs` fails on a missing port/pivot/material or a tubing bend radius < 3 x OD (check already exists in `scripts/bend-check.ts`).
- Quality tiers (high / balanced / efficient) with automatic selection from sustained frame time and a manual override. AC: tier switch never changes any physiological output (test).

### Phase 2 — Visual pipeline
- HDRI lighting (Poly Haven CC0, 2K desktop / 1K mobile), baked AO on hero parts, contact shadows, exposure and colour management; lab/studio presets; overlay mode.
- AC: three reference screenshots per preset (overview, console, oxygenator) committed as visual-regression baselines; licence of every external asset recorded; desktop target 60 fps on a mid-range laptop and <= 500k visible triangles, <= 150 draw calls (measured, not assumed); load size and texture memory reported.

### Phase 3 — Hybrid machine and equipment
- New original console/drive tower, pump head with magnetic-coupling drive, oxygenator with hollow-fibre internals (instanced or textured), gas blender, heater-cooler, trolley, connectors, clamps, sensors.
- AC: every part has a source-or-assumption row in `ASSET_REGISTER.md`; manifold, watertight GLBs; part interface contract tests pass; no manufacturer shape/branding (checked by review against the rules); all circuit bends >= 3 x OD.

### Phase 4 — Interaction
- Machine as control surface: touchscreen pages (set values, alarms, settings), knobs, clamps, sensor taps; panel becomes read-only; focus mode that frames a part and fades the rest; touch-friendly hit targets; keyboard alternatives.
- AC: every machine setting is changeable only from the 3D machine; each control has a keyboard path; a 5-minute scripted interaction test (rpm, sweep, FdO2, temperature, clamps, alarm ack) passes on desktop and with touch emulation; no per-frame React state updates (profile).

### Phase 5 — Education layer
- Guided tour of the blood/gas path; "what changes in the model" prompts; linked cause-effect schematic with model-status labels (validated / simplified / experimental / calibrated); before/after comparison; oxygenator cutaway + PO2/PCO2 profile; schematic vena cava/RA with cannula tips and visible recirculation/collapse (labelled simplified).
- AC: every displayed number traces to engine state (test over the schematic and profile); illustrative animations carry an "illustration, not CFD" label; wording review confirms no clinical advice or scoring.

### Phase 6 — Panels, graphs, responsive layout
- ~65 % machine layout, resizable/collapsible panels, full-screen mode, 4 pinned graphs, tablet collapsible panel, phone bottom drawer.
- AC: layout tested at 1920x1080, 1366x768, 1024x768 (tablet), 390x844 (phone); text readable (>= 12 px equivalent); same engine output on all.

### Phase 7 — Scientific validation (runs in parallel with 2-6, independent of visuals)
Priorities from the consultation; sources to be read and verified before use.
1. **Hydraulics (F4a):** fit loss = a*Q + b*Q|Q| to whole-blood pressure-flow data (Broman 2019 Parts I/II, Robak 2022); keep cannula, tubing, venous pressure and collapse separate. AC: documented fit, residuals reported, no tolerance change.
2. **Recirculation:** compare mechanistic model with Palmer 2016, Parker 2022/2023, Pooth 2025, Bukova 2026 (if data accessible). AC: constants either calibrated and labelled CALIBRATION, or left as assumptions with the failing tests still listed; do not hard-code a configuration ordering; dual-lumen test (R4) re-examined as a position-dependent claim via the amendment log.
3. **Oxygenator transfer / PaO2:** add oxygen-content and SaO2 comparisons next to PaO2; revisit H7 ("65 % flow/CO => SaO2 > 90 %") as a conditional, via the amendment log.
4. **Collapse:** F6 passing is a constraint check, not validation of collapse dynamics; add pressure/resistance/transient checks, or label as simplified.
5. **Pulse:** offline reference only. Prefer the prebuilt Pulse Explorer or Docker (download requires your approval, with file, source and size listed first); compare only what Pulse models (gas exchange, hemodynamics), not rpm, collapse or cannula geometry; note Pulse is not ground truth.
6. **Numerics:** timestep-convergence and event/conservation tests across the full coupled model.
- Gate: independent ECMO physician and perfusionist review before any public release (rule 6). Passing tests is not physiological accuracy.

### Phase 8 — Mobile packaging, final device testing, release readiness
- Capacitor wrapper spike; measure on a real iOS and Android device (fps, memory, thermal); context-loss recovery.
- AC: measured numbers recorded against the budgets; go/no-go for native; no public deployment.

## 2a. Additional mandatory acceptance criteria (from the review)
| Area | Criterion |
|---|---|
| Visual quality | Actual interactive renders meet the approved concept, not just Blender previews |
| Circuit connectivity | Automated port alignment, topology and tubing bend-radius checks |
| Simulation integrity | Changing camera, graphics quality or environment never alters physiology |
| Interaction | Every machine control supports mouse, touch and an accessible alternative |
| Performance | Sustained FPS, memory and thermal tests on real devices |
| Numerical accuracy | Conservation, timestep convergence and deterministic replay tests; do not enlarge the integration step to gain FPS |
| Scientific validation | Calibration datasets kept separate from independent validation datasets |
| Educational accuracy | Illustrative animations clearly distinguished from computed physiology |
| Alarms | Verified priority, acknowledgement, persistence and fault-resolution behaviour; distinguished by text/icon/sound, not colour alone; WCAG 2.2 AA contrast (4.5:1 text, 3:1 UI), colour-blind and greyscale checks; no claim of medical-device alarm-standard compliance |
| Release readiness | Independent ECMO physician and perfusionist review |

## 2b. Risks added by the review
- **Blue fluid in concept C:** blue only as an explicitly labelled schematic convention; deoxygenated blood is dark red in the realistic views.
- **PO2/PCO2 profile plot:** show spatial profiles only if the engine actually computes them; otherwise show verified inlet/outlet values.
- **Read-only panel:** keep an accessible alternative to direct 3D manipulation.
- **Pulse agreement is not proof of clinical accuracy** (Pulse's own full-flow Schmidt scenario is reported to give about 157 mmHg PaO2 vs its 70-120 reference; unverified).
- **Scope:** no VA-ECMO, cases, scoring or unrelated ICU equipment until VV-ECMO is complete.
- **Recirculation structure (Phase 7):** keep the RA mass balance; move to SVC / IVC / RA compartments with explicit bicaval dual-lumen drainage ports, a conserved virtual tracer, adjustable caval split, return-jet orientation, and no arbitrary 2 % floor. The 4 cm capture radius and sqrt(Q) law are unverified phenomenological assumptions. Calibrate on bench/CFD data, freeze, then validate on reserved datasets. Effective flow is not the same as oxygen transfer.
- **Oxygenator calibration data (Phase 7):** Khadka 2023 reports porcine-blood O2 transfer 68.7 / 195.2 / 294.1 / 381.5 mL/min and CO2 removal 61.7 / 164.0 / 243.3 / 315.0 mL/min at 1 / 3 / 5 / 7 L/min (sweep = blood flow, Hb 12.9 g/dL); to be checked against the paper before use.

## 3. Budgets (targets to measure, not assumptions)
| | Laptop | Tablet | Phone |
|---|---|---|---|
| FPS | 60 | 30 | 30 |
| Visible triangles | 350-500k | 150-250k | 75-150k |
| Draw calls | <= 150 | <= 100 | <= 60 |
| Texture memory | <= 128 MB | <= 64 MB | <= 32 MB |
| DPR cap | 1.5 | 1.25 | 1.0 |

## 4. Development-credit strategy
1. Phases 1-2 first: largest visual gain per credit (lighting, AO, shadows) on the existing parts.
2. Hero parts only get full internals (pump head, oxygenator, console); the rest stays clean and simple.
3. Reuse the pipeline, skills and visual-QA workflow already in `.claude/skills/`.
4. Validation (Phase 7) in short independent sessions; the full suite takes ~10 minutes.

## 5. Risks
| Risk | Mitigation |
|---|---|
| Unsourced dimensions weaken "engineering-accurate" | Label as assumptions; request datasheets/papers |
| Paper data not machine-readable | Ask for PDFs; digitise figures and document the method |
| Mobile performance (transmission, fibres) | Tiers; instancing; simplified transparency on phones |
| Look-alike risk to commercial machines | Rule-based review; keep proportions, colours and layout original |
| Scope creep | Each phase has acceptance criteria; nothing outside the plan |

## 6. Decisions needed from you before Phase 1
1. ~~Default preset and accent~~ — resolved on ChatGPT's advice (A, muted teal); you can still override.
2. Approve the revised phase order and acceptance criteria above.
3. Approve the Pulse prebuilt/Docker download when we reach it (file, source and size will be listed first).
