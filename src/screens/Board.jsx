// Tableau blanc de la famille : post-it, formes et dessin (au stylet ou au doigt).
import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore } from '../lib/store.js';
import { addBoard, setBoard, delBoard } from '../lib/actions.js';
import { useDesktop, DeskHead } from '../ui/desk.jsx';
import { Trash } from '../ui/icons.jsx';

const W = 2400;
const H = 1800;
export const NOTE_COLORS = [['#FFE066', 'Jaune'], ['#FFB3C7', 'Rose'], ['#B8F2B0', 'Vert'], ['#A8D8FF', 'Bleu'], ['#FFC98B', 'Orange'], ['#D9C2FF', 'Violet']];
export const INK_COLORS = [['#1d1d1f', 'Noir'], ['#2457FF', 'Bleu'], ['#FF3B30', 'Rouge'], ['#1E9E4A', 'Vert'], ['#FF9500', 'Orange'], ['#AF52DE', 'Violet']];
const SHAPES = [['rect', 'Rectangle'], ['ellipse', 'Rond'], ['tri', 'Triangle'], ['line', 'Trait']];

function ShapeSvg({ s, c, w, h }) {
  const sw = 4;
  const fill = s === 'line' ? 'none' : c + '22';
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style="display:block;overflow:visible">
      {s === 'rect' && <rect x={sw / 2} y={sw / 2} width={w - sw} height={h - sw} rx="10" fill={fill} stroke={c} stroke-width={sw} />}
      {s === 'ellipse' && <ellipse cx={w / 2} cy={h / 2} rx={w / 2 - sw / 2} ry={h / 2 - sw / 2} fill={fill} stroke={c} stroke-width={sw} />}
      {s === 'tri' && <path d={`M${w / 2} ${sw} L${w - sw} ${h - sw} L${sw} ${h - sw}Z`} fill={fill} stroke={c} stroke-width={sw} stroke-linejoin="round" />}
      {s === 'line' && <path d={`M${sw} ${h - sw} L${w - sw} ${sw}`} stroke={c} stroke-width={sw + 1} stroke-linecap="round" />}
    </svg>
  );
}

