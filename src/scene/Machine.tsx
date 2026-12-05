// Procedural ECMO console model. Every moving/changing element is bound to engine state (sim.latest) — nothing is decorative.
//   impeller angle  ← rpmActual (visual slow-motion factor VIS_RPM, linear in RPM)
//   blood particles ← flowLpm (visual speed linear in flow; reverse when flow < 0; stopped when clamped/zero)
//   blood colour    ← pre/post-oxygenator SO2 from the blood model
//   vein calibre    ← venousPatency, clamps ← control state, lamps/screens ← alarms and sensed values
import * as THREE from 'three';
import { useRef, useMemo, useState, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html, useHelper } from '@react-three/drei';
import { Glb, GlbInstances } from './Glb.tsx';
import { useSim, useView, setView, getView } from '../sim/context.tsx';
import { useMaterials, type Mats } from './materials.tsx';
import { applyFocus } from './focusMode.ts';
import { assemblyView, getInspectionAssembly, INSPECTION_TRAVEL, type AssemblyView } from './inspection.ts';
import { FIBRES_BY_TIER, getTier, subscribeTier } from './quality.ts';
import { drawScreen, touchHitUv, SCREEN_WIDTH, SCREEN_HEIGHT, SCREEN_MOUNT, type Page } from './touchscreen.ts';
import { applyTouchAction } from '../sim/machineKeys.ts';
import { makeCircuitCurves, TUBE_R, TUBE_ID_RATIO, PART_SCALE } from './circuitPaths.ts';
import { fmt } from '../format.ts';
import { PRESSURE_TAPS, RETURN_SENSORS, TAP_BORE_RADIUS, sensorMount } from './sensorLayout.ts';
import { HEATER_POSITION, OXYGENATOR_POSITION, WATER_DISPLAY, WATER_HOSE_RADIUS, makeWaterHoseCurves } from './thermalCircuit.ts';

export const VIS_RPM = 1 / 40; // visual slow-motion: impeller turns at RPM/40 so that it is visible (documented in ASSET_REGISTER.md)
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const COARSE_POINTER = (() => { try { return window.matchMedia('(pointer: coarse)').matches; } catch { return false; } })();
const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;

