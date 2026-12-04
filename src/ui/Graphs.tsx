import { useEffect, useRef, useState } from 'react';
import { useSim, useSimVersion } from '../sim/context.tsx';
import type { Sample } from '../sim/store.ts';

export const METRICS: Record<string, { label: string; unit: string; get: (s: Sample) => number | null }> = {
  paO2: { label: 'PaO₂', unit: 'mmHg', get: (s) => s.paO2 }, paCO2: { label: 'PaCO₂', unit: 'mmHg', get: (s) => s.paCO2 }, pH: { label: 'Arterial pH', unit: '', get: (s) => s.pH },
  saO2: { label: 'SaO₂', unit: '%', get: (s) => s.saO2 }, svO2: { label: 'SvO₂ (mixed venous)', unit: '%', get: (s) => s.svO2 }, flow: { label: 'Pump flow', unit: 'L/min', get: (s) => s.flow },
  rpm: { label: 'Pump speed', unit: 'rpm', get: (s) => s.rpm }, drainP: { label: 'P1 drainage', unit: 'mmHg', get: (s) => s.drainP }, preOxP: { label: 'P2 pre-oxygenator', unit: 'mmHg', get: (s) => s.preOxP },
  postOxP: { label: 'P3 post-oxygenator', unit: 'mmHg', get: (s) => s.postOxP }, oxDp: { label: 'Oxygenator ΔP', unit: 'mmHg', get: (s) => s.oxDp }, o2T: { label: 'Membrane O₂ transfer', unit: 'mL/min', get: (s) => s.o2T },
  co2R: { label: 'Membrane CO₂ removal', unit: 'mL/min', get: (s) => s.co2R }, do2: { label: 'DO₂', unit: 'mL/min', get: (s) => s.do2 }, map: { label: 'Mean arterial pressure', unit: 'mmHg', get: (s) => s.map }, recirc: { label: 'Recirculation (Fick est.)', unit: '', get: (s) => s.recirc },
};
const DEFAULTS = ['paO2', 'paCO2', 'flow', 'drainP'];

function Chart({ metric, onMetric }: { metric: string; onMetric: (m: string) => void }) {
  const sim = useSim(); const ref = useRef<HTMLCanvasElement>(null); const ver = useSimVersion(); const [hover, setHover] = useState<number | null>(null);
  const [resize, setResize] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(() => setResize((n) => n + 1));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const c = ref.current!, r = c.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (r.width < 1 || r.height < 1) return;
    c.width = r.width * dpr; c.height = r.height * dpr; const g = c.getContext('2d')!; g.scale(dpr, dpr);
    const W = r.width, H = r.height, m = METRICS[metric], PL = 44, PR = 12, PT = 20, PB = 22;
    g.clearRect(0, 0, W, H);
    const A = sim.history, B = sim.historyTwin; if (!A.length) return;
    const t1 = A[A.length - 1].t, win = Math.max(30, Math.min(600, t1 - A[0].t)), t0 = t1 - win;
    const vis = (arr: Sample[]) => arr.filter((s) => s.t >= t0);
    const a = vis(A), b = vis(B), vals = [...a, ...b].map(m.get).filter((v): v is number => v != null && Number.isFinite(v));
    let lo = Math.min(...vals), hi = Math.max(...vals); if (!vals.length) { lo = 0; hi = 1; } const minSpan = Math.max(1, 0.06 * Math.abs((hi + lo) / 2)); if (hi - lo < minSpan) { const mid = (hi + lo) / 2; lo = mid - minSpan / 2; hi = mid + minSpan / 2; } const pad = 0.1 * (hi - lo); lo -= pad; hi += pad;
    const X = (t: number) => PL + ((t - t0) / win) * (W - PL - PR), Y = (v: number) => H - PB - ((v - lo) / (hi - lo)) * (H - PT - PB);
    g.strokeStyle = '#dbe7e3'; g.fillStyle = '#50646a'; g.font = '10px sans-serif'; g.lineWidth = 1;
    for (let i = 0; i <= 3; i++) { const v = lo + ((hi - lo) * i) / 3, y = Y(v); g.beginPath(); g.moveTo(PL, y); g.lineTo(W - PR, y); g.stroke(); g.textAlign = 'right'; g.fillText(Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(Math.abs(v) < 10 ? 2 : 1), PL - 4, y + 3); }
    g.textAlign = 'left'; g.fillText(`−${win.toFixed(0)} s`, PL, H - 3); g.textAlign = 'right'; g.fillText('now', W - PR, H - 3);
    const draw = (arr: Sample[], color: string, dash: number[]) => { g.strokeStyle = color; g.lineWidth = 1.8; g.setLineDash(dash); g.beginPath(); let pen = false; for (const s of arr) { const v = m.get(s); if (v == null || !Number.isFinite(v)) { pen = false; continue; } const x = X(s.t), y = Y(v); if (pen) g.lineTo(x, y); else { g.moveTo(x, y); pen = true; } } g.stroke(); g.setLineDash([]); };
    if (b.length) draw(b, '#b26726', [5, 4]);
    draw(a, '#126c63', []);
    if (hover != null) {
      const t = t0 + ((hover - PL) / (W - PL - PR)) * win; const s = a.reduce((p, q) => (Math.abs(q.t - t) < Math.abs(p.t - t) ? q : p), a[0]); const v = m.get(s);
      g.strokeStyle = '#738a86'; g.beginPath(); g.moveTo(X(s.t), PT); g.lineTo(X(s.t), H - PB); g.stroke(); g.fillStyle = '#202e30'; g.textAlign = 'right'; g.fillText(`t=${s.t.toFixed(0)} s  ${v == null ? '—' : v.toFixed(2)} ${m.unit}`, W - PR, 14);
    }
  }, [ver, metric, hover, sim, resize]);
  return (
    <div className="gcell">
      <select className="sel graph-select" value={metric} onChange={(e) => onMetric(e.target.value)} aria-label="graph variable">
        {Object.entries(METRICS).map(([k, v]) => <option key={k} value={k}>{v.label}{v.unit ? ` (${v.unit})` : ''}</option>)}
      </select>
      <canvas ref={ref} onPointerMove={(e) => setHover(e.nativeEvent.offsetX)} onPointerLeave={() => setHover(null)} />
    </div>
  );
}
export function Graphs() {
  const [ms, setMs] = useState<string[]>(() => { try { const v = JSON.parse(window.localStorage.getItem('ecmo.graphs') ?? 'null'); return Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === 'string' && Object.hasOwn(METRICS, x)) ? v : DEFAULTS; } catch { return DEFAULTS; } }); // pinned graphs persist
  const pin = (next: string[]) => { setMs(next); try { window.localStorage.setItem('ecmo.graphs', JSON.stringify(next)); } catch { /* storage unavailable */ } };
  return <div className="graphs">{ms.map((m, i) => <Chart key={i} metric={m} onMetric={(v) => pin(ms.map((x, j) => (j === i ? v : x)))} />)}</div>;
}
