import * as THREE from 'three';
import { useEffect, useMemo } from 'react';
import { conceptFor } from './concepts.ts';
import { useView } from '../sim/context.tsx';

/** Shared PBR materials. Metalness is 0 or 1; roughness values follow real surface finishes. Names match the material names authored in tools/blender/build_assets.py. */
/** Re-apply the selected look's tints on top of each material's authored base values. */
function applyLook(m: Record<string, THREE.Material>, look: string) {
  const c = conceptFor(look);
  for (const mt of Object.values(m) as any[]) { const b = mt.userData.base; if (!b) continue; if (b.color) mt.color.copy(b.color); mt.roughness = b.roughness; if ('clearcoat' in mt) mt.clearcoat = b.clearcoat; mt.opacity = b.opacity; }
  liveMats = m; liveLook = look;
  for (const [k, o] of Object.entries(c.mats)) { const mt = (m as any)[k]; if (!mt || !o) continue; if (o.color) mt.color.set(o.color); if (o.roughness !== undefined) mt.roughness = o.roughness; if (o.clearcoat !== undefined && 'clearcoat' in mt) mt.clearcoat = o.clearcoat; if (o.opacity !== undefined) mt.opacity = o.opacity; }
  applyTransmission(m);
}
/** Efficient tier: transmissive materials force an extra scene pass in three.js, so fall back to plain alpha blending (rendering cost only). */
const TRANSMISSIVE: Record<string, number> = { clear: 0.22, clearDense: 0.3, tubing: 0.26, cannula: 0.85 };
let noTransmission = false, liveMats: Record<string, THREE.Material> | null = null, liveLook = 'a';
function applyTransmission(m: Record<string, THREE.Material>) {
  for (const [k, op] of Object.entries(TRANSMISSIVE)) {
    const mt = (m as any)[k]; if (!mt) continue; const base = mt.userData.base?.transmission ?? 0;
    const want = noTransmission ? 0 : base; if (mt.transmission !== want) { mt.transmission = want; mt.needsUpdate = true; }
    mt.depthWrite = !noTransmission && k !== 'tubing';
    mt.forceSinglePass = noTransmission;
    if (noTransmission) mt.opacity = Math.min(mt.opacity, op);
  }
}
export function setTransmissionEnabled(on: boolean) { if (noTransmission === !on) return; noTransmission = !on; if (liveMats) { applyLook(liveMats, liveLook); } }
export function useMaterials() {
  const look = useView().look;
  const mats = useMemo(() => {
    const brushed = (() => { // procedural brushed-steel roughness map (anisotropic streaks)
      const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d')!;
      for (let y = 0; y < 256; y++) { const v = 95 + Math.random() * 70; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, y, 256, 1); }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
    })();
    const clear = new THREE.MeshPhysicalMaterial({ color: '#e6f0f6', metalness: 0, roughness: 0.04, transmission: 0.95, thickness: 0.004, ior: 1.49, transparent: true, side: THREE.DoubleSide, envMapIntensity: 1.2 });
    const m = {
      aluminium: new THREE.MeshStandardMaterial({ color: '#c3c9d0', metalness: 1, roughness: 0.38, roughnessMap: brushed }),
      steel: new THREE.MeshStandardMaterial({ color: '#b4bac1', metalness: 1, roughness: 0.3, roughnessMap: brushed }),
      steelDark: new THREE.MeshStandardMaterial({ color: '#4b5158', metalness: 1, roughness: 0.42 }),
      chrome: new THREE.MeshStandardMaterial({ color: '#e8ecef', metalness: 1, roughness: 0.08 }),
      body: new THREE.MeshPhysicalMaterial({ color: '#e7ebee', metalness: 0, roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.35 }),
      bodyDark: new THREE.MeshPhysicalMaterial({ color: '#262b31', metalness: 0, roughness: 0.48, clearcoat: 0.25 }),
      knobBlack: new THREE.MeshPhysicalMaterial({ color: '#16191d', metalness: 0, roughness: 0.55, clearcoat: 0.1 }),
      rubber: new THREE.MeshStandardMaterial({ color: '#131517', metalness: 0, roughness: 0.88 }),
      accent: new THREE.MeshPhysicalMaterial({ color: '#2a7fa3', metalness: 0, roughness: 0.38, clearcoat: 0.6 }),
      white: new THREE.MeshStandardMaterial({ color: '#f2f2f0', roughness: 0.6 }),
      clear,
      clearDense: new THREE.MeshPhysicalMaterial({ color: '#dbe8f0', metalness: 0, roughness: 0.1, transmission: 0.8, thickness: 0.006, ior: 1.49, transparent: true, side: THREE.DoubleSide }),
      tubing: new THREE.MeshPhysicalMaterial({ color: '#d5e3ea', metalness: 0, roughness: 0.12, transmission: 0.9, thickness: 0.003, ior: 1.46, clearcoat: 0.8, transparent: true, opacity: 0.26, depthWrite: false }),
      potting: new THREE.MeshStandardMaterial({ color: '#c68a35', metalness: 0, roughness: 0.5 }),
      impeller: new THREE.MeshPhysicalMaterial({ color: '#eef1f3', metalness: 0, roughness: 0.28, clearcoat: 0.4 }),
      magnet: new THREE.MeshStandardMaterial({ color: '#6c7178', metalness: 1, roughness: 0.5 }),
      cannula: new THREE.MeshPhysicalMaterial({ color: '#cfe0e8', metalness: 0, roughness: 0.2, transmission: 0.5, thickness: 0.002, transparent: true, opacity: 0.85, clearcoat: 0.5 }),
      hole: new THREE.MeshStandardMaterial({ color: '#1a1214', roughness: 0.9 }),
      led: new THREE.MeshStandardMaterial({ color: '#111', emissive: '#20ff80', emissiveIntensity: 0.4, roughness: 0.4 }),
    };
    for (const mt of Object.values(m) as any[]) mt.userData.base = { color: mt.color?.clone(), roughness: mt.roughness, clearcoat: mt.clearcoat, opacity: mt.opacity, transmission: mt.transmission };
    return m;
  }, []);
  useMemo(() => applyLook(mats as any, look), [mats, look]);
  return mats;
}
export type Mats = ReturnType<typeof useMaterials>;
/** Blender material name → app material key. */
export const MAT_KEY: Record<string, keyof Mats> = { steel: 'steel', steel_dark: 'steelDark', body: 'body', body_dark: 'bodyDark', knob_black: 'knobBlack', rubber: 'rubber', accent: 'accent', white: 'white', clear: 'clear', clear_dense: 'clearDense', potting: 'potting', impeller: 'impeller', magnet: 'magnet', cannula: 'cannula', hole: 'hole', led: 'led' };
