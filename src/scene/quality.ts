// Graphics quality tiers (MASTER_PLAN Phase 1). Tiers change rendering cost only; they never touch engine state.
export type Tier = 'high' | 'balanced' | 'efficient';
export interface TierSpec { maxDpr: number; shadows: boolean; shadowMap: number; reflector: boolean; reflectorRes: number; transmission: boolean }
export const TIERS: Record<Tier, TierSpec> = {
  high: { maxDpr: 1.75, shadows: true, shadowMap: 2048, reflector: true, reflectorRes: 512, transmission: true },
  balanced: { maxDpr: 1.5, shadows: true, shadowMap: 1024, reflector: false, reflectorRes: 256, transmission: false },
  efficient: { maxDpr: 1.5, shadows: false, shadowMap: 512, reflector: false, reflectorRes: 128, transmission: false },
};
export const ORDER: Tier[] = ['high', 'balanced', 'efficient'];
/** URL override (?quality=high|balanced|efficient) or a device heuristic: phones start efficient, other touch devices balanced. */
export function initialTier(): Tier {
  try {
    const q = new URLSearchParams(window.location.search).get('quality');
    if (q && Object.hasOwn(TIERS, q)) return q as Tier;
    const touch = navigator.maxTouchPoints > 0, w = Math.min(window.innerWidth, window.innerHeight);
    if (w < 520) return 'efficient';
    if (touch || window.innerWidth <= 1150) return 'balanced';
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

/** Prefer sharp edges on high-density screens. Limit the number of actual render pixels on large viewports. */
export function pixelRatio(width: number, height: number, deviceRatio: number, tier: Tier): number {
  const budget = tier === 'high' ? 3_200_000 : tier === 'balanced' ? 1_850_000 : 1_050_000;
  const cap = Math.sqrt(budget / Math.max(1, width * height));
  return Math.max(0.85, Math.min(deviceRatio, cap, TIERS[tier].maxDpr));
}
