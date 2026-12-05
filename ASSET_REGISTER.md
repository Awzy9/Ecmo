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
| Heater–cooler, hoses | Blender enclosure and Three.js hose curves | moulded housing, rotary control, coupled water lines, setpoint display | display and hose colour ← configured water setpoint |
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

## AO decision: texture bake for hero parts (Phase 2)
- Decision (ChatGPT consult, independently sanity-checked): hero parts use a UV-unwrapped, **part-local** baked AO texture (aoMap); vertex AO is kept only for cheap secondary assets; real-time SSAO/GTAO deferred until desktop profiling shows headroom. Rationale/risk: baking shadows from neighbouring detachable parts would leave false shadows in exploded/cutaway views, so each part is baked alone.
- Implemented for `console_body`: `bake_texture_ao` (Smart UV, Cycles AO, 1024 px, 48 samples, linear greyscale) -> `public/models/ao/console_body_ao.png` (≈0.5 MB PNG); `Glb.tsx` `AO_TEX` applies it as `aoMap` on a cloned material. Memory note: 1k RGBA + mips ≈ 5.3 MiB each, ≈37 MiB for seven; KTX2 compression required before mobile testing.
- Acceptance (ChatGPT): clear contact definition; correct in Lab/Studio; no residual shadows in exploded views; no geometry added for AO; no draw-call increase; ≤5 % frame-time regression; identical simulation results.
- Also noted: 567 calls / 1.1 M tris already exceed target budgets -> mesh consolidation/instancing is the priority after AO.
- AO textures now baked for `console_body` (1024), `oxy_cap_top`/`oxy_cap_bottom` (512, 0.1–0.2 MB). `oxy_shell` skipped (transparent). `pump_cover` excluded: the bake is dark because most UV area is the interior volute (genuinely enclosed, AO ≈ 0.2) and the mesh is closed (A7b), so it is not a defect; the part uses the transparent `clear` material, where baked AO would darken the glass interior unrealistically, so AO is not applied to it; trolley/blender_unit/heater come from the legacy `build_assets.py` path and are not baked yet. Inverted-normal fix (`normals_make_consistent`) was needed for the mirrored bottom cap (was all black). Exploded view of the oxygenator checked: caps render without stale shadows.

## Legacy procedural parts (tools/blender/build_assets.py) — register rows added for Phase 3 contract test A6
| GLB | Origin | Dimensions / status |
|---|---|---|
| `cannula_drain.glb`, `cannula_return.glb` | Blender primitives (build_assets.py); generic tapered tube with side-hole pattern | Lengths/diameters are **assumptions** (generic adult cannula scale), not a manufacturer shape. Open ends (boundary edges) are intentional: lumen openings. |
| `flowmeter_frame.glb` | Blender primitives; generic gas-flowmeter housing | Assumed dimensions; raised scale strip and ferrules around the existing float assembly. |
| `oxy_core.glb` | Blender primitives; hollow-fibre bundle stand-in (instanced/textured fibre look) | Illustrative internals, **not** an engineering model of fibre geometry; assumed radii. |
| `pump_base.glb` | Blender primitives; centrifugal pump drive base | Assumed dimensions; open underside. |
| `screen_frame.glb` | Blender primitives; touchscreen bezel | Assumed dimensions; contains 4 non-manifold edges (position-weld artefact of touching shells; Blender-side mesh is closed) — flagged by test A7. |

## Oxygenator hollow-fibre internals (Phase 3) — decision: hybrid (ChatGPT consult)
- Normal view: textured `oxy_core` stand-in only. Inspection views (cutaway or exploded): 1 500 instanced fibres (`InstancedMesh`, 6-sided, 0.96 mm Ø, 178 mm long, 9 deterministic concentric rings; 1 draw call, ≈36 k triangles per pass). Desktop target ≤ 50 k tris / ≤ 3 calls met; mobile target (≤ 15 k tris): the efficient tier draws 500 fibres (≈12 k tris, `FIBRES_BY_TIER` in `quality.ts`; balanced 900), verified by scene traversal; frame-rate on real devices is untested.
- Scientific rules from the consult (checked against general hollow-fibre oxygenator design: sweep gas inside the fibre lumens, blood around the outside): fibre material stays a neutral colour; fibres are NOT coloured red/blue to imply oxygenation; blood colour/flow arrows must come from engine state; spatial gas concentrations are shown only if the engine computes them. Fibre count, diameter and spacing are illustrative and independent of the engine's membrane area and transfer coefficients (labelled illustrative; not CFD).

## Workstation redesign

