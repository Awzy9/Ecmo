import { createContext, useContext, useSyncExternalStore } from 'react';
import type { SimController } from './store.ts';

export const SimCtx = createContext<SimController>(null as unknown as SimController);
export const useSim = () => useContext(SimCtx);
/** Re-render at ≤10 Hz when simulation state changes (DOM panels). The 3D scene reads sim.latest directly each frame. */
export function useSimVersion() { const s = useSim(); return useSyncExternalStore(s.subscribe, s.getVersion); }

const LOOKS = ['a', 'b', 'c'];
function initialLook(): string { try { const q = new URLSearchParams(window.location.search).get('concept') ?? window.localStorage.getItem('ecmo.look') ?? 'a'; return LOOKS.includes(q) ? q : 'a'; } catch { return 'a'; } }
// -------- view state (selection, exploded/cutaway) shared by DOM and 3D --------
export interface ViewState { selected: string | null; hovered: string | null; explode: boolean; cutaway: boolean; labels: boolean; camera: string; look: string; focusCtl: string | null; focus: boolean }
let view: ViewState = { selected: null, hovered: null, explode: false, cutaway: false, labels: typeof window === 'undefined' || !window.matchMedia('(max-width:700px)').matches, camera: 'overview', look: initialLook(), focusCtl: null, focus: false };
const subs = new Set<() => void>();
export const getView = () => view;
export const setView = (p: Partial<ViewState>) => { view = { ...view, ...p }; subs.forEach((f) => f()); };
export const useView = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, getView);
