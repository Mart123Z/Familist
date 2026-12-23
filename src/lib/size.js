// Taille de l'interface : un zoom sur toute la page, choisi pour un compte sur un appareil.
// Le choix reste dans l'appareil (une clé par compte) : le téléphone et l'ordinateur gardent chacun le leur.
import { useLayoutEffect, useState } from 'preact/hooks';
import { isIOS } from './install.js';

export const SIZES = [
  ['xs', 'Très petite', 0.75],
  ['s', 'Petite', 0.87],
  ['m', 'Normale', 1],
  ['xl', 'Très grande', 1.25]
];
const key = (uid) => 'familist:size:' + uid;
const known = (k) => (SIZES.some(([x]) => x === k) ? k : 'm');
const read = (uid) => { try { return known(localStorage.getItem(key(uid))); } catch (e) { return 'm'; } };

let zoom = 1;
let ratio = 1; // px mesurés par getBoundingClientRect pour 1 px de style (selon le navigateur, zoom compris ou non)
const subs = new Set();
/** Prévient quand la taille change. */
export const onZoom = (f) => { subs.add(f); return () => subs.delete(f); };

/** Adapte un seuil « (min-width: 1024px) » : une interface plus petite laisse la place d'un écran plus grand. */
export const scaleQuery = (q) => (zoom === 1 ? q : q.replace(/(\d*\.?\d+)px/g, (_, n) => +(n * zoom).toFixed(2) + 'px'));

/** Position d'un pointeur, en px de style. */
export const point = (e) => ({ x: e.clientX / zoom, y: e.clientY / zoom });
/** Place d'un élément à l'écran, en px de style. */
export const rect = (el) => {
  const r = el.getBoundingClientRect();
  return { left: r.left / ratio, top: r.top / ratio, bottom: r.bottom / ratio, width: r.width / ratio, height: r.height / ratio };
};
/** Hauteur de la fenêtre, en px de style. */
export const viewHeight = () => window.innerHeight / zoom;

const medias = new Map(); // règle @media -> seuil écrit dans styles.css
function scaleSheets() {
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch (e) { continue; } // feuille d'un autre site (polices)
    for (const r of rules) {
      if (!r.media || !/(width|height)/.test(r.media.mediaText)) continue;
      if (!medias.has(r)) medias.set(r, r.media.mediaText);
      r.media.mediaText = scaleQuery(medias.get(r));
    }
  }
}

function apply(z) {
  if (z === zoom) return;
  zoom = z;
  const root = document.documentElement;
  root.style.zoom = z === 1 ? '' : z;
  root.style.setProperty('--ui', z);
  scaleSheets();
  // iPhone et iPad : un champ sous 16 px ferait zoomer Safari à chaque saisie (pincer reste possible).
  const vp = document.querySelector('meta[name=viewport]');
  if (vp && isIOS()) vp.content = vp.content.replace(/, maximum-scale=1$/, '') + (z < 1 ? ', maximum-scale=1' : '');
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;width:100px;height:0';
  document.body.appendChild(probe);
  ratio = probe.getBoundingClientRect().width / 100 || 1;
  probe.remove();
  subs.forEach((f) => f());
}
const applyFor = (uid) => apply(SIZES.find(([k]) => k === (uid ? read(uid) : 'm'))[2]);

/** Applique la taille du compte connecté (normale sans compte). */
export function useAppSize(uid) {
  useLayoutEffect(() => applyFor(uid), [uid]);
}

/** Choix de la taille pour les réglages : [clé, changer]. */
export function useSize(uid) {
  const [k, setK] = useState(() => read(uid));
  return [k, (x) => {
    setK(x);
    try { localStorage.setItem(key(uid), x); } catch (e) { /* plein */ }
    apply(SIZES.find(([y]) => y === x)[2]);
  }];
}