// ------------------------------------------------------------------ selectable wrapper
function Part({ id, position, children, rotation }: { id: string; position?: [number, number, number]; rotation?: [number, number, number]; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null!);
  const v = useView();
  useEffect(() => { ref.current.userData.partId = id; }, [id]);
  useHelper((v.selected === id || v.hovered === id || v.focusCtl === id ? ref : { current: null }) as any, THREE.BoxHelper, v.focusCtl === id ? '#ff9f43' : v.selected === id ? '#168777' : '#569590');   // orange = keyboard-focused control
  return (
    <group ref={ref} position={position} rotation={rotation}
      onClick={(e) => {
        e.stopPropagation();
        if (e.delta > 5) return;
        setView({ selected: id, ...((e.nativeEvent as PointerEvent).pointerType === 'touch' ? { focus: true } : {}) });
      }}
      onPointerOver={(e) => { e.stopPropagation(); if (getView().hovered !== id) setView({ hovered: id }); document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { if (getView().hovered === id) setView({ hovered: null }); document.body.style.cursor = 'auto'; }}>
      {children}
    </group>
  );
}

// ------------------------------------------------------------------ rotary knob (drag to change; wheel/keys for accessibility)
function Knob({ id, position, value, min, max, sens, onChange, mats, scale = 1, label }: { id: string; position: [number, number, number]; value: number; min: number; max: number; sens: number; onChange: (v: number) => void; mats: Mats; scale?: number; label?: string }) {
  const controls = useThree((s) => s.controls) as any;
  const labels = useView().labels;
  const drag = useRef<{ x: number; v: number } | null>(null);
  const spin = useRef<THREE.Group>(null!);
  const ang = lerp(2.35, -2.35, clamp((value - min) / (max - min), 0, 1));
  useFrame(() => { spin.current.rotation.y = lerp(spin.current.rotation.y, ang, 0.35); });
  return (
    <Part id={id} position={position}>
      <group rotation={[Math.PI / 2, 0, 0]} scale={scale}
        onPointerDown={(e) => { e.stopPropagation(); (e.target as any).setPointerCapture?.(e.pointerId); drag.current = { x: e.clientX, v: value }; if (controls) controls.enabled = false; }}
        onPointerMove={(e) => { if (!drag.current) return; const dx = e.clientX - drag.current.x; onChange(clamp(drag.current.v + dx * sens * (e.shiftKey ? 0.2 : 1), min, max)); }}
        onPointerUp={(e) => { drag.current = null; (e.target as any).releasePointerCapture?.(e.pointerId); if (controls) controls.enabled = true; }}
        onPointerCancel={() => { drag.current = null; if (controls) controls.enabled = true; }}
        onWheel={(e) => { e.stopPropagation(); onChange(clamp(value - Math.sign(e.deltaY) * sens * 30, min, max)); }}>
        <group ref={spin}><Glb file="knob" mats={mats} /></group>
      </group>
      {label && labels && <Html wrapperClass="projected-label" position={[0, -0.06 * scale, 0.01]} center distanceFactor={1.0} style={{ pointerEvents: 'none' }}><div className="tag">{label}</div></Html>}
    </Part>
  );
}

// ------------------------------------------------------------------ tubing with blood + flow particles
function Line({ curve, so2Of, mats, radius = TUBE_R }: { curve: THREE.CatmullRomCurve3; so2Of: () => number; mats: Mats; radius?: number }) {
  const sim = useSim();
  const tier = useSyncExternalStore(subscribeTier, getTier);
  const efficient = tier === 'efficient';
  const count = efficient ? 20 : 38;
  const segments = efficient ? 116 : 180;
  const rings = efficient ? 10 : 16;
  const geoOuter = useMemo(() => new THREE.TubeGeometry(curve, segments, radius, rings, false), [curve, radius, segments, rings]);
  const geoInner = useMemo(() => new THREE.TubeGeometry(curve, segments, radius * TUBE_ID_RATIO, rings, false), [curve, radius, segments, rings]);
  const inner = useRef<THREE.MeshStandardMaterial>(null!), inst = useRef<THREE.InstancedMesh>(null!), phase = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const particleFrame = useRef<{ mesh: THREE.InstancedMesh | null; phase: number }>({ mesh: null, phase: NaN });
  const dark = useMemo(() => new THREE.Color('#3d0612'), []), bright = useMemo(() => new THREE.Color('#c1121f'), []);
  useFrame((_, dt) => {
    const o = sim.latest, s = clamp(so2Of(), 0, 1);
    inner.current.color.copy(dark).lerp(bright, clamp((s - 0.3) / 0.7, 0, 1));
    if (!sim.paused) phase.current = (phase.current + o.flowLpm * 0.07 * dt) % 1;
    if (particleFrame.current.mesh === inst.current && particleFrame.current.phase === phase.current) return;
    for (let i = 0; i < count; i++) { const u = (((i / count + phase.current) % 1) + 1) % 1; curve.getPointAt(u, dummy.position); dummy.scale.setScalar(1); dummy.updateMatrix(); inst.current.setMatrixAt(i, dummy.matrix); }
    inst.current.instanceMatrix.needsUpdate = true;
    particleFrame.current.mesh = inst.current;
    particleFrame.current.phase = phase.current;
  });
  return (
    <group>
      <mesh geometry={geoOuter} material={mats.tubing} />
      <mesh geometry={geoInner}><meshStandardMaterial ref={inner} roughness={0.32} metalness={0} /></mesh>
      <instancedMesh ref={inst} args={[undefined, undefined, count]}><sphereGeometry args={[radius * 0.5, efficient ? 8 : 10, efficient ? 6 : 8]} /><meshStandardMaterial color="#ffb3b3" emissive="#802020" emissiveIntensity={0.35} roughness={0.3} transparent opacity={0.55} /></instancedMesh>
    </group>
  );
}


// ------------------------------------------------------------------ in-line barbed connector on a tubing curve (Forma geometry, Blender-refined). Purely mechanical: carries no readings.
const FITTINGS: { curve: 'drain' | 'toOx' | 'ret'; u: number }[] = [{ curve: 'drain', u: 0.06 }, { curve: 'drain', u: 0.5 }, { curve: 'toOx', u: 0.25 }, { curve: 'ret', u: 0.36 }, { curve: 'ret', u: 0.94 }];
/** All in-line connectors as one instanced draw per sub-mesh (static: positions derive from the circuit curves only). */
function Fittings({ curves, mats }: { curves: Record<'drain' | 'toOx' | 'ret', THREE.CatmullRomCurve3>; mats: Mats }) {
  const items = useMemo(() => FITTINGS.map((f) => ({ position: curves[f.curve].getPointAt(f.u), quaternion: new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), curves[f.curve].getTangentAt(f.u).normalize()), scale: PART_SCALE })), [curves.drain, curves.toOx, curves.ret]);
  return <GlbInstances file="connector" mats={mats} items={items} />;
}

// ------------------------------------------------------------------ clamp (clickable)
function Clamp({ id, at, tangent, closed, onToggle, mats }: { id: string; at: THREE.Vector3; tangent: THREE.Vector3; closed: boolean; onToggle: () => void; mats: Mats }) {
  const q = useMemo(() => new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), tangent.clone().normalize()), [tangent]);
  const handle = useRef<THREE.Group>(null!);
  useFrame(() => { handle.current.rotation.y = lerp(handle.current.rotation.y, closed ? 0 : -1.15, 0.2); });
  return (
    <Part id={id} position={at.toArray() as [number, number, number]}>
      <group quaternion={q} scale={PART_SCALE} onClick={(e) => { e.stopPropagation(); if (e.delta > 5) return; setView({ selected: id }); onToggle(); }}>
        <Glb file="clamp_body" mats={mats} />
        <group ref={handle} position={[-0.028, 0.0, 0.023]}><Glb file="clamp_handle" mats={mats} /></group>
      </group>
    </Part>
  );
}

