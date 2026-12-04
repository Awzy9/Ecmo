# ASSET_REGISTER.md

All 3D assets are generated procedurally in code at run time (`src/scene/*.tsx`); there are no third-party meshes, textures or HDRIs. Licence: same as the project. Textures (brushed metal, fibre bundle, display) are canvas-generated. Environment lighting uses procedural `Lightformer`s (no download). Blender/GLB export is deferred (ROADMAP).

| Asset | Source | Modelled detail | State binding |
|---|---|---|---|
| Trolley, mast, casters | procedural (RoundedBox, cylinders) | base, deck, 4 casters with forks, mast, holders | none |
| Console | procedural | bevelled body, base plinth, alarm tower (3 lamps) | lamps ← alarms (flash while unacknowledged) |
| Display | canvas texture, generic layout | flow, speed, sweep/FdO₂, P1/P2/ΔP, sat pre/post, temp, alarm strip | live engine values, "—" if null; redrawn 5 Hz |
| Rotary knobs (speed, sweep, FdO₂, water temp) | lathe/cylinder + 28 ridges + indicator | drag to change (Shift = fine) | angle ← control value |
| Centrifugal pump head | procedural | clear housing, axial inlet, tangential outlet, 6-vane impeller, magnet rotor, base | impeller/rotor angle ← rpmActual × 1/40 (visual slow-motion; linear in RPM) |
| Membrane oxygenator | procedural | clear housing, fibre bundle (textured), heat-exchanger core, potting, caps, gas/water ports | exploded + cutaway views; none other |
| Gas blender, flowmeter | procedural | housing, 2 knobs, glass tube, float | float height ← sweep (0 if interrupted) |
| Heater–cooler, hoses | procedural | box, display, knob, two hoses | hose colour ← water set-point |
| Tubing (drain, pump→oxygenator, return) | TubeGeometry on Catmull-Rom curves | clear PVC outer + blood inner + 38 particles | colour ← pre/post-oxygenator SO₂; particle speed ← flowLpm (0.07 curve/s per L/min, reverses with flow) |
| Pressure sensors P1–P3, flow probe, bubble detector | procedural | housings, ports, labels | live sensed values; LED ← bubble alarm |
| Clamps (2) | procedural | jaw + handle | state ← control; click toggles |
| Venous access model, cannulae | procedural | translucent vessel, drain/return cannula | vessel width ← venousPatency |

Visual scaling factors (documented, uniform, state-proportional): impeller 1/40 of true angular rate; particle speed linear in flow. No asset moves unless engine state changes it.

