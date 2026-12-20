// Petites fonctions partagées : couleurs, dates, photos.

export const COLORS = ['#2f4bd8', '#c2410c', '#7c3aed', '#0f766e', '#be185d', '#1e7a4c', '#a16207', '#475569'];

export const initial = (name) => ((name || '?').trim()[0] || '?').toUpperCase();
export const plural = (n, one, many) => `${n} ${n > 1 ? many || one + 's' : one}`;

const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
export const weekStart = (d) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};

const DAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const dayName = (d) => cap(DAYS[d.getDay()]);
export const shortDate = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;

/** Libellé et groupe d'une échéance : [texte, couleur, gras, groupe, ordre]. */
export function dueInfo(t, today = new Date()) {
  if (!t.due) return ['Sans date', 'var(--muted)', 500, 'Sans date', 4];
  const d = parseYmd(t.due);
  const t0 = ymd(today);
  const time = t.time ? ' · ' + t.time.replace(':', ' h ') : '';
  const label = `${dayName(d)} ${shortDate(d)}`;
  if (t.due < t0) return [`En retard · ${label}`, 'var(--danger)', 700, 'En retard', 0];
  if (t.due === t0) return [`Aujourd’hui${time}`, 'var(--ok)', 700, 'Aujourd’hui', 1];
  if (t.due === ymd(addDays(today, 1))) return [`Demain${time}`, 'var(--muted)', 600, 'Cette semaine', 2];
  if (t.due <= ymd(addDays(today, 7))) return [label + time, 'var(--muted)', 500, 'Cette semaine', 2];
  return [label + time, 'var(--muted)', 500, 'Plus tard', 3];
}

/** Réduit une photo pour qu'elle tienne dans un document Firestore (~100 Ko). */
export function compressImage(file, max = 1024, quality = 0.7) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * r);
      c.height = Math.round(img.height * r);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = quality;
      let out = c.toDataURL('image/jpeg', q);
      while (out.length > 180000 && q > 0.3) {
        q -= 0.1;
        out = c.toDataURL('image/jpeg', q);
      }
      resolve(out);
    };
    img.onerror = () => reject(new Error('Image illisible.'));
    img.src = url;
  });
}

export const timeAgo = (at) => {
  const m = Math.round((Date.now() - at) / 60000);
  if (m < 1) return 'à l’instant';
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  const d = new Date(at);
  return `le ${shortDate(d)}`;
};
