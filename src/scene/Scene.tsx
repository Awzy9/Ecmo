import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Environment, Lightformer, ContactShadows, MeshReflectorMaterial, PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import { useEffect, useRef, useState } from 'react';
import { TIERS, initialTier, lowerTier, setCurrentTier } from './quality.ts';
import { setTransmissionEnabled } from './materials.tsx';
import { frameGoal } from './focusMode.ts';
import { Machine } from './Machine.tsx';
import { TestBridge } from './TestBridge.tsx';
import { conceptFor } from './concepts.ts';
import { useView, setView, useSim, SimCtx } from '../sim/context.tsx';

export const CAMERAS: Record<string, { label: string; pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { label: 'Overview', pos: [0.85, 1.4, 2.05], target: [0.38, 0.98, 0] },
  console: { label: 'Console', pos: [-0.35, 1.4, 0.95], target: [-0.35, 1.3, 0.05] },
  pump: { label: 'Pump head', pos: [0.0, 1.32, 0.62], target: [-0.02, 1.28, 0.1] },
  oxygenator: { label: 'Oxygenator', pos: [0.5, 1.22, 0.7], target: [0.42, 1.18, 0.12] },
  patient: { label: 'Access / vein', pos: [1.0, 1.0, 1.0], target: [1.07, 0.96, 0] },
  sensors: { label: 'Sensors', pos: [1.0, 1.28, 0.62], target: [0.72, 1.2, 0.1] },
  blender: { label: 'Gas blender', pos: [-0.2, 0.85, 0.75], target: [-0.35, 0.73, 0.04] },
};

/** ?stats=1: measured render cost (draw calls, triangles, textures, frame time). Written to window.__renderStats for the QA scripts. */
function Stats() {
  const gl = useThree((s) => s.gl); const scene = useThree((s) => s.scene); const ref = useRef<HTMLDivElement | null>(null); const acc = useRef({ t: 0, n: 0, ms: 0 });
  useEffect(() => { gl.info.autoReset = false; const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9;font:11px monospace;color:#cfe;background:#000a;padding:4px 6px;border-radius:4px;pointer-events:none'; document.body.appendChild(d); ref.current = d; return () => { d.remove(); gl.info.autoReset = true; }; }, [gl]);
  useFrame((_, dt) => {
    const a = acc.current; a.t += dt; a.n++; a.ms += dt * 1000;
    if (a.t < 1) return;
    const i = gl.info, st = { fps: +(a.n / a.t).toFixed(1), frameMs: +(a.ms / a.n).toFixed(1), calls: Math.round(i.render.calls / a.n), triangles: Math.round(i.render.triangles / a.n), geometries: i.memory.geometries, textures: i.memory.textures };
    if (import.meta.env.DEV) { (window as any).__renderStats = st; (window as any).__ecmoGL = gl; (window as any).__ecmoScene = scene; } if (ref.current) ref.current.textContent = `${st.fps} fps · ${st.frameMs} ms · ${st.calls} calls · ${(st.triangles / 1000).toFixed(0)}k tris · ${st.textures} tex`;
    a.t = 0; a.n = 0; a.ms = 0; i.reset();
  });
  return null;
}
const SHOW_STATS = (() => { try { return new URLSearchParams(window.location.search).get('stats') === '1'; } catch { return false; } })();

/** Poly Haven CC0 HDRI 'studio_small_08' (1k). ?env=procedural falls back to the Lightformer rig. */
const USE_HDRI = (() => { try { return new URLSearchParams(window.location.search).get('env') !== 'procedural'; } catch { return true; } })();

/** drei ContactShadows re-renders the whole scene each frame (measured 132 calls / 293k tris). The ground shadow only needs a refresh a few times per second.
 *  drei keeps its frame counter in a per-render local, so every React re-render of this component yields exactly one refresh when frames={1}:
 *  render continuously for the first 3 s (assets loading), then re-render (= refresh once) every 400 ms. */
function SlowContactShadows() {
  const [, setTick] = useState(0); const [settling, setSettling] = useState(true);
  useEffect(() => { const t = window.setTimeout(() => setSettling(false), 3000); const id = window.setInterval(() => setTick((n) => n + 1), 400); return () => { window.clearTimeout(t); window.clearInterval(id); }; }, []);
  return <ContactShadows position={[0.3, 0.003, 0]} opacity={0.5} scale={5} blur={2.4} far={1.6} frames={settling ? Infinity : 1} />;
}

/** Mobile browsers drop the WebGL context under memory pressure or when the tab is backgrounded. preventDefault on 'webglcontextlost' lets the browser
 *  restore it; on restore three.js re-uploads resources itself, we only invalidate so a frame is drawn. A notice is shown while the context is lost. */
function ContextGuard() {
  const gl = useThree((s) => s.gl); const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const el = gl.domElement; let note: HTMLDivElement | null = null;
    const lost = (e: Event) => { e.preventDefault(); if (!note) { note = document.createElement('div'); note.setAttribute('role', 'status'); note.textContent = '3D view paused: the graphics context was lost. It resumes automatically when the browser restores it.'; note.style.cssText = 'position:fixed;left:50%;top:60px;transform:translateX(-50%);z-index:30;background:#2a2412;border:1px solid #ffc233;color:#ffe29a;padding:6px 10px;border-radius:6px;font:12px system-ui'; document.body.appendChild(note); } };
    const restored = () => { note?.remove(); note = null; invalidate(); };
    el.addEventListener('webglcontextlost', lost); el.addEventListener('webglcontextrestored', restored);
    return () => { el.removeEventListener('webglcontextlost', lost); el.removeEventListener('webglcontextrestored', restored); note?.remove(); };
  }, [gl, invalidate]);
  return null;
}

