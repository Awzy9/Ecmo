import { SENSORS } from './sensorLayout.ts';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Environment, Lightformer, MeshReflectorMaterial, PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { TIERS, initialTier, lowerTier, pixelRatio, setCurrentTier } from './quality.ts';
import { setTransmissionEnabled } from './materials.tsx';
import { findPart } from './focusMode.ts';
import { explodedViewingAxis, getInspectionAssembly, reserveAssemblyTravel } from './inspection.ts';
import { cameraInsets, fitCamera, viewportFov, type CameraPose } from './framing.ts';
import workstationStill from '../../docs/screenshots/redesign/workstation-blender.jpg';
import { Machine } from './Machine.tsx';
import { conceptFor } from './concepts.ts';
import { useView, setView, useSim, SimCtx } from '../sim/context.tsx';

type Coordinates = [number, number, number];
const OVERVIEW = { pos: [0.98, 1.52, 2.20] as Coordinates, target: [0.28, 0.84, 0.04] as Coordinates };
export const CAMERAS: Record<string, { label: string; pos: Coordinates; target: Coordinates }> = {
  overview: { label: 'Overview', ...OVERVIEW },
  circuit: { label: 'Circuit guide', ...OVERVIEW },
  console: { label: 'Console', pos: [-0.32, 1.40, 0.92], target: [-0.35, 1.31, 0.09] },
  pump: { label: 'Pump head', pos: [0.04, 1.36, 0.57], target: [-0.02, 1.28, 0.1] },
  oxygenator: { label: 'Oxygenator', pos: [0.55, 1.27, 0.68], target: [0.42, 1.18, 0.12] },
  patient: { label: 'Access / vein', pos: [1.0, 1.0, 1.0], target: [1.07, 0.96, 0] },
  sensors: { label: 'Sensors', pos: [0.65, 1.48, 1.17], target: [0.37, 1.22, 0.26] },
  blender: { label: 'Gas blender', pos: [-0.2, 0.85, 0.75], target: [-0.35, 0.73, 0.04] },
  heater: { label: 'Heater–cooler', pos: [0.94, 0.68, 0.73], target: [0.75, 0.47, 0.075] },
};

