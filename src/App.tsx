import { useEffect, useMemo, useState } from 'react';
import { SimController } from './sim/store.ts';
import { SimCtx, useSim, useSimVersion, useView, setView } from './sim/context.tsx';
import { Scene, SceneBoundary, CAMERAS } from './scene/Scene.tsx';
import { INFO } from './info/components.ts';
import { fmt } from './format.ts';
import { Graphs } from './ui/Graphs.tsx';
import { CircuitGuide } from './ui/CircuitGuide.tsx';
import { SensorGuide } from './ui/SensorGuide.tsx';
import { GettingStarted, useGettingStarted } from './ui/GettingStarted.tsx';
import { SidePanel, usePhone } from './ui/Panels.tsx';
import { MACHINE_CONTROLS, adjustControl, cycleControl, acknowledgeAlarms, type MachineControlId } from './sim/machineKeys.ts';
import { getView } from './sim/context.tsx';

/** Keyboard path for every machine control: [ / ] choose a control, ↑/→ and ↓/← adjust (Shift = fine), Space/Enter toggles a clamp, A acknowledges alarms, Esc clears. */
function useMachineKeyboard(sim: SimController) {
  useEffect(() => {
    const surface = { getControls: () => sim.engine.getInputs().controls, setControls: (c: Parameters<SimController['setControls']>[0]) => sim.setControls(c), acknowledge: () => sim.acknowledge() };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.tagName === 'BUTTON' || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const cur = getView().focusCtl as MachineControlId | null;
      if (e.key === ']' || e.key === '[') { e.preventDefault(); setView({ focusCtl: cycleControl(cur, e.key === ']' ? 1 : -1) }); return; }
      if (e.key === 'Escape') { setView({ focusCtl: null, focus: false }); return; }
      if (e.key === 'f' || e.key === 'F') { if (getView().selected) { e.preventDefault(); setView({ focus: !getView().focus }); } return; }
      if (e.key === 'a' || e.key === 'A') { e.preventDefault(); acknowledgeAlarms(surface); return; }
      if (!cur) return;
      const kind = MACHINE_CONTROLS.find((c) => c.id === cur)?.kind;
      if (kind === 'clamp' && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); adjustControl(surface, cur, 1); return; }
      const dir = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0;
      if (dir) { e.preventDefault(); adjustControl(surface, cur, dir as 1 | -1, e.shiftKey); }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [sim]);
}

