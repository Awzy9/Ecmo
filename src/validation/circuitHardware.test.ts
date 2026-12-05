import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { DoubleSide, Mesh, Raycaster, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { makeCircuitCurves, TUBE_R } from '../scene/circuitPaths.ts';
import { circuitOrganizerLayout } from '../scene/circuitOrganizer.ts';
import { glbTopology } from './glbTopology.ts';

const assets = new URL('../../public/models/', import.meta.url);

describe('3D circuit organizer and console hardware', () => {
  it.each(['circuit_organizer.glb', 'console_fascia.glb'])('has closed mesh shells in %s', (name) => {
    const topology = glbTopology(fileURLToPath(new URL(name, assets)));
    expect(topology.boundaryEdges).toBe(0);
    expect(topology.nonManifoldEdges).toBe(0);
    expect(topology.triangles).toBeLessThan(6000);
  });

  it('centres a real open saddle over each blood limb without intersecting the tubing envelope', async () => {
    const file = await readFile(new URL('circuit_organizer.glb', assets));
    const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
    const { scene } = await new GLTFLoader().parseAsync(bytes, '');
    scene.updateMatrixWorld(true);
    scene.traverse((obj) => { if (obj instanceof Mesh && !Array.isArray(obj.material)) obj.material.side = DoubleSide; });

    const ray = new Raycaster();
    const up = new Vector3(0, 1, 0);
    const front = new Vector3(0, 0, 1);
    for (const [name, curve] of Object.entries(makeCircuitCurves())) {
      for (let i = 0; i <= 300; i++) {
        const u = i / 300;
        const center = curve.getPointAt(u);
        const tangent = curve.getTangentAt(u);
        const normal = new Vector3().crossVectors(tangent, Math.abs(tangent.y) > 0.9 ? front : up).normalize();
        for (let j = 0; j < 12; j++) {
          ray.set(center, normal.clone().applyAxisAngle(tangent, j * Math.PI / 6));
          ray.far = TUBE_R;
          expect(ray.intersectObject(scene, true).length, `${name} at ${u.toFixed(3)}`).toBe(0);
        }
      }
    }
    for (const clip of circuitOrganizerLayout().clips) {
      const center = new Vector3(...clip.position);
      const tangent = new Vector3(...clip.tangent);
      const opening = new Vector3(...clip.opening);
      opening.addScaledVector(tangent, -opening.dot(tangent)).normalize();
      ray.set(center, opening.clone().negate());
      ray.far = 0.011;
      expect(ray.intersectObject(scene, true)[0]?.distance).toBeGreaterThan(TUBE_R);
      expect(ray.intersectObject(scene, true)[0]?.distance).toBeLessThan(TUBE_R + 0.003);
      ray.set(center, opening);
      ray.far = 0.016;
      expect(ray.intersectObject(scene, true)).toHaveLength(0);
    }
  });
});
