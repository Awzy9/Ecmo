// Procedural ECMO console model. Every moving/changing element is bound to engine state (sim.latest) — nothing is decorative.
//   impeller angle  ← rpmActual (visual slow-motion factor VIS_RPM, linear in RPM)
//   blood particles ← flowLpm (visual speed linear in flow; reverse when flow < 0; stopped when clamped/zero)
//   blood colour    ← pre/post-oxygenator SO2 from the blood model
//   vein calibre    ← venousPatency, clamps ← control state, lamps/screens ← alarms and sensed values
import * as THREE from 'three';
import { useRef, useMemo, useState, useEffect, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RoundedBox, Html, useHelper } from '@react-three/drei';
import { useSim, useView, setView, getView } from '../sim/context.tsx';
import { useMaterials, type Mats } from './materials.tsx';
import { drawScreen } from './touchscreen.ts';
import { fmt } from '../format.ts';

export const VIS_RPM = 1 / 40; // visual slow-motion: impeller turns at RPM/40 so that it is visible (documented in ASSET_REGISTER.md)
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;

/** Clone of the clear-plastic material that is clipped by `plane` when cutaway is on. */
function useClear(mats: Mats, plane: THREE.Plane, cutaway: boolean) {
  return useMemo(() => { const m = mats.clear.clone(); m.side = THREE.DoubleSide; m.clippingPlanes = cutaway ? [plane] : null; m.clipShadows = true; m.needsUpdate = true; return m; }, [mats, plane, cutaway]);
}
// ------------------------------------------------------------------ selectable wrapper
function Part({ id, position, children, rotation }: { id: string; position?: [number, number, number]; rotation?: [number, number, number]; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null!);
  const v = useView();
  useHelper((v.selected === id || v.hovered === id ? ref : { current: null }) as any, THREE.BoxHelper, v.selected === id ? '#4dd0ff' : '#ffd84d');
  return (
    <group ref={ref} position={position} rotation={rotation}
      onClick={(e) => { e.stopPropagation(); setView({ selected: id }); }}
      onPointerOver={(e) => { e.stopPropagation(); if (getView().hovered !== id) setView({ hovered: id }); document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { if (getView().hovered === id) setView({ hovered: null }); document.body.style.cursor = 'auto'; }}>
      {children}
    </group>
  );
}

// ------------------------------------------------------------------ rotary knob (drag to change)
function Knob({ id, position, value, min, max, sens, onChange, mats, radius = 0.032, label }: { id: string; position: [number, number, number]; value: number; min: number; max: number; sens: number; onChange: (v: number) => void; mats: Mats; radius?: number; label?: string }) {
  const controls = useThree((s) => s.controls) as any;
  const drag = useRef<{ x: number; v: number } | null>(null);
  const ang = lerp(2.35, -2.35, clamp((value - min) / (max - min), 0, 1));
  const ridges = useMemo(() => Array.from({ length: 28 }, (_, i) => (i / 28) * Math.PI * 2), []);
  return (
    <Part id={id} position={position}>
      <group rotation={[Math.PI / 2, 0, 0]}>
        <mesh material={mats.steel}><cylinderGeometry args={[radius * 1.28, radius * 1.34, 0.006, 48]} /></mesh>
      </group>
      <group
        onPointerDown={(e) => { e.stopPropagation(); (e.target as any).setPointerCapture?.(e.pointerId); drag.current = { x: e.clientX, v: value }; if (controls) controls.enabled = false; }}
        onPointerMove={(e) => { if (!drag.current) return; const dx = e.clientX - drag.current.x; onChange(clamp(drag.current.v + dx * sens * (e.shiftKey ? 0.2 : 1), min, max)); }}
        onPointerUp={(e) => { drag.current = null; (e.target as any).releasePointerCapture?.(e.pointerId); if (controls) controls.enabled = true; }}>
        <group rotation={[Math.PI / 2, 0, ang]}>
          <mesh position={[0, 0.02, 0]} material={mats.bodyDark} castShadow><cylinderGeometry args={[radius, radius * 1.08, 0.034, 56]} /></mesh>
          {ridges.map((a, i) => (<mesh key={i} position={[Math.cos(a) * radius * 1.04, 0.02, Math.sin(a) * radius * 1.04]} rotation={[0, -a, 0]} material={mats.bodyDark}><boxGeometry args={[0.004, 0.034, 0.003]} /></mesh>))}
          <mesh position={[0, 0.0385, 0]} material={mats.aluminium}><cylinderGeometry args={[radius * 0.82, radius * 0.82, 0.004, 48]} /></mesh>
          <mesh position={[radius * 0.52, 0.042, 0]} material={mats.chrome}><boxGeometry args={[radius * 0.5, 0.003, 0.006]} /></mesh>
        </group>
      </group>
      {label && <Html position={[0, -radius * 1.7, 0.01]} center distanceFactor={1.0} style={{ pointerEvents: 'none' }}><div className="tag">{label}</div></Html>}
    </Part>
  );
}

// ------------------------------------------------------------------ tubing with blood + flow particles
function Line({ curve, so2Of, mats, radius = 0.0095, count = 38 }: { curve: THREE.CatmullRomCurve3; so2Of: () => number; mats: Mats; radius?: number; count?: number }) {
  const sim = useSim();
  const geoOuter = useMemo(() => new THREE.TubeGeometry(curve, 160, radius, 20, false), [curve, radius]);
  const geoInner = useMemo(() => new THREE.TubeGeometry(curve, 160, radius * 0.78, 16, false), [curve, radius]);
  const inner = useRef<THREE.MeshStandardMaterial>(null!), inst = useRef<THREE.InstancedMesh>(null!), phase = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const dark = useMemo(() => new THREE.Color('#3d0612'), []), bright = useMemo(() => new THREE.Color('#c1121f'), []);
  useFrame((_, dt) => {
    const o = sim.latest, s = clamp(so2Of(), 0, 1);
    inner.current.color.copy(dark).lerp(bright, clamp((s - 0.3) / 0.7, 0, 1));
    if (!sim.paused) phase.current = (phase.current + o.flowLpm * 0.07 * dt * (sim.speed > 1 ? 1 : 1)) % 1;
    for (let i = 0; i < count; i++) { const u = (((i / count + phase.current) % 1) + 1) % 1; curve.getPointAt(u, dummy.position); dummy.scale.setScalar(1); dummy.updateMatrix(); inst.current.setMatrixAt(i, dummy.matrix); }
    inst.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <mesh geometry={geoOuter} material={mats.tubing} />
      <mesh geometry={geoInner}><meshStandardMaterial ref={inner} roughness={0.32} metalness={0} /></mesh>
      <instancedMesh ref={inst} args={[undefined, undefined, count]}><sphereGeometry args={[radius * 0.5, 10, 8]} /><meshStandardMaterial color="#ffb3b3" emissive="#802020" emissiveIntensity={0.35} roughness={0.3} transparent opacity={0.55} /></instancedMesh>
    </group>
  );
}

// ------------------------------------------------------------------ clamp (clickable)
function Clamp({ id, at, tangent, closed, onToggle, mats }: { id: string; at: THREE.Vector3; tangent: THREE.Vector3; closed: boolean; onToggle: () => void; mats: Mats }) {
  const q = useMemo(() => new THREE.Quaternion().setFromUnitVectors(V3(0, 0, 1), tangent.clone().normalize()), [tangent]);
  const handle = useRef<THREE.Group>(null!);
  useFrame(() => { handle.current.rotation.z = lerp(handle.current.rotation.z, closed ? 0 : 0.9, 0.2); });
  return (
    <Part id={id} position={at.toArray() as [number, number, number]}>
      <group quaternion={q} onClick={(e) => { e.stopPropagation(); setView({ selected: id }); onToggle(); }}>
        <RoundedBox args={[0.05, 0.034, 0.028]} radius={0.004} smoothness={4} material={mats.accent} castShadow />
        <mesh position={[0, 0, 0]} material={closed ? mats.rubber : mats.steel}><boxGeometry args={[0.052, closed ? 0.002 : 0.014, 0.01]} /></mesh>
        <group ref={handle} position={[0.03, 0.012, 0]}><mesh position={[0.025, 0.012, 0]} material={mats.bodyDark}><boxGeometry args={[0.05, 0.008, 0.018]} /></mesh></group>
      </group>
    </Part>
  );
}

// ------------------------------------------------------------------ pump head (magnetically coupled centrifugal, generic)
function PumpHead({ pos, mats, explode, cut, cutaway }: { pos: [number, number, number]; mats: Mats; explode: number; cut: THREE.Plane; cutaway: boolean }) {
  const sim = useSim(); const clear = useClear(mats, cut, cutaway);
  const imp = useRef<THREE.Group>(null!), cover = useRef<THREE.Group>(null!), impW = useRef<THREE.Group>(null!), rotor = useRef<THREE.Group>(null!);
  const angle = useRef(0);
  const vanes = useMemo(() => Array.from({ length: 6 }, (_, i) => (i / 6) * Math.PI * 2), []);
  useFrame((_, dt) => {
    if (!sim.paused) angle.current += (sim.latest.rpmActual / 60) * Math.PI * 2 * VIS_RPM * dt;
    imp.current.rotation.z = angle.current; rotor.current.rotation.z = angle.current;
    cover.current.position.z = lerp(cover.current.position.z, explode * 0.13, 0.12);
    impW.current.position.z = lerp(impW.current.position.z, explode * 0.065, 0.12);
    rotor.current.position.z = lerp(rotor.current.position.z, -explode * 0.07, 0.12);
  });
  const clip = cutaway ? ({ clippingPlanes: [cut], clipShadows: true, side: THREE.DoubleSide }) : {};
  return (
    <Part id="pump" position={pos}>
      {/* drive base with magnet coupling */}
      <mesh position={[0, 0, -0.02]} rotation={[Math.PI / 2, 0, 0]} material={mats.aluminium} castShadow><cylinderGeometry args={[0.064, 0.07, 0.04, 64]} /></mesh>
      <group ref={rotor}><mesh position={[0, 0, 0.002]} rotation={[Math.PI / 2, 0, 0]} material={mats.steel}><cylinderGeometry args={[0.04, 0.04, 0.006, 40]} /></mesh>
        {vanes.map((a, i) => <mesh key={i} position={[Math.cos(a) * 0.026, Math.sin(a) * 0.026, 0.006]} material={mats.chrome}><boxGeometry args={[0.012, 0.012, 0.008]} /></mesh>)}</group>
      {/* housing (clear polycarbonate-like) — front cover moves in exploded view */}
      <group ref={cover}>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.022]}><cylinderGeometry args={[0.055, 0.055, 0.034, 64, 1, true]} /><primitive object={clear} attach="material" /></mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.039]}><cylinderGeometry args={[0.055, 0.052, 0.004, 64]} /><primitive object={clear} attach="material" /></mesh>
        {/* axial inlet port (to front) */}
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.056]} material={mats.body}><cylinderGeometry args={[0.0125, 0.0125, 0.034, 28]} /></mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.0745]} material={mats.body}><cylinderGeometry args={[0.0145, 0.0125, 0.007, 28]} /></mesh>
        {/* tangential outlet downward */}
        <mesh position={[0.0, -0.062, 0.022]} material={mats.body}><cylinderGeometry args={[0.0115, 0.0115, 0.036, 28]} /></mesh>
      </group>
      {/* impeller */}
      <group ref={impW} position={[0, 0, 0]}>
        <group ref={imp}>
          <mesh position={[0, 0, 0.012]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.046, 0.046, 0.004, 48]} /><meshStandardMaterial color="#d6dde3" roughness={0.3} {...clip} /></mesh>
          {vanes.map((a, i) => (<mesh key={i} position={[Math.cos(a) * 0.026, Math.sin(a) * 0.026, 0.02]} rotation={[0, 0, a + 0.5]}><boxGeometry args={[0.032, 0.004, 0.017]} /><meshStandardMaterial color="#e6ecf0" roughness={0.3} {...clip} /></mesh>))}
          <mesh position={[0, 0, 0.022]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.009, 0.009, 0.024, 24]} /><meshStandardMaterial color="#f1f4f6" roughness={0.3} {...clip} /></mesh>
        </group>
      </group>
    </Part>
  );
}

