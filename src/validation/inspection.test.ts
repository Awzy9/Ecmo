import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { fitCamera, viewportFov, cameraInsets } from '../scene/framing.ts';
import { assemblyView, explodedViewingAxis, getInspectionAssembly, reserveAssemblyTravel, INSPECTION_TRAVEL } from '../scene/inspection.ts';

describe('3D assembly inspection', () => {
  it('follows a focused assembly or the active close-up and preserves overview', () => {
    expect(getInspectionAssembly('oxygenator', 'pump', true)).toBe('oxygenator');
    expect(getInspectionAssembly('oxygenator', 'pump', false)).toBe('pump');
    expect(getInspectionAssembly('console', 'overview', false)).toBeNull();
  });

  it('keeps the other assembly intact and preserves every exploded part if both legacy URL flags are present', () => {
    expect(assemblyView('pump', 'pump', true, false)).toBe('cutaway');
    expect(assemblyView('oxygenator', 'pump', true, true)).toBe('assembled');
    expect(assemblyView('pump', 'pump', true, true)).toBe('exploded');
    expect(assemblyView('oxygenator', null, true, false)).toBe('cutaway');
  });

  it('reserves exactly the direction and maximum travel needed to fit each moving group', () => {
    const bounds = new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1));
    const pump = reserveAssemblyTravel(bounds.clone(), 'pump');
    const oxygenator = reserveAssemblyTravel(bounds.clone(), 'oxygenator');
    const overview = reserveAssemblyTravel(bounds.clone(), null);
    expect(pump.min.toArray()).toEqual([-1, -1, -1 + INSPECTION_TRAVEL.pump.drive]);
    expect(pump.max.toArray()).toEqual([1, 1, 1 + INSPECTION_TRAVEL.pump.cover]);
    expect(oxygenator.min.y).toBe(-1 - INSPECTION_TRAVEL.oxygenator.endCap);
    expect(oxygenator.max.z).toBe(1 + INSPECTION_TRAVEL.oxygenator.shell);
    expect(overview.containsBox(pump)).toBe(true);
    expect(overview.containsBox(oxygenator)).toBe(true);
  });

  it.each(['pump', 'oxygenator'] as const)('keeps the full %s exploded view inside a narrow phone stage', (assembly) => {
    const bounds = reserveAssemblyTravel(new Box3(new Vector3(-0.07, -0.1, -0.06), new Vector3(0.07, 0.1, 0.08)), assembly);
    const target = bounds.getCenter(new Vector3());
    const width = 320, height = 245, aspect = width / height;
    const inset = cameraInsets(width, height), fov = viewportFov(aspect);
    const pose = fitCamera(bounds, { target, pos: target.clone().add(explodedViewingAxis(assembly)) }, fov, aspect, inset, 0.3);
    const camera = new PerspectiveCamera(fov, aspect, 0.05, 30);
    camera.position.copy(pose.pos);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
      const point = new Vector3(x, y, z).project(camera);
      expect(Math.abs(point.x)).toBeLessThanOrEqual(inset.horizontal + 0.0001);
      expect(Math.abs(point.y)).toBeLessThanOrEqual(inset.vertical + 0.0001);
    }
  });
});
