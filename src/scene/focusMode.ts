// Focus mode (MASTER_PLAN Phase 4): frame the selected part and fade everything else. Presentation only; reads no physiology.
import * as THREE from 'three';

const ghosts = new WeakMap<THREE.Material, THREE.Material>();
const GHOST_OPACITY = 0.1;
const ghostOf = (m: THREE.Material) => {
  let g = ghosts.get(m);
  if (!g) { g = m.clone(); const x = g as any; x.transparent = true; x.opacity = Math.min(x.opacity ?? 1, GHOST_OPACITY); x.depthWrite = false; if ('transmission' in x) x.transmission = 0; g.userData.ghostOf = m; ghosts.set(m, g); }
  return g;
};
/** true when `o` or an ancestor carries userData.partId === id */
const inPart = (o: THREE.Object3D, id: string) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.partId === id) return true; return false; };

/** Fade every mesh under `root` that is not inside Part `focusId`; restore all when focusId is null. Idempotent. */
export function applyFocus(root: THREE.Object3D, focusId: string | null) {
  root.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || Array.isArray(m.material)) return;
    const cur = m.material as THREE.Material; const orig = (cur.userData.ghostOf as THREE.Material | undefined) ?? cur;
    const keep = focusId === null || inPart(m, focusId);
    const want = keep ? orig : ghostOf(orig);
    if (m.material !== want) {
      m.material = want;
      if (!keep && m.userData.focusCastShadow === undefined) {
        m.userData.focusCastShadow = m.castShadow;
        m.castShadow = false;
      } else if (keep && m.userData.focusCastShadow !== undefined) {
        m.castShadow = m.userData.focusCastShadow as boolean;
        delete m.userData.focusCastShadow;
      }
    }
  });
}

/** Camera goal framing the Part `id`: keeps the current viewing direction, distance chosen from the bounding box and the vertical field of view. */
export function frameGoal(scene: THREE.Object3D, id: string, camera: THREE.PerspectiveCamera, target: THREE.Vector3) {
  let part: THREE.Object3D | null = null; scene.traverse((o) => { if (!part && o.userData.partId === id) part = o; });
  if (!part) return null;
  const box = new THREE.Box3().setFromObject(part); if (box.isEmpty()) return null;
  const centre = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  const radius = 0.5 * Math.max(size.x, size.y, size.z, 0.05);
  const halfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.min(1, camera.aspect);
  const dist = Math.max((radius / halfFov) * 1.7, 0.3);
  const dir = camera.position.clone().sub(target).normalize();
  return { pos: centre.clone().addScaledVector(dir, dist), target: centre };
}
