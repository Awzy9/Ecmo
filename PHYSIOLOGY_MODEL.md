# PHYSIOLOGY_MODEL.md — equation, coefficient and assumption register (transparent engine v0.1)

Educational, **fictional** physiology. Not clinically validated. Every number shown in the UI derives from the state below (or is shown as "—"). Status column: **V** = checked against a published equation/dataset (see VALIDATION.md), **S** = simplified, **E** = experimental, **C** = calibrated (parameter set using the very target in the VALIDATION report).

## 1. Blood chemistry (`src/engine/blood.ts`)
| ID | Equation / coefficient | Source | Status |
|---|---|---|---|
| EQ-01 | SO₂ = 1/(23400/(x³+150x)+1), x = PO₂·10^(0.024(37−T)+0.40(pH−7.40)+0.06·log₁₀(40/PCO₂)); closed-form Cardano inverse | Severinghaus 1979 | V (A/B) |
| EQ-02 | cO₂ = 1.34·Hb·SO₂ + 0.0031·PO₂ (mL/dL) | Hüfner constant; Henry's law at 37 °C | V |
| EQ-10 | CO₂ solubility α = 0.0307+0.00057(37−T)+0.00002(37−T)² mmol/L/mmHg | Douglas 1988 | V |
| EQ-11 | pK′ = 6.125 − log₁₀(1+10^(pH−8.7)) | Douglas 1988 | V |
| EQ-12 | cCO₂,plasma = 2.226·α·PCO₂·(1+10^(pH−pK′)); whole blood × (1 − 0.0289·Hb/((3.352−0.456·SO₂)(8.142−pH))); pH clamped ≤ 7.9 | Douglas 1988 | V; pole at pH 8.142 |
| EQ-13 | [HCO₃⁻] = α·PCO₂·10^(pH−pK′) | Henderson–Hasselbalch | V |
| EQ-14 | Van Slyke/Siggaard-Andersen standard base excess, ECF convention (cHb = 3 mmol/L, β = 2.3c+7.7, k = 1−0.023c) | Siggaard-Andersen | S |
| EQ-15 | Solving pH for given PCO₂, BE, Hb, SO₂ by safeguarded Newton on [6.0, 8.1] | numerical | — |
| EQ-16 | Haldane term: ΔH⁺ = 0.5 · [haem](1−SO₂), haem = 0.6206·Hb mmol/L (coefficient literature range 0.2–0.7) | Haldane effect | S |
| — | Coupled O₂/CO₂ inversion `gasStateFromContents` (contents → PO₂, PCO₂, pH) | numerical | V (A6 round trip) |

## 2. Native lung (`lung.ts`) and gas stores
| ID | Statement | Source | Status |
|---|---|---|---|
| EQ-20 | BTPS→STPD dry: ×(273.15/310.15)(PB−47)/760 = 0.826 | gas laws | V |
| EQ-21 | Three-compartment (Riley): shunt, dead space, ideal alveoli | Riley & Cournand 1949 | S |
| EQ-22 | Alveolar species amounts N_O₂, N_CO₂, N_N₂ (STPD dry mL); dN/dt = V̇A,in·F_in − V̇A,out·F − uptake | mass balance | V (E) |
| EQ-23 | FRC = 2400 mL (BTPS) | textbook | S |
| EQ-24 | Finite O₂ diffusing capacity D_L,O₂ = 25 mL/min/mmHg × lung function; Bohr integration over 10 capillary slices; CO₂ at equilibrium | West; Roughton–Forster | S |
| EQ-31b | Alveolar partial pressure P = n/N_REF·(PB−47), N_REF = constant FRC capacity (closed-airway gas shrinks, partial pressures fall) | found by apnoea test I2 | S |

## 3. Hemodynamics (`hemo.ts`)
| ID | Statement | Status |
|---|---|---|
| EQ-30 | PH₂O = 47 mmHg, PB = 760 mmHg | — |
| EQ-31 | Mean systemic filling pressure Pms = max(0,(V−3950)/150) mmHg (unstressed volume 3950 mL, compliance 150 mL/mmHg) | S (Guyton) |
| EQ-32 | Cardiac function CO = 10·contractility·(1−exp(−(Pra+2)/7.213)) (κ chosen so CO(Pra=3)=5 L/min) | S (Starling) |
| EQ-33 | Venous return CO = (Pms−Pra+R_down·Q_net)/R_vr, R_vr = 0.8 mmHg·min/L, 75 % of R_vr upstream of the drainage site | S, assumption |
| EQ-34 | Net drainage cannot exceed venous return at the site: forced recirculation R_eff = max(R_base, 1−CO/Q_pump) | S |
| EQ-35 | Modes: `fixed` (CO set by user) / `coupled` (Guyton–Starling equilibrium) | — |
| EQ-37b | Tissue O₂ uptake supply-limited when cv̄O₂ < 1 mL/dL (anaerobic metabolism not modelled) | S |