// ------------------------------------------------------------------ oxygenator (hollow-fibre membrane with integrated heat exchanger)
function Oxygenator({ pos, mats, explode, cut, cutaway }: { pos: [number, number, number]; mats: Mats; explode: number; cut: THREE.Plane; cutaway: boolean }) {
  const clear = useClear(mats, cut, cutaway);
  const refs = { housing: useRef<THREE.Group>(null!), top: useRef<THREE.Group>(null!), bot: useRef<THREE.Group>(null!), potT: useRef<THREE.Group>(null!), potB: useRef<THREE.Group>(null!) };
  const fiberTex = useMemo(() => { const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d')!; g.fillStyle = '#f3e6c8'; g.fillRect(0, 0, 128, 256); g.strokeStyle = '#b38b4d'; g.lineWidth = 1; for (let x = 0; x < 128; x += 3) { g.beginPath(); g.moveTo(x + Math.random(), 0); g.lineTo(x + Math.random(), 256); g.stroke(); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 1); t.colorSpace = THREE.SRGBColorSpace; return t; }, []);
  useFrame(() => {
    const e = explode, L = 0.12;
    refs.housing.current.position.z = lerp(refs.housing.current.position.z, e * 0.16, L);
    refs.top.current.position.y = lerp(refs.top.current.position.y, e * 0.12, L); refs.bot.current.position.y = lerp(refs.bot.current.position.y, -e * 0.12, L);
    refs.potT.current.position.y = lerp(refs.potT.current.position.y, e * 0.055, L); refs.potB.current.position.y = lerp(refs.potB.current.position.y, -e * 0.055, L);
  });
  const clip = cutaway ? ({ clippingPlanes: [cut], clipShadows: true, side: THREE.DoubleSide }) : {};
  return (
    <Part id="oxygenator" position={pos}>
      <group ref={refs.housing}>
        <mesh><cylinderGeometry args={[0.047, 0.047, 0.2, 64, 1, true]} /><primitive object={clear} attach="material" /></mesh>
      </group>
      <mesh><cylinderGeometry args={[0.036, 0.036, 0.19, 56]} /><meshStandardMaterial map={fiberTex} roughness={0.8} {...clip} /></mesh>
      {/* integrated heat-exchanger core */}
      <mesh><cylinderGeometry args={[0.014, 0.014, 0.2, 32]} /><meshStandardMaterial color="#9fb7c9" metalness={0.8} roughness={0.35} {...clip} /></mesh>
      <group ref={refs.potT} position={[0, 0.0, 0]}><mesh position={[0, 0.09, 0]} material={mats.potting}><cylinderGeometry args={[0.04, 0.04, 0.014, 48]} /></mesh></group>
      <group ref={refs.potB}><mesh position={[0, -0.09, 0]} material={mats.potting}><cylinderGeometry args={[0.04, 0.04, 0.014, 48]} /></mesh></group>
      <group ref={refs.top}>
        <mesh position={[0, 0.113, 0]} material={mats.body} castShadow><cylinderGeometry args={[0.052, 0.05, 0.03, 64]} /></mesh>
        <mesh position={[0.0, 0.126, 0]} rotation={[0, 0, 0]} material={mats.accent}><cylinderGeometry args={[0.02, 0.02, 0.012, 32]} /></mesh>
        <mesh position={[0, 0.113, 0.062]} rotation={[Math.PI / 2, 0, 0]} material={mats.body}><cylinderGeometry args={[0.007, 0.007, 0.03, 20]} /></mesh>
      </group>
      <group ref={refs.bot}>
        <mesh position={[0, -0.113, 0]} material={mats.body} castShadow><cylinderGeometry args={[0.05, 0.052, 0.03, 64]} /></mesh>
        <mesh position={[0, -0.113, -0.062]} rotation={[Math.PI / 2, 0, 0]} material={mats.body}><cylinderGeometry args={[0.007, 0.007, 0.03, 20]} /></mesh>
        <mesh position={[0.0, -0.13, 0]} material={mats.accent}><cylinderGeometry args={[0.014, 0.014, 0.02, 24]} /></mesh>
      </group>
      {/* side water ports (heat exchanger) */}
      <mesh position={[0.055, -0.085, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.steel}><cylinderGeometry args={[0.006, 0.006, 0.03, 18]} /></mesh>
      <mesh position={[0.055, 0.085, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.steel}><cylinderGeometry args={[0.006, 0.006, 0.03, 18]} /></mesh>
    </Part>
  );
}

// ------------------------------------------------------------------ console with touchscreen, knob, alarm tower
function Console({ pos, mats }: { pos: [number, number, number]; mats: Mats }) {
  const sim = useSim();
  const tex = useMemo(() => { const c = document.createElement('canvas'); c.width = 730; c.height = 500; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }, []);
  const lamps = [useRef<THREE.MeshStandardMaterial>(null!), useRef<THREE.MeshStandardMaterial>(null!), useRef<THREE.MeshStandardMaterial>(null!)];
  const t0 = useRef(0), blink = useRef(true);
  useFrame(({ clock }) => {
    const o = sim.latest, now = clock.elapsedTime;
    blink.current = Math.floor(now * 2) % 2 === 0;
    if (now - t0.current > 0.2) { // 5 Hz redraw of the display from engine outputs
      t0.current = now; const ctl = sim.engine.getInputs().controls;
      drawScreen((tex.image as HTMLCanvasElement).getContext('2d')!, 730, 500, { ...o, time: o.time - sim.t0 }, ctl.rpm, ctl.sweepLpm, ctl.fdo2, ctl.waterTempC, blink.current, sim.paused); tex.needsUpdate = true;
    }
    const act = o.alarms.filter((a) => a.active), un = act.filter((a) => !a.acknowledged);
    const lvl = (s: string) => (un.some((a) => a.severity === s) ? (blink.current ? 3 : 0.2) : act.some((a) => a.severity === s) ? 0.8 : 0.03);
    lamps[0].current.emissiveIntensity = lvl('critical'); lamps[1].current.emissiveIntensity = lvl('caution'); lamps[2].current.emissiveIntensity = lvl('advisory');
  });
  const ctl = sim.engine.getInputs().controls;
  return (
    <group position={pos}>
      <Part id="console">
        <RoundedBox args={[0.5, 0.56, 0.3]} radius={0.02} smoothness={5} material={mats.body} castShadow receiveShadow />
        <RoundedBox args={[0.5, 0.1, 0.31]} radius={0.015} smoothness={4} position={[0, -0.22, 0]} material={mats.bodyDark} />
        {/* alarm tower */}
        {(['#ff2d2d', '#ffb300', '#35b6ff'] as const).map((c, i) => (
          <mesh key={i} position={[0.17, 0.3 + i * 0.026, -0.03]}><cylinderGeometry args={[0.022, 0.022, 0.022, 32]} /><meshStandardMaterial ref={lamps[i]} color="#222" emissive={c} emissiveIntensity={0.03} roughness={0.25} /></mesh>
        ))}
        <mesh position={[0.17, 0.285, -0.03]} material={mats.steel}><cylinderGeometry args={[0.024, 0.026, 0.012, 32]} /></mesh>
      </Part>
      <Part id="touchscreen" position={[0, 0.07, 0.13]} rotation={[-0.2, 0, 0]}>
        <RoundedBox args={[0.42, 0.29, 0.03]} radius={0.012} smoothness={4} material={mats.bodyDark} castShadow />
        <mesh position={[0, 0, 0.0155]}><planeGeometry args={[0.385, 0.2634]} /><meshBasicMaterial map={tex} toneMapped={false} /></mesh>
      </Part>
      <Knob id="rpm-knob" position={[-0.06, -0.185, 0.168]} value={ctl.rpm} min={0} max={5000} sens={14} mats={mats} radius={0.034} onChange={(v) => sim.setControls({ rpm: Math.round(v / 10) * 10 })} label="PUMP SPEED" />
      <Part id="ack" position={[0.17, -0.185, 0.16]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.steel}><cylinderGeometry args={[0.03, 0.03, 0.008, 40]} /></mesh>
        <mesh position={[0, 0, 0.012]} rotation={[Math.PI / 2, 0, 0]} onClick={(e) => { e.stopPropagation(); setView({ selected: 'ack' }); sim.acknowledge(); }}><cylinderGeometry args={[0.022, 0.022, 0.018, 40]} /><meshPhysicalMaterial color="#f0a000" roughness={0.3} clearcoat={0.8} emissive="#a06000" emissiveIntensity={0.25} /></mesh>
        <Html position={[0, -0.05, 0.01]} center distanceFactor={1.0} style={{ pointerEvents: 'none' }}><div className="tag">ALARM ACK</div></Html>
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
      <Part id="blender">
        <RoundedBox args={[0.34, 0.2, 0.15]} radius={0.015} smoothness={4} material={mats.body} castShadow />
        <mesh position={[0, 0.104, 0]} material={mats.accent}><boxGeometry args={[0.34, 0.012, 0.15]} /></mesh>
      </Part>
      <Knob id="fdo2-knob" position={[-0.1, 0.0, 0.078]} value={ctl.fdo2} min={0.21} max={1} sens={0.0025} mats={mats} radius={0.027} onChange={(v) => sim.setControls({ fdo2: Math.round(v * 100) / 100 })} label={`FdO₂ ${(ctl.fdo2 * 100).toFixed(0)} %`} />
      <Knob id="sweep-knob" position={[0.0, 0.0, 0.078]} value={ctl.sweepLpm} min={0} max={15} sens={0.04} mats={mats} radius={0.027} onChange={(v) => sim.setControls({ sweepLpm: Math.round(v * 10) / 10 })} label={`SWEEP ${ctl.sweepLpm.toFixed(1)}`} />
      <Part id="flowmeter" position={[0.11, 0, 0.082]}>
        <mesh material={mats.clear}><cylinderGeometry args={[0.014, 0.014, 0.16, 28, 1, true]} /></mesh>
        <mesh position={[0, 0.082, 0]} material={mats.steel}><cylinderGeometry args={[0.016, 0.016, 0.008, 28]} /></mesh>
        <mesh position={[0, -0.082, 0]} material={mats.steel}><cylinderGeometry args={[0.016, 0.016, 0.008, 28]} /></mesh>
        <mesh ref={ball} position={[0, -0.06, 0]} material={mats.chrome}><sphereGeometry args={[0.0085, 24, 16]} /></mesh>
        {Array.from({ length: 6 }, (_, i) => <mesh key={i} position={[0.019, -0.06 + i * 0.024, 0]} material={mats.bodyDark}><boxGeometry args={[0.008, 0.0015, 0.004]} /></mesh>)}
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
        <RoundedBox args={[0.3, 0.22, 0.32]} radius={0.015} smoothness={4} material={mats.body} castShadow receiveShadow />
        <mesh position={[0, 0.116, 0]} material={mats.bodyDark}><boxGeometry args={[0.26, 0.012, 0.28]} /></mesh>
        <mesh position={[0.05, 0.11, 0.1]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.08, 0.04]} /><meshBasicMaterial color="#05090d" /></mesh>
      </Part>
      <Knob id="temp-knob" position={[-0.07, 0.0, 0.168]} value={ctl.waterTempC} min={10} max={42} sens={0.05} mats={mats} radius={0.028} onChange={(v) => sim.setControls({ waterTempC: Math.round(v * 2) / 2 })} label={`WATER ${ctl.waterTempC.toFixed(1)} °C`} />
    </group>
  );
}

// ------------------------------------------------------------------ patient interface: fictional venous access model with two cannulae
function Vessel({ pos, mats }: { pos: [number, number, number]; mats: Mats }) {
  const sim = useSim(); const g = useRef<THREE.Group>(null!);
  useFrame(() => { const p = sim.latest.venousPatency; g.current.scale.x = lerp(g.current.scale.x, lerp(0.28, 1, clamp(p, 0, 1)), 0.25); });
  return (
    <group position={pos}>
      <Part id="vessel">
        <group ref={g}>
          <mesh><cylinderGeometry args={[0.052, 0.052, 0.5, 48, 1, true]} /><meshPhysicalMaterial color="#6f89c4" transparent opacity={0.35} roughness={0.35} transmission={0.5} thickness={0.01} side={THREE.DoubleSide} /></mesh>
        </group>
        <mesh position={[0, 0.27, 0]} material={mats.rubber}><cylinderGeometry args={[0.06, 0.06, 0.02, 32]} /></mesh>
        <mesh position={[0, -0.27, 0]} material={mats.rubber}><cylinderGeometry args={[0.06, 0.06, 0.02, 32]} /></mesh>
      </Part>
    </group>
  );
}

// ------------------------------------------------------------------ whole machine
export function Machine() {
  const mats = useMaterials(); const sim = useSim(); const v = useView();
  const explode = useRef(0), [ex, setEx] = useState(0);
  useFrame(() => { explode.current = lerp(explode.current, getView().explode ? 1 : 0, 0.08); const r = Math.round(explode.current * 100) / 100; if (r !== ex) setEx(r); });
  const gl = useThree((s) => s.gl); useEffect(() => { gl.localClippingEnabled = true; }, [gl]);
  const oxPos: [number, number, number] = [0.42, 1.18, 0.12], pumpPos: [number, number, number] = [-0.02, 1.28, 0.1];
  const cutOx = useMemo(() => new THREE.Plane(V3(0, 0, -1), 0.12), []), cutPump = useMemo(() => new THREE.Plane(V3(0, 0, -1), 0.125), []);
  // blood circuit paths
  const drain = useMemo(() => new THREE.CatmullRomCurve3([V3(0.99, 1.06, 0.03), V3(0.86, 1.03, 0.2), V3(0.62, 0.99, 0.26), V3(0.32, 1.0, 0.27), V3(0.1, 1.12, 0.28), V3(-0.02, 1.27, 0.25), V3(-0.02, 1.28, 0.19)], false, 'catmullrom', 0.5), []);
  const toOx = useMemo(() => new THREE.CatmullRomCurve3([V3(-0.02, 1.215, 0.122), V3(-0.02, 1.16, 0.19), V3(0.12, 1.04, 0.21), V3(0.3, 1.0, 0.15), V3(0.42, 1.0, 0.12), V3(0.42, 1.04, 0.12)], false, 'catmullrom', 0.5), []);
  const ret = useMemo(() => new THREE.CatmullRomCurve3([V3(0.42, 1.31, 0.12), V3(0.42, 1.4, 0.12), V3(0.6, 1.44, 0.1), V3(0.8, 1.36, 0.07), V3(0.93, 1.12, 0.04), V3(0.99, 0.86, 0.03)], false, 'catmullrom', 0.5), []);
  const at = (c: THREE.CatmullRomCurve3, u: number) => ({ p: c.getPointAt(u), t: c.getTangentAt(u) });
  const dClamp = at(drain, 0.18), rClamp = at(ret, 0.86), p1 = at(drain, 0.82), p2 = at(toOx, 0.55), p3 = at(ret, 0.2), fp = at(ret, 0.52), bd = at(ret, 0.68);
  const ctl = sim.engine.getInputs().controls;
  const bar = (p: THREE.Vector3, id: string, lab: (o: typeof sim.latest) => string) => (
    <Part id={id} position={p.toArray() as [number, number, number]}>
      <RoundedBox args={[0.03, 0.03, 0.03]} radius={0.004} smoothness={3} material={mats.bodyDark} castShadow />
      <mesh position={[0, 0.02, 0]} material={mats.steel}><cylinderGeometry args={[0.006, 0.006, 0.014, 16]} /></mesh>
      {v.labels && <Html position={[0, 0.055, 0]} center distanceFactor={1.0} style={{ pointerEvents: 'none' }}><Live fn={lab} sim={sim} /></Html>}
    </Part>
  );
  const blood = (lines: Array<'pre' | 'post'>) => () => { const o = sim.latest; const s = lines[0] === 'pre' ? o.preOx.so2 : o.postOx.so2; return s ?? 0.7; };
  return (
    <group>
      {/* trolley */}
      <Part id="trolley">
        <RoundedBox args={[1.55, 0.06, 0.66]} radius={0.02} smoothness={4} position={[0.38, 0.3, 0]} material={mats.body} castShadow receiveShadow />
        <RoundedBox args={[1.5, 0.04, 0.62]} radius={0.015} smoothness={4} position={[0.38, 0.16, 0]} material={mats.bodyDark} />
        {[[-0.35, -0.27], [-0.35, 0.27], [1.1, -0.27], [1.1, 0.27]].map(([x, z], i) => (
          <group key={i} position={[x, 0, z]}>
            <mesh position={[0, 0.07, 0]} material={mats.steel}><cylinderGeometry args={[0.012, 0.012, 0.1, 16]} /></mesh>
            <mesh position={[0, 0.05, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.rubber} castShadow><cylinderGeometry args={[0.05, 0.05, 0.03, 32]} /></mesh>
          </group>
        ))}
        <mesh position={[-0.35, 0.95, -0.23]} material={mats.aluminium} castShadow><cylinderGeometry args={[0.028, 0.028, 1.36, 36]} /></mesh>
        <mesh position={[0.42, 0.9, -0.1]} material={mats.aluminium} castShadow><cylinderGeometry args={[0.014, 0.014, 1.2, 24]} /></mesh>
        <mesh position={[0.75, 0.55, -0.28]} material={mats.aluminium}><cylinderGeometry args={[0.014, 0.014, 0.5, 24]} /></mesh>
      </Part>
      <Console pos={[-0.35, 1.3, -0.06]} mats={mats} />
      <PumpHead pos={pumpPos} mats={mats} explode={ex} cut={cutPump} cutaway={v.cutaway} />
      <Oxygenator pos={oxPos} mats={mats} explode={ex} cut={cutOx} cutaway={v.cutaway} />
      <Blender pos={[-0.35, 0.73, 0.04]} mats={mats} />
      <HeaterCooler pos={[0.75, 0.43, 0.0]} mats={mats} />
      <Vessel pos={[1.07, 0.96, 0.0]} mats={mats} />
      {/* circuit */}
      <Part id="tubing"><Line curve={drain} so2Of={blood(['pre'])} mats={mats} /><Line curve={toOx} so2Of={blood(['pre'])} mats={mats} /><Line curve={ret} so2Of={blood(['post'])} mats={mats} /></Part>
      {/* cannulae into the vessel */}
      <Part id="drain-cannula"><mesh position={[1.04, 1.06, 0.02]} rotation={[0, 0, Math.PI / 2]} material={mats.clear}><cylinderGeometry args={[0.011, 0.007, 0.1, 24]} /></mesh><mesh position={[1.1, 1.06, 0.02]} rotation={[0, 0, Math.PI / 2]} material={mats.accent}><cylinderGeometry args={[0.0095, 0.0095, 0.012, 24]} /></mesh></Part>
      <Part id="return-cannula"><mesh position={[1.04, 0.86, 0.02]} rotation={[0, 0, Math.PI / 2]} material={mats.clear}><cylinderGeometry args={[0.009, 0.006, 0.1, 24]} /></mesh></Part>
      {/* water hoses (colour from heater-cooler set-point) */}
      <WaterHose from={[0.8, 0.5, 0.0]} to={[0.475, 1.095, 0.12]} mats={mats} hot={false} />
      <WaterHose from={[0.7, 0.5, 0.02]} to={[0.475, 1.265, 0.12]} mats={mats} hot />
      {/* gas line */}
      <GasLine from={[-0.2, 0.78, 0.12]} to={[0.42, 1.06, 0.182]} mats={mats} />
      {/* sensors and safety */}
      {bar(p1.p, 'sensor-p1', (o) => `P1 ${fmt(o.sensed.drainagePressure, 0)}`)}
      {bar(p2.p, 'sensor-p2', (o) => `P2 ${fmt(o.sensed.preOxPressure, 0)}`)}
      {bar(p3.p, 'sensor-p3', (o) => `P3 ${fmt(o.sensed.postOxPressure, 0)}`)}
      <Part id="flow-probe" position={fp.p.toArray() as [number, number, number]}><RoundedBox args={[0.04, 0.04, 0.034]} radius={0.006} smoothness={3} material={mats.accent} />{v.labels && <Html position={[0, 0.06, 0]} center distanceFactor={1.0} style={{ pointerEvents: 'none' }}><Live sim={sim} fn={(o) => `Q ${fmt(o.sensed.flowLpm, 2)} L/min`} /></Html>}</Part>
      <Part id="bubble" position={bd.p.toArray() as [number, number, number]}><RoundedBox args={[0.034, 0.034, 0.03]} radius={0.005} smoothness={3} material={mats.bodyDark} /><BubbleLed mats={mats} /></Part>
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
function BubbleLed({ mats }: { mats: Mats }) {
  const sim = useSim(); const m = useRef<THREE.MeshStandardMaterial>(null!);
  useFrame(() => { const a = sim.latest.alarms.find((x) => x.id === 'bubble'); m.current.emissiveIntensity = a?.active ? 2.5 : 0.1; m.current.emissive.set(a?.active ? '#ff2020' : '#20ff80'); });
  return <mesh position={[0, 0.0, 0.017]}><sphereGeometry args={[0.005, 12, 10]} /><meshStandardMaterial ref={m} color="#111" emissive="#20ff80" emissiveIntensity={0.1} /></mesh>;
}
function WaterHose({ from, to, mats, hot }: { from: [number, number, number]; to: [number, number, number]; mats: Mats; hot: boolean }) {
  const sim = useSim(); const m = useRef<THREE.MeshStandardMaterial>(null!);
  const geo = useMemo(() => { const a = V3(...from), b = V3(...to); const mid = a.clone().lerp(b, 0.5).add(V3(hot ? 0.12 : 0.18, 0, hot ? -0.08 : 0.06)); return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, a.clone().add(V3(0, 0.08, 0)), mid, b.clone().add(V3(0.06, 0, 0)), b]), 60, 0.007, 12, false); }, [from, to, hot]);
  useFrame(() => { const t = sim.engine.getInputs().controls.waterTempC; m.current.color.set('#2f6fe0').lerp(new THREE.Color('#e04a2f'), clamp((t - 10) / 32, 0, 1)); });
  return <mesh geometry={geo}><meshStandardMaterial ref={m} roughness={0.5} /></mesh>;
}
function GasLine({ from, to, mats }: { from: [number, number, number]; to: [number, number, number]; mats: Mats }) {
  const geo = useMemo(() => { const a = V3(...from), b = V3(...to); return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, a.clone().add(V3(0.1, 0.0, 0.08)), V3(0.3, 0.9, 0.2), b.clone().add(V3(-0.03, -0.03, 0.02)), b]), 60, 0.0045, 12, false); }, [from, to]);
  return <mesh geometry={geo} material={mats.tubing} />;
}
