import { haptic } from '../lib/haptic.js';

// Glisser-déposer au doigt ou à la souris, avec une poignée (≡).
// Les lignes d'un même groupe portent data-sortrow="<groupe>" ; la poignée appelle startSort.

function scroller(el) {
  for (let n = el.parentElement; n; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n;
  }
  return document.scrollingElement || document.documentElement;
}

/**
 * Commence un déplacement.
 * @param e        l'événement pointerdown de la poignée
 * @param group    le nom du groupe (data-sortrow)
 * @param onDrop   (de, vers) appelé au lâcher si la place a changé
 * @param collapse classe ajoutée au <body> pendant le déplacement (pour replier le contenu)
 */
export function startSort(e, group, onDrop, collapse) {
  if (e.button > 0) return;
  e.preventDefault();
  const handle = e.currentTarget;
  const row = handle.closest('[data-sortrow]');
  if (!row) return;
  const sc = scroller(row);
  if (collapse) {
    const before = row.getBoundingClientRect().top;
    document.body.classList.add(collapse);
    sc.scrollTop += row.getBoundingClientRect().top - before;
  }
  const rows = [...document.querySelectorAll(`[data-sortrow="${CSS.escape(group)}"]`)];
  const from = rows.indexOf(row);
  const s0 = sc.scrollTop;
  const rects = rows.map((r) => { const b = r.getBoundingClientRect(); return { top: b.top + s0, h: b.height }; });
  const h = rects[from].h;
  const startY = e.clientY + s0;
  let y = e.clientY;
  let target = from;
  let raf = 0;

  // Copie flottante au-dessus de tout (la carte d'origine coupe ce qui dépasse) ; la ligne reste en place, estompée.
  const box = row.getBoundingClientRect();
  const ghost = row.cloneNode(true);
  ghost.removeAttribute('data-sortrow');
  ghost.classList.add('sortghost');
  Object.assign(ghost.style, { position: 'fixed', left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px', margin: '0', zIndex: '1000', pointerEvents: 'none' });
  document.body.appendChild(ghost);
  const line = document.createElement('div');
  line.className = 'sortline';
  document.body.appendChild(line);
  const y0 = e.clientY;
  row.classList.add('dragging');
  document.body.classList.add('sorting');
  haptic(15); // on « attrape » la ligne
  try { handle.setPointerCapture(e.pointerId); } catch (err) { /* ancien navigateur */ }

  const update = () => {
    const dy = y + sc.scrollTop - startY;
    ghost.style.transform = `translateY(${y - y0}px) scale(1.02)`;
    const c = rects[from].top + h / 2 + dy;
    let t = from;
    rects.forEach((r, j) => {
      if (j < from && c < r.top + r.h / 2) t = Math.min(t, j);
      if (j > from && c > r.top + r.h / 2) t = Math.max(t, j);
    });
    // Petit tic à chaque nouvelle place (Android ; sur iPhone, seulement en attrapant et en lâchant).
    if (t !== target && 'vibrate' in navigator) haptic(6);
    target = t;
    // Trait bleu à l'endroit où la ligne va être posée.
    if (t === from) line.style.display = 'none';
    else {
      const rb = rows[t].getBoundingClientRect();
      Object.assign(line.style, { display: 'block', left: rb.left + 'px', width: rb.width + 'px', top: (t > from ? rb.bottom : rb.top) - 2 + 'px' });
    }
  };
  // Défilement automatique près des bords.
  const tick = () => {
    const b = sc === document.scrollingElement || sc === document.documentElement
      ? { top: 0, bottom: window.innerHeight } : sc.getBoundingClientRect();
    const m = 70;
    let v = 0;
    if (y < b.top + m) v = -Math.ceil((b.top + m - y) / 6);
    else if (y > b.bottom - m) v = Math.ceil((y - (b.bottom - m)) / 6);
    if (v) { sc.scrollTop += v; update(); }
    raf = requestAnimationFrame(tick);
  };
  const move = (ev) => { y = ev.clientY; update(); };
  const end = () => {
    cancelAnimationFrame(raf);
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', end);
    handle.removeEventListener('pointercancel', end);
    // Remise en place sans animation : la nouvelle liste s'affiche tout de suite à sa place.
    document.body.classList.add('sort-drop');
    rows.forEach((r) => { r.style.transform = ''; });
    ghost.remove();
    line.remove();
    row.classList.remove('dragging');
    requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove('sort-drop')));
    document.body.classList.remove('sorting');
    if (collapse) document.body.classList.remove(collapse);
    if (target !== from) { haptic(20); onDrop(from, target); }
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  raf = requestAnimationFrame(tick);
}

/** Déplace un élément d'un tableau. */
export const moved = (arr, from, to) => {
  const a = [...arr];
  const [x] = a.splice(from, 1);
  a.splice(to, 0, x);
  return a;
};