export function Board() {
  const s = useStore();
  const desk = useDesktop();
  const [tool, setTool] = useState('select'); // select | pen | eraser
  const [ink, setInk] = useState(INK_COLORS[0][0]);
  const [sel, setSel] = useState(null);
  const [edit, setEdit] = useState(null);
  const [drag, setDrag] = useState(null); // { id, x, y, w, h } pendant un déplacement
  const [live, setLive] = useState(''); // trait en cours
  const [scale, setScale] = useState(1);
  const [shapeMenu, setShapeMenu] = useState(false);
  const view = useRef();
  const board = useRef();
  const penSeen = useRef(false);

  const items = s.board.map((it) => (drag && drag.id === it.id ? { ...it, ...drag } : it));
  const selItem = items.find((x) => x.id === sel);
  const topZ = () => s.board.reduce((m, x) => Math.max(m, x.z || 0), 0) + 1;

  // Coordonnées du tableau à partir d'un événement.
  const at = (e) => {
    const r = board.current.getBoundingClientRect();
    return { x: Math.round((e.clientX - r.left) / scale), y: Math.round((e.clientY - r.top) / scale) };
  };
  // Centre de la partie visible, pour poser un nouvel élément.
  const center = () => {
    const v = view.current;
    return { x: Math.round((v.scrollLeft + v.clientWidth / 2) / scale), y: Math.round((v.scrollTop + v.clientHeight / 2) / scale) };
  };

  useEffect(() => { if (sel && !s.board.some((x) => x.id === sel)) setSel(null); }, [s.board]);
  // Au premier affichage, on centre un peu la vue.
  useEffect(() => {
    const v = view.current;
    if (v) requestAnimationFrame(() => { v.scrollLeft = Math.max(0, (W - v.clientWidth) / 2 - 300); v.scrollTop = Math.max(0, (H - v.clientHeight) / 2 - 300); });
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
  const onBoardDown = (e) => {
    if (e.pointerType === 'pen') penSeen.current = true;
    const drawing = tool === 'pen' || (e.pointerType === 'pen' && tool !== 'eraser');
    if (tool === 'eraser') {
      e.preventDefault();
      board.current.setPointerCapture(e.pointerId);
      eraseAt(e);
      const mv = (ev) => eraseAt(ev);
      const up = () => { board.current.removeEventListener('pointermove', mv); board.current.removeEventListener('pointerup', up); board.current.removeEventListener('pointercancel', up); };
      board.current.addEventListener('pointermove', mv);
      board.current.addEventListener('pointerup', up);
      board.current.addEventListener('pointercancel', up);
      return;
    }
    if (drawing && !(tool === 'pen' && e.pointerType === 'touch' && penSeen.current)) {
      // Trait : au stylet toujours, au doigt avec l'outil Stylo.
      e.preventDefault();
      setSel(null); setEdit(null);
      board.current.setPointerCapture(e.pointerId);
      const p0 = at(e);
      let d = `M${p0.x} ${p0.y}`;
      let last = p0;
      setLive(d);
      const mv = (ev) => {
        const list = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev];
        list.forEach((pe) => {
          const p = at(pe);
          if (Math.abs(p.x - last.x) + Math.abs(p.y - last.y) < 2) return;
          d += ` L${p.x} ${p.y}`;
          last = p;
        });
        setLive(d);
      };
      const up = () => {
        board.current.removeEventListener('pointermove', mv);
        board.current.removeEventListener('pointerup', up);
        board.current.removeEventListener('pointercancel', up);
        if (d.indexOf('L') < 0) d += ` L${p0.x + 0.1} ${p0.y + 0.1}`; // un simple point
        addBoard({ k: 'ink', d: d.slice(0, 60000), c: ink, sw: 4, z: topZ() });
        setLive('');
      };
      board.current.addEventListener('pointermove', mv);
      board.current.addEventListener('pointerup', up);
      board.current.addEventListener('pointercancel', up);
      return;
    }
    if (tool === 'pen' && e.pointerType === 'touch') {
      // iPad avec stylet : le doigt fait défiler, le stylet dessine.
      e.preventDefault();
      const v = view.current;
      const sx = e.clientX, sy = e.clientY, l0 = v.scrollLeft, t0 = v.scrollTop;
      board.current.setPointerCapture(e.pointerId);
      const mv = (ev) => { v.scrollLeft = l0 - (ev.clientX - sx); v.scrollTop = t0 - (ev.clientY - sy); };
      const up = () => { board.current.removeEventListener('pointermove', mv); board.current.removeEventListener('pointerup', up); board.current.removeEventListener('pointercancel', up); };
      board.current.addEventListener('pointermove', mv);
      board.current.addEventListener('pointerup', up);
      board.current.addEventListener('pointercancel', up);
      return;
    }
    // Outil Sélection, sur le fond : on désélectionne (et le doigt fait défiler).
    if (e.target === board.current || e.target.classList.contains('bgrid')) { setSel(null); setEdit(null); }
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
      const p = at(ev);
      const dx = p.x - p0.x, dy = p.y - p0.y;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      moved = true;
      cur = mode === 'resize'
        ? { id: it.id, x: o.x, y: o.y, w: Math.max(50, o.w + dx), h: Math.max(it.s === 'line' ? 10 : 50, o.h + dy) }
        : { id: it.id, x: Math.min(W - 40, Math.max(0, o.x + dx)), y: Math.min(H - 40, Math.max(0, o.y + dy)), w: o.w, h: o.h };
      setDrag(cur);
    };
    const up = () => {
      el.removeEventListener('pointermove', mv);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      if (moved) setBoard(it.id, { x: cur.x, y: cur.y, w: cur.w, h: cur.h, z: (it.z || 0) >= topZ() - 1 ? it.z : topZ() });
      else if (mode === 'move' && wasSel && it.k === 'note') setEdit(it.id);
      setDrag(null);
    };
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  const zoom = (f) => {
    const v = view.current;
    const c = center();
    const ns = Math.min(2, Math.max(0.4, Math.round(scale * f * 10) / 10));
    setScale(ns);
    requestAnimationFrame(() => { v.scrollLeft = c.x * ns - v.clientWidth / 2; v.scrollTop = c.y * ns - v.clientHeight / 2; });
  };

  const palette = selItem && selItem.k === 'note' ? NOTE_COLORS : INK_COLORS;
  const curColor = selItem ? selItem.c : ink;
  const pickColor = (c) => { if (selItem) setBoard(selItem.id, { c }); if (!selItem || selItem.k !== 'note') setInk(c); };

  const toolbar = (
    <div class="btools" role="toolbar" aria-label="Outils du tableau">
      <div class="bgroup">
        <button type="button" aria-pressed={tool === 'select' ? 'true' : 'false'} onClick={() => setTool('select')} title="Sélection">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M5 3l14 8-6 2-2 6z" /></svg><span>Main</span>
        </button>
        <button type="button" aria-pressed={tool === 'pen' ? 'true' : 'false'} onClick={() => { setTool('pen'); setSel(null); setEdit(null); }} title="Stylo">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l4-1 11-11-3-3L5 16z" /></svg><span>Stylo</span>
        </button>
        <button type="button" aria-pressed={tool === 'eraser' ? 'true' : 'false'} onClick={() => { setTool('eraser'); setSel(null); setEdit(null); }} title="Gomme">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M8 20h12M5 15l9-9 5 5-8 8H8z" /></svg><span>Gomme</span>
        </button>
      </div>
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
      </div>
    </div>
  );

  return (
    <>
      {desk ? <DeskHead title="Tableau" sub="Post-it, formes et dessins de la famille" /> : <h1 class="title">Tableau</h1>}
      {toolbar}
      <div class={'bview tool-' + tool} ref={view}>
        <div class="bsize" style={{ width: W * scale + 'px', height: H * scale + 'px' }}>
          <div class="board" ref={board} style={{ width: W + 'px', height: H + 'px', transform: `scale(${scale})` }} onPointerDown={onBoardDown}>
            <div class="bgrid" />
            <svg class="binks" width={W} height={H}>
              {items.filter((x) => x.k === 'ink').map((x) => (
                <path key={x.id} data-ink={x.id} d={x.d} stroke={x.c} stroke-width={x.sw || 4} fill="none" stroke-linecap="round" stroke-linejoin="round"
                  class={sel === x.id ? 'sel' : ''}
                  onPointerDown={(e) => { if (tool === 'select' && e.pointerType !== 'pen') { e.stopPropagation(); setSel(x.id); setEdit(null); } }} />
              ))}
              {live && <path d={live} stroke={ink} stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round" />}
            </svg>
            {items.filter((x) => x.k !== 'ink').map((x) => (
              <div key={x.id} class={'bitem ' + x.k + (sel === x.id ? ' sel' : '')} data-id={x.id}
                style={{ left: x.x + 'px', top: x.y + 'px', width: x.w + 'px', height: x.h + 'px', zIndex: x.z || 1, background: x.k === 'note' ? x.c : 'transparent' }}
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
          </div>
        </div>
      </div>
      <p class="note" style="margin:0">{tool === 'pen' ? 'Dessinez au doigt ou au stylet. Avec un stylet (Apple Pencil), le doigt fait défiler.' : tool === 'eraser' ? 'Passez sur un trait pour l’effacer.' : 'Touchez un élément pour le choisir, faites-le glisser pour le déplacer. Avec un stylet, vous pouvez dessiner directement.'}</p>
    </>
  );
}