function Rig() {
  const v = useView(); const controls = useThree((s) => s.controls) as any; const { camera } = useThree();
  const goal = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null); const scene = useThree((s) => s.scene);
  // keep the horizontal field of view of a 1.6:1 desktop window when the view is narrower (portrait phones), so the machine is not cropped
  const size = useThree((st) => st.size);
  useEffect(() => { const cam = camera as THREE.PerspectiveCamera, a = size.width / Math.max(size.height, 1); const BASE = 38, REF = 1.6; const h = Math.tan(THREE.MathUtils.degToRad(BASE) / 2) * REF; cam.fov = a < REF ? Math.min(THREE.MathUtils.radToDeg(2 * Math.atan(h / a)), 80) : BASE; cam.updateProjectionMatrix(); }, [size.width, size.height, camera]);
  useEffect(() => { const c = CAMERAS[v.camera]; if (c) goal.current = { pos: new THREE.Vector3(...c.pos), target: new THREE.Vector3(...c.target) }; }, [v.camera]);
  useEffect(() => { if (v.focus && v.selected && controls) { const g = frameGoal(scene, v.selected, camera as THREE.PerspectiveCamera, controls.target); if (g) goal.current = g; } }, [v.focus, v.selected]);
  useFrame(() => {
    if (import.meta.env.DEV) { const a = (window as any).__ecmo; if (a) a.cameraMoving = !!goal.current; }   // test readiness signal (dev only)
    if (!goal.current || !controls) return;
    camera.position.lerp(goal.current.pos, 0.08); controls.target.lerp(goal.current.target, 0.08); controls.update();
    if (camera.position.distanceTo(goal.current.pos) < 0.005) goal.current = null;
  });
  return null;
}

