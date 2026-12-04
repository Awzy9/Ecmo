// Cause-effect schematic (MASTER_PLAN Phase 5). Nodes show LIVE engine values; edges show which quantity enters the calculation of which (structure of
// the model, from the equation register) — NOT an expected direction or size of change: the measured response is in the "What changes" table.
import type { EngineOutputs, MachineControls } from '../engine/types.ts';
import type { Status } from './causeEffect.ts';

export interface SNode { id: string; col: 0 | 1 | 2 | 3; row: number; label: string; unit: string; digits: number; status: Status | 'A'; get: (o: EngineOutputs, c: MachineControls) => number | null }
export interface SEdge { from: string; to: string; eq: string }

export const NODES: SNode[] = [
  { id: 'rpm', col: 0, row: 0, label: 'Pump speed', unit: 'rpm', digits: 0, status: 'S', get: (o) => o.rpmActual },
  { id: 'sweep', col: 0, row: 1, label: 'Sweep gas flow', unit: 'L/min', digits: 1, status: 'S', get: (_, c) => c.sweepLpm },
  { id: 'fdo2', col: 0, row: 2, label: 'FdO₂', unit: '%', digits: 0, status: 'S', get: (_, c) => 100 * c.fdo2 },
  { id: 'temp', col: 0, row: 3, label: 'Water temperature', unit: '°C', digits: 1, status: 'S', get: (_, c) => c.waterTempC },
  { id: 'flow', col: 1, row: 0, label: 'Blood flow', unit: 'L/min', digits: 2, status: 'S', get: (o) => o.flowLpm },
  { id: 'p1', col: 1, row: 1, label: 'P1 drainage', unit: 'mmHg', digits: 0, status: 'S', get: (o) => o.drainagePressure },
  { id: 'dp', col: 1, row: 2, label: 'Oxygenator ΔP', unit: 'mmHg', digits: 1, status: 'S', get: (o) => o.oxygenatorDp },
  { id: 'btemp', col: 1, row: 3, label: 'Blood temp (post)', unit: '°C', digits: 1, status: 'S', get: (o) => o.bloodTempPost },
  { id: 'o2t', col: 2, row: 0, label: 'Membrane O₂ transfer', unit: 'mL/min', digits: 0, status: 'C', get: (o) => o.o2TransferMlMin },
  { id: 'co2t', col: 2, row: 1, label: 'Membrane CO₂ removal', unit: 'mL/min', digits: 0, status: 'C', get: (o) => o.co2RemovalMlMin },
  { id: 'so2', col: 2, row: 2, label: 'Post-ox SO₂', unit: '%', digits: 0, status: 'C', get: (o) => (o.postOx.so2 == null ? null : 100 * o.postOx.so2) },
  { id: 'pao2', col: 3, row: 0, label: 'Arterial PO₂', unit: 'mmHg', digits: 0, status: 'S', get: (o) => o.arterial.po2 },
  { id: 'paco2', col: 3, row: 1, label: 'Arterial PCO₂', unit: 'mmHg', digits: 1, status: 'S', get: (o) => o.arterial.pco2 },
  { id: 'ph', col: 3, row: 2, label: 'Arterial pH', unit: '', digits: 2, status: 'S', get: (o) => o.arterial.ph },
];
export const EDGES: SEdge[] = [
  { from: 'rpm', to: 'flow', eq: 'EQ-44/45 pump curve vs circuit resistance' },
  { from: 'flow', to: 'p1', eq: 'EQ-41/42/45 cannula and tubing loss' },
  { from: 'flow', to: 'dp', eq: 'EQ-43 oxygenator resistance' },
  { from: 'flow', to: 'o2t', eq: 'EQ-62 slice model: blood flow sets contact time' },
  { from: 'flow', to: 'co2t', eq: 'EQ-62 slice model' },
  { from: 'fdo2', to: 'o2t', eq: 'EQ-62 O₂ driving pressure' },
  { from: 'sweep', to: 'co2t', eq: 'EQ-60/62 gas flow and CO₂ clearance' },
  { from: 'temp', to: 'btemp', eq: 'EQ-73 heat exchanger' },
  { from: 'o2t', to: 'so2', eq: 'EQ-62 content balance' },
  { from: 'so2', to: 'pao2', eq: 'blood and body gas model' },
  { from: 'co2t', to: 'paco2', eq: 'blood and body gas model' },
  { from: 'paco2', to: 'ph', eq: 'acid–base model (Henderson–Hasselbalch type)' },
];
