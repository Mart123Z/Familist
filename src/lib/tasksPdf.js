// Export des tâches en PDF (A4), rangé par liste puis par catégorie. Chargé seulement à la demande.
import { jsPDF } from 'jspdf';
import { groupTasks } from './backup.js';
import { listColor } from './lists.js';
import { parseYmd, plural } from './util.js';

const W = 210, H = 297, M = 16, BOTTOM = H - 18;
const PT = 0.3528; // un point en mm
const INK = [28, 28, 30], MUTED = [110, 110, 115], LINE = [222, 222, 226], RED = [200, 40, 35];

// Les polices de base du PDF ne connaissent que l'alphabet occidental : le reste (emojis, flèches…)
// est dessiné par le navigateur puis placé dans la page comme une petite image.
const PLAIN = /[\x20-\x7E\xA0-\xFF€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/;
const clean = (t) => String(t || '').normalize('NFC').replace(/[\u2009\u202f]/g, '\xA0').replace(/\t/g, ' ').replace(/[\u0000-\u0009\u000b-\u001f\u200b\ufeff]/g, '');
function runs(word) {
  const out = [];
  for (const ch of word) {
    const plain = PLAIN.test(ch);
    const last = out[out.length - 1];
    if (last && last.plain === plain) last.s += ch; else out.push({ plain, s: ch });
  }
  return out;
}
const imgCache = new Map();
function drawn(s, color) {
  const key = color.join() + s;
  if (!imgCache.has(key)) {
    const c = document.createElement('canvas');
    const font = '64px system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    let x = c.getContext('2d');
    x.font = font;
    c.width = Math.min(2000, Math.max(1, Math.ceil(x.measureText(s).width)));
    c.height = 84;
    x = c.getContext('2d');
    x.font = font;
    x.fillStyle = `rgb(${color.join()})`;
    x.fillText(s, 0, 64);
    imgCache.set(key, { url: c.toDataURL('image/png'), w: c.width / 64 });
  }
  return imgCache.get(key);
}

export function tasksPdf(ctx, now = new Date()) {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  pdf.setProperties({ title: 'Tâches Familist', creator: 'Familist' });
  pdf.setLanguage('fr-FR');
  let y = M;
  let running = ''; // liste en cours, rappelée en haut des pages suivantes
  const people = Object.fromEntries(ctx.members.map((m) => [m.id, m.name]));

  const page = () => {
    pdf.addPage();
    y = M;
    if (running) { text(running + ' (suite)', { size: 9, color: MUTED }); y += 2; }
  };
  const need = (h) => { if (y + h > BOTTOM) page(); };

  const width = (word, size) => runs(word).reduce((n, r) => n + (r.plain ? pdf.getTextWidth(r.s) : drawn(r.s, INK).w * size * PT), 0);
  function wrap(t, size, max) {
    const lines = [];
    clean(t).split('\n').forEach((para) => {
      let line = '';
      para.split(' ').forEach((w) => {
        const next = line ? line + ' ' + w : w;
        if (width(next, size) <= max) { line = next; return; }
        if (line) lines.push(line);
        line = w;
        if (width(w, size) > max) { // un mot plus long que la ligne (adresse web…)
          line = '';
          for (const ch of w) {
            if (line && width(line + ch, size) > max) { lines.push(line); line = ''; }
            line += ch;
          }
        }
      });
      lines.push(line);
    });
    return lines;
  }
  /** Écrit un texte sur autant de lignes que nécessaire, à partir de y. */
  function text(t, { x = M, size = 10, bold = false, color = INK, max = W - M - x, strike = false } = {}) {
    const lh = size * PT * 1.32;
    const font = () => { pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size); pdf.setTextColor(...color); };
    font();
    wrap(t, size, max).forEach((line) => {
      if (y + lh > BOTTOM) { page(); font(); }
      let cx = x;
      const base = y + size * PT;
      runs(line).forEach((r) => {
        if (r.plain) {
          pdf.text(r.s, cx, base);
          cx += pdf.getTextWidth(r.s);
        } else {
          const im = drawn(r.s, color);
          pdf.addImage(im.url, 'PNG', cx, base - size * PT, im.w * size * PT, (84 / 64) * size * PT, undefined, 'FAST');
          cx += im.w * size * PT;
        }
      });
      if (strike && line) { pdf.setDrawColor(...color); pdf.setLineWidth(0.2); pdf.line(x, base - size * PT * 0.3, cx, base - size * PT * 0.3); }
      y += lh;
    });
  }
  const box = (x, top, s, on) => {
    pdf.setLineWidth(0.3);
    pdf.setDrawColor(...(on ? MUTED : INK));
    pdf.roundedRect(x, top, s, s, 0.6, 0.6, 'S');
    if (on) { pdf.line(x + s * 0.22, top + s * 0.55, x + s * 0.43, top + s * 0.76); pdf.line(x + s * 0.43, top + s * 0.76, x + s * 0.8, top + s * 0.26); }
  };

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const longDate = (d) => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const shortD = (ms) => new Date(ms).toLocaleDateString('fr-FR');

  function photosRow(list, x) {
    const h = 28;
    let cx = x, placed = false;
    list.forEach((src) => {
      // Une photo peut porter des paramètres dans son en-tête (« ;drive=… ») : jsPDF ne les comprend pas.
      const p = src.replace(/^(data:image\/\w+)[^,]*,/, '$1;base64,');
      try {
        const im = pdf.getImageProperties(p);
        const w = Math.min(60, (h * im.width) / im.height);
        if (!placed || cx + w > W - M) {
          if (placed) y += h + 2;
          need(h + 2);
          cx = x;
          placed = true;
        }
        pdf.addImage(p, im.fileType, cx, y + 0.5, w, (w * im.height) / im.width, undefined, 'FAST');
        cx += w + 2;
      } catch (e) { /* photo illisible : on garde le reste de la tâche */ }
    });
    if (placed) y += h + 2;
  }

  function task(t, { showCat }) {
    need(9);
    const x = M + 7;
    box(M + 0.5, y + 0.3, 3.6, t.done);
    text(t.t, { x, size: 11, bold: !t.done, color: t.done ? MUTED : INK, strike: t.done });
    const late = t.due && !t.done && parseYmd(t.due) < today;
    if (t.due) text((late ? 'En retard : ' : 'Échéance : ') + longDate(parseYmd(t.due)) + (t.time ? ' à ' + t.time.replace(':', ' h ') : ''), { x, size: 9, color: late ? RED : MUTED });
    const meta = [];
    if (showCat && t.cat) meta.push(t.cat);
    if (t.who) meta.push('Pour ' + (people[t.who] || '?'));
    if (!t.fam && t.shared) meta.push(t.owner === ctx.uid ? 'Partagée avec la famille' : 'Partagée par ' + (t.ownerName || people[t.owner] || '?'));
    if (t.done && t.doneAt) meta.push('Terminée le ' + shortD(t.doneAt));
    if (meta.length) text(meta.join(' · '), { x, size: 9, color: MUTED });
    (t.subs || []).forEach((s) => {
      need(5);
      box(x + 0.3, y + 0.7, 2.6, s.done);
      text(s.t, { x: x + 5, size: 9.5, color: s.done ? MUTED : INK });
    });
    if (t.note) { y += 0.6; text(t.note, { x, size: 9.5, color: [70, 70, 75] }); }
    if ((t.photos || []).length) photosRow(t.photos, x);
    (t.comments || []).forEach((c) => text(`${c.name || '?'}${c.at ? ' (' + shortD(c.at) + ')' : ''} : ${c.text}`, { x: x + 3, size: 9, color: MUTED }));
    y += 2.4;
  }

  // ---------- Première page : titre et sommaire ----------
  const groups = groupTasks({ ...ctx, tasks: ctx.tasks.filter((t) => !t.trashed) });
  text('Mes tâches', { size: 24, bold: true });
  y += 1;
  text(`Familist · exporté le ${longDate(now)} par ${ctx.name}`, { size: 10, color: MUTED });
  y += 4;
  const parts = groups.map(({ list, tasks }) => ({
    list,
    open: tasks.filter((t) => !t.done && !t.archived),
    done: tasks.filter((t) => t.done && !t.archived),
    arch: tasks.filter((t) => t.archived)
  }));
  const counts = (p) => [`${plural(p.open.length, 'tâche')} à faire`, p.done.length && plural(p.done.length, 'terminée'), p.arch.length && plural(p.arch.length, 'archivée')].filter(Boolean).join(' · ');
  parts.forEach((p) => {
    pdf.setFillColor(listColor(p.list));
    pdf.circle(M + 1.6, y + 2.1, 1.6, 'F');
    text(p.list.name, { x: M + 6, size: 11, bold: true, max: 60 });
    y -= 11 * PT * 1.32;
    text(counts(p), { x: M + 70, size: 10, color: MUTED });
    y += 1.6;
  });

  // ---------- Une partie par liste ----------
  const section = (title) => { need(16); y += 2; text(title, { size: 12, bold: true, color: MUTED }); y += 1.4; };
  parts.forEach((p) => {
    running = '';
    y += 7;
    need(34);
    const color = listColor(p.list);
    pdf.setFillColor(color);
    pdf.rect(M, y, 1.6, 12, 'F');
    text(p.list.name, { x: M + 5, size: 17, bold: true });
    text(`${p.list.family ? 'Liste de la famille' : 'Liste privée'} · ${counts(p)}`, { x: M + 5, size: 9, color: MUTED });
    y += 3;
    running = p.list.name;
    if (!p.open.length) text('Rien à faire.', { size: 10, color: MUTED });
    let cat = null;
    p.open.forEach((t) => {
      if ((t.cat || '') !== cat) {
        cat = t.cat || '';
        if (cat) {
          need(18);
          y += 1.5;
          text(cat, { size: 12.5, bold: true });
          pdf.setDrawColor(...LINE);
          pdf.setLineWidth(0.3);
          pdf.line(M, y + 0.6, W - M, y + 0.6);
          y += 2.6;
        }
      }
      task(t, {});
    });
    if (p.done.length) { section('Terminées'); p.done.forEach((t) => task(t, { showCat: true })); }
    if (p.arch.length) { section('Archives'); p.arch.forEach((t) => task(t, { showCat: true })); }
  });

  const n = pdf.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    pdf.setPage(i);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(...MUTED);
    pdf.text('Familist · tâches au ' + shortD(now), M, H - 9);
    pdf.text(`Page ${i} sur ${n}`, W - M, H - 9, { align: 'right' });
  }
  return pdf.output('blob');
}
