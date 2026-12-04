// Development/test-only bridge (rendered only when import.meta.env.DEV; removed from production builds, verified by test A9).
// It exposes readiness and screen positions of 3D parts so browser tests can drive the real 3D controls without fixed waits.
import * as THREE from 'three';
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { targetsFor, type TouchAction } from './touchscreen.ts';

const findPart = (scene: THREE.Object3D, id: string) => { let r: THREE.Object3D | null = null; scene.traverse((o) => { if (!r && o.userData.partId === id) r = o; }); return r as THREE.Object3D | null; };
const inPart = (o: THREE.Object3D, id: string) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.partId === id) return true; return false; };

export function TestBridge() {
  const { scene, camera, gl } = useThree(); const controls = useThree((s) => s.controls) as any;
  const done = useRef(false);
  useEffect(() => {
    const a = (window as any).__ecmo; if (!a) return;
    const toClient = (v: THREE.Vector3) => { const r = gl.domElement.getBoundingClientRect(); const p = v.clone().project(camera); return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height, inFront: p.z < 1 }; };
    /** A client position where the first thing the pointer would hit belongs to part `id` (visible, not occluded); null if none of the sampled points qualifies. */
    a.screenOfPart = (id: string) => {
      const root = findPart(scene, id); if (!root) return null;
      const ray = new THREE.Raycaster(); const centre = new THREE.Box3().setFromObject(root).getCenter(new THREE.Vector3());
      const cands: THREE.Vector3[] = [centre];
      root.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const b = new THREE.Box3().setFromObject(m); if (b.isEmpty()) return; const c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3()); cands.push(c); for (const f of [0.3, -0.3]) cands.push(c.clone().add(new THREE.Vector3(sz.x * f, sz.y * f, sz.z * f))); });
      cands.sort((p, q) => p.distanceTo(centre) - q.distanceTo(centre));
      const owned = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.partId) return true; return false; };   // R3F only hits objects under a Part with handlers
      for (const c of cands) {
        const ndc = c.clone().project(camera); if (Math.abs(ndc.x) > 0.95 || Math.abs(ndc.y) > 0.95 || ndc.z > 1) continue;
        ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
        const hit = ray.intersectObjects(scene.children, true).find((h) => (h.object as THREE.Mesh).isMesh && h.object.visible && owned(h.object));
        if (hit && inPart(hit.object, id)) return toClient(c);
      }
      return null;
    };
    a.screenOfTouch = (action: TouchAction) => {
      const plane = findPart(scene, 'touchscreen'); if (!plane) return null; let mesh: THREE.Mesh | null = null; plane.traverse((o) => { if (!mesh && o.userData.touchPlane) mesh = o as THREE.Mesh; }); if (!mesh) return null;
      const t = targetsFor('home').find((x) => x.id === action); if (!t) return null;
      const px = t.x + t.w / 2, py = t.y + t.h / 2; return toClient((mesh as THREE.Mesh).localToWorld(new THREE.Vector3((px / 730 - 0.5) * 0.385, (0.5 - py / 500) * 0.2634, 0)));
    };
    /** Counts meshes carrying a faded (ghost) material inside and outside the part `id`. */
    a.ghostStats = (id: string) => { const s = { inGhost: 0, inTotal: 0, outGhost: 0, outTotal: 0 }; scene.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || Array.isArray(m.material)) return; const inside = inPart(m, id), ghost = !!(m.material as THREE.Material).userData.ghostOf; if (inside) { s.inTotal++; if (ghost) s.inGhost++; } else if (m.userData.partId === undefined) { let p: THREE.Object3D | null = m, owned = false; for (; p; p = p.parent) if (p.userData.partId) { owned = true; break; } if (owned) { s.outTotal++; if (ghost) s.outGhost++; } } }); return s; };
    /** Render cost at several pixel ratios: synchronous render + 1-pixel readPixels (forces the GPU to finish) per frame, median of `n` after warm-up. Restores the original ratio. Dev/test only. */
    a.bench = (ratios: number[], n = 30) => {
      const orig = gl.getPixelRatio(), ctx = gl.getContext(), px1 = new Uint8Array(4); const out: { dpr: number; px: number; ms: number; p90: number }[] = [];
      for (const r of ratios) {
        gl.setPixelRatio(r); const t: number[] = [];
        for (let i = 0; i < n + 5; i++) { const t0 = performance.now(); gl.render(scene, camera); ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, px1); if (i >= 5) t.push(performance.now() - t0); }
        t.sort((x, y) => x - y); const sz = gl.getSize(new THREE.Vector2());
        out.push({ dpr: r, px: Math.round(sz.x * r) * Math.round(sz.y * r), ms: +t[Math.floor(t.length / 2)].toFixed(2), p90: +t[Math.floor(t.length * 0.9)].toFixed(2) });
      }
      gl.setPixelRatio(orig); return { ...out.reduce((acc, o) => ({ ...acc, [o.dpr]: o }), {}), calls: gl.info.render.calls, tris: gl.info.render.triangles };
    };
    a.targetDistance = (id: string) => { const o = findPart(scene, id); if (!o || !controls) return null; return new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).distanceTo(controls.target); };
  }, [scene, camera, gl, controls]);
  useFrame(() => {
    const a = (window as any).__ecmo; if (!a) return;
    if (!done.current) { done.current = true; a.ready = true; }
  });
  return null;
}
