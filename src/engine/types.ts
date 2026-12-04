import type { CannulationSpec, RaModel } from './recirculation.ts';
// Public contract between the physiology engine and any renderer / UI. The engine never imports UI code.

export type FaultKey =
  | 'circuitResistance'      // 0..1  scales tubing resistance up to ×6
  | 'reducedVenousReturn'    // 0..1  removes up to 50 % of circulating volume (acute hypovolaemia-like)
  | 'recirculation'          // 0..1  adds to recirculation fraction (cannula malposition-like)
  | 'oxygenatorObstruction'  // 0..1  raises oxygenator ΔP up to ×8 and shrinks effective membrane area
  | 'membraneTransfer'       // 0..1  reduces membrane diffusing capacity up to −90 %
  | 'sweepInterruption'      // boolean-like 0/1: sweep gas flow forced to 0
  | 'pumpInterruption'       // 0/1: pump drive stops (rotor coasts down)
  | 'drainCannulaObstruction'// 0..1  reduces drainage cannula lumen diameter up to −60 %
  | 'airInCircuit'           // 0/1: bubble at detector
  | 'pressureSensorDrift'    // −1..1 → ±50 mmHg offset on all pressure sensors (sensed only)
  | 'flowSensorFailure';     // 0/1: flow sensor reads zero (sensed only)

export interface MachineControls {
  rpm: number;              // pump set speed, rev/min
  sweepLpm: number;         // sweep gas flow, L/min
  fdo2: number;             // fraction of delivered O2 (0.21–1)
  waterTempC: number;       // heater-cooler set-point, °C
  clampDrain: boolean;
  clampReturn: boolean;
}

export interface LabParameters {
  hemodynamicMode: 'fixed' | 'coupled';
  cardiacOutputLpm: number;      // used in 'fixed' mode
  contractility: number;         // 0.2–2, scales cardiac-function-curve plateau ('coupled')
  svrDyn: number;                // dyn·s·cm⁻⁵
  bloodVolumeMl: number;         // patient circulating volume
  venousReturnResistance: number;// mmHg·min/L
  hb: number;                    // g/dL
  vo2: number;                   // mL/min STPD at 37 °C
  vco2: number;                  // mL/min STPD at 37 °C
  shunt: number;                 // 0–1 (Qs/Qt)
  lungFunction: number;          // 0.05–1.2, multiplier of normal O2 diffusing capacity
  minuteVentilationLpm: number;  // BTPS
  fio2: number;
  deadSpaceFraction: number;     // VD/VT
  baseExcess: number;            // mmol/L
  recirculation: number;         // base recirculation fraction of pump flow (0–0.8), user-defined (used when recirculationMode = 'fixed')
  recirculationMode?: 'fixed' | 'mechanistic'; // default 'fixed' (regression-safe); 'mechanistic' = EQ-80…84 from cannulation, flow and venous return
  cannulation?: CannulationSpec;  // used by the mechanistic mode; default femoro-jugular preset
  drainFr: number; returnFr: number;
  oxygenatorEfficiency: number;  // multiplier on membrane diffusing capacity (1 = nominal)
  alarmThresholds?: Partial<AlarmThresholds>;
}

export interface AlarmThresholds {
  inletPressureLow: number;  // mmHg (negative)
  outletPressureHigh: number;
  oxygenatorDpHigh: number;
  flowLow: number; flowHigh: number;
  tempHigh: number; tempLow: number;
  sweepLow: number;
}

export interface Faults { [k: string]: number }
export type FaultState = Record<FaultKey, number>;

export interface EngineInputs { controls: MachineControls; lab: LabParameters; faults: FaultState }

/** `null` = cannot be reliably calculated in the current state; UI renders "—". */
export type N = number | null;
export interface BloodReading { po2: N; pco2: N; ph: N; so2: N; cO2: N; cCO2: N; tempC: N }

export interface EngineOutputs {
  time: number;
  // circuit (TRUE values)
  rpmActual: number; flowLpm: number; flowDemandLpm: number; reverseFlow: boolean;
  drainagePressure: number; preOxPressure: number; postOxPressure: number; oxygenatorDp: number;
  venousPatency: number; collapseFlag: boolean; chatterIndex: number;
  recirculationEffective: number; recirculationFick: N;
  preOx: BloodReading; postOx: BloodReading; bloodTempPre: number; bloodTempPost: number;
  o2TransferMlMin: number; co2RemovalMlMin: number; sweepExhaustPco2: N;
  /** Blood PO2/PCO2 (mmHg) at the inlet and after each of the membrane model's slices (N+1 points), from the same solve as the transfer values; null when no blood flows. A property of the slice model, not of real fibre geometry. */
  oxProfile: { po2: number[]; pco2: number[] } | null;
  /** Intermediates of the mechanistic right-atrium recirculation model (EQ-80…84); null unless recirculationMode is 'mechanistic' and blood flows. Experimental. */
  raModel: RaModel | null;
  // sensed (what the console displays; differs from true only under sensor faults)
  sensed: { flowLpm: number; drainagePressure: number; preOxPressure: number; postOxPressure: number; oxygenatorDp: number };
  // patient
  arterial: BloodReading; venous: BloodReading; pulmonaryArtery: BloodReading;
  cardiacOutputLpm: number; mapMmHg: number; cvpMmHg: number; svrDyn: number;
  do2MlMin: number; vo2MlMin: number; vco2MlMin: number; o2ExtractionRatio: N;
  lungO2UptakeMlMin: number; lungCo2OutputMlMin: number;
  paO2Alveolar: number; paCO2Alveolar: number; aaGradient: number;
  hco3: N; baseExcess: number; lactate: null;
  bodyTempC: number; ecmoFlowOverCO: number;
  outOfDomain: string[];
  alarms: AlarmState[];
}
export interface AlarmState { id: string; label: string; severity: 'advisory' | 'caution' | 'critical'; active: boolean; acknowledged: boolean }

export interface Ledger { o2Lung: number; o2Membrane: number; o2Consumed: number; co2Lung: number; co2Membrane: number; co2Produced: number; o2Stored: number; co2Stored: number; heatIn: number; heatStored: number; heatMetabolic: number; heatLoss: number; volumeError: number }

export interface PhysiologyEngine {
  readonly id: string; readonly name: string;
  reset(): void;
  setControls(c: Partial<MachineControls>): void;
  setLab(l: Partial<LabParameters>): void;
  setFault(k: FaultKey, severity: number): void;
  acknowledgeAlarms(): void;
  step(dtSeconds: number): void;
  getOutputs(): EngineOutputs;
  getLedger(): Ledger;
  getInputs(): EngineInputs;
  /** run to steady state (used by tests and the 'reset' button) */
  settle(maxSeconds?: number): void;
}
