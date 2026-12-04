import { useEffect, useMemo } from 'react';
import { SimController } from './sim/store.ts';
import { SimCtx, useSimVersion, useView, setView } from './sim/context.tsx';
import { Scene, CAMERAS } from './scene/Scene.tsx';
import { Graphs } from './ui/Graphs.tsx';
import { SidePanel } from './ui/Panels.tsx';

function Toolbar() {
  const v = useView();
  return (
    <div className="toolbar">
      {Object.entries(CAMERAS).map(([k, c]) => <button key={k} className={`btn ${v.camera === k ? 'on' : ''}`} onClick={() => setView({ camera: k })}>{c.label}</button>)}
      <button className={`btn ${v.explode ? 'on' : ''}`} onClick={() => setView({ explode: !v.explode })}>Exploded view</button>
      <button className={`btn ${v.cutaway ? 'on' : ''}`} onClick={() => setView({ cutaway: !v.cutaway })}>Cutaway</button>
      {([['a', 'Lab'], ['b', 'Studio'], ['c', 'Overlay']] as const).map(([id, name]) => <button key={id} className={`btn ${v.look === id ? 'on' : ''}`} title={id === 'c' ? 'Illustration overlay: flat colour-coding (blue = schematic convention, not blood colour)' : `${name} lighting preset`} onClick={() => { try { window.localStorage.setItem('ecmo.look', id); } catch { /* ignore */ } setView({ look: id }); }}>{name}</button>)}
      <button className={`btn ${v.labels ? 'on' : ''}`} onClick={() => setView({ labels: !v.labels })}>Labels</button>
    </div>
  );
}
function TimeBar({ sim }: { sim: SimController }) {
  useSimVersion();
  return (
    <div className="timebar">
      <button className={`btn ${sim.paused ? 'on' : ''}`} onClick={() => sim.setPaused(!sim.paused)}>{sim.paused ? '▶ Resume' : '⏸ Pause'}</button>
      {[1, 2, 5, 10, 20].map((s) => <button key={s} className={`btn ${sim.speed === s ? 'on' : ''}`} onClick={() => sim.setSpeed(s)}>{s}×</button>)}
      <button className="btn" onClick={() => sim.reset()}>Reset</button>
      <button className={`btn ${sim.twin ? 'on' : ''}`} onClick={() => (sim.twin ? sim.disableCompare() : sim.enableCompare())} title="Starts a reference twin that keeps the settings of this moment; the graphs overlay it as an orange dashed line">{sim.twin ? 'Compare: on' : 'Compare'}</button>
    </div>
  );
}
export function App() {
  const sim = useMemo(() => new SimController(), []);
  useEffect(() => { // optional deep-link to a view, e.g. ?cam=pump&explode=1&cutaway=1&select=oxygenator (used for documentation screenshots)
    const q = new URLSearchParams(location.search); const cam = q.get('cam');
    setView({ ...(cam ? { camera: cam } : {}), explode: q.get('explode') === '1', cutaway: q.get('cutaway') === '1', selected: q.get('select') });
  }, []);
  useEffect(() => { sim.start(); (window as any).__sim = sim; return () => sim.stop(); }, [sim]);
  return (
    <SimCtx.Provider value={sim}>
      <div className="app">
        <div className="banner"><b>Educational simulation only.</b> Fictional physiology and a generic machine — not a medical device, not connected to any equipment, and never a source of patient-specific recommendations. <b>Not clinically validated</b>; independent ECMO physician and perfusionist review is required before any public release.</div>
        <div className="stage"><Scene /><Toolbar /><TimeBar sim={sim} /></div>
        <SidePanel />
        <Graphs />
      </div>
    </SimCtx.Provider>
  );
}
