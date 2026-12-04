// Web Worker: runs the "What changes" before/after probe (two settled engine copies) off the UI thread. Same pure function as the main thread uses in tests.
import { runProbe, PROBES, type Row } from './causeEffect.ts';
import type { EngineInputs } from '../engine/types.ts';

export interface ProbeRequest { id: number; inputs: EngineInputs; probeId: string }
export type ProbeResponse = { id: number; rows: Row[] } | { id: number; error: string };

self.onmessage = (e: MessageEvent<ProbeRequest>) => {
  const { id, inputs, probeId } = e.data;
  try {
    const p = PROBES.find((x) => x.id === probeId); if (!p) throw new Error(`unknown probe ${probeId}`);
    (self as unknown as Worker).postMessage({ id, rows: runProbe(inputs, p) } satisfies ProbeResponse);
  } catch (err) { (self as unknown as Worker).postMessage({ id, error: String(err) } satisfies ProbeResponse); }
};
