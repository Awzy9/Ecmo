import { Matrix4, Quaternion, Vector3, type Curve } from 'three';

export const TAP_BORE_RADIUS = 0.0072;

export const PRESSURE_TAPS = [
  { id: 'sensor-p1', label: 'P1', limb: 'drain', u: 0.82, reading: 'drainagePressure' },
  { id: 'sensor-p2', label: 'P2', limb: 'toOx', u: 0.55, reading: 'preOxPressure' },
  { id: 'sensor-p3', label: 'P3', limb: 'ret', u: 0.2, reading: 'postOxPressure' },
] as const;

export const RETURN_SENSORS = [
  { id: 'flow-probe', label: 'Flow', limb: 'ret', u: 0.52 },
  { id: 'bubble', label: 'Bubble', limb: 'ret', u: 0.68 },
] as const;

export const SENSORS = [...PRESSURE_TAPS, ...RETURN_SENSORS];

export function sensorMount(curve: Curve<Vector3>, u: number) {
  const tangent = curve.getTangentAt(u);
  if (tangent.y < 0) tangent.negate();
  // Keep the face toward the operator while retaining a coaxial passage through the housing.
  const face = new Vector3(0, 0, 1).addScaledVector(tangent, -tangent.z).normalize();
  const side = new Vector3().crossVectors(tangent, face);
  return {
    position: curve.getPointAt(u).toArray(),
    rotation: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(side, tangent, face)),
    uprightRoll: Math.atan2(-side.y, tangent.y),
  };
}
