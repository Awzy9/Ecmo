import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { makeCircuitCurves, TUBE_R } from '../scene/circuitPaths.ts';
import { PRESSURE_TAPS, SENSORS, TAP_BORE_RADIUS, sensorMount } from '../scene/sensorLayout.ts';

const curves = makeCircuitCurves();

describe('3D sensor mounts', () => {
  it.each(SENSORS)('$id follows the lumen and faces the operator', ({ limb, u }) => {
    const curve = curves[limb];
    const { position, rotation, uprightRoll } = sensorMount(curve, u);
    const tubeDirection = new Vector3(0, 1, 0).applyQuaternion(rotation);
    const face = new Vector3(0, 0, 1).applyQuaternion(rotation);
    const textUp = new Vector3(-Math.sin(uprightRoll), Math.cos(uprightRoll), 0).applyQuaternion(rotation);
    expect(new Vector3(...position).distanceTo(curve.getPointAt(u))).toBeLessThan(1e-8);
    expect(Math.abs(tubeDirection.dot(curve.getTangentAt(u)))).toBeGreaterThan(0.999);
    expect(face.z).toBeGreaterThan(0.88);
    const projectedUp = new Vector3(0, 1, 0).addScaledVector(face, -face.y).normalize();
    expect(textUp.dot(projectedUp)).toBeGreaterThan(0.999);
  });

  it.each(PRESSURE_TAPS)('$id sleeve clears the curved blood tubing', ({ limb, u }) => {
    const curve = curves[limb];
    const { position, rotation } = sensorMount(curve, u);
    const center = new Vector3(...position);
    const local = rotation.clone().invert();
    for (let i = -15; i <= 15; i++) {
      const point = curve.getPointAt(u + i * 0.001 / curve.getLength()).sub(center).applyQuaternion(local);
      expect(Math.hypot(point.x, point.z) + TUBE_R).toBeLessThan(TAP_BORE_RADIUS);
    }
  });
});
