import { Box3, MathUtils, Matrix4, Vector3 } from 'three';

export interface CameraPose {
  pos: Vector3;
  target: Vector3;
}

export function viewportFov(aspect: number) {
  const halfHorizontal = Math.tan(MathUtils.degToRad(42) / 2) * 1.13;
  return MathUtils.clamp(MathUtils.radToDeg(2 * Math.atan(halfHorizontal / aspect)), 44, 80);
}

/** Keep projected geometry inside the stage area beneath the upper controls and above playback. */
export function cameraInsets(width: number, height: number) {
  return {
    horizontal: Math.max(0.65, 1 - 28 / width),
    vertical: Math.max(0.48, 1 - 118 / height),
  };
}

export function fitCamera(
  bounds: Box3,
  view: CameraPose,
  fov: number,
  aspect: number,
  insets: ReturnType<typeof cameraInsets>,
  minimumDistance: number,
): CameraPose {
  if (bounds.isEmpty()) return view;
  const axis = view.pos.clone().sub(view.target).normalize();
  const basis = new Matrix4().lookAt(view.pos, view.target, new Vector3(0, 1, 0));
  const right = new Vector3().setFromMatrixColumn(basis, 0);
  const up = new Vector3().setFromMatrixColumn(basis, 1);
  const halfHeight = Math.tan(MathUtils.degToRad(fov) / 2);
  const safeWidth = halfHeight * aspect * insets.horizontal;
  const safeHeight = halfHeight * insets.vertical;
  const corner = new Vector3();
  let distance = minimumDistance;
  for (const x of [bounds.min.x, bounds.max.x]) {
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) {
        corner.set(x, y, z).sub(view.target);
        const offset = Math.max(Math.abs(corner.dot(right)) / safeWidth, Math.abs(corner.dot(up)) / safeHeight);
        distance = Math.max(distance, corner.dot(axis) + Math.max(offset, 0.06));
      }
    }
  }
  return { pos: view.target.clone().addScaledVector(axis, distance), target: view.target };
}
