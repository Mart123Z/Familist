// Tableau blanc de la famille : post-it, formes et dessin (au stylet ou au doigt).
import { useEffect, useRef, useState } from 'preact/hooks';
import { usePref, Confirm, toast } from '../ui/common.jsx';
import { useStore } from '../lib/store.js';
import { point, rect } from '../lib/size.js';
import { addBoard, setBoard, delBoard, clearBoard } from '../lib/actions.js';
import { useDesktop, DeskHead } from '../ui/desk.jsx';
import { Trash } from '../ui/icons.jsx';

// Zoom : de très loin à très près (le tableau n'a pas de bords).
const MIN_S = 0.05;
const MAX_S = 12;
const clampS = (v) => Math.min(MAX_S, Math.max(MIN_S, v));
// Au-delà, le tableau devient lourd à synchroniser : on propose de le réinitialiser.
const HEAVY_BYTES = 1500 * 1024;
const HEAVY_COUNT = 1500;
const fmtSize = (b) => (b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + ' Ko' : (b / 1024 / 1024).toFixed(1).replace('.', ',') + ' Mo');
export const NOTE_COLORS = [['#FFE066', 'Jaune'], ['#FFB3C7', 'Rose'], ['#B8F2B0', 'Vert'], ['#A8D8FF', 'Bleu'], ['#FFC98B', 'Orange'], ['#D9C2FF', 'Violet']];
export const INK_COLORS = [['#1d1d1f', 'Noir'], ['#2457FF', 'Bleu'], ['#FF3B30', 'Rouge'], ['#1E9E4A', 'Vert'], ['#FF9500', 'Orange'], ['#AF52DE', 'Violet']];
export const HL_COLORS = [['#FFE600', 'Jaune fluo'], ['#7CFF6B', 'Vert fluo'], ['#FF7AD9', 'Rose fluo'], ['#5CD6FF', 'Bleu fluo']];

/** Rectangle qui contient un élément du tableau. */
export function bbox(x) {
  if (x.k !== 'ink') return { x: x.x, y: x.y, w: x.w, h: x.h };
  const n = (x.d || '').match(/-?[\d.]+/g);
  if (!n) return null;
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (let i = 0; i + 1 < n.length; i += 2) { const px = +n[i], py = +n[i + 1]; a = Math.min(a, px); b = Math.min(b, py); c = Math.max(c, px); d = Math.max(d, py); }
  return { x: a + (x.tx || 0), y: b + (x.ty || 0), w: c - a, h: d - b };
}
/** Point dans un polygone (règle pair-impair). */
function inside(pts, x, y) {
  let r = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) r = !r;
  }
  return r;
}
const SHAPES = [['rect', 'Rectangle'], ['ellipse', 'Rond'], ['tri', 'Triangle'], ['line', 'Trait']];

function ShapeSvg({ s, c, w, h }) {
  const sw = 4;
  const fill = s === 'line' ? 'none' : c + '22';
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style="display:block;overflow:visible">
      {s === 'rect' && <rect x={sw / 2} y={sw / 2} width={w - sw} height={h - sw} rx="10" fill={fill} stroke={c} stroke-width={sw} />}
      {s === 'ellipse' && <ellipse cx={w / 2} cy={h / 2} rx={w / 2 - sw / 2} ry={h / 2 - sw / 2} fill={fill} stroke={c} stroke-width={sw} />}
      {s === 'tri' && <path d={`M${w / 2} ${sw} L${w - sw} ${h - sw} L${sw} ${h - sw}Z`} fill={fill} stroke={c} stroke-width={sw} stroke-linejoin="round" />}
      {s === 'ring' && <ellipse cx={w / 2} cy={h / 2} rx={w / 2 - sw / 2} ry={h / 2 - sw / 2} fill="none" stroke={c} stroke-width={sw + 1} />}
      {s === 'line' && <path d={`M${sw} ${h - sw} L${w - sw} ${sw}`} stroke={c} stroke-width={sw + 1} stroke-linecap="round" />}
    </svg>
  );
}

