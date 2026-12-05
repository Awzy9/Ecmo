import { useLayoutEffect, useRef, useState } from 'react';
import { getView, setView, type ViewState } from '../sim/context.tsx';

const STORAGE_KEY = 'ecmo.gettingStartedSeen';

type TutorialView = Pick<ViewState, 'camera' | 'selected' | 'focus' | 'focusCtl' | 'cutaway' | 'explode'>;

const OVERVIEW: TutorialView = {
  camera: 'overview', selected: null, focus: false, focusCtl: null, cutaway: false, explode: false,
};

const STEPS = [
  {
    title: 'Find your way around',
    text: 'Drag to orbit the workstation. Pinch or scroll to zoom. Use the Camera menu to return to a preset view.',
    view: OVERVIEW,
  },
  {
    title: 'Try the pump controls',
    text: 'Open Controls and use − or + to adjust pump speed. Compare the RPM setting with the live blood flow in L/min.',
    view: { ...OVERVIEW, camera: 'console', selected: 'console' },
  },
  {
    title: 'Follow the blood circuit',
    text: 'Select Drainage, Pump, Oxygenator and Return in the circuit guide to see how the blood path connects.',
    view: { ...OVERVIEW, camera: 'circuit' },
  },
  {
    title: 'Look inside the oxygenator',
    text: 'Find the fibre bundle in the cutaway. Toggle Cutaway off and back on to compare it with the assembled housing.',
    view: { ...OVERVIEW, camera: 'oxygenator', selected: 'oxygenator', focus: true, cutaway: true },
  },
  {
    title: 'Find the gas controls and keep exploring',
    text: 'Find the FdO₂ and sweep knobs beside the flowmeter. Open Tour for a closer look at each component and Graphs to follow live trends.',
    view: { ...OVERVIEW, camera: 'blender', selected: 'blender' },
  },
];

export function useGettingStarted() {
  const [index, setIndex] = useState<number | null>(null);
  const [seen, setSeen] = useState(() => {
    try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; }
  });
  const origin = useRef<TutorialView | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  const go = (next: number) => {
    setView(STEPS[next].view);
    setIndex(next);
  };

  return {
    index, seen, trigger, go,
    start: () => {
      const { camera, selected, focus, focusCtl, cutaway, explode } = getView();
      origin.current = { camera, selected, focus, focusCtl, cutaway, explode };
      go(0);
    },
    close: (restore: boolean) => {
      if (restore && origin.current) setView(origin.current);
      origin.current = null;
      setIndex(null);
      setSeen(true);
      try { localStorage.setItem(STORAGE_KEY, '1'); } catch { /* storage unavailable */ }
      trigger.current?.focus();
    },
  };
}

export function GettingStarted({ index, go, close }: {
  index: number;
  go: (next: number) => void;
  close: (restore: boolean) => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { title.current?.focus({ preventScroll: true }); }, [index]);
  const step = STEPS[index];
  const last = index === STEPS.length - 1;

  return <section id="getting-started" className="getting-started" aria-labelledby="getting-started-title">
    <div>
      <div className="getting-started-progress">Getting started · {index + 1} of {STEPS.length}</div>
      <h2 id="getting-started-title" ref={title} tabIndex={-1}>{step.title}</h2>
      <p>{step.text}</p>
    </div>
    <div className="getting-started-actions">
      <button type="button" className="btn" onClick={() => close(true)}>Skip tutorial</button>
      {index > 0 && <button type="button" className="btn" onClick={() => go(index - 1)}>Back</button>}
      <button type="button" className="btn primary" onClick={() => last ? close(false) : go(index + 1)}>{last ? 'Finish' : 'Next'}</button>
    </div>
  </section>;
}
