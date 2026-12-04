import { pct, fmt } from '../format.ts';
import { setView, useSim, useSimVersion, useView } from '../sim/context.tsx';

const COMPONENTS = [
  { label: 'Drainage', part: 'drain-cannula' },
  { label: 'Pump', part: 'pump' },
  { label: 'Oxygenator', part: 'oxygenator' },
  { label: 'Return', part: 'return-cannula' },
] as const;

export function CircuitGuide() {
  const view = useView();
  if (view.camera !== 'circuit') return null;
  return <CircuitPath selected={view.focus ? view.selected : null} />;
}

function CircuitPath({ selected }: { selected: string | null }) {
  const sim = useSim();
  useSimVersion();
  const { flowLpm, preOx, postOx } = sim.latest;
  const direction = !Number.isFinite(flowLpm) ? 'Flow unavailable'
    : flowLpm < 0 ? 'Reverse flow' : flowLpm > 0 ? 'Forward flow' : 'No flow';
  const magnitude = Math.abs(flowLpm);
  const value = magnitude > 0 && magnitude < 0.01 ? '< 0.01 L/min' : fmt(magnitude, 2, 'L/min');

  return <section className="circuit-guide" aria-label="Blood circuit guide">
    <div className="circuit-guide-heading">
      <strong>Circuit path</strong>
      <span className={`circuit-flow ${flowLpm < 0 ? 'reversed' : ''}`}>{direction} <b>{value}</b></span>
      <button className="btn" type="button" disabled={!selected} onClick={() => setView({ selected: null, focus: false })}>Overview</button>
    </div>
    <ol className="circuit-guide-parts" aria-label="Components in circuit order">
      {COMPONENTS.map(({ label, part }) => <li key={part}>
        <button type="button" aria-pressed={part === selected} onClick={() => setView({ selected: part, focus: true })}>{label}</button>
      </li>)}
    </ol>
    <dl className="circuit-guide-gases">
      <div><dt>Pre-oxygenator SO₂</dt><dd>{pct(preOx.so2)}</dd></div>
      <div><dt>Post-oxygenator SO₂</dt><dd>{pct(postOx.so2)}</dd></div>
    </dl>
  </section>;
}