export function Board() {
  const s = useStore();
  const desk = useDesktop();
  const [tool, setTool] = useState('select'); // select | lasso | pen | hl | ring | eraser
  const [finger, setFinger] = usePref('board-finger', false);
  const [hlColor, setHlColor] = useState(HL_COLORS[0][0]);
  const [multi, setMulti] = useState([]);
  const [multiOff, setMultiOff] = useState(null);
  const [ringLive, setRingLive] = useState(null);
  // Écran tactile (téléphone, iPad, ordinateur tactile) : on propose l'interrupteur « Écrire au doigt ».
  const touchDevice = (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) || (typeof matchMedia !== 'undefined' && matchMedia('(any-pointer: coarse)').matches);
  const [ink, setInk] = useState(INK_COLORS[0][0]);
  const [sel, setSel] = useState(null);
  const [edit, setEdit] = useState(null);
  const [drag, setDrag] = useState(null); // { id, x, y, w, h } pendant un déplacement
  const [live, setLive] = useState(null); // trait en cours : { d, c, hl } ou { d, lasso }
  // Vue : point du tableau (0,0) affiché en (x, y), à l'échelle s.
  const [cam, setCamState] = useState({ x: 0, y: 0, s: 1 });
  const camRef = useRef(cam);
  const setCam = (c) => { camRef.current = c; setCamState(c); };
  const scale = cam.s;
  const touches = useRef(new Map()); // doigts posés sur le tableau
  const pinch = useRef(null); // pincement en cours
  const pinched = useRef(false); // le geste en cours a tourné au pincement
  const [reset, setReset] = useState(false);
  const [shapeMenu, setShapeMenu] = useState(false);
  const view = useRef();
  const board = useRef();

  const items = s.board.map((it) => (drag && drag.id === it.id ? { ...it, ...drag } : it));
  const selItem = items.find((x) => x.id === sel);
  const topZ = () => s.board.reduce((m, x) => Math.max(m, x.z || 0), 0) + 1;

  // Coordonnées du tableau à partir d'un événement.
  const at = (e) => {
    const r = rect(view.current), p = point(e), c = camRef.current;
    return { x: Math.round((p.x - r.left - c.x) / c.s), y: Math.round((p.y - r.top - c.y) / c.s) };
  };
  // Centre de la partie visible, pour poser un nouvel élément.
  const center = () => {
    const v = view.current, c = camRef.current;
    return { x: Math.round((v.clientWidth / 2 - c.x) / c.s), y: Math.round((v.clientHeight / 2 - c.y) / c.s) };
  };

  useEffect(() => { if (sel && !s.board.some((x) => x.id === sel)) setSel(null); }, [s.board]);
  // Au premier affichage, on centre la vue sur le point (900, 600) du tableau.
  useEffect(() => {
    const v = view.current;
    if (v) setCam({ x: v.clientWidth / 2 - 900, y: v.clientHeight / 2 - 600, s: 1 });
  }, []);

  // Zoom autour d'un point de l'écran (px, py relatifs à la vue).
  const zoomAt = (ns, px, py, from = camRef.current) => {
    ns = clampS(ns);
    const bx = (px - from.x) / from.s, by = (py - from.y) / from.s;
    setCam({ s: ns, x: px - bx * ns, y: py - by * ns });
  };

  // Pincer à deux doigts pour zoomer (et déplacer), molette ou pavé tactile sur ordinateur.
  useEffect(() => {
    const v = view.current;
    if (!v) return undefined;
    const rel = (e) => { const r = rect(v), p = point(e); return { x: p.x - r.left, y: p.y - r.top }; };
    const startPinch = () => {
      const [a, b] = [...touches.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, cam: camRef.current };
      pinched.current = true;
      setLive(null); setRingLive(null); setDrag(null); setMultiOff(null);
    };
    const down = (e) => {
      if (e.pointerType !== 'touch') return;
      touches.current.set(e.pointerId, rel(e));
      if (touches.current.size === 2) startPinch();
    };
    const move = (e) => {
      if (!touches.current.has(e.pointerId)) return;
      touches.current.set(e.pointerId, rel(e));
      const p = pinch.current;
      if (!p || touches.current.size < 2) return;
      const [a, b] = [...touches.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1, m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const ns = clampS(p.cam.s * d / p.d);
      const bx = (p.m.x - p.cam.x) / p.cam.s, by = (p.m.y - p.cam.y) / p.cam.s;
      setCam({ s: ns, x: m.x - bx * ns, y: m.y - by * ns });
    };
    const up = (e) => {
      if (!touches.current.delete(e.pointerId)) return;
      if (touches.current.size < 2) pinch.current = null;
      if (touches.current.size === 0) setTimeout(() => { if (!touches.current.size) pinched.current = false; }, 0);
    };
    const wheel = (e) => {
      e.preventDefault();
      const p = rel(e), c = camRef.current;
      if (e.ctrlKey || e.metaKey) zoomAt(c.s * Math.exp(-e.deltaY * 0.01), p.x, p.y);
      else setCam({ ...c, x: c.x - e.deltaX, y: c.y - e.deltaY });
    };
    const noGesture = (e) => e.preventDefault(); // Safari : pas de zoom de la page
    v.addEventListener('pointerdown', down, true);
    v.addEventListener('pointermove', move, true);
    v.addEventListener('pointerup', up, true);
    v.addEventListener('pointercancel', up, true);
    v.addEventListener('wheel', wheel, { passive: false });
    v.addEventListener('gesturestart', noGesture);
    v.addEventListener('gesturechange', noGesture);
    return () => {
      v.removeEventListener('pointerdown', down, true);
      v.removeEventListener('pointermove', move, true);
      v.removeEventListener('pointerup', up, true);
      v.removeEventListener('pointercancel', up, true);
      v.removeEventListener('wheel', wheel);
      v.removeEventListener('gesturestart', noGesture);
      v.removeEventListener('gesturechange', noGesture);
    };
  }, []);

  const addNote = () => {
    const c = center();
    const id = addBoard({ k: 'note', x: c.x - 90, y: c.y - 90, w: 180, h: 180, c: NOTE_COLORS[0][0], t: '', z: topZ() });
    setTool('select'); setSel(id); setEdit(id);
  };
  const addShape = (sh) => {
    setShapeMenu(false);
    const c = center();
    const id = addBoard({ k: 'shape', s: sh, x: c.x - 80, y: c.y - 60, w: 160, h: sh === 'line' ? 100 : 120, c: ink, z: topZ() });
    setTool('select'); setSel(id);
  };

  /* ---------- Dessin, gomme et défilement au doigt ---------- */
  const eraseAt = (e) => {
    document.elementsFromPoint(e.clientX, e.clientY).forEach((el) => {
      const id = el.getAttribute && el.getAttribute('data-ink');
      if (id) delBoard(id);
    });
  };
  // Suit un geste sur le tableau jusqu'au lâcher.
  // Si un deuxième doigt se pose (pincement), le geste est abandonné.
  const follow = (e, onMove, onUp) => {
    const el = view.current;
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* déjà relâché */ }
    const id = e.pointerId;
    const mv = (ev) => { if (ev.pointerId === id && !pinched.current) onMove(ev); };
    const up = (ev) => {
      if (ev.pointerId !== id) return;
      el.removeEventListener('pointermove', mv);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      if (onUp && !pinched.current) onUp(ev);
    };
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  // Écrire : au stylet ou à la souris ; au doigt seulement si l'interrupteur est activé.
  const canWrite = (e) => e.pointerType !== 'touch' || finger;
  const pan = (e, onTap) => {
    const p0 = point(e), c0 = camRef.current;
    let moved = false;
    follow(e, (ev) => {
      const p = point(ev), dx = p.x - p0.x, dy = p.y - p0.y;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      moved = true;
      setCam({ ...c0, x: c0.x + dx, y: c0.y + dy });
    }, () => { if (!moved && onTap) onTap(); });
  };
  const stroke = (e, hl) => {
    setSel(null); setEdit(null); setMulti([]);
    const p0 = at(e);
    let d = `M${p0.x} ${p0.y}`;
    let last = p0;
    const c = hl ? hlColor : ink;
    setLive({ d, c, hl });
    follow(e, (ev) => {
      const list = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev];
      list.forEach((pe) => {
        const p = at(pe);
        if (Math.abs(p.x - last.x) + Math.abs(p.y - last.y) < 2) return;
        d += ` L${p.x} ${p.y}`;
        last = p;
      });
      setLive({ d, c, hl });
    }, () => {
      if (d.indexOf('L') < 0) d += ` L${p0.x + 0.1} ${p0.y + 0.1}`; // un simple point
      addBoard(hl ? { k: 'ink', hl: true, d: d.slice(0, 60000), c, sw: 18, z: topZ() } : { k: 'ink', d: d.slice(0, 60000), c, sw: 4, z: topZ() });
      setLive(null);
    });
  };
  // Entourer : on trace un ovale en faisant glisser.
  const ring = (e) => {
    setSel(null); setEdit(null); setMulti([]);
    const p0 = at(e);
    let r = null;
    follow(e, (ev) => {
      const p = at(ev);
      r = { x: Math.min(p0.x, p.x), y: Math.min(p0.y, p.y), w: Math.abs(p.x - p0.x), h: Math.abs(p.y - p0.y) };
      setRingLive(r);
    }, () => {
      setRingLive(null);
      if (r && r.w > 12 && r.h > 12) addBoard({ k: 'shape', s: 'ring', x: r.x - 6, y: r.y - 6, w: r.w + 12, h: r.h + 12, c: ink, z: topZ() });
    });
  };
  // Lasso : on entoure des éléments pour les choisir ensemble.
  const lasso = (e) => {
    setSel(null); setEdit(null);
    const pts = [at(e)];
    setLive({ d: `M${pts[0].x} ${pts[0].y}`, lasso: true });
    follow(e, (ev) => {
      const p = at(ev);
      const l = pts[pts.length - 1];
      if (Math.abs(p.x - l.x) + Math.abs(p.y - l.y) < 4) return;
      pts.push(p);
      setLive({ d: 'M' + pts.map((q) => q.x + ' ' + q.y).join(' L'), lasso: true });
    }, () => {
      setLive(null);
      const ids = s.board.filter((x) => { const b = bbox(x); return b && inside(pts, b.x + b.w / 2, b.y + b.h / 2); }).map((x) => x.id);
      setMulti(ids);
    });
  };
  const onBoardDown = (e) => {
    const writeTool = tool === 'pen' || tool === 'hl' || tool === 'ring';
    if (tool === 'eraser') {
      if (!canWrite(e)) { e.preventDefault(); pan(e); return; }
      e.preventDefault();
      eraseAt(e);
      follow(e, eraseAt);
      return;
    }
    if (tool === 'lasso') { e.preventDefault(); lasso(e); return; }
    if (writeTool) {
      e.preventDefault();
      if (!canWrite(e)) { pan(e); return; } // doigt sans l'interrupteur : on fait défiler
      if (tool === 'ring') ring(e); else stroke(e, tool === 'hl');
      return;
    }
    // Outil Main : le stylet dessine quand même, le doigt fait défiler.
    if (e.pointerType === 'pen') { e.preventDefault(); stroke(e, false); return; }
    // Sur le fond : on fait glisser la vue ; une simple touche désélectionne.
    if (e.target === view.current || e.target === board.current || e.target.classList.contains('bgrid') || e.target.classList.contains('binks')) {
      e.preventDefault();
      pan(e, () => { setSel(null); setEdit(null); setMulti([]); });
    }
  };

  // Déplacer d'un coup tout ce que le lasso a choisi.
  const moveMulti = (e) => {
    e.stopPropagation();
    e.preventDefault();
    const p0 = at(e);
    let dx = 0, dy = 0;
    follow(e, (ev) => { const p = at(ev); dx = p.x - p0.x; dy = p.y - p0.y; setMultiOff({ dx, dy }); }, () => {
      setMultiOff(null);
      if (!dx && !dy) return;
      s.board.filter((x) => multi.includes(x.id)).forEach((x) => {
        if (x.k === 'ink') setBoard(x.id, { tx: (x.tx || 0) + dx, ty: (x.ty || 0) + dy });
        else setBoard(x.id, { x: x.x + dx, y: x.y + dy });
      });
    });
  };

  /* ---------- Déplacer et redimensionner ---------- */
  const startMove = (e, it, mode) => {
    if (tool !== 'select') return;
    if (edit === it.id && mode === 'move') return; // on écrit dans le post-it
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const p0 = at(e);
    const o = { x: it.x, y: it.y, w: it.w, h: it.h };
    const wasSel = sel === it.id;
    setSel(it.id);
    let moved = false;
    let cur = { id: it.id, ...o };
    const mv = (ev) => {
      if (pinched.current) return;
      const p = at(ev);
      const dx = p.x - p0.x, dy = p.y - p0.y;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      moved = true;
      cur = mode === 'resize'
        ? { id: it.id, x: o.x, y: o.y, w: Math.max(50, o.w + dx), h: Math.max(it.s === 'line' ? 10 : 50, o.h + dy) }
        : { id: it.id, x: o.x + dx, y: o.y + dy, w: o.w, h: o.h };
      setDrag(cur);
    };
    const up = () => {
      el.removeEventListener('pointermove', mv);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      if (pinched.current) { setDrag(null); return; }
      if (moved) setBoard(it.id, { x: cur.x, y: cur.y, w: cur.w, h: cur.h, z: (it.z || 0) >= topZ() - 1 ? it.z : topZ() });
      else if (mode === 'move' && wasSel && it.k === 'note') setEdit(it.id);
      setDrag(null);
    };
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  const zoom = (f) => { const v = view.current; zoomAt(camRef.current.s * f, v.clientWidth / 2, v.clientHeight / 2); };
  // Tout voir : cadre la vue sur l'ensemble des éléments.
  const fit = () => {
    const v = view.current;
    const bs = s.board.map(bbox).filter(Boolean);
    if (!bs.length) { setCam({ x: v.clientWidth / 2 - 900, y: v.clientHeight / 2 - 600, s: 1 }); return; }
    const x1 = Math.min(...bs.map((b) => b.x)), y1 = Math.min(...bs.map((b) => b.y));
    const x2 = Math.max(...bs.map((b) => b.x + b.w)), y2 = Math.max(...bs.map((b) => b.y + b.h));
    const ns = clampS(Math.min(2, (v.clientWidth - 40) / Math.max(1, x2 - x1), (v.clientHeight - 40) / Math.max(1, y2 - y1)));
    setCam({ s: ns, x: v.clientWidth / 2 - ((x1 + x2) / 2) * ns, y: v.clientHeight / 2 - ((y1 + y2) / 2) * ns });
  };
  // Place prise par le tableau (taille des données synchronisées).
  const bytes = s.board.reduce((n, x) => n + JSON.stringify(x).length, 0);
  const heavy = bytes > HEAVY_BYTES || s.board.length > HEAVY_COUNT;
  const inks = s.board.filter((x) => x.k === 'ink').length;

  const isHl = (selItem && selItem.hl) || (!selItem && tool === 'hl');
  const palette = selItem && selItem.k === 'note' ? NOTE_COLORS : isHl ? HL_COLORS : INK_COLORS;
  const curColor = selItem ? selItem.c : isHl ? hlColor : ink;
  const pickColor = (c) => {
    if (selItem) setBoard(selItem.id, { c });
    if (isHl) setHlColor(c); else if (!selItem || selItem.k !== 'note') setInk(c);
  };
  const pick = (t) => { setTool(t); setSel(null); setEdit(null); if (t !== 'lasso' && t !== 'select') setMulti([]); };
  const toolBtn = (t, label, d) => (
    <button type="button" aria-pressed={tool === t ? 'true' : 'false'} onClick={() => pick(t)} title={label} aria-label={label}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d={d} /></svg><span>{label}</span>
    </button>
  );
  const multiItems = s.board.filter((x) => multi.includes(x.id));
  const mbox = multiItems.length ? multiItems.map(bbox).filter(Boolean).reduce((a, b) => ({
    x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), x2: Math.max(a.x2, b.x + b.w), y2: Math.max(a.y2, b.y + b.h)
  }), { x: Infinity, y: Infinity, x2: -Infinity, y2: -Infinity }) : null;
  const off = (x) => (multiOff && multi.includes(x.id) ? multiOff : null);

  const toolbar = (
    <div class="btools" role="toolbar" aria-label="Outils du tableau">
      <div class="bgroup btoolset">
        {toolBtn('select', 'Main', 'M5 3l14 8-6 2-2 6z')}
        {toolBtn('lasso', 'Lasso', 'M7 18c-3-2-4-6-1-9s10-4 13-1 1 8-5 9c-2 0-4-1-4-3M8 17l-2 4')}
        {toolBtn('pen', 'Stylo', 'M4 20l4-1 11-11-3-3L5 16z')}
        {toolBtn('hl', 'Surligneur', 'M9 15l-4 4h6l1-1M9 15l8-8 3 3-8 8zM14 6l4 4')}
        {toolBtn('ring', 'Entourer', 'M12 4c5 0 9 3 9 8s-4 8-9 8-9-3-9-8c0-4 3-7 7-8')}
        {toolBtn('eraser', 'Gomme', 'M8 20h12M5 15l9-9 5 5-8 8H8z')}
      </div>
      {touchDevice && (
        <label class="bgroup bfinger">
          <span>Écrire au doigt</span>
          <button type="button" role="switch" class="switch" aria-checked={finger ? 'true' : 'false'} aria-label="Écrire au doigt" onClick={() => setFinger(!finger)} />
        </label>
      )}
      <div class="bgroup">
        <button type="button" onClick={addNote}><span class="pi" />Post-it</button>
        <div style="position:relative">
          <button type="button" aria-expanded={shapeMenu ? 'true' : 'false'} onClick={() => setShapeMenu(!shapeMenu)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="10" height="10" rx="2" /><circle cx="16" cy="16" r="5" /></svg><span>Forme</span>
          </button>
          {shapeMenu && (
            <div class="bmenu" role="menu">
              {SHAPES.map(([k, l]) => (
                <button type="button" role="menuitem" key={k} onClick={() => addShape(k)}>
                  <ShapeSvg s={k} c="currentColor" w={28} h={22} /><span>{l}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div class="bgroup bcolors" role="radiogroup" aria-label="Couleur">
        {palette.map(([c, n]) => (
          <button type="button" key={c} role="radio" class="bswatch" aria-label={n} aria-checked={curColor === c ? 'true' : 'false'} style={{ background: c }} onClick={() => pickColor(c)} />
        ))}
      </div>
      {multi.length > 0 && !selItem && (
        <div class="bgroup">
          <span class="bcount">{multi.length} choisi{multi.length > 1 ? 's' : ''}</span>
          <button type="button" class="danger-text" aria-label="Supprimer la sélection" onClick={() => { multi.forEach(delBoard); setMulti([]); }}><Trash /></button>
          <button type="button" onClick={() => setMulti([])}>Annuler</button>
        </div>
      )}
      {selItem && (
        <div class="bgroup">
          <button type="button" onClick={() => setBoard(selItem.id, { z: topZ() })}>Devant</button>
          <button type="button" class="danger-text" aria-label="Supprimer" onClick={() => { delBoard(selItem.id); setSel(null); setEdit(null); }}><Trash /></button>
        </div>
      )}
      <div class="bgroup bzoom">
        <button type="button" aria-label="Dézoomer" onClick={() => zoom(1 / 1.25)}>−</button>
        <span>{Math.round(scale * 100)} %</span>
        <button type="button" aria-label="Zoomer" onClick={() => zoom(1.25)}>+</button>
        <button type="button" class="bfit" aria-label="Tout voir" title="Tout voir" onClick={fit}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {desk ? <DeskHead title="Tableau" sub="Post-it, formes et dessins de la famille" /> : <h1 class="title">Tableau</h1>}
      <div class={'bstats' + (heavy ? ' heavy' : '')}>
        <span>{inks} trait{inks > 1 ? 's' : ''} · {s.board.length - inks} objet{s.board.length - inks > 1 ? 's' : ''} · {fmtSize(bytes)}{heavy ? ' : le tableau devient lourd' : ''}</span>
        {s.board.length > 0 && <button type="button" class="link danger-text" onClick={() => setReset(true)}>Réinitialiser</button>}
      </div>
      {reset && (
        <Confirm text={`Effacer tout le tableau (${s.board.length} élément${s.board.length > 1 ? 's' : ''}) pour toute la famille ? On ne pourra pas le récupérer.`} action="Tout effacer"
          onNo={() => setReset(false)} onYes={() => { setReset(false); setSel(null); setEdit(null); setMulti([]); clearBoard(s.board.map((x) => x.id)); toast('Tableau réinitialisé'); }} />
      )}
      {toolbar}
      <div class={'bview tool-' + tool} ref={view} onPointerDown={onBoardDown}
        style={{ backgroundSize: 28 * cam.s + 'px ' + 28 * cam.s + 'px', backgroundPosition: cam.x + 'px ' + cam.y + 'px', '--dot': Math.max(0.6, Math.min(1.6, 1.2 * cam.s)) + 'px' }}>
          <div class="board" ref={board} style={{ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.s})` }}>
            <svg class="binks" width="1" height="1">
              {items.filter((x) => x.k === 'ink').map((x) => (
                <path key={x.id} data-ink={x.id} d={x.d} stroke={x.c} stroke-width={x.sw || 4} fill="none" stroke-linecap={x.hl ? 'butt' : 'round'} stroke-linejoin="round"
                  class={(sel === x.id || multi.includes(x.id) ? 'sel' : '') + (x.hl ? ' hl' : '')}
                  transform={(x.tx || x.ty || off(x)) ? `translate(${(x.tx || 0) + (off(x) ? off(x).dx : 0)} ${(x.ty || 0) + (off(x) ? off(x).dy : 0)})` : undefined}
                  onPointerDown={(e) => { if (tool === 'select' && e.pointerType !== 'pen') { e.stopPropagation(); setSel(x.id); setEdit(null); } }} />
              ))}
              {live && (live.lasso
                ? <path d={live.d} stroke="#2457FF" stroke-width="2" stroke-dasharray="6 5" fill="rgba(36,87,255,.06)" />
                : <path d={live.d} stroke={live.c} stroke-width={live.hl ? 18 : 4} fill="none" stroke-linecap={live.hl ? 'butt' : 'round'} stroke-linejoin="round" class={live.hl ? 'hl' : ''} />)}
              {ringLive && <ellipse cx={ringLive.x + ringLive.w / 2} cy={ringLive.y + ringLive.h / 2} rx={ringLive.w / 2} ry={ringLive.h / 2} stroke={ink} stroke-width="5" fill="none" />}
            </svg>
            {items.filter((x) => x.k !== 'ink').map((x) => (
              <div key={x.id} class={'bitem ' + x.k + (sel === x.id || multi.includes(x.id) ? ' sel' : '')} data-id={x.id}
                style={{ left: x.x + (off(x) ? off(x).dx : 0) + 'px', top: x.y + (off(x) ? off(x).dy : 0) + 'px', width: x.w + 'px', height: x.h + 'px', zIndex: x.z || 1, background: x.k === 'note' ? x.c : 'transparent' }}
                onPointerDown={(e) => startMove(e, x, 'move')}>
                {x.k === 'note' && (edit === x.id ? (
                  <textarea class="ntext" aria-label="Texte du post-it" defaultValue={x.t} maxLength={500} ref={(el) => el && document.activeElement !== el && el.focus()}
                    onBlur={(e) => { if (e.target.value !== (x.t || '')) setBoard(x.id, { t: e.target.value }); setEdit(null); }} />
                ) : (
                  <div class="ntext">{x.t || <span class="nph">Touchez deux fois pour écrire</span>}</div>
                ))}
                {x.k === 'shape' && <ShapeSvg s={x.s} c={x.c} w={x.w} h={x.h} />}
                {sel === x.id && tool === 'select' && <span class="bresize" aria-hidden="true" onPointerDown={(e) => startMove(e, x, 'resize')} />}
              </div>
            ))}
            {mbox && isFinite(mbox.x) && (
              <div class="bmulti" aria-label="Déplacer la sélection" style={{
                left: mbox.x - 10 + (multiOff ? multiOff.dx : 0) + 'px', top: mbox.y - 10 + (multiOff ? multiOff.dy : 0) + 'px',
                width: mbox.x2 - mbox.x + 20 + 'px', height: mbox.y2 - mbox.y + 20 + 'px'
              }} onPointerDown={moveMulti} />
            )}
          </div>
      </div>
      <p class="note" style="margin:0">{({
        pen: 'Écrivez au stylet ou à la souris.', hl: 'Surlignez au stylet ou à la souris.', ring: 'Faites glisser pour entourer.',
        eraser: 'Passez sur un trait pour l’effacer.', lasso: 'Entourez des éléments pour les choisir, puis faites glisser le cadre pour les déplacer.'
      })[tool] || 'Touchez un élément pour le choisir, faites-le glisser pour le déplacer. Pincez à deux doigts pour zoomer. Le stylet écrit directement.'}{touchDevice && !finger && tool !== 'select' && tool !== 'lasso' ? ' Au doigt, vous faites défiler : activez « Écrire au doigt » pour écrire.' : ''}</p>
    </>
  );
}