## Iteration 2 — Forma + Blender pipeline (2026-12-04)
| Part | Source | Notes |
|---|---|---|
| pump_cover, impeller | Forma (`tools/forma/ecmo_parts.forma`) → Blender refine | Volute R55 mm, inlet bore 20 mm, outlet bore 18 mm, 6 backward-swept vanes (assumed generic geometry, **not** any manufacturer's dimensions). Blender adds bevels, screw heads, barb ribs. |
| oxy_shell, oxy_cap_top/bottom | Forma → Blender | R47 mm × 200 mm shell, 4 bands, 2 water ports; caps with tangential blood port + axial gas port; bottom cap = Z-mirror. Dimensions are assumptions. |
| console_body | Forma → Blender | 500×300×560 mm chassis, screen well, vents, handles; Blender adds feet/screws. |
| Lab environment | `src/scene/Scene.tsx` | Procedural room, reflective floor (drei MeshReflectorMaterial); no downloaded assets. |
Everything else still comes from `tools/blender/build_assets.py`. Rebuild: `node tools/build-assets.mjs`. Previews: `docs/screenshots/parts/`.

### Iteration 3 — connectors, clamps, tubing
| Part | Source | Notes |
|---|---|---|
| connector (+ties) | Forma → Blender | 58 mm in-line 3-barb connector, 8.8 mm bore, 2 cable-tie bands; 5 placed on the circuit curves (`Fitting` in Machine.tsx). Dimensions are assumptions (generic 3/8"-class). Mechanical only — shows no readings. |
| clamp_body / clamp_handle | Forma → Blender | Ratchet-style tube clamp; lever hinge on the tube axis (bound to `clampDrain`/`clampReturn` control state). |
| Tubing | Machine.tsx `Line` | 220 length × 32 radial segments, thinner clear wall so the SO₂-coloured blood reads deeper red. |

### Iteration 4 — sensors and circuit routing
| Part | Source | Notes |
|---|---|---|
| transducer (P1/P2/P3) | Forma → Blender | Grooved housing, clear diaphragm dome, luer-lock stub reaching the tubing, strain-relieved cable. Readings shown only via labels bound to `sim.latest.sensed`. |
| flow_probe | Forma → Blender | Clamp-on clam-shell (tube along X), steel hinge + latch, status lens, cable. |
| bubble_detector | Forma → Blender | Clip-on body with back slit, accent cover, two lens windows; the live status LED (`BubbleLed`, bound to the `bubble` alarm) now sits on the model's front face. |
| Circuit paths | Machine.tsx | Re-routed (centripetal spline) with straight lead-ins at each port; minimum bend radius ≈ 44 / 35 / 46 mm (drain / pump→oxy / return) vs 19 mm tube OD (≈ 1.8–2.4× OD — tighter than the ≥3× OD usually advised for kink resistance; visual only, resistance is modelled separately). |
| Camera | Scene.tsx | New "Sensors" preset. |

## Iteration 5 — tubing scale, bend radii, touch input (2026-12-04)
| Item | Source | Notes |
|---|---|---|
| Tubing size | `src/scene/circuitPaths.ts` | Outer diameter set to 12.7 mm (3/8" tubing, ASSUMPTION), inner 9.5 mm; previously 19 mm. Connectors, clamps, flow probe and bubble detector scaled by `PART_SCALE` = 12.7/19 = 0.668 (authored for the old size). |
| Circuit paths | `circuitPaths.ts` (`makeCircuitCurves`) | Curves moved out of `Machine.tsx`. Pump→oxygenator line rebuilt from straights and R = 60 mm arcs. Minimum bend radius measured by `scripts/bend-check.ts`: drain 42.9 mm, pump→oxy 45.4 mm, return 45.8 mm, all ≥ 3 × OD = 38.1 mm. Replaces the earlier 1.8–2.4 × OD note. |
| Console touchscreen | `touchscreen.ts` `TOUCH_TARGETS` | Pump-speed ±100 rpm, sweep ±0.5 L/min, alarm strip = acknowledge. UV ray-pick on the screen mesh; each tap only changes a control input, displayed values still come from engine state. Verified: tap on "+" moved 3200 → 3300 rpm. |
| Vessel label | `Machine.tsx` Vessel | Live recirculation % and vein patency from `sim.latest` (labels toggle). |

## HDRI (Phase 2)
- `public/hdri/studio_small_08_1k.hdr` — Poly Haven "Studio Small 08", CC0, 1k, 1 508 872 bytes, md5 de3ba64222895aca876b1d1c2e0cf81a. Source: https://polyhaven.com/a/studio_small_08. Used for image-based lighting only; fallback `?env=procedural`.

## Baked AO spike (Phase 2)
- `tools/blender/refine_forma.py: bake_vertex_ao` — per-vertex AO by 64 cosine-weighted rays (0.12 m reach, strength 0.8, fixed seed) stored as colour attribute `AO`, exported as `COLOR_0` (`export_vertex_color='ACTIVE'`). Enabled for `console_body` only (`AO_PARTS`). Console: 4272 vertices, AO min 0.20 / mean 0.71.
- `Glb.tsx` clones the material with `vertexColors` only for meshes that carry the attribute, so shared materials are unaffected. Lab/Studio re-tint verified on the AO console.
- Limitation: vertex AO is only as smooth as the mesh density; flat panels with few vertices get little contact darkening. A texture bake would fix that but needs UV unwrap + texture budget (decision for the next step).
