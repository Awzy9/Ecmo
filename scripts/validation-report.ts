// Generates docs/validation/VALIDATION_REPORT.md and SVG figures from the recorded results (never hand-edited).
// Run: node --experimental-strip-types scripts/validation-report.ts
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';

interface R { id: string; title: string; cls: string; unit: string; expected: string; actual: string; errPct: number | null; tol: string; pass: boolean; originalPass?: boolean; amendment?: string; source: string; note?: string; known?: boolean; grp?: string }
interface S { id: string; title: string; xLabel: string; yLabel: string; lines: { name: string; x: number[]; y: number[]; style?: string }[] }
const dir = 'docs/validation/results';
const results: R[] = [], series: S[] = [];
const GRP: Record<string, string> = { architecture: 'X', interaction: 'Y', pulse: 'U' }; // their ids (A1.., I1..) collide with the physiology groups, so they get their own sections
for (const f of ['chemistry', 'circuit', 'system', 'recirculation', 'oxygen', 'architecture', 'interaction', 'pulse']) {
  const p = `${dir}/${f}.json`;
  if (!existsSync(p)) continue;
  const d = JSON.parse(readFileSync(p, 'utf8'));
  for (const r of d.results) results.push(GRP[f] ? { ...r, grp: GRP[f] } : r); series.push(...d.series);
}
mkdirSync('docs/validation/figures', { recursive: true });

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const COLORS = ['#1b6ca8', '#c2410c', '#15803d', '#7c3aed', '#64748b'];
function svg(s: S): string {
  const W = 640, H = 380, L = 64, R = 20, T = 40, B = 56;
  const xs = s.lines.flatMap((l) => l.x), ys = s.lines.flatMap((l) => l.y).filter(Number.isFinite);
  const pad = (a: number, b: number) => (a === b ? [a - 1, b + 1] : [a - 0.05 * (b - a), b + 0.05 * (b - a)]);
  const [x0, x1] = pad(Math.min(...xs), Math.max(...xs)), [y0, y1] = pad(Math.min(...ys), Math.max(...ys));
  const X = (v: number) => L + ((v - x0) / (x1 - x0)) * (W - L - R), Y = (v: number) => H - B - ((v - y0) / (y1 - y0)) * (H - T - B);
  const tick = (a: number, b: number) => Array.from({ length: 6 }, (_, i) => a + ((b - a) * i) / 5);
  let o = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="sans-serif" font-size="11"><rect width="${W}" height="${H}" fill="#fff"/>`;
  o += `<text x="${W / 2}" y="20" text-anchor="middle" font-size="13" font-weight="600">${esc(s.title)}</text>`;
  for (const t of tick(y0, y1)) o += `<line x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}" stroke="#e5e7eb"/><text x="${L - 6}" y="${Y(t) + 4}" text-anchor="end">${+t.toPrecision(3)}</text>`;
  for (const t of tick(x0, x1)) o += `<line y1="${T}" y2="${H - B}" x1="${X(t)}" x2="${X(t)}" stroke="#f3f4f6"/><text x="${X(t)}" y="${H - B + 16}" text-anchor="middle">${+t.toPrecision(3)}</text>`;
  o += `<text x="${W / 2}" y="${H - 22}" text-anchor="middle">${esc(s.xLabel)}</text><text transform="translate(16 ${H / 2}) rotate(-90)" text-anchor="middle">${esc(s.yLabel)}</text>`;
  s.lines.forEach((l, k) => {
    const c = COLORS[k % COLORS.length];
    if (l.style === 'points') o += l.x.map((x, i) => `<circle cx="${X(x)}" cy="${Y(l.y[i])}" r="4" fill="${c}"/>`).join('');
    else o += `<polyline fill="none" stroke="${c}" stroke-width="2" ${l.name.startsWith('published') || l.name.includes('threshold') || l.name === 'identity' ? 'stroke-dasharray="5 4"' : ''} points="${l.x.map((x, i) => `${X(x)},${Y(l.y[i])}`).join(' ')}"/>` + l.x.map((x, i) => `<circle cx="${X(x)}" cy="${Y(l.y[i])}" r="2.5" fill="${c}"/>`).join('');
    o += `<rect x="${L + 8}" y="${T + 6 + k * 16}" width="10" height="10" fill="${c}"/><text x="${L + 24}" y="${T + 15 + k * 16}">${esc(l.name)}</text>`;
  });
  return o + '</svg>';
}
for (const s of series) writeFileSync(`docs/validation/figures/${s.id}.svg`, svg(s));

const cnt = (f: (r: R) => boolean) => results.filter(f).length;
const status = (r: R) => (r.pass ? 'PASS' : r.known ? 'KNOWN FAIL' : 'FAIL');
const byCls: Record<string, R[]> = {};
for (const r of results) (byCls[r.cls] ??= []).push(r);
const sectionOf = (r: R) => r.grp ?? r.id.match(/^[A-Z]/)![0];
const names: Record<string, string> = { A: 'A. Identities and units', B: 'B. O₂–haemoglobin dissociation', C: 'C. CO₂ transport and acid–base', D: 'D. Native lung / whole body', E: 'E. Conservation', F: 'F. Circuit mechanics', G: 'G. Membrane oxygenator', H: 'H. VV-ECMO system behaviour', I: 'I. Transient response', J: 'J. Numerical stability', K: 'K. Interactions', O: 'O. Oxygen content and delivery', R: 'R. Mechanistic recirculation', X: 'Software architecture and asset contracts (not physiology)', Y: 'Interaction and education layer (not physiology)', U: 'U. Independent-model trend comparison (Pulse 4.4.0)' };

