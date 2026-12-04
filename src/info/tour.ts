// Guided tour of the blood and gas path (MASTER_PLAN Phase 5). Educational, fictional physiology, generic machine. No clinical advice, no scoring.
// Every number shown is read LIVE from engine outputs via `get`; nothing here is typed in. The "what to try" lines only name a machine control and
// the values to watch — they never assert an outcome (the learner compares live values against a snapshot).
import type { EngineOutputs } from '../engine/types.ts';

export interface Watch { label: string; unit: string; digits: number; get: (o: EngineOutputs) => number | null }
export interface TourStep { id: string; title: string; part: string; camera: string; text: string; control: string; watch: Watch[] }

const pc = (v: number | null) => (v == null ? null : 100 * v);
export const TOUR: TourStep[] = [
  { id: 'drain', title: 'Blood leaves the venous side', part: 'drain-cannula', camera: 'patient', control: 'Drainage clamp (click it on the tubing) or pump speed',
    text: 'The drainage cannula removes venous blood from a large vein or the right atrium. Pre-pump drainage pressure (P1) is typically negative during active pumping; it is a circuit pressure, not necessarily the pressure inside the vein. If venous supply is insufficient the vessel can collapse around the drainage openings, limiting flow despite higher pump speed (a simplified model).',
    watch: [{ label: 'P1 drainage', unit: 'mmHg', digits: 0, get: (o) => o.sensed.drainagePressure }, { label: 'Vein patency', unit: '', digits: 2, get: (o) => o.venousPatency }, { label: 'Blood flow', unit: 'L/min', digits: 2, get: (o) => o.sensed.flowLpm }] },
  { id: 'pump', title: 'The centrifugal pump', part: 'pump', camera: 'pump', control: 'Pump speed knob (or console touchscreen / keyboard)',
    text: 'A magnetically coupled impeller spins inside the pump head and imparts energy to the blood. Flow depends on pump speed and on the resistance the blood meets downstream and upstream, so the same speed can give different flows in different circuits.',
    watch: [{ label: 'Pump speed (actual)', unit: 'rpm', digits: 0, get: (o) => o.rpmActual }, { label: 'Blood flow', unit: 'L/min', digits: 2, get: (o) => o.sensed.flowLpm }, { label: 'P2 pre-oxygenator', unit: 'mmHg', digits: 0, get: (o) => o.sensed.preOxPressure }] },
  { id: 'oxy', title: 'The membrane oxygenator', part: 'oxygenator', camera: 'oxygenator', control: 'Pump speed or sweep gas flow',
    text: 'Sweep gas flows through the lumens of hollow fibres while blood flows around their outer surfaces. Oxygen and carbon dioxide diffuse across the membrane according to their partial-pressure differences. The fibre drawing in the cutaway is illustrative, not a model of real fibre geometry.',
    watch: [{ label: 'Pre-oxygenator SO₂', unit: '%', digits: 0, get: (o) => pc(o.preOx.so2) }, { label: 'Post-oxygenator SO₂', unit: '%', digits: 0, get: (o) => pc(o.postOx.so2) }, { label: 'Membrane O₂ transfer', unit: 'mL/min', digits: 0, get: (o) => o.o2TransferMlMin }, { label: 'Membrane CO₂ removal', unit: 'mL/min', digits: 0, get: (o) => o.co2RemovalMlMin }] },
  { id: 'gas', title: 'Gas supply: FdO₂ and sweep', part: 'blender', camera: 'blender', control: 'FdO₂ knob or sweep gas flow knob',
    text: 'Sweep gas flow mainly influences carbon dioxide removal; FdO₂ sets the oxygen fraction delivered to the membrane lung. Oxygen transfer also depends on blood flow, inlet blood oxygen content and membrane performance, and FdO₂ does not directly set systemic PaO₂.',
    watch: [{ label: 'Post-oxygenator PO₂', unit: 'mmHg', digits: 0, get: (o) => o.postOx.po2 }, { label: 'Exhaust gas PCO₂', unit: 'mmHg', digits: 0, get: (o) => o.sweepExhaustPco2 }, { label: 'Membrane CO₂ removal', unit: 'mL/min', digits: 0, get: (o) => o.co2RemovalMlMin }] },
  { id: 'heat', title: 'Temperature control', part: 'heater', camera: 'blender', control: 'Water temperature knob',
    text: 'The heater-cooler circulates temperature-controlled water through a separate heat-exchanger compartment; in normal operation water and blood do not mix. Blood temperature moves toward the water temperature, depending on blood flow, water flow and heat-exchanger efficiency; it does not always reach the setpoint.',
    watch: [{ label: 'Blood temperature (post)', unit: '°C', digits: 1, get: (o) => o.bloodTempPost }, { label: 'Body temperature', unit: '°C', digits: 2, get: (o) => o.bodyTempC }] },
  { id: 'return', title: 'Return and recirculation', part: 'return-cannula', camera: 'patient', control: 'Pump speed',
    text: 'In VV-ECMO some returned oxygenated blood may be withdrawn again by the drainage cannula before reaching the systemic circulation. This is recirculation, and it reduces effective extracorporeal support. The value shown is a saturation-based (Fick) estimate, (S_pre − S_v)/(S_post − S_v); it assumes the true venous saturation is known and the blood is well mixed, and it is distinct from the engine’s mechanistic recirculation.',
    watch: [{ label: 'Recirculation (Fick est.)', unit: '', digits: 2, get: (o) => o.recirculationFick }, { label: 'ECMO flow / CO', unit: '', digits: 2, get: (o) => o.ecmoFlowOverCO }, { label: 'Arterial SaO₂', unit: '%', digits: 0, get: (o) => pc(o.arterial.so2) }] },
  { id: 'monitor', title: 'Pressures and the console', part: 'console', camera: 'console', control: 'Any machine control',
    text: 'The console shows the sensed values: flow, three pressures and their difference across the oxygenator. In the model these are sensor readings and can drift or fail; the Faults tab can introduce such faults for study.',
    watch: [{ label: 'P1 drainage', unit: 'mmHg', digits: 0, get: (o) => o.sensed.drainagePressure }, { label: 'P2 pre-oxygenator', unit: 'mmHg', digits: 0, get: (o) => o.sensed.preOxPressure }, { label: 'P3 post-oxygenator', unit: 'mmHg', digits: 0, get: (o) => o.sensed.postOxPressure }, { label: 'Oxygenator ΔP', unit: 'mmHg', digits: 1, get: (o) => o.sensed.oxygenatorDp }] },
];
