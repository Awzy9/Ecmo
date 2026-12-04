// Graphics quality tiers (MASTER_PLAN Phase 1). Tiers change rendering cost only; they never touch engine state.
export type Tier = 'high' | 'balanced' | 'efficient';
export interface TierSpec { dpr: [number, number]; shadows: boolean; shadowMap: number; reflector: boolean; reflectorRes: number }
export const TIERS: Record<Tier, TierSpec> = {
  high: { dpr: [1, 1.5], shadows: true, shadowMap: 2048, reflector: true, reflectorRes: 512 },
  balanced: { dpr: [1, 1.25], shadows: true, shadowMap: 1024, reflector: true, reflectorRes: 256 },
  efficient: { dpr: [1, 1], shadows: false, shadowMap: 512, reflector: false, reflectorRes: 128 },
};
export const ORDER: Tier[] = ['high', 'balanced', 'efficient'];
/** URL override (?quality=high|balanced|efficient) or a device heuristic: phones start efficient, other touch devices balanced. */
export function initialTier(): Tier {
  try {
    const q = new URLSearchParams(window.location.search).get('quality');
    if (q && q in TIERS) return q as Tier;
    const touch = navigator.maxTouchPoints > 0, w = Math.min(window.innerWidth, window.innerHeight);
    if (touch && w < 520) return 'efficient';
    if (touch) return 'balanced';
  } catch { /* non-browser */ }
  return 'high';
}
export const lowerTier = (t: Tier): Tier => ORDER[Math.min(ORDER.indexOf(t) + 1, ORDER.length - 1)];
