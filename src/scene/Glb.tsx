// Loads a Blender-authored part (public/models/*.glb) and binds its named materials to the shared PBR set.
// Optional clip plane = cross-section (interior shown through DoubleSide clones).
import * as THREE from 'three';
import { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import { MAT_KEY, type Mats } from './materials.tsx';

const BASE = (import.meta as any).env?.BASE_URL ?? '/';
export const modelUrl = (f: string) => `${BASE}models/${f}.glb`;
export const MODELS = ['knob', 'pump_cover', 'impeller', 'pump_base', 'oxy_shell', 'oxy_cap_top', 'oxy_cap_bottom', 'oxy_core', 'potting', 'console_body', 'screen_frame', 'clamp_body', 'clamp_handle', 'transducer', 'flow_probe', 'bubble_detector', 'connector', 'cannula_drain', 'cannula_return', 'blender_unit', 'flowmeter_frame', 'heater', 'trolley'];

export function Glb({ file, mats, clip, shadow = true, opacity }: { file: string; mats: Mats; clip?: THREE.Plane | null; shadow?: boolean; opacity?: number }) {
  const { scene } = useGLTF(modelUrl(file));
  const obj = useMemo(() => {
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
      m.material = mat; m.castShadow = shadow && !(mat as any).transparent; m.receiveShadow = shadow;
    });
    return o;
  }, [scene, mats, clip, opacity, shadow]);
  return <primitive object={obj} />;
}
MODELS.forEach((f) => useGLTF.preload(modelUrl(f)));