// ------------------------------------------------------------------ pump head (magnetically coupled centrifugal, generic; authored in Blender)
function PumpHead({ pos, mats, view, cut }: { pos: [number, number, number]; mats: Mats; view: AssemblyView; cut: THREE.Plane }) {
  const sim = useSim();
  const imp = useRef<THREE.Group>(null!), cover = useRef<THREE.Group>(null!), impW = useRef<THREE.Group>(null!), rotor = useRef<THREE.Group>(null!);
  const angle = useRef(0);
  useFrame((_, dt) => {
    if (!sim.paused) angle.current += (sim.latest.rpmActual / 60) * Math.PI * 2 * VIS_RPM * dt;
    imp.current.rotation.y = angle.current; rotor.current.rotation.y = angle.current;
    const travel = INSPECTION_TRAVEL.pump;
    const exploded = view === 'exploded';
    cover.current.position.y = THREE.MathUtils.damp(cover.current.position.y, exploded ? travel.cover : 0, 8, dt);
    impW.current.position.y = THREE.MathUtils.damp(impW.current.position.y, exploded ? travel.impeller : 0, 8, dt);
    rotor.current.position.y = THREE.MathUtils.damp(rotor.current.position.y, exploded ? travel.drive : 0, 8, dt);
  });
  const clip = view === 'cutaway' ? cut : null;
  return (
    <Part id="pump" position={pos}>
      <group rotation={[Math.PI / 2, 0, 0]}>
        <group ref={rotor}><Glb file="pump_base" mats={mats} /></group>
        <group ref={impW}><group ref={imp}><Glb file="impeller" mats={mats} /></group></group>
        <group ref={cover}><Glb file="pump_cover" mats={mats} clip={clip} /></group>
      </group>
    </Part>
  );
}

// ------------------------------------------------------------------ oxygenator (hollow-fibre membrane with integrated heat exchanger; authored in Blender)
const FIBRE_RINGS = 9, FIBRES = 1500;
function Oxygenator({ pos, mats, view, cut }: { pos: [number, number, number]; mats: Mats; view: AssemblyView; cut: THREE.Plane }) {
  const refs = { housing: useRef<THREE.Group>(null!), top: useRef<THREE.Group>(null!), bot: useRef<THREE.Group>(null!), potT: useRef<THREE.Group>(null!), potB: useRef<THREE.Group>(null!), bundle: useRef<THREE.Group>(null!) };
  const clip = view === 'cutaway' ? cut : null;
  const sleeve = useRef<THREE.Mesh>(null!);
  const fibre = useMemo(() => { const m = mats.potting.clone() as THREE.MeshStandardMaterial; m.color.set('#e8d5a8'); m.roughness = 0.55; m.side = THREE.DoubleSide; if (clip) { m.clippingPlanes = [clip]; m.clipShadows = true; } return m; }, [mats, clip]);
  useEffect(() => () => fibre.dispose(), [fibre]);
  // A textured sleeve represents the packed bundle at normal viewing distance.
  const bundleMap = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 32;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#cfc3a7';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let x = 0; x < canvas.width; x += 3) {
      ctx.fillStyle = x % 2 === 0 ? '#e5ddc8' : '#b4aa91';
      ctx.fillRect(x, 0, 1, canvas.height);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.repeat.x = 2;
    map.anisotropy = 4;
    return map;
  }, []);
  useEffect(() => () => bundleMap.dispose(), [bundleMap]);
  const nFibres = FIBRES_BY_TIER[useSyncExternalStore(subscribeTier, getTier)];
  const inst = useRef<THREE.InstancedMesh>(null!);   // individual fibres are drawn only in inspection views (cutaway / exploded); the textured oxy_core stands in otherwise (ChatGPT consult: hybrid)
  useEffect(() => { // deterministic fibre layout (not random): concentric rings of parallel hollow fibres between heat-exchanger core and shell
    const d = new THREE.Object3D(); let n = 0;
    for (let r = 0; r < FIBRE_RINGS; r++) {
      const rad = 0.0185 + (r / (FIBRE_RINGS - 1)) * (0.0395 - 0.0185); const cnt = Math.round(nFibres * rad / (0.0185 + 0.0395) * 2 / FIBRE_RINGS * 1.15);
      for (let i = 0; i < cnt && n < nFibres; i++, n++) { const a = (i / cnt) * Math.PI * 2 + r * 0.37; d.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad); d.rotation.set(0, 0, 0); d.updateMatrix(); inst.current.setMatrixAt(n, d.matrix); }
    }
    inst.current.count = n; inst.current.instanceMatrix.needsUpdate = true;
  }, [nFibres]);
  useFrame((_, dt) => {
    const travel = INSPECTION_TRAVEL.oxygenator;
    const exploded = view === 'exploded';
    const move = (position: THREE.Vector3, axis: 'y' | 'z', rest: number, offset: number) => {
      position[axis] = THREE.MathUtils.damp(position[axis], rest + (exploded ? offset : 0), 8, dt);
    };
    move(refs.housing.current.position, 'z', 0, travel.shell);
    move(refs.top.current.position, 'y', 0.1, travel.endCap);
    move(refs.bot.current.position, 'y', -0.1, -travel.endCap);
    move(refs.potT.current.position, 'y', 0.0885, travel.potting);
    move(refs.potB.current.position, 'y', -0.1025, -travel.potting);
    const exposeFibres = view !== 'assembled' || refs.housing.current.position.z > 0.003;
    inst.current.visible = exposeFibres;
    sleeve.current.visible = !exposeFibres;
  });
  return (
    <Part id="oxygenator" position={pos}>
      <group ref={refs.housing}><Glb file="oxy_shell" mats={mats} clip={clip} /></group>
      <group ref={refs.bundle}>
        <instancedMesh ref={inst} args={[undefined, undefined, FIBRES]} material={fibre} frustumCulled={false} visible={false}><cylinderGeometry args={[0.00048, 0.00048, 0.178, 6, 1]} /></instancedMesh>
        <mesh ref={sleeve}>
          <cylinderGeometry args={[0.039, 0.039, 0.176, 36, 1, true]} />
          <meshStandardMaterial map={bundleMap} roughness={0.62} side={THREE.DoubleSide} />
        </mesh>
        <Glb file="oxy_core" mats={mats} clip={clip} />
      </group>
      <group ref={refs.potT} position={[0, 0.0885, 0]}><Glb file="potting" mats={mats} clip={clip} /></group>
      <group ref={refs.potB} position={[0, -0.1025, 0]}><Glb file="potting" mats={mats} clip={clip} /></group>
      <group ref={refs.top} position={[0, 0.1, 0]}><Glb file="oxy_cap_top" mats={mats} clip={clip} /></group>
      <group ref={refs.bot} position={[0, -0.1, 0]}><Glb file="oxy_cap_bottom" mats={mats} clip={clip} /></group>
    </Part>
  );
}

