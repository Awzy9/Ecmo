import { makeCircuitCurves, minBendRadius, MIN_BEND_R } from '../src/scene/circuitPaths.ts';
const c = makeCircuitCurves();
for (const [k, v] of Object.entries(c)) { const m = minBendRadius(v); console.log(k.padEnd(6), 'len', v.getLength().toFixed(3), 'min R', (m.radius * 1000).toFixed(1), 'mm at u', m.u.toFixed(2), m.radius >= MIN_BEND_R ? 'OK' : `< ${(MIN_BEND_R * 1000).toFixed(1)}`); }
