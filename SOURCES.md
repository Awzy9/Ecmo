# SOURCES.md — literature and data used

Citation details were recorded during development and have **not** been independently re-verified; a reviewer should check each before publication. "Used for" states exactly what was taken.

| Source | Used for | Evidence class |
|---|---|---|
| Severinghaus JW. Simple, accurate equations for human blood O₂ dissociation computations. J Appl Physiol 1979;46:599–602 | O₂–Hb curve and Bohr/temperature shift (EQ-01) | LITERATURE-EQ (B tests) |
| Douglas AR, Jones NL, Reed JW. Calculation of whole blood CO₂ content. J Appl Physiol 1988;65:473–477 | CO₂ solubility, pK′, whole-blood CO₂ content (EQ-10…12) | LITERATURE-EQ (C tests) |
| Siggaard-Andersen O. The Van Slyke equation / acid–base status of blood | Base-excess formulation, ECF convention (EQ-14) | S |
| Haldane effect (textbook) | Haldane coefficient 0.5 (literature range 0.2–0.7) (EQ-16) | S |
| Riley RL, Cournand A (1949) | Three-compartment lung (EQ-21) | S |
| Farhi LE, Rahn H (1955); Eger EI (1965) as cited in VALIDATION.md | Apnoeic PaCO₂ rise 3–6 mmHg/min → tissue CO₂ store calibration (P-7) | CALIBRATION |
| Benumof JL, Dagg R, Carlin R. Anesthesiology 1997;87:979 | Time to SaO₂ 90 % after pre-oxygenation (test I2) | TEXTBOOK |
| Brackett NC et al. N Engl J Med 1965;272:6 | In-vivo acute CO₂ buffering (test C5) | TEXTBOOK |
| West JB, Respiratory Physiology; Nunn's Applied Respiratory Physiology | Healthy reference values, D_L,O₂, shunt equation, alveolar gas equation | TEXTBOOK |
| Guyton AC (venous return), Starling (cardiac function) | Hemodynamic coupling (EQ-31…35) | S |
| Joyce CJ, Shekar K, Cook DA. Intensive Care Med Exp 2018;6:25 | Independent model for ECMO CO₂/O₂ trends (ideal exchangers; reference solver) | INDEPENDENT-MODEL |
| Schmidt M et al. Intensive Care Med 2013;39:838–846 | PaO₂/PaCO₂ vs ECMO flow; flow/CO ≥ 60 % guidance; cohort (via Pulse paper Table 3) | EXPERIMENT |
| Pulse Physiology Engine VV-ECMO paper (Sci Rep 2026; PMC13713583) | Circuit parameters (drain 8, return 22, oxygenator 10 mmHg·min/L at 5 L/min; volumes 126/250/80 mL; Quadrox-class D_L 0.53 O₂ / 14 CO₂ reference value; cohort tables) | LITERATURE / EXPERIMENT |
| Pulse Physiology Engine 4.4.0 (Apache-2.0) source | Review of its ECMO implementation (ideal flow-source pump, diffusion oxygenator, single gas compartment, no RPM/pump curve/collapse); native build only | feasibility |
| ISO 7199 | Oxygenator rating conditions (325 mL/min O₂, ~250 mL/min CO₂ at 5 L/min); heat-exchanger performance factor | CALIBRATION |
| ELSO Adult & Pediatric Respiratory ECMO Guideline (PMC8315725) | Qualitative circuit monitoring concepts (drainage insufficiency, chatter) | QUALITATIVE |
| Hagen–Poiseuille, minor-loss and pump affinity laws (fluid mechanics) | Circuit hydraulics (EQ-41, EQ-44) | IDENT |

Data sets: only values transcribed from the publications above (small tables in test files). No patient data. No manufacturer data sheets were used.
| Ganushchak YM, Kurniawati ER, Maessen JG, Weerwind PW. Perfusion 2020;35(4):331–337 (open access, PMC7263036) | Table 1 (M-numbers, lengths, effective diameters) and Eq. 2–3 for cannula pressure drop; water–glycerol blood analogue | LITERATURE-EQ (F4d) |
| Pulse 4.4.0 ECMO scenarios, run locally (SchmidtEtAl_PumpFlow, FiO2, SweepGasFlow, VV) | Independent-model checkpoint values for trend comparison (group U) | INDEPENDENT-MODEL |
