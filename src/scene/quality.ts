// Graphics quality tiers (MASTER_PLAN Phase 1). Tiers change rendering cost only; they never touch engine state.
export type Tier = 'high' | 'balanced' | 'efficient';
export interface TierSpec { dpr: [number, number]; shadows: boolean; shadowMap: number; reflector: boolean; reflectorRes: number; transmission: boolean }
export const TIERS: Record<Tier, TierSpec> = {
  high: { dpr: [1, 1.5], shadows: true, shadowMap: 2048, reflector: true, reflectorRes: 512, transmission: true },
  balanced: { dpr: [1, 1.25], shadows: true, shadowMap: 1024, reflector: true, reflectorRes: 256, transmission: false },
  efficient: { dpr: [1, 1], shadows: false, shadowMap: 512, reflector: false, reflectorRes: 128, transmission: false },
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
/** Current tier as a tiny external store so deep scene components (e.g. fibre count) can react without prop drilling. */
let current: Tier = initialTier(); const subs = new Set<() => void>();
export const getTier = () => current;
export const subscribeTier = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function setCurrentTier(t: Tier) { if (t !== current) { current = t; subs.forEach((f) => f()); } }
/** Fibres drawn in inspection views per tier (illustrative; mobile target <= 15k triangles per pass at 24 tris/fibre). */
export const FIBRES_BY_TIER: Record<Tier, number> = { high: 1500, balanced: 900, efficient: 500 };
export const lowerTier = (t: Tier): Tier => ORDER[Math.min(ORDER.indexOf(t) + 1, ORDER.length - 1)];
