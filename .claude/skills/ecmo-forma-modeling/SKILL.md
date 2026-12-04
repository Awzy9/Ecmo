---
name: ecmo-forma-modeling
description: Use when creating or changing precision mechanical geometry for the ECMO simulator (pump housing, impeller, oxygenator, console chassis, connectors, clamps) with the `forma` MCP (mcp__forma__eval / export / inspect / tx).
---

# ECMO precision geometry with Forma-Pipe

Forma owns **dimensions**: every part that has a real mechanical meaning (radii, bores, port positions, wall thickness) is authored in `tools/forma/ecmo_parts.forma` and exported to `tools/forma/out_<part>.glb`. Blender then refines it (see `ecmo-blender-refinement`).

## Workflow
1. Read `tools/forma/ecmo_parts.forma` (the source of truth) and `src/scene/Machine.tsx` (placement/animation interfaces) before changing a part.
2. `mcp__forma__tx checkpoint` → author with `mcp__forma__eval` (`units("mm")`, Z-up, rotational parts about +Z, machine front = −Y) → `mcp__forma__inspect lint`.
3. Preview with `mcp__forma__export view=quad png`; require `WT=ok NM=0` (watertight, manifold).
4. Export each part: `mcp__forma__export part=<name> path=tools/forma/out_<name>.glb` (GLB is metres, Z-up).
5. Copy any code you ran back into `ecmo_parts.forma` so the source stays authoritative. Commit both the `.forma` and the `out_*.glb`.

## Interface contract (do not break — the app animates these)
- `pump_cover`, `impeller`, pump base: axis +Z, origin on the pump axis, housing R55 mm. The app rotates the group; impeller spins about its own axis.
- `oxy_shell` centred at origin (L200, R47); caps mate at z = ±100 mm (cap_top authored at +Z from its end face; bottom is mirrored by Blender).
- `console_body` centred; front face at y = −150 mm; screen well/knob recess locations match `Console` in Machine.tsx.
- Any dimension change that moves a port needs the matching edit to the circuit curves (`drain`, `toOx`, `ret`) in Machine.tsx.

## Forma gotchas (learned)
- `mat()` only works inside a pipe (`part | mat(...)`), never standalone.
- No list indexing, no list concatenation; build vertex lists with one comprehension (use `abs()` tricks for there-and-back loops).
- `revolve()` profiles **must start on the axis (r = 0)**; an off-axis profile gives an inverted (negative-volume) solid. Make rings with `cyl(R) | cut(cyl(r))`.
- Boolean contact that is exactly tangent gives non-manifold results: overlap solids by ≥1 mm.
- `inspect lint` after every large boolean chain.

## Rules
- Generic geometry only: no manufacturer shapes, names, logos or proprietary dimensions. Dimensions are assumptions; record them in `ASSET_REGISTER.md`.
- Nothing decorative that implies a measurement: all displayed numbers come from engine state.
