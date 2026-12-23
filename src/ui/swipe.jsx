// Ligne qu'on fait glisser vers la gauche pour la supprimer, comme dans Rappels :
// un petit glissement découvre le bouton rouge « Supprimer », un glissement
// jusqu'au bout supprime directement.
import { useEffect, useRef } from 'preact/hooks';
import { haptic } from '../lib/haptic.js';
import { point } from '../lib/size.js';

const BTN = 92; // largeur du bouton découvert

let openRow = null; // une seule ligne ouverte à la fois
const closeOpen = () => { if (openRow) openRow(); };

export function SwipeRow({ onDelete, disabled, label, children }) {
  const wrap = useRef(null);
  const st = useRef({ x: 0, open: false });

  const place = (x, anim) => {
    const el = wrap.current && wrap.current.firstElementChild;
    if (!el) return;
    st.current.x = x;
    el.style.transition = anim ? 'transform .22s ease' : 'none';
    el.style.transform = x ? `translateX(${x}px)` : '';
    const btn = wrap.current.querySelector('.swipedel');
    if (btn) {
      btn.style.transition = anim ? 'width .22s ease' : 'none';
      btn.style.width = Math.max(0, -x) + 'px';
      btn.classList.toggle('full', -x > wrap.current.offsetWidth * 0.55);
    }
  };
  const close = () => { st.current.open = false; place(0, true); if (openRow === close) openRow = null; };

  const remove = () => {
    haptic(30);
    const w = wrap.current.offsetWidth;
    place(-w, true);
    st.current.open = false;
    if (openRow === close) openRow = null;
    setTimeout(onDelete, 200);
  };

  useEffect(() => () => { if (openRow === close) openRow = null; }, []);

  const down = (e) => {
    if (disabled || e.button > 0 || e.target.closest('.swipedel, .grip, .check')) return;
    if (openRow && openRow !== close) closeOpen();
    const s = st.current;
    const { x: x0, y: y0 } = point(e), base = s.x;
    let dragging = false, gone = false, passed = false;
    const el = e.currentTarget;
    const move = (ev) => {
      const p1 = point(ev), dx = p1.x - x0, dy = p1.y - y0;
      if (!dragging) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { gone = true; cleanup(); return; }
        if (Math.abs(dx) < 10) return;
        dragging = true;
        try { el.setPointerCapture(ev.pointerId); } catch (err) { /* ancien navigateur */ }
      }
      const w = el.offsetWidth;
      const x = Math.min(0, Math.max(-w, base + dx));
      // Un tic quand on passe le seuil de suppression complète.
      const p = -x > w * 0.55;
      if (p !== passed) { passed = p; if ('vibrate' in navigator) haptic(8); }
      place(x, false);
    };
    const up = () => {
      cleanup();
      if (!dragging || gone) return;
      // Empêche le « clic » qui suit le glissement d'ouvrir la tâche.
      const stop = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      el.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => el.removeEventListener('click', stop, { capture: true }), 50);
      const x = s.x, w = el.offsetWidth;
      if (-x > w * 0.55) remove();
      else if (-x > BTN / 2) { s.open = true; place(-BTN, true); openRow = close; }
      else close();
    };
    const cleanup = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  return (
    <div class="swipe" ref={wrap} onPointerDown={down}
      onClickCapture={(e) => { if (st.current.open && !e.target.closest('.swipedel')) { e.stopPropagation(); e.preventDefault(); close(); } }}>
      {children}
      {!disabled && (
        <button type="button" class="swipedel" tabIndex={st.current.open ? 0 : -1} aria-label={'Supprimer ' + label} onClick={remove}>
          <span>Supprimer</span>
        </button>
      )}
    </div>
  );
}
