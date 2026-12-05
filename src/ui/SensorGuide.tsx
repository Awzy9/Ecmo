import { SENSORS } from '../scene/sensorLayout.ts';
import { setView, useView } from '../sim/context.tsx';

export function SensorGuide() {
  const { camera, focus, selected } = useView();
  if (camera !== 'sensors') return null;

  return <section className="sensor-guide" aria-label="Sensor inspection">
    <strong>Inspect a sensor</strong>
    <div className="sensor-buttons">
      {SENSORS.map(({ id, label }) => <button key={id} type="button" className="btn"
        aria-pressed={focus && selected === id}
        onClick={() => setView(focus && selected === id ? { selected: null, focus: false } : { selected: id, focus: true })}>
        {label}
      </button>)}
    </div>
  </section>;
}
