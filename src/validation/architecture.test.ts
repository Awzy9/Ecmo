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