/** ?stats=1: measured render cost (draw calls, triangles, textures, frame time). Written to window.__renderStats for the QA scripts. */
function Stats() {
  const gl = useThree((s) => s.gl); const scene = useThree((s) => s.scene); const ref = useRef<HTMLDivElement | null>(null); const acc = useRef({ t: 0, n: 0, ms: 0 });
  useEffect(() => { gl.info.autoReset = false; const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9;font:11px monospace;color:#cfe;background:#000a;padding:4px 6px;border-radius:4px;pointer-events:none'; document.body.appendChild(d); ref.current = d; return () => { d.remove(); gl.info.autoReset = true; }; }, [gl]);
  useFrame((_, dt) => {
    const a = acc.current; a.t += dt; a.n++; a.ms += dt * 1000;
    if (a.t < 1) return;
    const i = gl.info, st = { fps: +(a.n / a.t).toFixed(1), frameMs: +(a.ms / a.n).toFixed(1), calls: Math.round(i.render.calls / a.n), triangles: Math.round(i.render.triangles / a.n), geometries: i.memory.geometries, textures: i.memory.textures };
    (window as any).__renderStats = st; (window as any).__ecmoGL = gl; (window as any).__ecmoScene = scene; if (ref.current) ref.current.textContent = `${st.fps} fps · ${st.frameMs} ms · ${st.calls} calls · ${(st.triangles / 1000).toFixed(0)}k tris · ${st.textures} tex`;
    a.t = 0; a.n = 0; a.ms = 0; i.reset();
  });
  return null;
}
const SHOW_STATS = (() => { try { return new URLSearchParams(window.location.search).get('stats') === '1'; } catch { return false; } })();

/** Poly Haven CC0 HDRI 'studio_small_08' (1k). ?env=procedural falls back to the Lightformer rig. */
const USE_HDRI = (() => { try { return new URLSearchParams(window.location.search).get('env') !== 'procedural'; } catch { return true; } })();

/** The chassis is stationary. Use a small, blended floor contact on the efficient tier. */
function GroundShadows() {
  const map = useMemo(() => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const shadow = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
    shadow.addColorStop(0, 'rgba(14,29,32,.42)');
    shadow.addColorStop(0.46, 'rgba(14,29,32,.23)');
    shadow.addColorStop(1, 'rgba(14,29,32,0)');
    ctx.fillStyle = shadow; ctx.fillRect(0, 0, 64, 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
  useEffect(() => () => map.dispose(), [map]);
  return <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.25, 0.002, 0.03]}>
    <planeGeometry args={[2.1, 0.79]} /><meshBasicMaterial map={map} transparent depthWrite={false} toneMapped={false} />
  </mesh>;
}

function SceneFallback({ retry }: { retry?: () => void }) {
  return <figure className="stage-fallback">
    <img src={workstationStill} alt="ECMO training workstation showing the console, pump, membrane oxygenator and tubing" />
    <figcaption>
      <span role="status">Interactive 3D is unavailable. Workstation controls and live measurements are available.</span>
      {retry && <button className="btn" onClick={retry}>Retry 3D</button>}
    </figcaption>
  </figure>;
}

export class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <SceneFallback retry={() => this.setState({ failed: false })} />;
    return this.props.children;
  }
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

const CAMERA_PARTS: Record<string, string> = {
  console: 'console', pump: 'pump', oxygenator: 'oxygenator',
  patient: 'vessel', blender: 'blender', heater: 'heater',
};

function Rig() {
  const v = useView();
  const focusedPart = v.focus ? v.selected : null;
  const inspecting = getInspectionAssembly(v.selected, v.camera, v.focus);
  const controls = useThree((state) => state.controls) as {
    target: THREE.Vector3;
    update: () => void;
    addEventListener: (name: 'start', listener: () => void) => void;
    removeEventListener: (name: 'start', listener: () => void) => void;
  } | null;
  const { camera, scene, size: { width, height } } = useThree();
  const goal = useRef<CameraPose | null>(null);
  const firstFrame = useRef(true);
  useEffect(() => {
    if (!controls) return;
    const cancelFlight = () => { goal.current = null; };
    controls.addEventListener('start', cancelFlight);
    return () => controls.removeEventListener('start', cancelFlight);
  }, [controls]);
  useEffect(() => {
    if (!controls || width < 1 || height < 1) return;
    const cam = camera as THREE.PerspectiveCamera;
    const aspect = width / height;
    cam.fov = viewportFov(aspect);
    cam.aspect = aspect;
    cam.updateProjectionMatrix();

    const preset = CAMERAS[v.camera] ?? CAMERAS.overview;
    const view = { pos: new THREE.Vector3(...preset.pos), target: new THREE.Vector3(...preset.target) };
    const partId = focusedPart ?? CAMERA_PARTS[v.camera];
    const overview = v.camera === 'overview' || v.camera === 'circuit';
    const subject = overview && !v.focus
      ? scene.getObjectByName('ecmo-workstation')
      : partId && findPart(scene, partId);
    const bounds = subject ? new THREE.Box3().setFromObject(subject) : new THREE.Box3();
    if (v.camera === 'sensors' && !focusedPart) {
      for (const { id } of SENSORS) {
        const sensor = findPart(scene, id);
        if (sensor) bounds.expandByObject(sensor);
      }
      for (const id of ['clamp-drain', 'clamp-return']) {
        const clamp = findPart(scene, id);
        if (clamp) bounds.expandByObject(clamp);
      }
    }
    if (!bounds.isEmpty()) {
      if (v.explode && ((overview && !v.focus) || partId === inspecting)) {
        reserveAssemblyTravel(bounds, inspecting);
      }
      if (v.explode && inspecting && partId === inspecting) {
        view.target = bounds.getCenter(new THREE.Vector3());
        view.pos = view.target.clone().add(explodedViewingAxis(inspecting));
      } else if (v.focus) {
        view.target = bounds.getCenter(new THREE.Vector3());
        view.pos = camera.position.clone().sub(controls.target).add(view.target);
      } else if (overview || v.camera === 'sensors') {
        const direction = view.pos.sub(view.target);
        view.target = bounds.getCenter(new THREE.Vector3());
        view.pos = direction.add(view.target);
      }
    }
    const minDistance = v.focus ? 0.3 : overview ? 1.8 : view.pos.distanceTo(view.target);
    goal.current = fitCamera(bounds, view, cam.fov, aspect, cameraInsets(width, height), minDistance);
    if (firstFrame.current) {
      firstFrame.current = false;
      camera.position.copy(goal.current.pos);
      controls.target.copy(goal.current.target);
      controls.update();
      goal.current = null;
    }
  }, [v.camera, v.focus, focusedPart, v.explode, inspecting, controls, camera, scene, width, height]);
  useFrame((_, dt) => {
    if (!goal.current || !controls) return;
    const weight = 1 - Math.exp(-6.4 * dt);
    camera.position.lerp(goal.current.pos, weight);
    controls.target.lerp(goal.current.target, weight);
    if (camera.position.distanceTo(goal.current.pos) < 0.005 && controls.target.distanceTo(goal.current.target) < 0.005) goal.current = null;
    controls.update();
  });
  return null;
}

export function Scene() {
  const CONCEPT = conceptFor(useView().look);
  const [tier, setTier] = useState(initialTier);
  const T = TIERS[tier];
  const surface = useRef<HTMLDivElement>(null);
  const [dpr, setDpr] = useState(1);
  useEffect(() => {
    const element = surface.current!;
    const update = () => setDpr(pixelRatio(element.clientWidth, element.clientHeight, window.devicePixelRatio || 1, tier));
    const observer = new ResizeObserver(update);
    observer.observe(element);
    update();
    window.addEventListener('resize', update);
    return () => { observer.disconnect(); window.removeEventListener('resize', update); };
  }, [tier]);
  const qualityOverride = new URLSearchParams(window.location.search).get('quality');
  const allowAdapt = !qualityOverride || !Object.hasOwn(TIERS, qualityOverride);
  useEffect(() => { setCurrentTier(tier); }, [tier]);
  useEffect(() => { const o = new URLSearchParams(window.location.search).get('transmission'); setTransmissionEnabled(o === '1' ? true : o === '0' ? false : T.transmission); }, [T.transmission]);
  const sim = useSim(); // R3F renders in its own React root: context must be re-provided inside the Canvas
  return (
    <div className="stage-surface" ref={surface}><Suspense fallback={<div className="stage-message">Loading 3D workstation…</div>}><Canvas fallback={<SceneFallback />} shadows={T.shadows} dpr={dpr} camera={{ position: CAMERAS.overview.pos, fov: 44, near: 0.05, far: 30 }} gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: CONCEPT.exposure ?? 0.92, powerPreference: 'high-performance' }}
      onPointerMissed={() => setView({ selected: null, focus: false })}>
      <SimCtx.Provider value={sim}>
      {allowAdapt && <PerformanceMonitor onDecline={() => setTier(lowerTier)} flipflops={2} />}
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
      {/* Matte equipment-showroom surround with optional soft reflections. */}
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0.3, 0, 0]}><circleGeometry args={[6, 64]} />
        {T.reflector && CONCEPT.floor.mix > 0 ?
        <MeshReflectorMaterial resolution={T.reflectorRes} blur={[400, 120]} mixBlur={1} mixStrength={T.reflector ? (CONCEPT.floor.mix ?? 0.55) : 0} mirror={0} roughness={0.9} depthScale={0.2} minDepthThreshold={0.6} maxDepthThreshold={1.2} color={CONCEPT.floor.color ?? '#9aa6af'} metalness={CONCEPT.floor.metalness ?? 0.15} /> : <meshStandardMaterial color={CONCEPT.floor.color} roughness={0.92} />}
      </mesh>
      <mesh position={[0.3, 2.0, 0]}><cylinderGeometry args={[5.5, 5.5, 4, 64, 1, true]} /><meshStandardMaterial color={CONCEPT.wall ?? '#e4eaee'} roughness={0.85} side={THREE.BackSide} /></mesh>
      {(!CONCEPT || CONCEPT.band) && <mesh position={[0.3, 0.55, 0]}><cylinderGeometry args={[5.45, 5.45, 1.1, 64, 1, true]} /><meshStandardMaterial color={CONCEPT.band ?? '#6f8ea3'} roughness={0.6} side={THREE.BackSide} /></mesh>}
      <Machine />
      {!T.shadows && <GroundShadows />}
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={0.25} maxDistance={6} maxPolarAngle={Math.PI * 0.52} target={CAMERAS.overview.target} />
      <Rig />
      <ContextGuard />
      {SHOW_STATS && <Stats />}
      </SimCtx.Provider>
    </Canvas></Suspense></div>
  );
}
