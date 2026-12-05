import { useEffect, useRef, useState } from 'react';
import { useSim, useView } from '../sim/context.tsx';
import { buildReport, CATEGORIES, REPO_URL, type Category } from './reportIssue.ts';

/** "Report a problem" dialog. No data leaves the app unless the user opens the prefilled GitHub issue or copies the text. */
export function ReportDialog({ onClose }: { onClose: () => void }) {
  const sim = useSim(); const v = useView();
  const [category, setCategory] = useState<Category>(CATEGORIES[0]); const [what, setWhat] = useState(''); const [expected, setExpected] = useState(''); const [copied, setCopied] = useState(false);
  const first = useRef<HTMLSelectElement>(null);
  useEffect(() => { first.current?.focus(); const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true); }, [onClose]);
  const r = buildReport(category, what, expected, {
    build: __BUILD__, time: new Date().toISOString(), userAgent: navigator.userAgent, viewport: `${window.innerWidth}x${window.innerHeight}`, pixelRatio: window.devicePixelRatio || 1,
    camera: v.camera, selected: v.selected, look: v.look, simTimeS: sim.latest.time, controls: { ...sim.engine.getInputs().controls } as Record<string, number | boolean>,
  });
  const ok = what.trim().length >= 5;
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="rp-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="rp-title">Report a problem</h2>
        <p className="note">Found something wrong, confusing or broken? Tell us. This is an educational simulator with fictional physiology: please do not include patient information or real clinical details, and do not use this for any real-world medical question.</p>
        <label>Type of problem<select ref={first} className="sel" value={category} onChange={(e) => setCategory(e.target.value as Category)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>What happened<textarea rows={4} maxLength={1500} value={what} onChange={(e) => setWhat(e.target.value)} placeholder="Describe what you saw, and the steps that led to it." /></label>
        <label>What you expected <span className="opt">(optional)</span><textarea rows={2} maxLength={1500} value={expected} onChange={(e) => setExpected(e.target.value)} /></label>
        <details><summary>Technical details that will be attached</summary><pre className="rp-pre">{r.body.split('<details>')[1]?.split('</details>')[0].replace(/<summary>.*?<\/summary>/, '').trim()}</pre></details>
        <p className="note">Nothing is sent automatically. “Open GitHub issue” opens a public, prefilled issue on <a href={REPO_URL} target="_blank" rel="noreferrer">{REPO_URL.replace('https://', '')}</a> (a free GitHub account is needed to submit). Or copy the text and send it to whoever shared this site with you.</p>
        <div className="modal-actions">
          <a className={`btn ${ok ? 'on' : ''}`} aria-disabled={!ok} href={ok ? r.url : undefined} target="_blank" rel="noreferrer" onClick={(e) => { if (!ok) e.preventDefault(); }}>Open GitHub issue</a>
          <button className="btn" disabled={!ok} onClick={() => { void navigator.clipboard?.writeText(`${r.title}\n\n${r.body}`).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); }).catch(() => undefined); }}>{copied ? 'Copied' : 'Copy report text'}</button>
          <button className="btn" onClick={onClose}>Close</button>
        </div>
        {!ok && <p className="note">Describe the problem (a few words) to enable the buttons.</p>}
      </div>
    </div>
  );
}
