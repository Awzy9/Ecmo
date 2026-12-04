// Validation recorder: every check is stored with expected/actual/error/source so the report is generated, never hand-written.
import { expect } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';

export type Cls = 'IDENT' | 'CONSERVE' | 'LITERATURE-EQ' | 'TEXTBOOK' | 'INDEPENDENT-MODEL' | 'EXPERIMENT' | 'QUALITATIVE' | 'CALIBRATION';
export interface Result {
  id: string; title: string; cls: Cls; unit: string; expected: string; actual: string; errPct: number | null; tol: string; pass: boolean;
  originalPass?: boolean; amendment?: string; source: string; note?: string; known?: boolean;
}
export interface Series { id: string; title: string; xLabel: string; yLabel: string; lines: { name: string; x: number[]; y: number[]; style?: 'line' | 'points' }[] }
const results: Result[] = [];
const series: Series[] = [];
const fmt = (x: number) => (Number.isFinite(x) ? (Math.abs(x) >= 1000 || (Math.abs(x) < 0.01 && x !== 0) ? x.toExponential(3) : +x.toPrecision(5)).toString() : String(x));

export function flush(suite: string) {
  mkdirSync('docs/validation/results', { recursive: true });
  writeFileSync(`docs/validation/results/${suite}.json`, JSON.stringify({ results, series }, null, 1));
}
function add(r: Result) { const i = results.findIndex((x) => x.id === r.id); if (i >= 0) results[i] = r; else results.push(r); if (r.known) return; /* documented, unresolved discrepancy: recorded as FAIL in the report, not hidden */ expect(r.pass, `${r.id} ${r.title}: actual ${r.actual}, expected ${r.expected}, tol ${r.tol}`).toBe(true); }
export const addSeries = (s: Series) => { const i = series.findIndex((x) => x.id === s.id); if (i >= 0) series[i] = s; else series.push(s); };

export interface Meta { id: string; title: string; cls: Cls; unit: string; source: string; note?: string; amendment?: string; known?: boolean }
/** actual must lie in [lo,hi]. `original` = the range frozen before implementation, if the criterion was amended post hoc. */
export function inRange(m: Meta, actual: number, range: [number, number], original?: [number, number], centre?: number) {
  const pass = actual >= range[0] && actual <= range[1];
  const originalPass = original ? actual >= original[0] && actual <= original[1] : undefined;
  const c = centre ?? 0.5 * (range[0] + range[1]);
  add({ ...m, expected: `${fmt(range[0])} … ${fmt(range[1])}`, actual: fmt(actual), errPct: c !== 0 ? (100 * (actual - c)) / Math.abs(c) : null, tol: original ? `amended (orig ${fmt(original[0])}–${fmt(original[1])})` : 'range', pass, originalPass });
}
export function relTol(m: Meta, actual: number, expected: number, tol: number, unitTol = 'relative') {
  const err = expected !== 0 ? Math.abs(actual - expected) / Math.abs(expected) : Math.abs(actual - expected);
  add({ ...m, expected: fmt(expected), actual: fmt(actual), errPct: expected !== 0 ? (100 * (actual - expected)) / Math.abs(expected) : null, tol: `±${fmt(tol * 100)} % ${unitTol}`, pass: err <= tol });
}
export function absTol(m: Meta, actual: number, expected: number, tol: number) {
  add({ ...m, expected: fmt(expected), actual: fmt(actual), errPct: expected !== 0 ? (100 * (actual - expected)) / Math.abs(expected) : null, tol: `±${fmt(tol)} ${m.unit}`, pass: Math.abs(actual - expected) <= tol });
}
export function bool(m: Meta, cond: boolean, detail = '') {
  add({ ...m, expected: 'true', actual: cond ? 'true' : `false ${detail}`, errPct: null, tol: 'boolean', pass: cond });
}