// Static equipment markings at the surface of each physical sensor.
function SensorMark({ label, position, width, height }: {
  label: string; position: [number, number, number]; width: number; height: number;
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#183535';
    ctx.fillRect(0, 0, 192, 64);
    ctx.fillStyle = '#e4f3f0';
    ctx.font = '700 43px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 96, 33);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  }, [label]);
  useEffect(() => () => texture.dispose(), [texture]);
  return <mesh position={position}>
    <planeGeometry args={[width, height]} />
    <meshBasicMaterial map={texture} />
  </mesh>;
}

const PRESSURE_SLEEVE_PROFILE = [
  [TAP_BORE_RADIUS, -0.015], [0.0091, -0.015], [0.0091, 0.015], [TAP_BORE_RADIUS, 0.015], [TAP_BORE_RADIUS, -0.015],
].map(([x, y]) => new THREE.Vector2(x, y));

function PressureTap({ mats, label, roll }: { mats: Mats; label: string; roll: number }) {
  // Open sleeve around the blood line with an external pressure take-off.
  return <>
    <mesh material={mats.clearDense}>
      <latheGeometry args={[PRESSURE_SLEEVE_PROFILE, 28]} />
    </mesh>
    {[-0.011, 0.011].map((y) => <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.accent}>
      <torusGeometry args={[0.009, 0.0011, 8, 24]} />
    </mesh>)}
    <mesh position={[0, 0, 0.014]} rotation={[Math.PI / 2, 0, 0]} material={mats.steel}>
      <cylinderGeometry args={[0.0054, 0.0063, 0.012, 20]} />
    </mesh>
    <group rotation={[0, 0, roll]}>
      <group position={[0, 0, 0.050]} rotation={[-Math.PI / 2, 0, 0]}>
        <Glb file="transducer" mats={mats} />
      </group>
      <SensorMark label={label} position={[0, 0, 0.0615]} width={0.023} height={0.014} />
    </group>
  </>;
}

