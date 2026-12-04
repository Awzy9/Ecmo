---
name: ecmo-blender-refinement
description: Use when refining Forma geometry into web-ready GLB assets for the ECMO simulator with Blender — materials, bevels, normals, surface detail, mesh budget, previews, export. Covers headless Blender and the `blender` MCP.
---

# Blender refinement → GLB

Blender owns **look and optimisation**: bevels that catch highlights, smooth normals, named PBR materials, small secondary details, mesh budget, GLB export.

## Pipeline (automated)
```
node tools/build-assets.mjs            # legacy bpy parts -> Forma refinement -> previews
node tools/build-assets.mjs --parts pump_cover,impeller
```
1. `tools/blender/build_assets.py` — original procedural bpy part library (everything not yet moved to Forma).
2. `tools/blender/refine_forma.py` — imports `tools/forma/out_*.glb`, welds, bevels (`weld_bevel_smooth`), assigns materials, adds details, writes `public/models/<name>.glb` (same names the app loads).
3. `tools/blender/render_previews.py` — studio renders to `docs/screenshots/parts/` (Cycles/EEVEE, headless).
Blender path: env `BLENDER`, else `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`.

## Blender MCP
`mcp__blender__*` needs Blender open with the MCP addon started (`uvx mcp-for-blender install-addon`, then Preferences → Add-ons → re-enable, then "Start MCP Server"). If `get_addon_status` cannot connect, use the headless scripts above — never block on the GUI. When connected, use `look` for visual QA and `execute_blender_code` for experiments, then port the working code into `refine_forma.py`.

## Material contract
Material **names** are the API: `src/scene/materials.tsx` `MAT_KEY` maps `clear, clear_dense, body, body_dark, impeller, steel, steel_dark, rubber, accent, white, potting, magnet, cannula, hole, led, knob_black` to the app's runtime PBR materials. The app overrides the glTF material, so author sensible values but keep names exact. New material name ⇒ add it to `MAT_KEY` and `useMaterials`.

## Budgets & export rules
- ≤ ~10k triangles per part, ≤ ~40k for the whole machine; no 4k textures (procedural/canvas textures in-app).
- Export `export_yup=True`, `export_apply=True`, materials EXPORT, no cameras/lights. Origins/axes must keep the interface contract in `ecmo-forma-modeling`.
- Animated parts (impeller, knobs, clamp handles, cap/housing in exploded view) must be separate GLBs with the pivot on their rotation axis.
- Blender 5.x: `Transmission Weight`/`Coat Weight` socket names; look shader nodes up by `n.type`, never by name; read enum identifiers instead of hard-coding them.
