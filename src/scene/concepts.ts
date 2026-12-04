// Look-only visual concept presets for design review (?concept=a|b|c). They change lighting, backdrop and material tints only:
// no geometry, no engine state. The default (no parameter) is the current look.
export const ACCENT = '#147D73';
export interface Concept {
  id: string; name: string; background: string; fogNear: number; fogFar: number; exposure: number;
  hemi: [string, string, number]; key: [string, number]; fill: [string, number];
  floor: { color: string; mix: number; metalness: number }; wall: string; band: string | null;
  mats: Partial<Record<'body' | 'bodyDark' | 'accent' | 'steel' | 'clear' | 'tubing' | 'rubber', { color?: string; roughness?: number; clearcoat?: number; opacity?: number }>>;
}
export const CONCEPTS: Record<string, Concept> = {
  a: { id: 'a', name: 'A · Clinical laboratory', background: '#d5dde3', fogNear: 8, fogFar: 16, exposure: 0.95,
    hemi: ['#f4f8fb', '#9aa5ae', 0.95], key: ['#fff6ea', 2.2], fill: ['#a9c8ff', 0.6],
    floor: { color: '#aeb8bf', mix: 0.5, metalness: 0.1 }, wall: '#eef2f5', band: '#8fb0c2',
    mats: { body: { color: '#eef1f3' }, bodyDark: { color: '#2b3036' }, accent: { color: ACCENT } } },
  b: { id: 'b', name: 'B · Dark studio', background: '#0c1014', fogNear: 4, fogFar: 10, exposure: 1.1,
    hemi: ['#9db4c8', '#0d1013', 0.35], key: ['#ffffff', 2.6], fill: ['#5f9bd6', 1.4],
    floor: { color: '#1a1f25', mix: 0.85, metalness: 0.6 }, wall: '#0f1318', band: null,
    mats: { body: { color: '#cfd5da', roughness: 0.32 }, bodyDark: { color: '#14171b' }, accent: { color: ACCENT }, steel: { color: '#9aa1a8' } } },
  c: { id: 'c', name: 'C · Illustration overlay', background: '#f4f6f8', fogNear: 20, fogFar: 40, exposure: 1.0,
    hemi: ['#ffffff', '#d7dde2', 1.3], key: ['#ffffff', 1.2], fill: ['#ffffff', 0.5],
    floor: { color: '#e9edf0', mix: 0.0, metalness: 0 }, wall: '#f4f6f8', band: null,
    mats: { body: { color: '#d9e1e8', roughness: 0.9, clearcoat: 0 }, bodyDark: { color: '#5a6b7a', roughness: 0.9, clearcoat: 0 }, accent: { color: ACCENT, roughness: 0.9, clearcoat: 0 }, steel: { color: '#aab5bf' }, tubing: { color: '#7fb6e0', opacity: 0.45 }, clear: { color: '#bcd9ee' } } },
};
/** Default look = A (clinical laboratory), per the approved plan; ?concept=b|c switches. Accent is muted teal #147D73 on every preset. */
export const CONCEPT: Concept = (() => { try { return CONCEPTS[new URLSearchParams(window.location.search).get('concept') ?? ''] ?? CONCEPTS.a; } catch { return CONCEPTS.a; } })();
