/** Presentation only: hides lower-priority on-screen labels that would overlap a label already kept.
 *  Live (engine-value) labels win over static names; ties keep DOM order. Nothing here touches engine state. */
export function declutterLabels(root: ParentNode = document, pad = 2, max = Infinity): { shown: number; hidden: number } {
  const tags = Array.from(root.querySelectorAll<HTMLElement>('.tag'));
  const ranked = tags.map((el, i) => ({ el, i, live: el.classList.contains('live') ? 0 : 1, r: el.getBoundingClientRect() }))
    .sort((a, b) => a.live - b.live || a.i - b.i);
  const kept: DOMRect[] = []; let hidden = 0;
  for (const t of ranked) {
    const { r } = t; const hit = kept.length >= max || kept.some((k) => r.left < k.right + pad && r.right > k.left - pad && r.top < k.bottom + pad && r.bottom > k.top - pad);
    t.el.style.visibility = hit ? 'hidden' : 'visible'; if (hit) hidden++; else kept.push(r);
  }
  return { shown: tags.length - hidden, hidden };
}