// ------------------------------------------------------------------ console with touchscreen, knob, alarm tower
function Console({ pos, mats }: { pos: [number, number, number]; mats: Mats }) {
  const sim = useSim();
  const tier = useSyncExternalStore(subscribeTier, getTier);
  const resolution = tier === 'efficient' ? 1 : 1.5;
  const display = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = SCREEN_WIDTH * resolution;
    canvas.height = SCREEN_HEIGHT * resolution;
    const context = canvas.getContext('2d')!;
    context.scale(resolution, resolution);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return { context, texture };
  }, [resolution]);
  const lamps = [useRef<THREE.MeshStandardMaterial>(null!), useRef<THREE.MeshStandardMaterial>(null!), useRef<THREE.MeshStandardMaterial>(null!)];
  const textureTime = useRef(-Infinity), blink = useRef(true), page = useRef<Page>('home');
  function paint() {
    const o = sim.latest;
    drawScreen(display.context, o, sim.engine.getInputs().controls, o.time - sim.t0, blink.current, sim.paused, page.current);
    display.texture.needsUpdate = true;
  }
  useEffect(() => {
    paint();
    return () => display.texture.dispose();
  }, [display, sim]);
  useFrame(({ clock }) => {
    const o = sim.latest, now = clock.elapsedTime;
    blink.current = Math.floor(now * 2) % 2 === 0;
    if (now - textureTime.current > 0.2) {
      textureTime.current = now;
      paint();
    }
    const act = o.alarms.filter((a) => a.active), un = act.filter((a) => !a.acknowledged);
    const lvl = (s: string) => (un.some((a) => a.severity === s) ? (blink.current ? 3 : 0.2) : act.some((a) => a.severity === s) ? 0.8 : 0.03);
    lamps[0].current.emissiveIntensity = lvl('critical'); lamps[1].current.emissiveIntensity = lvl('caution'); lamps[2].current.emissiveIntensity = lvl('advisory');
  });
  const ctl = sim.engine.getInputs().controls;
  return (
    <group position={pos}>
      <Part id="console">
        <Glb file="console_body" mats={mats} />
        <Glb file="console_fascia" mats={mats} />
        {/* alarm tower */}
        <mesh position={[0.17, 0.285, 0.03]} material={mats.steel}><cylinderGeometry args={[0.024, 0.026, 0.012, 32]} /></mesh>
        {(['#ff2d2d', '#ffb300', '#35b6ff'] as const).map((c, i) => (
          <mesh key={i} position={[0.17, 0.3 + i * 0.026, 0.03]}><cylinderGeometry args={[0.022, 0.022, 0.022, 32]} /><meshStandardMaterial ref={lamps[i]} color="#222" emissive={c} emissiveIntensity={0.03} roughness={0.25} /></mesh>
        ))}
      </Part>
      <Part id="touchscreen" position={[SCREEN_MOUNT.x, SCREEN_MOUNT.y, SCREEN_MOUNT.z]} rotation={[SCREEN_MOUNT.tilt, 0, 0]}>
        <Glb file="screen_frame" mats={mats} />
        <mesh position={[0, 0, SCREEN_MOUNT.faceOffset]} onClick={(e) => {
          e.stopPropagation(); if (!e.uv || e.delta > 5) return;
          // touch devices: a tap from far away only frames the console (buttons are small at that distance); the next tap presses
          const view = getView();
          if ((COARSE_POINTER || (e.nativeEvent as PointerEvent).pointerType === 'touch') && e.distance > 1.0 && (view.camera !== 'console' || view.focus)) {
            setView({ camera: 'console', selected: null, focus: false });
            return;
          }
          const act = touchHitUv(e.uv.x, e.uv.y, page.current); if (!act) return;
          if (act.startsWith('page-')) page.current = act.slice(5) as Page;
          else applyTouchAction({ getControls: () => sim.engine.getInputs().controls, setControls: (c) => sim.setControls(c), acknowledge: () => sim.acknowledge() }, act);
          paint();
        }}
          onPointerMove={(e) => { document.body.style.cursor = e.uv && touchHitUv(e.uv.x, e.uv.y, page.current) ? 'pointer' : 'auto'; }}
          onPointerOut={() => { document.body.style.cursor = 'auto'; }}><planeGeometry args={[SCREEN_MOUNT.width, SCREEN_MOUNT.height]} /><meshBasicMaterial map={display.texture} toneMapped={false} /></mesh>
      </Part>
      <Knob id="rpm-knob" position={[-0.06, -0.185, 0.15]} value={ctl.rpm} min={0} max={5000} sens={14} mats={mats} scale={1.15} onChange={(v) => sim.setControls({ rpm: Math.round(v / 10) * 10 })} />
      <Part id="ack" position={[0.17, -0.185, 0.15]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.steel}><cylinderGeometry args={[0.03, 0.03, 0.008, 40]} /></mesh>
        <mesh position={[0, 0, 0.012]} rotation={[Math.PI / 2, 0, 0]} onClick={(e) => { e.stopPropagation(); setView({ selected: 'ack' }); sim.acknowledge(); }}><cylinderGeometry args={[0.022, 0.022, 0.018, 40]} /><meshPhysicalMaterial color="#f0a000" roughness={0.3} clearcoat={0.8} emissive="#a06000" emissiveIntensity={0.25} /></mesh>
      </Part>
    </group>
  );
}

