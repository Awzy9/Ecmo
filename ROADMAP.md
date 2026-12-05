# ROADMAP.md

## Done (Milestone 1 — VV transparent model)
Engine, validation harness and report, VV console scene, controls (RPM, sweep, FdO₂, temperature, clamps, alarm ack), live pressures/gases/graphs, inspect panels, exploded/cutaway views, physiology lab, fault lab, time controls, reference twin compare.

## Next (VV)
1. **Independent clinical review** (ECMO physician + perfusionist) of model, thresholds, wording. Gate for any release.
2. Resolve declared discrepancies: drainage resistance +40.4 % (F4a) and smooth-vs-sharp waterfall (F6) — requires a better vein-collapse model, not tuning; Schmidt PaO₂ sensitivity to recirculation (H5/H7) — add a physically based recirculation model (cannula geometry/position) instead of a parameter.
3. I3 eigenvalue-τ test (build Jacobian tool); second-order operator splitting (J1).
4. Pulse comparison: native Pulse 4.4.0 builds here, but running scenarios needs patient/state data produced by the Java data pipeline (`Pulse.jar` not built) → feasibility **blocked, not failed**. Options: build the Java data tools, or run Pulse in an environment with the released data bundle; then compare ECMO scenarios quantitatively. Pulse-WASM not attempted (no emscripten here). Update 2026-12-05: Kitware Pulse is not pip-installable. The PyPI name `pulse-engine` is an unrelated product framework (Python <3.13) and was NOT installed; Kitware documents building from source with the Python API enabled. Reference generation was then done by building the Java data tools (Temurin 17 + MSVC Build Tools; build tree in C:\Users\fawwa\pulse-build, outside the repo): Pulse 4.4.0 ran VV and the three Schmidt scenarios; checkpoint values are in docs/validation/pulse_reference.json (tools/pulse/extract_reference.py).
5. Visual: Blender-authored GLB assets (higher-fidelity pump/oxygenator/cannulae), baked AO, exported component library; touchscreen interactivity; accessibility audit; mobile layout.
6. Engine modularity: implement `PulseNativeEngine` adapter behind `PhysiologyEngine` once (4) works; worker-thread engine.

## Later (blocked until VV passes review and its validation requirements)
VA-ECMO (arterial return, afterload, differential hypoxaemia): not started.
