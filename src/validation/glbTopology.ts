// Minimal GLB reader for asset-contract tests: counts boundary and non-manifold edges after welding vertices by position.
import { readFileSync } from 'node:fs';

export interface Topology { triangles: number; boundaryEdges: number; nonManifoldEdges: number }

export function glbTopology(path: string): Topology {
  const buf = readFileSync(path);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const bin = buf.subarray(binStart);
  const view = (acc: any) => {
    const bv = json.bufferViews[acc.bufferView]; const off = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    return { off, count: acc.count, stride: bv.byteStride };
  };
  let triangles = 0, boundary = 0, nonManifold = 0;
  for (const mesh of json.meshes ?? []) for (const prim of mesh.primitives) {
    if ((prim.mode ?? 4) !== 4) continue;
    const pa = json.accessors[prim.attributes.POSITION], pv = view(pa); const ps = pv.stride ?? 12;
    const key = (i: number) => { const o = pv.off + i * ps; return [0, 1, 2].map((k) => Math.round(bin.readFloatLE(o + 4 * k) * 1e5)).join(','); };
    const ids = new Map<string, number>(); const weld = new Array<number>(pa.count);
    for (let i = 0; i < pa.count; i++) { const k = key(i); if (!ids.has(k)) ids.set(k, ids.size); weld[i] = ids.get(k)!; }
    const ia = prim.indices !== undefined ? json.accessors[prim.indices] : null;
    const n = ia ? ia.count : pa.count; const iv = ia ? view(ia) : null;
    const idx = (j: number) => { if (!ia || !iv) return j; const sz = ia.componentType === 5125 ? 4 : ia.componentType === 5123 ? 2 : 1; const o = iv.off + j * sz; return sz === 4 ? bin.readUInt32LE(o) : sz === 2 ? bin.readUInt16LE(o) : bin.readUInt8(o); };
    const edges = new Map<string, number>();
    for (let t = 0; t + 2 < n; t += 3) {
      const a = weld[idx(t)], b = weld[idx(t + 1)], c = weld[idx(t + 2)]; if (a === b || b === c || a === c) continue; triangles++;
      for (const [u, v] of [[a, b], [b, c], [c, a]]) { const e = u < v ? `${u}-${v}` : `${v}-${u}`; edges.set(e, (edges.get(e) ?? 0) + 1); }
    }
    for (const c of edges.values()) { if (c === 1) boundary++; else if (c > 2) nonManifold++; }
  }
  return { triangles, boundaryEdges: boundary, nonManifoldEdges: nonManifold };
}
