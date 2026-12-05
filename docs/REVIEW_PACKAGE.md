# Reviewer package — ECMO 3D Lab (pre-release independent review)

Purpose: give an independent ECMO physician and a perfusionist what they need to review the educational simulator. Passing software tests is **not** physiological accuracy; no public release before both reviews (CLAUDE.md rule 6). Scope: VV-ECMO only, fictional physiology, generic machine, no clinical use.

## How to run
`npm install`, `npm run dev` (app), `npx vitest run` (≈10 min), `npm run validate` (regenerates `docs/validation/VALIDATION_REPORT.md`). Deep links: `?cam=pump&select=oxygenator&cutaway=1`. The side panel's **Tour** tab walks the blood/gas path.

## Status of the evidence (read first)
| Item | State |
|---|---|
| Software tests | 63/63 vitest tests pass (124 recorded checks: 115 PASS, 9 KNOWN FAIL, 0 unexpected FAIL) and 18 Playwright browser tests (software GL, installed Chrome). Passing tests ≠ physiological accuracy. |
| Documented KNOWN FAILS (9, not hidden) | F4a drain resistance +40.4 % vs ±40 % (Pulse paper point estimate; independent F4d within ±40 %); H5a/H5b PaO₂ vs Schmidt 2013 at nominal recirculation 0.10; H5m/H5n same comparison with mechanistic recirculation (out of sample); H7 one of ten simulated patients below 90 % SaO₂ at flow/CO 65 %; R4 dual-lumen vs two-site recirculation direction with assumed constants; R6b lowest recirculation 1.9 % vs a 2 % floor; A7 open shells in legacy GLB parts (visual only). |
| Calibrated parameters | Membrane diffusing capacities D_L,O₂ 0.55 and D_L,CO₂ 40 mL/min/mmHg (calibrated to ISO-type rated transfer); everything calibrated is labelled CALIBRATION. |
| Experimental | Venous access / collapse and mechanistic recirculation: qualitative only. |
| Not modelled | Pulsatility, haemolysis, thrombus, cavitation, thermoregulation, VA-ECMO. |

## For the ECMO physician (gas exchange, physiology, teaching text)
1. Oxygen transfer, CO₂ removal, SaO₂/PaO₂/CaO₂, PaCO₂, pH responses to sweep, FdO₂ and flow (Physiology tab; Tour → "What changes in the model?" reports the engine's measured response, nothing hard-coded).
2. Recirculation: engine value vs the saturation (Fick) estimate, and the wording in the Tour return step.
3. Oxygenator PO₂/PCO₂ profile along the membrane model (Tour → oxygenator): PCO₂ rises slightly before falling (engine result, described as consistent with the Haldane effect). Is this appropriately worded?
4. All Tour/Inspect texts for accuracy and for anything that reads as clinical advice (none intended).
5. Known-fail H5/H7: are the discrepancies tolerable for an educational tool, and how should they be disclosed?

## For the perfusionist (circuit, machine, alarms)
1. Pump curve (EQ-44) and operating point vs rpm; drainage/return cannula and tubing resistance; oxygenator ΔP; sensor pressures P1–P3 and their alarm defaults (educational, not clinical limits).
2. Drainage collapse / chatter behaviour (experimental) and the venous-access schematic.
3. Machine controls in 3D (knobs, clamps, touchscreen pages), generic-ness of the console (no manufacturer shapes or interfaces — please flag anything that resembles a specific product).
4. Heater-cooler behaviour (blood approaches water temperature; effectiveness 0.5 assumed).
5. Circuit topology/bend radii and part placement (visual realism, labels).

## Shared
- Assumptions and sources: `SOURCES.md`, `PHYSIOLOGY_MODEL.md` (EQ register), `CIRCUIT_MODEL.md`, `ASSET_REGISTER.md` (every dimension is an assumption, not a device measurement).
- Frozen acceptance criteria and amendment log: `VALIDATION.md`.
- Known limitations of the validation approach: single published point estimates, a bench model (not whole-blood data) for F4d, simplified H7 conditionals.

## What we ask reviewers to return
Per item: accurate / acceptable-with-edit (exact wording) / misleading / missing. Any statement that could be read as patient-specific guidance should be marked.
