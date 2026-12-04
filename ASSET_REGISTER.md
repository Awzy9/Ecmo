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
