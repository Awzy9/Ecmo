import { useEffect, useMemo, useState } from 'react';
import { SimController } from './sim/store.ts';
import { SimCtx, useSimVersion, useView, setView } from './sim/context.tsx';
import { Scene, CAMERAS } from './scene/Scene.tsx';
import { Graphs } from './ui/Graphs.tsx';
import { SidePanel, usePhone } from './ui/Panels.tsx';
import { MACHINE_CONTROLS, adjustControl, cycleControl, acknowledgeAlarms, type MachineControlId } from './sim/machineKeys.ts';
import { getView } from './sim/context.tsx';
import { ReportDialog } from './ui/ReportDialog.tsx';
import { declutterLabels } from './scene/labelDeclutter.ts';

/** Keyboard path for every machine control: [ / ] choose a control, ↑/→ and ↓/← adjust (Shift = fine), Space/Enter toggles a clamp, A acknowledges alarms, Esc clears. */
function useMachineKeyboard(sim: SimController) {
  useEffect(() => {
    const surface = { getControls: () => sim.engine.getInputs().controls, setControls: (c: Parameters<SimController['setControls']>[0]) => sim.setControls(c), acknowledge: () => sim.acknowledge() };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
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
  useEffect(() => { const f = () => setFull(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  const toggleFull = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.().catch(() => undefined); };
  const drag = (e: React.PointerEvent) => {
    e.preventDefault(); const move = (m: PointerEvent) => setWidth(Math.min(640, Math.max(280, window.innerWidth - m.clientX)));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  return { collapsed, setCollapsed, width, full, toggleFull, drag, setWidth };
}

function Toolbar({ L, onReport }: { L: ReturnType<typeof useLayout>; onReport: () => void }) {
  const v = useView();
  const phone = usePhone();
  const chooseLook = (look: 'a' | 'b' | 'c') => {
    try { window.localStorage.setItem('ecmo.look', look); } catch { /* storage unavailable */ }
    setView({ look });
  };
  if (phone) return (
    <div className="toolbar phone-tools" aria-label="Machine view controls">
      <select className="sel camera-select" aria-label="Camera view" value={v.camera} onChange={(e) => setView({ camera: e.target.value })}>
        {Object.entries(CAMERAS).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
      </select>
      <select className="sel view-select" aria-label="Inspection and display tools" value="" onChange={(e) => {
        switch (e.target.value) {
          case 'explode': setView({ explode: !v.explode }); break;
          case 'cutaway': setView({ cutaway: !v.cutaway }); break;
          case 'focus': if (v.selected) setView({ focus: !v.focus }); break;
          case 'labels': setView({ labels: !v.labels }); break;
          case 'report': onReport(); break;
          case 'a': case 'b': case 'c': chooseLook(e.target.value); break;
        }
      }}>
        <option value="" disabled>View tools</option>
        <option value="explode">{v.explode ? 'Close exploded view' : 'Exploded view'}</option>
        <option value="cutaway">{v.cutaway ? 'Close cutaway' : 'Cutaway'}</option>
        <option value="focus" disabled={!v.selected}>{v.focus ? 'Exit focus' : 'Focus selected part'}</option>
        <option value="labels">{v.labels ? 'Hide labels' : 'Show labels'}</option>
        <option value="report">Report a problem</option>
        <optgroup label="Appearance"><option value="a">Clinical lab</option><option value="b">Dark studio</option><option value="c">Teaching overlay</option></optgroup>
      </select>
      <button className="btn" aria-pressed={!L.collapsed} onClick={() => L.setCollapsed(!L.collapsed)}>{L.collapsed ? 'Exit operate' : 'Operate'}</button>
    </div>
  );
  return (
    <div className="toolbar">
      {Object.entries(CAMERAS).map(([k, c]) => <button key={k} className={`btn ${v.camera === k ? 'on' : ''}`} onClick={() => setView({ camera: k })}>{c.label}</button>)}
      <button className={`btn ${v.explode ? 'on' : ''}`} onClick={() => setView({ explode: !v.explode })}>Exploded view</button>
      <button className={`btn ${v.cutaway ? 'on' : ''}`} onClick={() => setView({ cutaway: !v.cutaway })}>Cutaway</button>
      {([['a', 'Lab'], ['b', 'Studio'], ['c', 'Overlay']] as const).map(([id, name]) => <button key={id} className={`btn ${v.look === id ? 'on' : ''}`} title={id === 'c' ? 'Illustration overlay: flat colour-coding (blue = schematic convention, not blood colour)' : `${name} lighting preset`} onClick={() => { try { window.localStorage.setItem('ecmo.look', id); } catch { /* ignore */ } setView({ look: id }); }}>{name}</button>)}
      <button className={`btn ${v.focus ? 'on' : ''}`} disabled={!v.selected} title="Frame the selected part and fade the rest (key F). Click a part first." onClick={() => setView({ focus: !v.focus })}>Focus</button>
      <button className={`btn ${v.labels ? 'on' : ''}`} onClick={() => setView({ labels: !v.labels })}>Labels</button>
      <button className={`btn ${L.collapsed ? '' : 'on'}`} aria-pressed={!L.collapsed} onClick={() => L.setCollapsed(!L.collapsed)} title="Show or hide the side panel (more room for the machine)">Panel</button>
      <button className={`btn ${L.full ? 'on' : ''}`} aria-pressed={L.full} onClick={L.toggleFull} title="Full-screen mode">Full screen</button>
      <button className="btn" onClick={onReport} title="Tell us about something wrong, confusing or broken">Report a problem</button>
    </div>
  );
}
function TimeBar({ sim }: { sim: SimController }) {
  useSimVersion();
  const phone = usePhone();
  return (
    <div className="timebar">
      <button className={`btn ${sim.paused ? 'on' : ''}`} onClick={() => sim.setPaused(!sim.paused)}>{sim.paused ? '▶ Resume' : '⏸ Pause'}</button>
      {phone ? <select className="sel speed-select" aria-label="Simulation speed" value={sim.speed} onChange={(e) => sim.setSpeed(Number(e.target.value))}>{[1, 2, 5, 10, 20].map((s) => <option key={s} value={s}>{s}×</option>)}</select> : [1, 2, 5, 10, 20].map((s) => <button key={s} className={`btn ${sim.speed === s ? 'on' : ''}`} onClick={() => sim.setSpeed(s)}>{s}×</button>)}
      <button className="btn" onClick={() => sim.reset()}>Reset</button>
      <button className={`btn ${sim.twin ? 'on' : ''}`} onClick={() => (sim.twin ? sim.disableCompare() : sim.enableCompare())} title="Starts a reference twin that keeps the settings of this moment; the graphs overlay it as an orange dashed line">{sim.twin ? 'Compare: on' : 'Compare'}</button>
    </div>
  );
}
export function App() {
  const sim = useMemo(() => new SimController(), []);
  useMachineKeyboard(sim); const L = useLayout(); const phone = usePhone(); const [bannerOpen, setBannerOpen] = useState(false); const [reporting, setReporting] = useState(false);
  useEffect(() => { // optional deep-link to a view, e.g. ?cam=pump&explode=1&cutaway=1&select=oxygenator (used for documentation screenshots)
    const q = new URLSearchParams(location.search); const cam = q.get('cam');
    setView({ ...(cam ? { camera: cam } : {}), explode: q.get('explode') === '1', cutaway: q.get('cutaway') === '1', selected: q.get('select') });
  }, []);
  useEffect(() => { const id = window.setInterval(() => declutterLabels(document, 2, window.matchMedia('(max-width:700px)').matches ? 4 : Infinity), 300); return () => window.clearInterval(id); }, []); // labels never stack on each other (presentation only)
  useEffect(() => { sim.start(); if (import.meta.env.DEV) (window as any).__ecmo = { ...((window as any).__ecmo ?? {}), sim, ready: (window as any).__ecmo?.ready ?? false }; return () => sim.stop(); }, [sim]);
  return (
    <SimCtx.Provider value={sim}>
      <div className={`app ${L.collapsed ? 'nopanel' : ''} ${phone && L.collapsed ? 'operate' : ''}`} style={{ ['--side' as string]: `${L.width}px` }}>
        <div className={`banner ${bannerOpen ? 'open' : ''}`}><span className="mobile-brand">ECMO <span>3D LAB</span></span><b>Educational simulation only.</b><span className="b-short"> Fictional model · <b>not clinically validated</b>. <button className="linkbtn" onClick={() => setBannerOpen(!bannerOpen)} aria-expanded={bannerOpen}>{bannerOpen ? 'Less' : 'More'}</button></span><span className="b-long"> Fictional physiology and a generic machine — not a medical device, not connected to any equipment, and never a source of patient-specific recommendations. <b>Not clinically validated</b>; independent ECMO physician and perfusionist review is required before any public release.</span></div>
        <div className="stage"><Toolbar L={L} onReport={() => setReporting(true)} /><div className="scene-viewport"><Scene /></div><TimeBar sim={sim} /></div>
        {!L.collapsed && <div className="splitter" role="separator" aria-orientation="vertical" aria-label="Resize side panel" onPointerDown={L.drag} onDoubleClick={() => L.setWidth(400)} />}
        {!L.collapsed && <SidePanel />}
        {!phone && <Graphs />}
      </div>
      {reporting && <ReportDialog onClose={() => setReporting(false)} />}
    </SimCtx.Provider>
  );
}