/** Side-panel layout state: collapsed flag and width persist; the width is dragged with the handle (desktop) and the panel is a bottom drawer on phones (CSS). */
function useLayout() {
  const read = <T,>(k: string, d: T): T => { try { const v = window.localStorage.getItem(k); return v == null ? d : (JSON.parse(v) as T); } catch { return d; } };
  const [collapsed, setCollapsed] = useState<boolean>(() => read('ecmo.panelCollapsed', false));
  const [width, setWidth] = useState<number>(() => Math.min(640, Math.max(280, read('ecmo.panelWidth', 400))));
  const [full, setFull] = useState(false);
  useEffect(() => { try { window.localStorage.setItem('ecmo.panelCollapsed', JSON.stringify(collapsed)); window.localStorage.setItem('ecmo.panelWidth', JSON.stringify(width)); } catch { /* storage unavailable */ } }, [collapsed, width]);

  useEffect(() => {
    const leave = (event: KeyboardEvent) => { if (event.key === 'Escape') setFull(false); };
    window.addEventListener('keydown', leave);
    return () => window.removeEventListener('keydown', leave);
  }, []);
  const toggleFull = () => setFull((open) => !open);
  const drag = (e: React.PointerEvent) => {
    e.preventDefault(); const move = (m: PointerEvent) => setWidth(Math.min(640, Math.max(280, window.innerWidth - m.clientX)));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  return { collapsed, setCollapsed, width, full, toggleFull, drag, setWidth };
}

function Toolbar({ L }: { L: ReturnType<typeof useLayout> }) {
  const v = useView();
  const [toolsOpen, setToolsOpen] = useState(false);
  return (<>
    {v.labels && v.selected && INFO[v.selected] && <div className="mobile-part-label tag">{INFO[v.selected].title}</div>}
    <div className="toolbar">
      <label className="select-button"><span>Camera</span><select value={v.camera} aria-label="Camera view"
        onChange={(e) => {
          const camera = e.target.value;
          setView({ camera, focus: false, ...(camera === 'circuit' ? { selected: null } : {}) });
        }}>
        {Object.entries(CAMERAS).map(([key, camera]) => <option key={key} value={key}>{camera.label}</option>)}
      </select></label>
      <button className={`btn ${toolsOpen ? 'on' : ''}`} aria-expanded={toolsOpen} onClick={() => setToolsOpen(!toolsOpen)}>View options</button>
      <button className={`btn ${v.cutaway && !v.explode ? 'on' : ''}`} aria-pressed={v.cutaway && !v.explode} onClick={() => setView({ cutaway: !v.cutaway || v.explode, explode: false })}>Cutaway</button>
      <button className="btn desktop-panel" aria-pressed={!L.collapsed} onClick={() => L.setCollapsed(!L.collapsed)}>Panel</button>
      <button className="btn fullscreen" aria-pressed={L.full} onClick={L.toggleFull}>{L.full ? 'Exit full screen' : 'Full screen'}</button>
      <div className={`view-options ${toolsOpen ? 'open' : ''}`}>
        <label className="select-button"><span>Lighting</span><select aria-label="Lighting preset" value={v.look} onChange={(e) => {
          const look = e.target.value;
          try { window.localStorage.setItem('ecmo.look', look); } catch { /* storage unavailable */ }
          setView({ look });
        }}><option value="a">Clinical lab</option><option value="b">Dark studio</option><option value="c">Illustration</option></select></label>
        <button className={`btn ${v.explode ? 'on' : ''}`} aria-pressed={v.explode} onClick={() => setView({ explode: !v.explode, cutaway: false })}>Exploded view</button>
        <button className={`btn ${v.labels ? 'on' : ''}`} aria-pressed={v.labels} onClick={() => setView({ labels: !v.labels })}>Labels</button>
      </div>
      <button className={`btn focus-button ${v.focus ? 'on' : ''}`} disabled={!v.selected} aria-pressed={v.focus} onClick={() => setView({ focus: !v.focus })}>Focus</button>
    </div>
  </>);
}

const CONTROL_CAMERAS: Record<MachineControlId, string> = {
  'rpm-knob': 'console', 'sweep-knob': 'blender', 'fdo2-knob': 'blender',
  'temp-knob': 'heater', 'clamp-drain': 'sensors', 'clamp-return': 'sensors',
};

function MachineControlMenu({ sim }: { sim: SimController }) {
  const [open, setOpen] = useState(false);
  const [id, setId] = useState<MachineControlId>('rpm-knob');
  const controls = sim.engine.getInputs().controls;
  const spec = MACHINE_CONTROLS.find((control) => control.id === id)!;
  const readings: Record<MachineControlId, string> = {
    'rpm-knob': fmt(controls.rpm, 0, 'rpm'),
    'sweep-knob': fmt(controls.sweepLpm, 1, 'L/min'),
    'fdo2-knob': fmt(100 * controls.fdo2, 0, '%'),
    'temp-knob': fmt(controls.waterTempC, 1, '°C'),
    'clamp-drain': controls.clampDrain ? 'Closed' : 'Open',
    'clamp-return': controls.clampReturn ? 'Closed' : 'Open',
  };
  const adjust = (direction: 1 | -1) => adjustControl({
    getControls: () => sim.engine.getInputs().controls,
    setControls: (next) => sim.setControls(next),
    acknowledge: () => sim.acknowledge(),
  }, id, direction);
  const frame = (control: MachineControlId) => setView({ camera: CONTROL_CAMERAS[control], focus: false, focusCtl: control });
  return <>
    <button className="btn" aria-expanded={open} onClick={() => {
      setOpen(!open);
      if (open) setView({ focusCtl: null });
      else frame(id);
    }}>Controls</button>
    {open && <div className="machine-control-menu" aria-label="Workstation controls">
      <label className="part-picker">Workstation control<select className="sel" value={id} onChange={(e) => {
        const control = e.target.value as MachineControlId;
        setId(control);
        frame(control);
      }}>{MACHINE_CONTROLS.map((control) => <option key={control.id} value={control.id}>{control.label}</option>)}</select></label>
      <div className="control-adjust">
        {spec.kind === 'knob' && <button className="btn" aria-label={`Decrease ${spec.label}`} onClick={() => adjust(-1)}>−</button>}
        <output>{readings[id]}</output>
        <button className="btn" aria-label={spec.kind === 'clamp' ? `Toggle ${spec.label}` : `Increase ${spec.label}`} onClick={() => adjust(1)}>{spec.kind === 'clamp' ? 'Toggle' : '+'}</button>
      </div>
    </div>}
  </>;
}

function TimeBar({ sim }: { sim: SimController }) {
  useSimVersion();
  return (
    <div className="timebar" aria-label="Simulation playback">
      <button className="btn primary" onClick={() => sim.setPaused(!sim.paused)}>{sim.paused ? 'Resume' : 'Pause'}</button>
      <label className="select-button"><select value={sim.speed} aria-label="Playback speed" onChange={(e) => sim.setSpeed(Number(e.target.value))}>
        {[1, 2, 5, 10, 20].map((speed) => <option key={speed} value={speed}>{speed}×</option>)}
      </select></label>
      <button className="btn" onClick={() => sim.reset()}>Reset</button>
      <button className={`btn ${sim.twin ? 'on' : ''}`} aria-pressed={!!sim.twin} onClick={() => (sim.twin ? sim.disableCompare() : sim.enableCompare())} title="Overlay the reference twin on the graphs">Compare</button>
      <MachineControlMenu sim={sim} />
    </div>
  );
}

function AlarmStatus({ onOpen }: { onOpen: () => void }) {
  useSimVersion();
  const sim = useSim();
  const active = sim.latest.alarms.filter((alarm) => alarm.active);
  const priority = ['critical', 'caution', 'advisory'].find((severity) => active.some((alarm) => alarm.severity === severity));
  return <button type="button" className={`alarm-status ${priority ?? 'clear'}`} onClick={onOpen}>
    <span aria-hidden="true" className="status-dot" />
    <span>{active.length ? `${active.length} active ${active.length === 1 ? 'alarm' : 'alarms'}` : 'No active alarms'}</span>
  </button>;
}

function MonitorStrip() {
  useSimVersion();
  const { latest } = useSim();
  const metrics = [
    ['Blood flow', fmt(latest.sensed.flowLpm, 2), 'L/min'],
    ['Pump speed', fmt(latest.rpmActual, 0), 'rpm'],
    ['Drainage P1', fmt(latest.sensed.drainagePressure, 0), 'mmHg'],
    ['Oxygenator ΔP', fmt(latest.sensed.oxygenatorDp, 1), 'mmHg'],
  ];
  return <dl className="monitor-strip" aria-label="Live measurements">{metrics.map(([label, value, unit]) => (
    <div className="measurement" key={label}><dt>{label}</dt><dd>{value} <span>{unit}</span></dd></div>
  ))}</dl>;
}
export function App() {
  const sim = useMemo(() => new SimController(), []);
  useMachineKeyboard(sim); const L = useLayout(); const phone = usePhone(); const [bannerOpen, setBannerOpen] = useState(false);
  const [alarmRequest, setAlarmRequest] = useState(0);
  const tutorial = useGettingStarted();
  const tutorialActive = tutorial.index !== null;
  useEffect(() => { // optional deep-link to a view, e.g. ?cam=pump&explode=1&cutaway=1&select=oxygenator (used for documentation screenshots)
    const q = new URLSearchParams(location.search); const cam = q.get('cam');
    setView({ ...(cam && Object.hasOwn(CAMERAS, cam) ? { camera: cam } : {}), explode: q.get('explode') === '1', cutaway: q.get('cutaway') === '1', selected: q.get('select') });
  }, []);
  useEffect(() => { sim.start(); (window as any).__sim = sim; return () => sim.stop(); }, [sim]);
  return (
    <SimCtx.Provider value={sim}>
      <div className={`app ${L.collapsed && !phone ? 'nopanel' : ''} ${L.full ? 'theater' : ''}`} style={{ ['--side' as string]: `${L.width}px` }}>
        <header className="lab-header">
          <div className="lab-brand"><span className="brand-mark" aria-hidden="true" /><div><h1>ECMO 3D Lab</h1><p>VV circuit workstation</p></div></div>
          <div className="header-actions">
            <button type="button" className={`btn tutorial-trigger ${tutorial.seen && !tutorialActive ? '' : 'on'}`}
              ref={tutorial.trigger} aria-expanded={tutorialActive} aria-controls={tutorialActive ? 'getting-started' : undefined}
              onClick={() => tutorialActive ? tutorial.close(true) : tutorial.start()}>Start here</button>
            <button className="notice" aria-expanded={bannerOpen} onClick={() => setBannerOpen(!bannerOpen)}>Educational simulation only.</button>
            <AlarmStatus onOpen={() => { L.setCollapsed(false); if (L.full) L.toggleFull(); setAlarmRequest((value) => value + 1); }} />
          </div>
          {bannerOpen && <div className="banner">Fictional physiology and a generic machine. Not a medical device or a source of patient-specific recommendations. <b>Not clinically validated.</b></div>}
        </header>
        <main className="workspace">
          <div className="stage"><SceneBoundary><Scene /></SceneBoundary><Toolbar L={L} /><TimeBar sim={sim} /></div>
          {tutorial.index !== null && <GettingStarted index={tutorial.index} go={tutorial.go} close={tutorial.close} />}
          <CircuitGuide />
          <SensorGuide />
          <MonitorStrip />
        </main>
        {!phone && !L.collapsed && !L.full && <div className="splitter" role="separator" aria-orientation="vertical" aria-label="Resize side panel" onPointerDown={L.drag} onDoubleClick={() => L.setWidth(400)} />}
        {(phone || !L.collapsed) && <SidePanel alarmRequest={alarmRequest} tutorialActive={tutorialActive} />}
        {!phone && <Graphs />}
      </div>
    </SimCtx.Provider>
  );
}
