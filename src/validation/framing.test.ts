import { readFile } from 'node:fs/promises';
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { cameraInsets, fitCamera, viewportFov, type CameraPose } from '../scene/framing.ts';

async function modelBounds(file: string, position: Vector3) {
  const contents = await readFile(new URL(`../../public/models/${file}.glb`, import.meta.url));
  const data = contents.buffer.slice(contents.byteOffset, contents.byteOffset + contents.byteLength) as ArrayBuffer;
  const { scene } = await new GLTFLoader().parseAsync(data, '');
  scene.position.copy(position);
  return new Box3().setFromObject(scene);
}

function projectedExtents(bounds: Box3, pose: CameraPose, width: number, height: number) {
  const aspect = width / height;
  const camera = new PerspectiveCamera(viewportFov(aspect), aspect, 0.05, 30);
  camera.position.copy(pose.pos);
  camera.lookAt(pose.target);
  camera.updateMatrixWorld(true);

  const result = { horizontal: 0, vertical: 0 };
  for (const x of [bounds.min.x, bounds.max.x]) {
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) {
        const ndc = new Vector3(x, y, z).project(camera);
        expect(ndc.z).toBeGreaterThan(-1);
        expect(ndc.z).toBeLessThan(1);
        result.horizontal = Math.max(result.horizontal, Math.abs(ndc.x));
        result.vertical = Math.max(result.vertical, Math.abs(ndc.y));
      }
    }
  }
  return result;
}

describe('Workstation camera framing', () => {
  let assembled: Box3;
  let oxygenator: Box3;
  beforeAll(async () => {
    const [chassis, console, shell] = await Promise.all([
      modelBounds('trolley', new Vector3()),
      modelBounds('console_body', new Vector3(-0.35, 1.3, -0.06)),
      modelBounds('oxy_shell', new Vector3(0.42, 1.18, 0.12)),
    ]);
    assembled = chassis.union(console).union(shell);
    oxygenator = shell;
  });

  it.each([
    ['desktop', 1100, 510],
    ['tablet', 640, 415],
    ['iPhone with drawer closed', 370, 622],
    ['iPhone with measurements open', 370, 334],
    ['iPhone landscape', 747, 214],
    ['narrow phone', 300, 590],
  ])('contains the physical chassis and console within the %s stage', (_, width, height) => {
    const target = assembled.getCenter(new Vector3());
    const view = { pos: target.clone().add(new Vector3(0.7, 0.68, 2.16)), target };
    const aspect = width / height;
    const insets = cameraInsets(width, height);
    const pose = fitCamera(assembled, view, viewportFov(aspect), aspect, insets, 1.8);
    const extents = projectedExtents(assembled, pose, width, height);
    expect(extents.horizontal).toBeLessThanOrEqual(insets.horizontal + 1e-5);
    expect(extents.vertical).toBeLessThanOrEqual(insets.vertical + 1e-5);
  });

  it('reserves room for the exploded oxygenator on a short viewport', () => {
    const bounds = oxygenator.clone().expandByScalar(0.16);
    const target = bounds.getCenter(new Vector3());
    const view = { pos: target.clone().add(new Vector3(0.13, 0.09, 0.56)), target };
    const width = 370;
    const height = 255;
    const aspect = width / height;
    const insets = cameraInsets(width, height);
    const pose = fitCamera(bounds, view, viewportFov(aspect), aspect, insets, 0.3);
    const extents = projectedExtents(bounds, pose, width, height);
    expect(extents.horizontal).toBeLessThanOrEqual(insets.horizontal + 1e-5);
    expect(extents.vertical).toBeLessThanOrEqual(insets.vertical + 1e-5);
  });
});
