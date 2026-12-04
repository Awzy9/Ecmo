// Group A — architecture and asset contracts (MASTER_PLAN Phase 1). These are software-integrity checks, not physiological validation.
import { describe, it, afterAll } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bool, absTol, flush } from './harness.ts';
import { mk } from './helpers.ts';
import { MAT_KEY } from '../scene/materials.tsx';
import { makeCircuitCurves, minBendRadius, MIN_BEND_R } from '../scene/circuitPaths.ts';

afterAll(() => flush('architecture'));
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.ts') ? [join(d, e.name)] : []));

describe('A  architecture', () => {
  it('A1 the physiology engine imports nothing from the renderer, UI or DOM layers', () => {
    const bad: string[] = [];
    for (const f of walk('src/engine')) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
        const spec = m[1];
        if (/^(react|three|@react-three|@use-gesture|zustand)/.test(spec) || /(\.\.\/(scene|ui|sim|info)\b)/.test(spec) || /\.(tsx|css)$/.test(spec)) bad.push(`${f}: ${spec}`);
      }
      if (/\b(window|document|localStorage|requestAnimationFrame)\b/.test(src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''))) bad.push(`${f}: DOM global`);
    }
    bool({ id: 'A1', title: `Engine has no renderer/UI/DOM dependency (${walk('src/engine').length} files scanned)`, cls: 'IDENT', unit: '', source: 'CLAUDE.md rule 2; MASTER_PLAN Phase 1' }, bad.length === 0, bad.join('; '));
  });

  it('A2 simulation result is independent of the render frame rate (fixed substeps)', () => {
    const run = (chunk: number) => { const e = mk({ hemodynamicMode: 'coupled', cardiacOutputLpm: 5 }, { rpm: 3000, sweepLpm: 3 }); e.settle(); for (let t = 0; t < 30 - 1e-9; t += chunk) e.step(chunk); const o = e.getOutputs(); return [o.arterial.po2 ?? 0, o.arterial.pco2 ?? 0, o.flowLpm]; };
    const a = run(1 / 120), b = run(1 / 30), c = run(0.25);
    const worst = Math.max(...[0, 1, 2].map((i) => Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i] - c[i])) / Math.max(Math.abs(a[i]), 1e-9)));
    absTol({ id: 'A2', title: `Max relative difference of PaO2, PaCO2, flow after 30 s for 8, 30 and 120 Hz stepping (worst ${(100 * worst).toExponential(2)} %)`, cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 1 (fixed timestep, deterministic replay)' }, worst, 0, 1e-3);
  });

  it('A3 identical inputs give identical outputs (determinism)', () => {
    const run = () => { const e = mk({ hemodynamicMode: 'coupled' }, { rpm: 3200, sweepLpm: 2 }); e.settle(); e.step(10); return JSON.stringify(e.getOutputs()); };
    bool({ id: 'A3', title: 'Two identical runs give bit-identical outputs', cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 1' }, run() === run());
  });

  it('A4 every material name in every GLB maps to a runtime material (asset contract)', () => {
    const missing: string[] = []; let files = 0;
    for (const f of readdirSync('public/models').filter((n) => n.endsWith('.glb'))) {
      files++;
      const buf = readFileSync(join('public/models', f));
      const len = buf.readUInt32LE(12); const json = JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
      for (const mt of json.materials ?? []) if (!(String(mt.name).replace(/\.\d+$/, '') in MAT_KEY)) missing.push(`${f}:${mt.name}`);
    }
    bool({ id: 'A4', title: `All material names in ${files} GLB files map to MAT_KEY`, cls: 'IDENT', unit: '', source: 'CLAUDE.md asset workflow (material-name contract)' }, missing.length === 0, missing.join(', '));
  });

  it('A5 every blood-circuit tube bend radius is at least 3 x outer diameter', () => {
    const c = makeCircuitCurves(); const r = Object.entries(c).map(([k, v]) => [k, minBendRadius(v).radius] as const);
    const worst = Math.min(...r.map(([, v]) => v));
    bool({ id: 'A5', title: `Minimum bend radius ${(1000 * worst).toFixed(1)} mm vs 3 x OD = ${(1000 * MIN_BEND_R).toFixed(1)} mm (${r.map(([k, v]) => `${k} ${(1000 * v).toFixed(0)}`).join(', ')})`, cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 1 asset contract; ASSET_REGISTER iteration 5' }, worst >= MIN_BEND_R);
  });
});

import { glbTopology } from './glbTopology.ts';
describe('A  asset contract (Phase 3)', () => {
  const models = readdirSync('public/models').filter((n) => n.endsWith('.glb'));
  it('A6 every GLB part has a row in ASSET_REGISTER.md', () => {
    const reg = readFileSync('ASSET_REGISTER.md', 'utf8');
    const missing = models.filter((f) => !reg.includes(f.replace(/\.glb$/, '')));
    bool({ id: 'A6', title: `All ${models.length} GLB parts are named in ASSET_REGISTER.md`, cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 3 acceptance (source-or-assumption row per part)' }, missing.length === 0, missing.join(', '));
  });
  it('A7b Blender-refined (Forma-derived) parts are closed 2-manifold meshes as exported', () => {
    const rep = JSON.parse(readFileSync('tools/blender/topology_report.json', 'utf8')) as Record<string, { nonManifoldEdges: number; boundaryEdges: number }>;
    const bad = Object.entries(rep).filter(([, t]) => t.nonManifoldEdges > 0 || t.boundaryEdges > 0).map(([f, t]) => `${f}:nm${t.nonManifoldEdges}/b${t.boundaryEdges}`);
    bool({ id: 'A7b', title: `${Object.keys(rep).length} Blender-refined parts have no non-manifold or boundary edges (index-based, before glTF vertex splitting)`, cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 3 acceptance; tools/blender/topology_report.json written by refine_forma.py' }, bad.length === 0 && Object.keys(rep).length >= 12, bad.join(', '));
  });
  it('A7 GLB parts have no non-manifold edges (watertightness reported separately)', () => {
    const topo = models.map((f) => [f, glbTopology(join('public/models', f))] as const);
    const nm = topo.filter(([, t]) => t.nonManifoldEdges > 0).map(([f, t]) => `${f}:${t.nonManifoldEdges}`);
    const open = topo.filter(([, t]) => t.boundaryEdges > 0).map(([f, t]) => `${f}:${t.boundaryEdges}`);
    bool({ id: 'A7', title: `Non-manifold edges after welding: ${nm.length ? nm.join(', ') : 'none'}; parts with open boundaries (${open.length}/${models.length}): ${open.join(', ')}`, cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 3 acceptance (manifold, watertight GLBs)', known: true, note: 'Documented FAIL, not fixed: pump_cover (26) and screen_frame (4) have non-manifold edges after position welding; position welding merges coincident vertices of separate, individually closed shells (A7b shows the Blender-side meshes are closed 2-manifold), so this is a stricter test than per-shell manifoldness and is kept as the conservative report. 9 legacy procedural parts have open shells (some intentional, e.g. cannula lumens).' }, nm.length === 0 && open.length === 0);
  });
});

describe('A  part interface contract (Phase 3)', () => {
  // Authored bounding-box sizes in glTF axes (x, y, z) in metres, locked so that regenerating assets cannot silently change the placement/animation
  // contract used by Machine.tsx (origins, axes, radii). These are ASSUMED dimensions (see ASSET_REGISTER.md), not measurements of any device.
  const CONTRACT: Record<string, [number, number, number]> = {
    blender_unit: [0.344, 0.204, 0.194], bubble_detector: [0.036, 0.1029, 0.0893], cannula_drain: [0.0264, 0.23, 0.0264], cannula_return: [0.0217, 0.23, 0.0217],
    clamp_body: [0.058, 0.033, 0.034], clamp_handle: [0.066, 0.02, 0.018], connector: [0.0224, 0.058, 0.0224], console_body: [0.6149, 0.578, 0.369],
    flowmeter_frame: [0.046, 0.188, 0.037], flow_probe: [0.1048, 0.0855, 0.0638], heater: [0.3, 0.263, 0.327], impeller: [0.091, 0.027, 0.091], knob: [0.0938, 0.0469, 0.0938],
    oxy_cap_bottom: [0.11, 0.0445, 0.137], oxy_cap_top: [0.11, 0.0445, 0.137], oxy_core: [0.035, 0.2, 0.035], oxy_shell: [0.1257, 0.2, 0.0984], potting: [0.081, 0.014, 0.081],
    pump_base: [0.1486, 0.05, 0.1486], pump_cover: [0.118, 0.063, 0.1461], screen_frame: [0.43, 0.3, 0.039], transducer: [0.0312, 0.101, 0.0869], trolley: [1.569, 1.602, 0.66], tower_cabinet: [0.5, 0.7125, 0.311],
  };
  it('A8 every GLB bounding box matches its locked contract size (±3 %)', () => {
    const bad: string[] = [];
    const files = readdirSync('public/models').filter((n) => n.endsWith('.glb'));
    for (const f of files) {
      const name = f.replace(/\.glb$/, ''); const want = CONTRACT[name]; if (!want) { bad.push(`${name}: no contract entry`); continue; }
      const buf = readFileSync(join('public/models', f)); const j = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
      const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      for (const m of j.meshes) for (const p of m.primitives) { const a = j.accessors[p.attributes.POSITION]; for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], a.min[k]); mx[k] = Math.max(mx[k], a.max[k]); } }
      mn.forEach((v, k) => { const size = mx[k] - v; if (Math.abs(size - want[k]) > 0.03 * Math.max(want[k], 0.01)) bad.push(`${name}[${'xyz'[k]}] ${size.toFixed(4)} vs ${want[k]}`); });
    }
    bool({ id: 'A8', title: `Bounding boxes of ${files.length} GLB parts match the locked contract sizes`, cls: 'IDENT', unit: '', source: 'MASTER_PLAN Phase 3 acceptance (part interface contract); regression lock of assumed dimensions' }, bad.length === 0, bad.join('; '));
  });
});

import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
describe('A  production build contains no test-only interfaces', () => {
  it('A9 a production build contains none of the window test hooks (__ecmo, __sim, __renderStats, __ecmoGL, __ecmoScene)', () => {
    const out = 'dist-a9';
    rmSync(out, { recursive: true, force: true });
    execSync(`npx vite build --mode production --outDir ${out} --emptyOutDir`, { stdio: 'pipe', env: { ...process.env, NODE_ENV: 'production' } });
    const hits: string[] = []; let files = 0;
    const scan = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) scan(p); else if (/\.(js|html|css|map)$/.test(e.name)) { files++; const t = readFileSync(p, 'utf8'); for (const k of ['__ecmo', '__sim', '__renderStats', 'ghostStats', 'screenOfPart', 'TestBridge']) if (t.includes(k)) hits.push(`${e.name}:${k}`); } } };
    scan(out); rmSync(out, { recursive: true, force: true });
    bool({ id: 'A9', title: `Production bundle (${files} text files) contains no test-only window hooks`, cls: 'IDENT', unit: '', source: 'Review request 6: test interfaces must be excluded from production' }, hits.length === 0 && files > 0, hits.join(', '));
  });
});
