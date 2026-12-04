// Group O — oxygen content and delivery identities across a grid of haemoglobin, cardiac output, FdO2 and pump speed (MASTER_PLAN Phase 7 item 3).
// Identity checks of the reported quantities against the textbook definitions; they do not validate the physiology.
import { describe, it, afterAll } from 'vitest';
import { bool, flush } from './harness.ts';
import { mk } from './helpers.ts';

afterAll(() => flush('oxygen'));
describe('O  oxygen content and delivery', () => {
  it('O1 CaO2 = 1.34·Hb·SaO2 + 0.0031·PaO2 and DO2 = CO·CaO2·10 hold across the grid', () => {
    let worstC = 0, worstD = 0, n = 0, worstAt = '';
    for (const hb of [8, 12, 15]) for (const co of [4, 5, 7]) for (const [fdo2, rpm] of [[0.6, 2500], [1, 3500]] as const) {
      const e = mk({ hemodynamicMode: 'coupled', cardiacOutputLpm: co, hb }, { rpm, sweepLpm: 3, fdo2 }); e.settle(); const o = e.getOutputs(); n++;
      const a = o.arterial; if (a.so2 == null || a.po2 == null || a.cO2 == null) continue;
      const c = 1.34 * hb * a.so2 + 0.0031 * a.po2, relC = Math.abs(a.cO2 - c) / c;
      const d = o.cardiacOutputLpm * a.cO2 * 10, relD = Math.abs(o.do2MlMin - d) / d;
      if (relC > worstC) { worstC = relC; worstAt = `Hb${hb} CO${co} FdO2 ${fdo2} rpm ${rpm}`; } worstD = Math.max(worstD, relD);
    }
    bool({ id: 'O1', title: `${n} operating points: worst relative deviation CaO₂ ${(100 * worstC).toExponential(1)} %, DO₂ ${(100 * worstD).toExponential(1)} % (worst CaO₂ at ${worstAt})`, cls: 'IDENT', unit: '', source: 'EQ-02 oxygen content; DO2 definition' }, worstC < 1e-3 && worstD < 1e-2);
  });
});
