import { makeCircuitCurves, TUBE_R } from './circuitPaths.ts';

const CLIP_LOCATIONS = [
  { limb: 'drain', distance: 0.585, opening: [0, 1, 0] },
  { limb: 'toOx', distance: 0.685, opening: [0, 1, 0] },
  { limb: 'ret', distance: 0.790, opening: [0, 0, 1] },
] as const;

/** Dimension and placement data for the asset generator. No model inputs are read. */
export function circuitOrganizerLayout() {
  const curves = makeCircuitCurves();
  return {
    tubeRadius: TUBE_R,
    clips: CLIP_LOCATIONS.map(({ limb, distance, opening }) => ({
      limb,
      position: curves[limb].getPointAt(distance).toArray(),
      tangent: curves[limb].getTangentAt(distance).toArray(),
      opening,
    })),
  };
}
