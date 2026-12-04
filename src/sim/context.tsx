import { createContext, useContext, useSyncExternalStore } from 'react';
import type { SimController } from './store.ts';

export const SimCtx = createContext<SimController>(null as unknown as SimController);
export const useSim = () => useContext(SimCtx);
/** Re-render at ≤10 Hz when simulation state changes (DOM panels). The 3D scene reads sim.latest directly each frame. */
export function useSimVersion() { const s = useSim(); return useSyncExternalStore(s.subscribe, s.getVersion); }

// -------- view state (selection, exploded/cutaway) shared by DOM and 3D --------
export interface ViewState { selected: string | null; hovered: string | null; explode: boolean; cutaway: boolean; labels: boolean; camera: string }
let view: ViewState = { selected: null, hovered: null, explode: false, cutaway: false, labels: true, camera: 'overview' };
const subs = new Set<() => void>();
export const getView = () => view;
export const setView = (p: Partial<ViewState>) => { view = { ...view, ...p }; subs.forEach((f) => f()); };
export const useView = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, getView);
