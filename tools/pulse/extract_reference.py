"""Extracts checkpoint values from Pulse 4.4.0 ECMO scenario *-Segments.json files into a compact reference JSON.
Usage: python tools/pulse/extract_reference.py <Pulse install>/bin/test_results/scenarios/ECMO docs/validation/pulse_reference.json
Pulse numbers are an INDEPENDENT-MODEL reference, not clinical ground truth (CLAUDE.md rule 3: nothing here tunes our engine)."""
import json, sys, os
src, out = sys.argv[1], sys.argv[2]
KEYS = {'aorta_po2': 'Aorta-Oxygen-PartialPressure(mmHg)', 'aorta_pco2': 'Aorta-CarbonDioxide-PartialPressure(mmHg)',
        'sao2': 'Aorta-Oxygen-Saturation', 'ecmo_flow_lpm': 'ExtracorporealMembraneOxygenationDevice-BloodFlow(L/min)',
        'co_lpm': 'CardiacOutput(L/min)', 'map': 'MeanArterialPressure(mmHg)', 'drain_p': 'ExtracorporealMembraneOxygenationDevice-DrainagePressure(mmHg)',
        'inlet_p': 'ExtracorporealMembraneOxygenationDevice-InletPressure(mmHg)', 'o2_transfer': 'ExtracorporealMembraneOxygenationDevice-MembraneLungOxygenContribution(mL/min)',
        'co2_transfer': 'ExtracorporealMembraneOxygenationDevice-MembraneLungCarbonDioxideContribution(mL/min)'}
res = {}
for f in sorted(os.listdir(src)):
    if not f.endswith('-Segments.json'): continue
    d = json.load(open(os.path.join(src, f))); h = d['Headers']; ix = {k: h.index(v) for k, v in KEYS.items() if v in h}
    res[f.replace('Results-Segments.json', '')] = [{'segment': i, 'sim_time_s': s.get('SimTime_s'), **{k: s['Value'][j] for k, j in ix.items()}} for i, s in enumerate(d['Segment']) if s.get('SimTime_s', 0) >= 0]
json.dump({'engine': 'Pulse 4.4.0 (REL_4_4_0), native Windows Release build', 'note': 'checkpoint snapshots from Pulse validation scenarios; independent model, not ground truth', 'scenarios': res}, open(out, 'w'), indent=1)
print({k: len(v) for k, v in res.items()})
