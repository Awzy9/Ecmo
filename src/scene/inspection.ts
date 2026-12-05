import { Box3, Vector3 } from 'three';

export type Assembly = 'pump' | 'oxygenator';
export type AssemblyView = 'assembled' | 'cutaway' | 'exploded';
export const INSPECTION_TRAVEL = {
  pump: { drive: -0.03, impeller: 0.065, cover: 0.13 },
  oxygenator: { endCap: 0.12, potting: 0.055, shell: 0.16 },
} as const;

/** A close-up limits inspection to one assembly. Overview preserves the whole-circuit views. */
export function getInspectionAssembly(selected: string | null, camera: string, focused: boolean): Assembly | null {
  const part = selected === 'pump' || selected === 'oxygenator' ? selected : null;
  if (focused && part) return part;
  if (camera === 'pump' || camera === 'oxygenator') return camera;
  return part;
}

export function assemblyView(assembly: Assembly, target: Assembly | null, cutaway: boolean, explode: boolean): AssemblyView {
  if (target && target !== assembly) return 'assembled';
  if (explode) return 'exploded';
  return cutaway ? 'cutaway' : 'assembled';
}

/** Include possible part travel before the first frame of an explosion. World +Z faces the operator. */
export function reserveAssemblyTravel(bounds: Box3, target: Assembly | null) {
  const frontTravel = target === 'pump' ? INSPECTION_TRAVEL.pump.cover : INSPECTION_TRAVEL.oxygenator.shell;
  bounds.max.z += frontTravel;
  if (target !== 'oxygenator') {
    bounds.min.z += INSPECTION_TRAVEL.pump.drive;
  }
  if (target !== 'pump') {
    bounds.min.y -= INSPECTION_TRAVEL.oxygenator.endCap;
    bounds.max.y += INSPECTION_TRAVEL.oxygenator.endCap;
  }
  return bounds;
}

export function explodedViewingAxis(assembly: Assembly) {
  // Both projections keep the front opening visible and show separation along the explosion axis.
  return assembly === 'pump' ? new Vector3(0.94, 0.12, 0.48) : new Vector3(0.39, 0.10, 0.75);
}
