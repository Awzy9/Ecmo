/** Unavailable quantities are null and rendered as an em dash — never as a guessed number. */
export const fmt = (v: number | null | undefined, digits = 1, unit = '') =>
  v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(digits)}${unit ? ' ' + unit : ''}`;
export const pct = (v: number | null | undefined, digits = 0) => (v == null || !Number.isFinite(v) ? '—' : `${(100 * v).toFixed(digits)} %`);
