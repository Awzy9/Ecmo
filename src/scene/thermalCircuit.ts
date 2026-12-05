import { CatmullRomCurve3, CubicBezierCurve3, Vector3 } from 'three';

// Scene coordinates in metres. Blender's heater ports point up. The Forma oxygenator's
// two water connections point toward +X, separately from the blood and gas connections.
export const HEATER_POSITION: [number, number, number] = [0.75, 0.43, 0];
export const OXYGENATOR_POSITION: [number, number, number] = [0.42, 1.18, 0.12];
export const WATER_HOSE_RADIUS = 0.0085;
export const WATER_DISPLAY = {
  position: [0.055, 0.02, 0.175] as [number, number, number],
  width: 0.131,
  height: 0.057,
};

export function makeWaterHoseCurves() {
  const [hx, hy, hz] = HEATER_POSITION;
  const [ox, oy, oz] = OXYGENATOR_POSITION;
  const lower = new CubicBezierCurve3(
    new Vector3(hx - 0.07, hy + 0.133, hz),
    new Vector3(hx - 0.07, 0.805, hz),
    new Vector3(0.615, oy - 0.085, oz),
    new Vector3(ox + 0.073, oy - 0.085, oz),
  );
  const upper = new CatmullRomCurve3([
    new Vector3(hx + 0.07, hy + 0.133, hz),
    new Vector3(hx + 0.07, 0.612, hz),
    new Vector3(0.825, 0.72, -0.03),
    new Vector3(0.825, 0.89, -0.058),
    new Vector3(0.806, 1.075, -0.045),
    new Vector3(0.75, 1.204, 0.008),
    new Vector3(0.672, 1.25, 0.083),
    new Vector3(0.602, 1.264, 0.117),
    new Vector3(0.55, oy + 0.085, oz),
    new Vector3(ox + 0.073, oy + 0.085, oz),
  ]);
  return { lower, upper };
}
