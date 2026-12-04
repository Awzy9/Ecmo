// Blood-circuit centre-lines (metres, scene coordinates). Pure geometry: carries no physiological numbers.
import * as THREE from 'three';

/** 3/8" x 3/32" wall tubing: OD 12.7 mm, ID 9.5 mm (assumption -> ASSET_REGISTER.md). */
export const TUBE_OD = 0.0127;
export const TUBE_R = TUBE_OD / 2;
export const TUBE_ID_RATIO = 9.5 / 12.7;
/** minimum bend radius target: 3 x OD (kink-resistance rule of thumb) */
export const MIN_BEND_R = 3 * TUBE_OD;
/** scale of fittings/clamps/sensors authored for a 19 mm OD tube */
export const PART_SCALE = TUBE_OD / 0.019;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const C = (pts: THREE.Vector3[]) => new THREE.CatmullRomCurve3(pts, false, 'centripetal');

export function makeCircuitCurves() {
  const drain = C([V(0.88, 1.06, 0.0), V(0.8, 1.06, 0.0), V(0.68, 1.05, 0.1), V(0.55, 1.02, 0.22), V(0.38, 1.0, 0.3), V(0.2, 1.03, 0.34), V(0.06, 1.12, 0.36), V(-0.02, 1.24, 0.33), V(-0.02, 1.28, 0.28), V(-0.02, 1.28, 0.22), V(-0.02, 1.28, 0.176)]);
  // pump outlet -> oxygenator inlet: straights + circular arcs (R >= 3 x OD) sampled densely so the spline cannot overshoot
  const arcN = 12, R = 0.06;
  const a1: THREE.Vector3[] = [];   // bend 1 (z-y plane): heading -y -> +z
  for (let k = 1; k <= arcN; k++) { const t = (k / arcN) * (Math.PI / 2); a1.push(V(-0.02, 1.1 - R * Math.sin(t), 0.114 + R - R * Math.cos(t))); }
  const a2: THREE.Vector3[] = [];   // bend 2 (x-z plane): heading +z -> +x
  for (let k = 1; k <= arcN; k++) { const t = (k / arcN) * (Math.PI / 2); a2.push(V(-0.02 + R - R * Math.cos(t), 1.04 + (0.008 * k) / arcN, 0.36 + R * Math.sin(t))); }
  const a3: THREE.Vector3[] = [];   // bend 3 (x-z plane): heading +x -> -z
  for (let k = 1; k <= arcN; k++) { const t = (k / arcN) * (Math.PI / 2); a3.push(V(0.36 + R * Math.sin(t), 1.055 + (0.008 * k) / arcN, 0.36 + R * Math.cos(t))); }
  const toOx = C([V(-0.02, 1.19, 0.114), V(-0.02, 1.15, 0.114), V(-0.02, 1.1, 0.114), ...a1, V(-0.02, 1.04, 0.2), V(-0.02, 1.04, 0.26), V(-0.02, 1.04, 0.31), V(-0.02, 1.04, 0.335), V(-0.02, 1.04, 0.36), ...a2, V(0.1, 1.048, 0.42), V(0.16, 1.05, 0.42), V(0.22, 1.051, 0.42), V(0.28, 1.053, 0.42), V(0.33, 1.054, 0.42), V(0.36, 1.055, 0.42), ...a3, V(0.42, 1.063, 0.33), V(0.42, 1.063, 0.3), V(0.42, 1.063, 0.21)]);
  const ret = C([V(0.42, 1.297, 0.21), V(0.42, 1.3, 0.27), V(0.47, 1.37, 0.35), V(0.62, 1.45, 0.3), V(0.76, 1.36, 0.16), V(0.72, 1.2, 0.08), V(0.7, 1.02, 0.03), V(0.72, 0.92, 0.0), V(0.78, 0.86, 0.0), V(0.88, 0.86, 0.0)]);
  return { drain, toOx, ret };
}

/** Minimum radius of curvature (m) along a curve: circumradius of three consecutive arc-length samples. */
export function minBendRadius(curve: THREE.Curve<THREE.Vector3>, n = 600) {
  let best = Infinity, at = 0;
  const h = 1 / n;
  for (let i = 1; i < n; i++) {
    const u = i * h, a = curve.getPointAt(Math.max(u - h, 0)), b = curve.getPointAt(u), c = curve.getPointAt(Math.min(u + h, 1));
    const e1 = b.clone().sub(a), e2 = c.clone().sub(b);
    const l1 = e1.length(), l2 = e2.length(), l3 = c.clone().sub(a).length();
    const area2 = e1.clone().cross(e2).length();            // 2 x triangle area
    const r = area2 > 1e-14 ? (l1 * l2 * l3) / (2 * area2) : Infinity;
    if (r < best) { best = r; at = u; }
  }
  return { radius: best, u: at };
}