// ------------------------------------------------------------------ gas blender + flowmeter
function Blender({ pos, mats }: { pos: [number, number, number]; mats: Mats }) {
  const sim = useSim(); const ctl = sim.engine.getInputs().controls;
  const ball = useRef<THREE.Mesh>(null!);
  useFrame(() => { const c = sim.engine.getInputs().controls; const eff = sim.latest.alarms.find((a) => a.id === 'sweepLow') ? 0 : 1; void eff; const flow = sim.engine.getInputs().faults.sweepInterruption > 0.5 ? 0 : c.sweepLpm; ball.current.position.y = lerp(ball.current.position.y, -0.06 + clamp(flow / 15, 0, 1) * 0.12, 0.2); });
  return (
    <group position={pos}>
      <Part id="blender"><Glb file="blender_unit" mats={mats} /></Part>
      <Knob id="fdo2-knob" position={[-0.1, 0.0, 0.075]} value={ctl.fdo2} min={0.21} max={1} sens={0.0025} mats={mats} scale={0.8} onChange={(v) => sim.setControls({ fdo2: Math.round(v * 100) / 100 })} label={`FdO₂ ${(ctl.fdo2 * 100).toFixed(0)} %`} />
      <Knob id="sweep-knob" position={[0.0, 0.0, 0.075]} value={ctl.sweepLpm} min={0} max={15} sens={0.04} mats={mats} scale={0.8} onChange={(v) => sim.setControls({ sweepLpm: Math.round(v * 10) / 10 })} label={`SWEEP ${ctl.sweepLpm.toFixed(1)}`} />
      <Part id="flowmeter" position={[0.11, 0, 0.082]}>
        <Glb file="flowmeter_frame" mats={mats} />
        <mesh material={mats.clear}><cylinderGeometry args={[0.0135, 0.0105, 0.164, 28, 1, true]} /></mesh>
        <mesh ref={ball} position={[0, -0.06, 0]} material={mats.chrome} castShadow><sphereGeometry args={[0.0085, 24, 16]} /></mesh>
      </Part>
    </group>
  );
}

// ------------------------------------------------------------------ heater-cooler
function HeaterCooler({ pos, mats }: { pos: [number, number, number]; mats: Mats }) {
  const sim = useSim(); const ctl = sim.engine.getInputs().controls;
  return (
    <group position={pos}>
      <Part id="heater">
        <Glb file="heater" mats={mats} />
        <WaterSetpointDisplay />
      </Part>
      <Knob id="temp-knob" position={[-0.07, 0.02, 0.16]} value={ctl.waterTempC} min={10} max={42} sens={0.05} mats={mats} scale={0.8} onChange={(v) => sim.setControls({ waterTempC: Math.round(v * 2) / 2 })} label={`WATER ${ctl.waterTempC.toFixed(1)} °C`} />
    </group>
  );
}

function WaterSetpointDisplay() {
  const sim = useSim();
  const display = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 160;
    const context = canvas.getContext('2d')!;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return { context, texture, painted: NaN };
  }, []);
  useEffect(() => () => display.texture.dispose(), [display]);
  useFrame(() => {
    const value = sim.engine.getInputs().controls.waterTempC;
    if (Object.is(value, display.painted)) return;
    display.painted = value;
    const { context, texture } = display;
    context.fillStyle = '#112d2b';
    context.fillRect(0, 0, 384, 160);
    context.fillStyle = '#a6d3cb';
    context.font = '600 25px system-ui';
    context.fillText('WATER SETPOINT', 24, 42);
    context.fillStyle = '#f3fcfa';
    context.font = '700 67px system-ui';
    context.fillText(fmt(value, 1, '°C'), 24, 121);
    texture.needsUpdate = true;
  });
  return <mesh position={WATER_DISPLAY.position}>
    <planeGeometry args={[WATER_DISPLAY.width, WATER_DISPLAY.height]} />
    <meshBasicMaterial map={display.texture} toneMapped={false} />
  </mesh>;
}

// ------------------------------------------------------------------ patient interface: fictional venous access model with two cannulae
function Vessel({ pos, mats }: { pos: [number, number, number]; mats: Mats }) {
  const sim = useSim(); const g = useRef<THREE.Group>(null!);
  const tier = useSyncExternalStore(subscribeTier, getTier);
  useFrame(() => { const p = sim.latest.venousPatency; g.current.scale.x = lerp(g.current.scale.x, lerp(0.28, 1, clamp(p, 0, 1)), 0.25); });
  return (
    <group position={pos}>
      <Part id="vessel">
        <group ref={g}>
          <mesh><cylinderGeometry args={[0.052, 0.052, 0.5, 48, 1, true]} /><meshPhysicalMaterial color="#6f89c4" transparent opacity={0.35} roughness={0.35} transmission={tier === 'high' ? 0.5 : 0} thickness={0.01} side={THREE.DoubleSide} /></mesh>
        </group>
        {useView().labels && <Html wrapperClass="projected-label" position={[0, 0.34, 0]} center distanceFactor={1.0} style={{ pointerEvents: 'none' }}><Live sim={sim} fn={(o) => `Recirc. ${o.recirculationEffective == null ? '—' : fmt(100 * o.recirculationEffective, 0)} % · patency ${fmt(o.venousPatency, 2)}`} /></Html>}
        <mesh position={[0, 0.27, 0]} material={mats.rubber}><cylinderGeometry args={[0.06, 0.06, 0.02, 32]} /></mesh>
        <mesh position={[0, -0.27, 0]} material={mats.rubber}><cylinderGeometry args={[0.06, 0.06, 0.02, 32]} /></mesh>
      </Part>
    </group>
  );
}