## 4. Compartments, tissue CO₂ store, thermal (`engine.ts`)
| ID | Statement | Status |
|---|---|---|
| — | Arterial 25 % / venous 75 % of circulating volume; single well-mixed pools (assumption A-3) | S |
| P-7 | Tissue CO₂ store = 1.2 L blood-equivalent added to the venous pool | **C** (apnoea PaCO₂ rise 3–6 mmHg/min; I1) |
| — | Circuit compartments (CSTR): pre-oxygenator 126 mL, oxygenator 250 mL, return 80 mL (Pulse VV-ECMO paper Table 1) | V (I4 transit lag) |
| EQ-70 | Metabolic Q10 = 2 (VO₂, VCO₂ scale with 2^((Tb−37)/10)) | S |
| EQ-71 | 20.1 J per mL O₂ | textbook |
| EQ-72 | Blood heat capacity flow ρc = 1.06·3617 J/L/K | textbook |
| EQ-73 | Heat exchanger effectiveness 0.5; water bath τ = 40 s; body C = 243 kJ/K; loss 10 W/K (no thermoregulation) | S |
| EQ-48b | Structural cap on drainable flow: Q ≤ waterfallLimit(pSite, pExt) applied in `solveCircuit` (pump runs off its curve when collapse-limited) | S |
| EQ-80 | Mechanistic recirculation mode (`recirculationMode='mechanistic'`): R = recirculated / pump flow from an RA mass balance; config + tip separation + Q + native venous return | ASSUMPTION |
| EQ-81 | Capture radius r_c = 4 cm·√(Q/5) | ASSUMPTION |
| EQ-82 | Direct jet capture e = (1 − jet diversion)·exp(−d_tip/r_c); diversion 0.5 for dual-lumen | ASSUMPTION |
| EQ-83 | Drain takes native blood from the draining vein first (IVC 0.65 / SVC 0.35 of venous return), remainder from the RA pool | ASSUMPTION |
| EQ-84 | Recirculated flow = direct capture + pool draw × return-blood fraction of pool; R clamped 0…0.95 | ASSUMPTION |

## 5. Oxygenator (`oxygenator.ts`; hydraulics in CIRCUIT_MODEL.md)
| ID | Statement | Status |
|---|---|---|
| EQ-60 | Sweep gas ATPD→STPD ×273.15/297.15; FdO₂ 1 → no CO₂ in gas, else ambient 0.04 % | V |
| EQ-61 | No transfer if Q < 0.05 L/min or sweep < 0.005 L/min | S |
| EQ-62 | 10 blood-side slices, Heun predictor–corrector, transfer = D_L/N·ΔP, capped at diffusion equilibrium (Haldane-aware for CO₂) | S |
| EQ-62b | Gas cannot supply more O₂ than it carries | S |
| EQ-62c | Exhaust gas PCO₂ ≤ inlet blood PCO₂ (passive exchange) | S |
| EQ-63 | Gas phase: **crossflow** slices (default) or single **wellMixed** compartment (comparator) | S |
| EQ-64 | D_L,O₂ = 0.55 mL/min/mmHg | **C** (ISO-type 325 mL/min at 5 L/min, SO₂ 65 %, Hb 12) |
| EQ-65 | D_L,CO₂ = 40 mL/min/mmHg | **C** (≈ 250 mL/min rated; model 230, −8.1 %) |
| EQ-66 | Device efficiency lab slider scales both D_L (UI range 0.1–1.5; counter-current ideal limit removed) | S |

## 6. Numerics
RK4 over 26 states; lung and membrane forcings recomputed on a model-time grid (0.5 s; 5 s in `settle()`) — first order in the forcing (VALIDATION J1). Mass ledgers for O₂, CO₂, heat, volume (VALIDATION E).

## 7. Assumptions register
A-1 fictional adult, 37 °C, sea level. A-2 metabolic acid–base fixed by base excess. A-3 pool split 25/75. A-4 oxygenator used in VV drain/return topology only. A-8 lumped surface loss. A-9 heater–cooler first order. A-10 no thermoregulation; temperature floats. A-11 no anaerobic metabolism. A-12 recirculation default 0 (user lab parameter); the engine additionally forces recirculation when pump flow exceeds venous return.
