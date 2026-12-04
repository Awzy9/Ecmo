# CIRCUIT_MODEL.md — hydraulics, pump, cannulae, collapse, alarms (`src/engine/hydraulics.ts`, `engine.ts`)

Generic (non-manufacturer) VV circuit: drainage cannula → limb → centrifugal pump → oxygenator → return limb → return cannula. Pressures mmHg, flows L/min.

| ID | Equation | Source / status |
|---|---|---|
| EQ-40 | Blood viscosity μ = 1.3 mPa·s·(1+2.5H+7.35H²), H = 3·Hb/100 | empirical Einstein–Taylor type; S |
| EQ-41 | Tube ΔP = 128μLQ/(πd⁴) + K·ρ/2·(Q/A)², ρ = 1060 kg/m³ | Hagen–Poiseuille + minor loss; V (identity) |
| EQ-42 | Cannula inner diameter = Fr/3 − 1.2 mm; length 0.55 m (drain), 0.18 m (return); K = 1; limb ID 9.5 mm × 0.8 m, K = 0.3 | catalogue-type geometry, fixed before comparison; S |
| EQ-43 | Oxygenator ΔP = (5Q + Q²)(1+7·obstruction) | gives 10 mmHg·min/L at 5 L/min (Pulse VV-ECMO paper Table 1); S |
| EQ-44 | Pump ΔP = a ω² − b ω Q − c Q|Q|, ω in krpm, a = 45, b = 14.9, c = 2.5 | generic affinity-law-consistent family; **not a manufacturer curve**; S |
| EQ-45 | Operating point: solve pump ΔP = [P_return + R_ret(Q) + ΔP_ox] − [P_site − R_drain(Q)] by bisection (monotone in Q) | V (F2) |
| EQ-46 | Rotor inertia τ = 0.8 s (first order lag to commanded RPM) | assumption |
| EQ-47 | Vein transmural pressure = P_site − entry loss(open) − P_ext | E |
| EQ-48 | Waterfall bound Q ≤ √((P_site−P_ext)/k_open), k_open = 0.02 mmHg/(L/min)² | E |
| EQ-49 | Vein patency target = logistic((ptm−0.5)/0.7); entry loss = k_open·Q²/patency² | **E** (experimental collapse) |
| EQ-50 | Patency relaxation τ = 0.35 s; chatter index from flow history | **E** |
| EQ-51 | Clamp = resistance 2×10⁴ mmHg·min/L | S |
| EQ-52 | Faults: circuit resistance ×(1+5f); drain diameter ×(1−0.6f); venous return −50 %·f volume; oxygenator obstruction raises ΔP ×(1+7f) and lowers D_L ×(1−0.5f); membrane transfer D_L ×(1−0.9f); sweep/pump interruption on/off | S, labelled "simplified" in UI |
| EQ-53 | Sensors: pressure drift adds an offset to the displayed value only; flow sensor failure shows "—"; alarms evaluate *sensed* values | S |

## Alarms (13) — thresholds are educational defaults, not clinical limits
Drainage pressure very negative (< −100 mmHg), pre-oxygenator pressure high (> 300), oxygenator ΔP high (> 60), flow low (< 1.5 L/min with pump commanded), flow high (> 8), reverse flow, pump stopped, bubble detected (air-in-circuit fault, or pump inlet < −400 mmHg — a gas-cavitation proxy), sweep low (< 0.2 L/min), blood temperature high (> 39 °C) / low (< 34 °C), drainage instability (chatter index), flow sensor disagrees with pump speed. All alarms evaluate the **sensed** (possibly faulted) values. Acknowledge silences the audible indicator only; a persisting condition stays visible.

## Numerics
The algebraic circuit is solved at every derivative evaluation; recirculation fraction and net flow are iterated four times. Below 0.05 L/min the circuit is treated as stagnant in both mixing and compartments (conserves mass exactly).

## Known limitations
No pulsatile pump model, no cavitation/haemolysis, no thrombus time evolution, no access-site anatomy; collapse model gives qualitative behaviour only (VALIDATION F6 KNOWN FAIL, F4a KNOWN FAIL at +40.4 % vs ±40 %).