| Asset | Source | Detail |
|---|---|---|
| `trolley.glb` | Original Blender geometry in `tools/blender/build_assets.py` | Continuous off-white spine and base, graphite service cover and exposed circuit bay, brushed-steel rail, teal pump and oxygenator mounts, fasteners, thermal cradle, access support, caster forks and brake tabs. The exported chassis bounds are 1715 × 1395 × 607 mm (width × height × depth, design assumptions). Shell, mounting dimensions and finishes describe the fictional trainer. |
| Pump, oxygenator and fittings | Existing Forma → Blender sources and GLBs | The drive and oxygenator mount to the new bay. Pump axis, ports, oxygenator internals, tube centre-lines, bend radii, and sensor positions retain their existing contracts. A 39 mm radius textured sleeve approximates the packed fibre surface in the assembled view. Cutaway and exploded views show the existing illustrative fibre instances. |
| Scene lighting and render tiers | `src/scene/Scene.tsx`, `quality.ts`, `concepts.ts` | Existing CC0 HDR environment, softened clinical floor, optional reflections, directional shadows and a low-cost contact texture on phones. Pixel count is budgeted by tier. Tube tessellation and transparent-material passes also vary by tier. |

ELSO’s console equipment register and the apparatus photographs in Condello et al., *Journal of Cardiothoracic Surgery* (2023), article 95, informed the general relationship between console, exposed disposable path, sensors and wheeled supports. The equipment arrangement, enclosure and display are original. Rebuild the chassis with `blender -b -P tools/blender/build_assets.py -- trolley`.

### Touchscreen clearance follow-up

The console touchscreen mount sits 26 mm farther forward on the existing housing. The GLB enclosure and bezel geometries and the screen aspect ratio are preserved. Ray checks use the exported enclosure and bezel to confirm that the header and each control centre are visible from the console preset and a second close-up angle.

### Pump and oxygenator inspection views

The pump cutaway sections the clear cover and retains the complete impeller. The oxygenator cutaway sections the shell, caps, potting and central core to reveal the illustrative fibre pack. In exploded view, parts use the existing travel offsets and are shown whole. These are visual separations of the exported equipment assets. No circuit geometry, physical dimensions or model coefficients depend on inspection state.

### Circuit organizer and console control panel

- `circuit_organizer.glb` adds a bay-mounted rail, forward standoffs and three open polymer saddles with padded liners. The saddle centres and axes come from the existing drain, pump-to-oxygenator and return curves. The organizer carries no control inputs and changes no circuit dimensions. Regenerate with `node --experimental-strip-types tools/build-circuit-organizer.mjs`.
- `console_fascia.glb` mounts a graphite panel with a teal seam, brushed collars and permanent pump speed and alarm acknowledge markings over the existing shell. The control centres and screen placement are preserved. Regenerate with `blender -b --python-exit-code 1 -P tools/blender/build_assets.py -- console_fascia`.

### Gas blender and sweep flowmeter

- `blender_unit.glb` adds a graphite control panel, FdO₂ and sweep legends, metal knob surrounds and hex fittings around the existing connector centres. The panel and fittings are original Blender geometry with assumed dimensions.
- `flowmeter_frame.glb` adds end ferrules, side guards and a raised scale strip. The unnumbered graduations span the existing illustrative linear float travel. The tapered transparent tube and live float are assembled in `Machine.tsx`.
- Regenerate both GLBs with `blender -b --python-exit-code 1 -P tools/blender/build_assets.py -- blender_unit flowmeter_frame`.

### Heater–cooler and water loop

- `heater.glb` is an original docked enclosure with a graphite control fascia, rotary collar, raised teal top trim, service door and rear slats. The heater and knob retain their mounting positions. Dimensions are assumptions for the fictional workstation.
- The paired couplings mate to the 17 mm OD illustrative water hoses in `src/scene/thermalCircuit.ts`. Both hoses seat along the heater and Forma oxygenator fitting axes. The hose bends clear the blood path and the hoses are hidden while the oxygenator is exploded.
- The face displays the configured water setpoint from the simulator. The hose colours encode that setpoint on a muted blue-to-amber scale.
- Regenerate the heater GLB with `blender -b --python-exit-code 1 -P tools/blender/build_assets.py -- heater`.

### Sensor hardware and inspection

- The pressure take-offs add Three.js sleeves, retention bands and a metal branch fitting around the original Forma/Blender transducers. The transducers keep their existing circuit sampling positions. P1, P2 and P3 markings are static equipment identifiers, and optional labels read the corresponding sensed outputs.
- The Forma flow probe and bubble detector retain their tubing bores. Their mounting frames align the bore with the existing return curve and face the controls and markings toward the operator. The bubble detector has one prominent status lens driven by the existing bubble flag.
- Fitting dimensions are illustrative. The sensor geometry does not calculate circuit pressure or flow.