let md = `# ECMO 3D Lab — Quantitative Validation Report (generated)

> **Not clinically validated.** This software is exclusively educational and uses fictional physiology. These results show how the *transparent* model behaves against the acceptance criteria frozen in \`VALIDATION.md\` before implementation. **Passing software tests is not physiological accuracy.** Independent review by an ECMO physician and a perfusionist is required before any public release.

Generated by \`scripts/validation-report.ts\` from \`docs/validation/results/*.json\`.

## 1. Summary

| | count |
|---|---|
| Checks recorded | ${results.length} |
| PASS | ${cnt((r) => r.pass)} |
| KNOWN FAIL (declared, not hidden) | ${cnt((r) => !r.pass && !!r.known)} |
| FAIL (unexpected) | ${cnt((r) => !r.pass && !r.known)} |
| Passed only after a post-hoc amendment | ${cnt((r) => r.originalPass === false && r.pass)} |

### Evidence classes — what each kind of pass means

| Class | Meaning | Checks | Pass |
|---|---|---|---|
`;
const clsMeaning: Record<string, string> = { IDENT: 'Mathematical/numerical identity; says nothing about physiology', CONSERVE: 'Mass/energy conservation of the implemented equations', 'LITERATURE-EQ': 'Agreement with a published equation or constant', TEXTBOOK: 'Agreement with rounded textbook reference values', 'INDEPENDENT-MODEL': 'Agreement with another independent model/solver', EXPERIMENT: 'Comparison with published measured data (small cohorts, unreported covariates)', QUALITATIVE: 'Direction/shape of response only', CALIBRATION: '**Parameter was set using this very target — not validation**' };
for (const [c, rs] of Object.entries(byCls)) md += `| ${c} | ${clsMeaning[c] ?? ''} | ${rs.length} | ${rs.filter((r) => r.pass).length} |\n`;

md += `\n## 2. Unresolved discrepancies and calibrations (read first)\n\n`;
const open = results.filter((r) => !r.pass || r.cls === 'CALIBRATION' || r.amendment);
md += `| ID | Status | Class | Check | Actual | Expected | Error | Why |\n|---|---|---|---|---|---|---|---|\n`;
for (const r of open) md += `| ${r.id} | ${status(r)}${r.originalPass === false && r.pass ? ' (after amendment)' : ''} | ${r.cls} | ${r.title} | ${r.actual} | ${r.expected} | ${r.errPct == null ? '—' : r.errPct.toFixed(1) + ' %'} | ${(r.note ?? r.amendment ?? '').replace(/\|/g, '/')} |\n`;

md += `\n## 3. All checks (actual vs expected)\n`;
for (const sec of Object.keys(names)) {
  const rs = results.filter((r) => sectionOf(r) === sec);
  if (!rs.length) continue;
  md += `\n### ${names[sec]}\n\n| ID | Class | Check | Actual | Expected | Error | Tolerance | Status | Source |\n|---|---|---|---|---|---|---|---|---|\n`;
  for (const r of rs) md += `| ${r.id} | ${r.cls} | ${r.title.replace(/\|/g, '/')} | ${r.actual.replace(/\|/g, '/')} ${r.unit} | ${r.expected} | ${r.errPct == null ? '—' : r.errPct.toFixed(2) + ' %'} | ${r.tol} | ${status(r)} | ${r.source.replace(/\|/g, '/')} |\n`;
}
md += `\n## 4. Graphs\n\n`;
for (const s of series) md += `**${s.title}**\n\n![${s.id}](figures/${s.id}.svg)\n\n`;
md += `## 5. Limitations (see also VALIDATION.md §2 and the amendment log)\n
- Fictional, simplified physiology: single well-mixed arterial and venous pools, no regional perfusion, fixed metabolic acid–base state, no thermoregulation, no anaerobic metabolism.
- Venous collapse/chatter and fault models are **simplified experimental** models; no quantitative claims.
- Published ECMO cohort data (Schmidt 2013) are small, patient-level covariates (recirculation, per-patient flow) are unreported; agreement is reported as sensitivity bands, not as validation.
- The pump characteristic is a generic quadratic family, not any manufacturer's curve; oxygenator diffusing capacities are calibrated to ISO-type rated values (CALIBRATION class).
- No comparison to the Pulse Physiology Engine reference dataset has been completed in this report (see PROGRESS.md for status).
- **Independent ECMO physician and perfusionist review is still required.**
`;
writeFileSync('docs/validation/VALIDATION_REPORT.md', md);
console.log(`report written: ${results.length} checks, ${series.length} figures`);