// ------------------------------------------------------------------ whole machine
export function Machine() {
  const mats = useMaterials(); const sim = useSim(); const v = useView();
  const tier = useSyncExternalStore(subscribeTier, getTier);
  const assembly = getInspectionAssembly(v.selected, v.camera, v.focus);
  const pumpView = assemblyView('pump', assembly, v.cutaway, v.explode);
  const oxygenatorView = assemblyView('oxygenator', assembly, v.cutaway, v.explode);
  const gl = useThree((s) => s.gl); useEffect(() => { gl.localClippingEnabled = true; }, [gl]);
  const pumpPos: [number, number, number] = [-0.02, 1.28, 0.1];
  const cutOx = useMemo(() => new THREE.Plane(V3(0, 0, -1), 0.12), []), cutPump = useMemo(() => new THREE.Plane(V3(0, 0, -1), 0.125), []);
  // blood circuit paths
  const { drain, toOx, ret } = useMemo(() => makeCircuitCurves(), []);
  const at = (c: THREE.CatmullRomCurve3, u: number) => ({ p: c.getPointAt(u), t: c.getTangentAt(u) });
  const dClamp = at(drain, 0.18), rClamp = at(ret, 0.86);
  const ctl = sim.engine.getInputs().controls;
  const sensorCurves = { drain, toOx, ret };
  const bubbleMats = useMemo(() => ({ ...mats, led: mats.steelDark }), [mats]);
  const blood = (lines: Array<'pre' | 'post'>) => () => { const o = sim.latest; const s = lines[0] === 'pre' ? o.preOx.so2 : o.postOx.so2; return s ?? 0.7; };
  const root = useRef<THREE.Group>(null!);
  const focusId = v.focus ? v.selected : null;
  useEffect(() => { applyFocus(root.current, focusId); }, [focusId, v.look, pumpView, oxygenatorView, tier]);
  return (
    <group name="ecmo-workstation" ref={root}>
      <Part id="trolley"><Glb file="trolley" mats={mats} /></Part>
      <Part id="circuit-organizer"><Glb file="circuit_organizer" mats={mats} /></Part>
      <Console pos={[-0.35, 1.3, -0.06]} mats={mats} />
      <PumpHead pos={pumpPos} mats={mats} view={pumpView} cut={cutPump} />
      <Oxygenator pos={OXYGENATOR_POSITION} mats={mats} view={oxygenatorView} cut={cutOx} />
      <Blender pos={[-0.35, 0.73, 0.04]} mats={mats} />
      <HeaterCooler pos={HEATER_POSITION} mats={mats} />
      <Vessel pos={[1.07, 0.96, 0.0]} mats={mats} />
      {/* circuit */}
      <Part id="tubing"><Line curve={drain} so2Of={blood(['pre'])} mats={mats} /><Line curve={toOx} so2Of={blood(['pre'])} mats={mats} /><Line curve={ret} so2Of={blood(['post'])} mats={mats} /><Fittings curves={{ drain, toOx, ret }} mats={mats} /></Part>
      {/* cannulae into the vessel (authored with side holes; drainage cannula longer and wider) */}
      <Part id="drain-cannula" position={[0.9, 1.06, 0.0]} rotation={[0, 0, -Math.PI / 2]}><Glb file="cannula_drain" mats={mats} /></Part>
      <Part id="return-cannula" position={[0.9, 0.86, 0.0]} rotation={[0, 0, -Math.PI / 2]}><Glb file="cannula_return" mats={mats} /></Part>
      <WaterHoses visible={oxygenatorView !== 'exploded'} />
      {/* gas line */}
      <GasLine from={[-0.2, 0.78, 0.12]} to={[0.497, 1.068, 0.12]} mats={mats} />
      {PRESSURE_TAPS.map(({ id, limb, u, label, reading }) => {
        const mount = sensorMount(sensorCurves[limb], u);
        return <Part key={id} id={id} position={mount.position}>
          <group quaternion={mount.rotation}><PressureTap mats={mats} label={label} roll={mount.uprightRoll} /></group>
          {v.labels && <Html wrapperClass="projected-label" position={[0, 0.064, 0.053]} center distanceFactor={1.0} style={{ pointerEvents: 'none' }}><Live fn={(o) => `${label} ${fmt(o.sensed[reading], 0, 'mmHg')}`} sim={sim} /></Html>}
        </Part>;
      })}
      {RETURN_SENSORS.map(({ id, u }) => {
        const mount = sensorMount(ret, u);
        return <Part key={id} id={id} position={mount.position}>
          <group quaternion={mount.rotation} scale={PART_SCALE}>
            {id === 'flow-probe' ? <>
              <group rotation={[0, 0, -Math.PI / 2]}><Glb file="flow_probe" mats={mats} /></group>
              <SensorMark label="FLOW" position={[-0.010, 0, 0.0205]} width={0.018} height={0.013} />
            </> : <>
              <Glb file="bubble_detector" mats={bubbleMats} />
              <mesh position={[0, 0.009, 0.0175]} rotation={[Math.PI / 2, 0, 0]} material={mats.steel}>
                <cylinderGeometry args={[0.0066, 0.0066, 0.004, 24]} />
              </mesh>
              <BubbleLed />
              <SensorMark label="AIR" position={[0, -0.010, 0.0175]} width={0.020} height={0.012} />
            </>}
          </group>
          {v.labels && id === 'flow-probe' && <Html wrapperClass="projected-label" position={[0, 0.06, 0]} center distanceFactor={1.0} style={{ pointerEvents: 'none' }}><Live sim={sim} fn={(o) => `Q ${fmt(o.sensed.flowLpm, 2, 'L/min')}`} /></Html>}
        </Part>;
      })}
      <Clamp id="clamp-drain" at={dClamp.p} tangent={dClamp.t} closed={ctl.clampDrain} onToggle={() => sim.setControls({ clampDrain: !sim.engine.getInputs().controls.clampDrain })} mats={mats} />
      <Clamp id="clamp-return" at={rClamp.p} tangent={rClamp.t} closed={ctl.clampReturn} onToggle={() => sim.setControls({ clampReturn: !sim.engine.getInputs().controls.clampReturn })} mats={mats} />
    </group>
  );
}