export function Scene() {
  const CONCEPT = conceptFor(useView().look);
  const [tier, setTier] = useState(initialTier);
  const T = TIERS[tier];
  const [q, setQ] = useState(0.6);   // adaptive resolution factor 0..1 (see quality.ts)
  const dpr = Math.min(window.devicePixelRatio || 1, T.dpr[0] + (T.dpr[1] - T.dpr[0]) * q);
  useEffect(() => { setCurrentTier(tier); }, [tier]);
  useEffect(() => { const o = new URLSearchParams(window.location.search).get('transmission'); setTransmissionEnabled(o === '1' ? true : o === '0' ? false : T.transmission); }, [T.transmission]);
  const sim = useSim(); // R3F renders in its own React root: context must be re-provided inside the Canvas
  return (
    <Canvas shadows={T.shadows} dpr={Math.max(dpr, T.dpr[0])} camera={{ position: CAMERAS.overview.pos, fov: 38, near: 0.05, far: 30 }} gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: CONCEPT.exposure ?? 0.92, preserveDrawingBuffer: import.meta.env.DEV }}
      onPointerMissed={() => setView({ selected: null, focus: false })}>
      <SimCtx.Provider value={sim}>
      <PerformanceMonitor onChange={({ factor }) => setQ(factor)} onDecline={() => { if (q <= 0.15) setTier(lowerTier); }} flipflops={3} />
      <color attach="background" args={[CONCEPT.background ?? '#c9d3da']} />
      <fog attach="fog" args={[CONCEPT.background ?? '#c9d3da', CONCEPT.fogNear ?? 7, CONCEPT.fogFar ?? 15]} />
      <hemisphereLight args={CONCEPT ? CONCEPT.hemi : ['#f2f7fb', '#8b96a0', 0.9]} />
      <directionalLight position={[2.5, 4, 3]} intensity={CONCEPT.key[1] ?? 2.1} color={CONCEPT.key[0] ?? '#ffffff'} castShadow={T.shadows} shadow-mapSize={[T.shadowMap, T.shadowMap]} shadow-camera-left={-2} shadow-camera-right={2} shadow-camera-top={2.5} shadow-camera-bottom={-0.5} shadow-bias={-0.0003} />
      <directionalLight position={[-3, 2.5, -2]} intensity={CONCEPT.fill[1] ?? 0.7} color={CONCEPT.fill[0] ?? '#9ec5ff'} />
      {/* procedural studio environment: no external HDR download */}
      {USE_HDRI ? <Environment files={`${import.meta.env.BASE_URL}hdri/studio_small_08_1k.hdr`} environmentIntensity={0.9} /> :
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={3} position={[0, 4, 2]} scale={[6, 3, 1]} />
        <Lightformer form="rect" intensity={1.6} position={[-4, 1.5, 1]} rotation-y={Math.PI / 2} scale={[4, 2, 1]} color="#cfe3ff" />
        <Lightformer form="rect" intensity={1.2} position={[4, 1.5, 0]} rotation-y={-Math.PI / 2} scale={[4, 2, 1]} color="#ffe9cf" />
        <Lightformer form="ring" intensity={1.5} position={[0, 2, -4]} scale={3} />
      </Environment>}
      {/* training-laboratory room: polished resin floor (planar reflection of the actual machine), pale walls, wainscot band, ceiling light panels */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.3, 0, 0]}><circleGeometry args={[6, 96]} />
        {T.reflector ? <MeshReflectorMaterial resolution={T.reflectorRes} blur={[400, 120]} mixBlur={1} mixStrength={CONCEPT.floor.mix ?? 0.55} mirror={0} roughness={0.9} depthScale={0.2} minDepthThreshold={0.6} maxDepthThreshold={1.2} color={CONCEPT.floor.color ?? '#9aa6af'} metalness={CONCEPT.floor.metalness ?? 0.15} /> : <meshStandardMaterial color={CONCEPT.floor.color} roughness={0.9} metalness={0} />}
      </mesh>
      <mesh position={[0.3, 2.0, 0]}><cylinderGeometry args={[5.5, 5.5, 4, 64, 1, true]} /><meshStandardMaterial color={CONCEPT.wall ?? '#e4eaee'} roughness={0.85} side={THREE.BackSide} /></mesh>
      {(!CONCEPT || CONCEPT.band) && <mesh position={[0.3, 0.55, 0]}><cylinderGeometry args={[5.45, 5.45, 1.1, 64, 1, true]} /><meshStandardMaterial color={CONCEPT.band ?? '#6f8ea3'} roughness={0.6} side={THREE.BackSide} /></mesh>}
      {T.shadows && <SlowContactShadows />}
      <Machine />
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={0.25} maxDistance={6} maxPolarAngle={Math.PI * 0.52} target={CAMERAS.overview.target} />
      <Rig />
      <ContextGuard />
      {import.meta.env.DEV && <TestBridge />}
      {SHOW_STATS && <Stats />}
      </SimCtx.Provider>
    </Canvas>
  );
}
