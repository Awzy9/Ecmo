// Loads a Blender-authored part (public/models/*.glb) and binds its named materials to the shared PBR set.
// Optional clip plane = cross-section (interior shown through DoubleSide clones).
import * as THREE from 'three';
import { useMemo, useEffect, useSyncExternalStore } from 'react';
import { useGLTF } from '@react-three/drei';
import { useView } from '../sim/context.tsx';
import { subscribeTier, getTier } from './quality.ts';
import { MAT_KEY, type Mats } from './materials.tsx';

const BASE = (import.meta as any).env?.BASE_URL ?? '/';
export const modelUrl = (f: string) => `${BASE}models/${f}.glb`;
export const MODELS = ['knob', 'pump_cover', 'impeller', 'pump_base', 'oxy_shell', 'oxy_cap_top', 'oxy_cap_bottom', 'oxy_core', 'potting', 'console_body', 'console_fascia', 'screen_frame', 'clamp_body', 'clamp_handle', 'transducer', 'flow_probe', 'bubble_detector', 'connector', 'cannula_drain', 'cannula_return', 'blender_unit', 'flowmeter_frame', 'heater', 'trolley', 'circuit_organizer'];

/** Hero parts with a Blender-baked, part-local AO texture (tools/blender/refine_forma.py bake_texture_ao). Linear greyscale, UV0. */
/** meshes with a bounding radius below this (m, model space) do not cast into the shadow map: invisible shadow, real draw call per pass */
const SMALL_CASTER_R = 0.012;
const AO_TEX = new Set(['console_body', 'oxy_cap_top', 'oxy_cap_bottom']);
const aoCache = new Map<string, THREE.Texture>();
function aoTexture(file: string) {
  let t = aoCache.get(file);
  if (!t) { t = new THREE.TextureLoader().load(`${BASE}models/ao/${file}_ao.png`); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; aoCache.set(file, t); }
  return t;
}

/** Many copies of one static GLB part as one InstancedMesh per sub-mesh (draw calls = sub-meshes, not copies x sub-meshes). Mechanical parts only. */
export function GlbInstances({ file, mats, items }: { file: string; mats: Mats; items: { position: THREE.Vector3; quaternion: THREE.Quaternion; scale: number }[] }) {
  const { scene } = useGLTF(modelUrl(file));
  const parts = useMemo(() => {
    scene.updateMatrixWorld(true); const out: { geo: THREE.BufferGeometry; mat: THREE.Material; local: THREE.Matrix4 }[] = [];
    scene.traverse((c) => { const m = c as THREE.Mesh; if (!m.isMesh) return; const name = (m.material as THREE.Material).name.replace(/\.\d+$/, ''); const key = MAT_KEY[name]; out.push({ geo: m.geometry, mat: key ? (mats[key] as THREE.Material) : (m.material as THREE.Material), local: m.matrixWorld.clone() }); });
    return out;
  }, [scene, mats]);
  const mats4 = useMemo(() => items.map((it) => new THREE.Matrix4().compose(it.position, it.quaternion, new THREE.Vector3(it.scale, it.scale, it.scale))), [items]);
  return <>{parts.map((pt, i) => (
    <instancedMesh key={i} args={[pt.geo, pt.mat, items.length]} castShadow receiveShadow
      ref={(im) => { if (!im) return; const t = new THREE.Matrix4(); mats4.forEach((m, k) => { t.multiplyMatrices(m, pt.local); im.setMatrixAt(k, t); }); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }} />
  ))}</>;
}

export function Glb({ file, mats, clip, shadow = true, opacity }: { file: string; mats: Mats; clip?: THREE.Plane | null; shadow?: boolean; opacity?: number }) {
  const { scene } = useGLTF(modelUrl(file));
  const { look } = useView();
  const tier = useSyncExternalStore(subscribeTier, getTier);
  const { obj, copies } = useMemo(() => {
    const o = scene.clone(true);
    const cache = new Map<string, THREE.Material>();
    o.traverse((c) => {
      const m = c as THREE.Mesh; if (!m.isMesh) return;
      const name = (m.material as THREE.Material).name.replace(/\.\d+$/, '');
      const key = MAT_KEY[name]; let mat: THREE.Material = key ? (mats[key] as THREE.Material) : (m.material as THREE.Material);
      if (clip || opacity != null) {
        const ck = name + (opacity ?? '');
        if (!cache.has(ck)) { const cl = mat.clone() as THREE.MeshStandardMaterial; cl.side = THREE.DoubleSide; if (clip) { cl.clippingPlanes = [clip]; cl.clipShadows = true; } if (opacity != null) { cl.transparent = true; cl.opacity = Math.min(cl.opacity, opacity); cl.depthWrite = false; } cache.set(ck, cl); }
        mat = cache.get(ck)!;
      }
      if (m.geometry.getAttribute('color')) {   // baked per-vertex AO (Blender 'AO' colour attribute): clone so shared materials are not affected
        const ak = 'ao:' + name + ':' + mat.uuid;
        if (!cache.has(ak)) { const a = mat.clone() as THREE.MeshStandardMaterial; a.vertexColors = true; cache.set(ak, a); }
        mat = cache.get(ak)!;
      }
      if (AO_TEX.has(file) && m.geometry.getAttribute('uv') && (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        const tk = 'aotex:' + name + ':' + mat.uuid + ':' + (clip ? 'c' : '') + (opacity ?? '');
        if (!cache.has(tk)) { const a = mat.clone() as THREE.MeshStandardMaterial; a.aoMap = aoTexture(file); a.aoMapIntensity = 1; cache.set(tk, a); }
        mat = cache.get(tk)!;
      }
      m.material = mat; if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); m.castShadow = shadow && !(mat as any).transparent && (m.geometry.boundingSphere?.radius ?? 1) >= SMALL_CASTER_R; m.receiveShadow = shadow;
    });
    return { obj: o, copies: [...cache.values()] };
  }, [scene, mats, clip, opacity, shadow, look, tier]);
  useEffect(() => () => copies.forEach((material) => material.dispose()), [copies]);
  return <primitive object={obj} />;
}
MODELS.forEach((f) => useGLTF.preload(modelUrl(f)));
