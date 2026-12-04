import * as THREE from 'three';
import { useMemo } from 'react';

/** Shared PBR materials. All metal/plastic parameters are physically plausible (metalness 0 or 1; roughness from real surface finishes). */
export function useMaterials() {
  return useMemo(() => {
    const brushed = (() => { // procedural brushed-aluminium roughness map
      const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d')!;
      for (let y = 0; y < 256; y++) { const v = 110 + Math.random() * 60; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, y, 256, 1); }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
    })();
    return {
      aluminium: new THREE.MeshStandardMaterial({ color: '#c3c9d0', metalness: 1, roughness: 0.38, roughnessMap: brushed }),
      steel: new THREE.MeshStandardMaterial({ color: '#8d949b', metalness: 1, roughness: 0.28 }),
      chrome: new THREE.MeshStandardMaterial({ color: '#e8ecef', metalness: 1, roughness: 0.08 }),
      body: new THREE.MeshPhysicalMaterial({ color: '#e9edf0', metalness: 0, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4 }),
      bodyDark: new THREE.MeshPhysicalMaterial({ color: '#2b3138', metalness: 0, roughness: 0.5, clearcoat: 0.2 }),
      rubber: new THREE.MeshStandardMaterial({ color: '#15181b', metalness: 0, roughness: 0.85 }),
      accent: new THREE.MeshPhysicalMaterial({ color: '#1f6f8b', metalness: 0, roughness: 0.4, clearcoat: 0.5 }),
      clear: new THREE.MeshPhysicalMaterial({ color: '#dfeaf2', metalness: 0, roughness: 0.05, transmission: 0.92, thickness: 0.01, ior: 1.49, transparent: true, side: THREE.DoubleSide }),
      tubing: new THREE.MeshPhysicalMaterial({ color: '#e8f1f5', metalness: 0, roughness: 0.18, transmission: 0.7, thickness: 0.008, ior: 1.46, clearcoat: 0.6, transparent: true, opacity: 0.55 }),
      potting: new THREE.MeshStandardMaterial({ color: '#c88a2b', metalness: 0, roughness: 0.55 }),
      led: (c: string) => new THREE.MeshStandardMaterial({ color: '#111', emissive: c, emissiveIntensity: 0, roughness: 0.4 }),
    };
  }, []);
}
export type Mats = ReturnType<typeof useMaterials>;
