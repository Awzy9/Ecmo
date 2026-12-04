// Client for the probe worker. A new request supersedes an unfinished one (the old worker is terminated). Falls back to the main thread only if a Worker cannot be created.
import { runProbe, PROBES, type Row } from './causeEffect.ts';
import type { EngineInputs } from '../engine/types.ts';
import type { ProbeResponse } from './probe.worker.ts';

let worker: Worker | null = null; let seq = 0; let cancel: (() => void) | null = null;

export function runProbeAsync(inputs: EngineInputs, probeId: string): Promise<Row[]> {
  cancel?.(); worker?.terminate(); worker = null;
  const inputsPlain = JSON.parse(JSON.stringify(inputs)) as EngineInputs;   // structured-clone safe snapshot (also freezes the settings at click time)
  let w: Worker;
  try { w = new Worker(new URL('./probe.worker.ts', import.meta.url), { type: 'module' }); }
  catch { return Promise.resolve(runProbe(inputsPlain, PROBES.find((p) => p.id === probeId)!)); }
  worker = w; const id = ++seq;
  return new Promise<Row[]>((resolve, reject) => {
    cancel = () => reject(new Error('superseded'));
    w.onmessage = (e: MessageEvent<ProbeResponse>) => { if (e.data.id !== id) return; cancel = null; 'rows' in e.data ? resolve(e.data.rows) : reject(new Error(e.data.error)); };
    w.onerror = (e) => { cancel = null; reject(new Error(e.message)); };
    w.postMessage({ id, inputs: inputsPlain, probeId });
  });
}
