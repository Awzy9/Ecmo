import type { LabParameters, MachineControls } from '../engine/types.ts';
/** Parameter sets are FICTIONAL physiology configurations for exploring the model. They are not cases, histories or patients. */
export interface Preset { id: string; name: string; description: string; lab: Partial<LabParameters>; controls: Partial<MachineControls> }
export const PRESETS: Preset[] = [
  {
    id: 'impaired-lung', name: 'Impaired gas exchange (fictional parameter set)',
    description: 'Large intrapulmonary shunt, reduced lung diffusing capacity, protective ventilation. Illustrates ECMO oxygenation and CO₂ clearance.',
    lab: { shunt: 0.45, lungFunction: 0.3, minuteVentilationLpm: 4, deadSpaceFraction: 0.5, fio2: 0.5, hb: 11, vo2: 220, vco2: 180, cardiacOutputLpm: 6.5, recirculation: 0.25, recirculationMode: 'mechanistic' },
    controls: { rpm: 3200, sweepLpm: 2, fdo2: 1, waterTempC: 37 },
  },
  { id: 'healthy-baseline', name: 'Normal-lung reference (fictional)', description: 'Healthy-range gas exchange with the circuit running: shows that ECMO on a normal lung mainly raises recirculation and oxygenator work.', lab: { recirculation: 0.1, recirculationMode: 'mechanistic' }, controls: { rpm: 2500, sweepLpm: 2, fdo2: 0.6 } },
  { id: 'native-only', name: 'No ECMO support (pump off)', description: 'Pump and sweep off: the native lung alone, for comparison.', lab: { shunt: 0.45, lungFunction: 0.3, minuteVentilationLpm: 4, deadSpaceFraction: 0.5, fio2: 0.5, hb: 11, vo2: 220, vco2: 180, cardiacOutputLpm: 6.5 }, controls: { rpm: 0, sweepLpm: 0, fdo2: 1 } },
];
