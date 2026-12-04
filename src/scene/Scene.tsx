import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Environment, Lightformer, ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import { useEffect, useRef } from 'react';
import { Machine } from './Machine.tsx';
import { useView, setView, useSim, SimCtx } from '../sim/context.tsx';

export const CAMERAS: Record<string, { label: string; pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { label: 'Overview', pos: [0.85, 1.4, 2.05], target: [0.38, 0.98, 0] },
  console: { label: 'Console', pos: [-0.35, 1.4, 0.95], target: [-0.35, 1.3, 0.05] },
  pump: { label: 'Pump head', pos: [0.0, 1.32, 0.62], target: [-0.02, 1.28, 0.1] },
  oxygenator: { label: 'Oxygenator', pos: [0.5, 1.22, 0.7], target: [0.42, 1.18, 0.12] },
  patient: { label: 'Access / vein', pos: [1.0, 1.0, 1.0], target: [1.07, 0.96, 0] },
  blender: { label: 'Gas blender', pos: [-0.2, 0.85, 0.75], target: [-0.35, 0.73, 0.04] },
};

function Rig() {
  const v = useView(); const controls = useThree((s) => s.controls) as any; const { camera } = useThree();
  const goal = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  useEffect(() => { const c = CAMERAS[v.camera]; if (c) goal.current = { pos: new THREE.Vector3(...c.pos), target: new THREE.Vector3(...c.target) }; }, [v.camera]);
  useFrame(() => {
    if (!goal.current || !controls) return;
    camera.position.lerp(goal.current.pos, 0.08); controls.target.lerp(goal.current.target, 0.08); controls.update();
    if (camera.position.distanceTo(goal.current.pos) < 0.005) goal.current = null;
  });
  return null;
}

export function Scene() {
  const sim = useSim(); // R3F renders in its own React root: context must be re-provided inside the Canvas
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ position: CAMERAS.overview.pos, fov: 38, near: 0.05, far: 30 }} gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05, preserveDrawingBuffer: true }}
      onPointerMissed={() => setView({ selected: null })}>
      <SimCtx.Provider value={sim}>
      <color attach="background" args={['#0b1118']} />
      <fog attach="fog" args={['#0b1118', 6, 16]} />
      <hemisphereLight args={['#bcd4ee', '#1a1f26', 0.35]} />
      <directionalLight position={[2.5, 4, 3]} intensity={2.1} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-2} shadow-camera-right={2} shadow-camera-top={2.5} shadow-camera-bottom={-0.5} shadow-bias={-0.0003} />
      <directionalLight position={[-3, 2.5, -2]} intensity={0.7} color="#9ec5ff" />
      {/* procedural studio environment: no external HDR download */}
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={3} position={[0, 4, 2]} scale={[6, 3, 1]} />
        <Lightformer form="rect" intensity={1.6} position={[-4, 1.5, 1]} rotation-y={Math.PI / 2} scale={[4, 2, 1]} color="#cfe3ff" />
        <Lightformer form="rect" intensity={1.2} position={[4, 1.5, 0]} rotation-y={-Math.PI / 2} scale={[4, 2, 1]} color="#ffe9cf" />
        <Lightformer form="ring" intensity={1.5} position={[0, 2, -4]} scale={3} />
      </Environment>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.3, 0, 0]} receiveShadow><circleGeometry args={[6, 64]} /><meshStandardMaterial color="#1b232c" roughness={0.75} metalness={0.1} /></mesh>
      <ContactShadows position={[0.3, 0.002, 0]} opacity={0.55} scale={5} blur={2.4} far={1.6} />
      <Machine />
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={0.25} maxDistance={6} maxPolarAngle={Math.PI * 0.52} target={CAMERAS.overview.target} />
      <Rig />
      </SimCtx.Provider>
    </Canvas>
  );
}