function Live({ fn, sim }: { fn: (o: ReturnType<typeof useSim>['latest']) => string; sim: ReturnType<typeof useSim> }) {
  // drei <Html> mounts a separate React root, so context is not available: the controller is passed explicitly
  const [s, set] = useState('');
  useEffect(() => { const i = setInterval(() => set(fn(sim.latest)), 200); return () => clearInterval(i); }, [fn, sim]);
  return <div className="tag live">{s}</div>;
}
function BubbleLed() {
  const sim = useSim(); const m = useRef<THREE.MeshStandardMaterial>(null!);
  useFrame(() => { const a = sim.latest.alarms.find((x) => x.id === 'bubble'); m.current.emissiveIntensity = a?.active ? 2.5 : 0.1; m.current.emissive.set(a?.active ? '#ff2020' : '#20ff80'); });
  return <mesh position={[0, 0.009, 0.020]}><sphereGeometry args={[0.0044, 16, 10]} /><meshStandardMaterial ref={m} color="#111" emissive="#20ff80" emissiveIntensity={0.1} /></mesh>;
}
function WaterHoses({ visible }: { visible: boolean }) {
  const sim = useSim();
  const hoses = useMemo(() => {
    const { lower, upper } = makeWaterHoseCurves();
    return [
      new THREE.TubeGeometry(lower, 44, WATER_HOSE_RADIUS, 10, false),
      new THREE.TubeGeometry(upper, 52, WATER_HOSE_RADIUS, 10, false),
    ];
  }, []);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.33 }), []);
  const cool = useMemo(() => new THREE.Color('#6387a8'), []);
  const warm = useMemo(() => new THREE.Color('#d6a271'), []);
  useEffect(() => () => {
    hoses.forEach((hose) => hose.dispose());
    material.dispose();
  }, [hoses, material]);
  useFrame(() => {
    const setpoint = sim.engine.getInputs().controls.waterTempC;
    material.color.copy(cool).lerp(warm, clamp((setpoint - 10) / 32, 0, 1));
  });
  return <group visible={visible} dispose={null}>
    {hoses.map((geometry) => <mesh key={geometry.id} geometry={geometry} material={material} />)}
  </group>;
}
function GasLine({ from, to, mats }: { from: [number, number, number]; to: [number, number, number]; mats: Mats }) {
  const geo = useMemo(() => { const a = V3(...from), b = V3(...to); return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, a.clone().add(V3(0.1, 0.0, 0.08)), V3(0.3, 0.9, 0.2), b.clone().add(V3(-0.03, -0.03, 0.02)), b]), 60, 0.0045, 12, false); }, [from, to]);
  return <mesh geometry={geo} material={mats.tubing} />;
}
