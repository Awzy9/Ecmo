import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Raycaster, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { makeCircuitCurves, minBendRadius, TUBE_R } from '../scene/circuitPaths.ts';
import { HEATER_POSITION, OXYGENATOR_POSITION, WATER_DISPLAY, WATER_HOSE_RADIUS, makeWaterHoseCurves } from '../scene/thermalCircuit.ts';
import { glbTopology } from './glbTopology.ts';

const assets = new URL('../../public/models/', import.meta.url);

async function loadModel(file: string, position: [number, number, number]) {
  const data = await readFile(new URL(file, assets));
  const bytes = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  const { scene } = await new GLTFLoader().parseAsync(bytes, '');
  scene.position.set(...position);
  scene.updateMatrixWorld(true);
  return scene;
}

describe('Heater–cooler geometry', () => {
  it('keeps a closed, compact enclosure mesh', () => {
    const topology = glbTopology(fileURLToPath(new URL('heater.glb', assets)));
    expect(topology.boundaryEdges).toBe(0);
    expect(topology.nonManifoldEdges).toBe(0);
    expect(topology.triangles).toBeLessThan(10000);
  });

  it('seats each water limb on the exported couplings along their axes', async () => {
    const [heater, oxygenator] = await Promise.all([
      loadModel('heater.glb', HEATER_POSITION),
      loadModel('oxy_shell.glb', OXYGENATOR_POSITION),
    ]);
    const { lower, upper } = makeWaterHoseCurves();
    const up = new Vector3(0, 1, 0);
    const inward = new Vector3(-1, 0, 0);
    for (const limb of [lower, upper]) {
      expect(limb.getTangent(0).dot(up)).toBeGreaterThan(0.999);
      expect(limb.getTangent(1).dot(inward)).toBeGreaterThan(0.999);

      const heaterRay = new Raycaster(limb.getPoint(0).addScaledVector(up, 0.028), up.clone().negate(), 0, 0.028);
      const oxygenatorRay = new Raycaster(limb.getPoint(1).addScaledVector(inward, -0.028), inward, 0, 0.035);
      expect(heaterRay.intersectObject(heater, true)[0]?.distance).toBeLessThan(0.026);
      expect(oxygenatorRay.intersectObject(oxygenator, true)[0]?.distance).toBeLessThan(0.030);
    }
  });

  it('keeps the setpoint screen visible past the heater bezel', async () => {
    const heater = await loadModel('heater.glb', [0, 0, 0]);
    const [x, y, z] = WATER_DISPLAY.position;
    const camera = new Vector3(0.19, 0.25, 0.73);
    for (const dx of [-WATER_DISPLAY.width / 2, 0, WATER_DISPLAY.width / 2]) {
      for (const dy of [-WATER_DISPLAY.height / 2, 0, WATER_DISPLAY.height / 2]) {
        const target = new Vector3(x + dx, y + dy, z);
        const ray = new Raycaster(camera, target.clone().sub(camera).normalize(), 0, camera.distanceTo(target));
        expect(ray.intersectObject(heater, true)).toHaveLength(0);
      }
    }
  });

  it('keeps gentle bends and clearance from the blood path', () => {
    const { lower, upper } = makeWaterHoseCurves();
    const { drain, toOx, ret } = makeCircuitCurves();
    for (const limb of [lower, upper]) {
      expect(minBendRadius(limb).radius).toBeGreaterThanOrEqual(6 * WATER_HOSE_RADIUS);
    }
    const limbs = [lower, upper, drain, toOx, ret].map((curve) => curve.getSpacedPoints(220));
    for (const [index, limb] of limbs.slice(0, 2).entries()) {
      for (const [otherIndex, other] of limbs.entries()) {
        if (index === otherIndex) continue;
        let clearance = Infinity;
        for (const a of limb) for (const b of other) clearance = Math.min(clearance, a.distanceToSquared(b));
        const combinedRadii = WATER_HOSE_RADIUS + (otherIndex < 2 ? WATER_HOSE_RADIUS : TUBE_R);
        expect(Math.sqrt(clearance)).toBeGreaterThan(combinedRadii + 0.01);
      }
    }
  });
});
