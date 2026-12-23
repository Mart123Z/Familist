// Photo de profil animée : GIF, courte vidéo ou photo animée d'Android (une vidéo cachée derrière l'image).
// Tout finit en GIF, que chaque appareil sait afficher. Chargé seulement quand on choisit une image de profil.
// Un GIF du web pèse souvent plusieurs Mo, alors qu'une fiche Firestore est limitée à 1 Mo :
// on le recadre en carré, on le réduit et, s'il le faut, on garde moins d'images et de couleurs.
import { GifReader } from 'omggif';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';

const MAX_FILE = 30e6;
const MAX_BYTES = 300000; // ~400 Ko une fois en texte (base64)
const MAX_FRAMES = 60;
const VIDEO_S = 3; // on garde les 3 premières secondes d'une vidéo
const VIDEO_STEP = 0.08; // une image toutes les 80 ms
// Essais successifs, du plus beau au plus léger : [côté, couleurs, nombre d'images au plus].
const STEPS = [[160, 128, 60], [160, 64, 40], [128, 64, 40], [128, 32, 30], [96, 32, 24], [96, 16, 16], [64, 16, 12]];

const pause = () => new Promise((r) => setTimeout(r));

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}

/** Durée d'une image en ms ; comme les navigateurs, 0 ou 10 ms valent 100 ms. */
const delayOf = (info) => (info.delay <= 1 ? 100 : info.delay * 10);

/** Regroupe les images pour n'en garder que `max`, sans changer la durée totale. */
function thin(frames, max) {
  if (frames.length <= max) return frames;
  const out = [];
  frames.forEach((f, i) => {
    const k = Math.floor((i * max) / frames.length);
    if (out[k]) out[k].delay += f.delay;
    else out[k] = { ...f };
  });
  return out;
}

/** Images complètes du GIF, recadrées en carré de `side` pixels : [{ px: canvas, delay }]. */
async function decode(reader, side) {
  const { width: w, height: h } = reader;
  const n = reader.numFrames();
  const screen = new Uint8ClampedArray(w * h * 4);
  const [full, fctx] = canvas(w, h);
  const cut = Math.min(w, h);
  const frames = [];
  let last = -1;
  for (let i = 0; i < n; i++) {
    const info = reader.frameInfo(i);
    const before = info.disposal === 3 ? screen.slice() : null;
    reader.decodeAndBlitFrameRGBA(i, screen);
    const k = n > MAX_FRAMES ? Math.floor((i * MAX_FRAMES) / n) : i;
    if (k === last) frames[k].delay += delayOf(info);
    else {
      last = k;
      fctx.putImageData(new ImageData(screen, w, h), 0, 0);
      const [px, ctx] = canvas(side, side);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(full, (w - cut) / 2, (h - cut) / 2, cut, cut, 0, 0, side, side);
      frames.push({ px, delay: delayOf(info) });
    }
    if (before) screen.set(before);
    else if (info.disposal === 2) {
      for (let y = info.y; y < info.y + info.height; y++) screen.fill(0, (y * w + info.x) * 4, (y * w + info.x + info.width) * 4);
    }
    if (i % 5 === 4) await pause();
  }
  return frames;
}

/** Le GIF réencodé, ou null dès qu'il dépasse le poids permis. */
async function encode(all, [max, colors, count]) {
  const side = Math.min(max, all[0].px.width);
  const [, ctx] = canvas(side, side);
  const gif = GIFEncoder();
  for (const f of thin(all, count)) {
    ctx.clearRect(0, 0, side, side);
    ctx.drawImage(f.px, 0, 0, side, side);
    const { data } = ctx.getImageData(0, 0, side, side);
    let clear = false;
    for (let i = 3; i < data.length && !clear; i += 4) clear = data[i] < 128;
    const format = clear ? 'rgba4444' : 'rgb565';
    const palette = quantize(data, colors, clear ? { format, oneBitAlpha: true } : { format });
    const transparentIndex = clear ? palette.findIndex((c) => c[3] === 0) : -1;
    gif.writeFrame(applyPalette(data, palette, format), side, side, {
      palette, delay: f.delay, dispose: 2, transparent: transparentIndex >= 0, transparentIndex: Math.max(0, transparentIndex)
    });
    if (gif.bytesView().length > MAX_BYTES) return null;
    await pause();
  }
  gif.finish();
  return gif.bytes();
}

const toDataUrl = (bytes) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(new Error('Image illisible.'));
  r.readAsDataURL(new Blob([bytes], { type: 'image/gif' }));
});

/** Attend un évènement de la vidéo, sans rester bloqué si le téléphone ne sait pas la lire. */
const until = (v, type, act) => new Promise((resolve, reject) => {
  const end = (fn) => () => {
    clearTimeout(timer);
    v.removeEventListener(type, ok);
    v.removeEventListener('error', ko);
    fn();
  };
  const ok = end(resolve);
  const ko = end(() => reject(new Error('Cette vidéo ne peut pas être lue ici.')));
  const timer = setTimeout(ko, 15000);
  v.addEventListener(type, ok);
  v.addEventListener('error', ko);
  act();
});

/** Images des premières secondes d'une vidéo, recadrées en carré : [{ px: canvas, delay }]. */
async function videoFrames(blob) {
  const url = URL.createObjectURL(blob);
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  try {
    await until(v, 'loadeddata', () => { v.src = url; v.load(); });
    // Safari ne dessine une vidéo qu'une fois sa lecture lancée.
    try { await Promise.race([v.play(), new Promise((r) => setTimeout(r, 1000))]); } catch (e) { /* lecture refusée : on essaie quand même */ }
    v.pause();
    const seek = (t) => until(v, 'seeked', () => { v.currentTime = t; });
    // Certaines vidéos n'annoncent pas leur durée : aller à la fin la révèle.
    if (!Number.isFinite(v.duration)) await seek(1e6);
    const length = Math.min(VIDEO_S, Number.isFinite(v.duration) ? v.duration : v.currentTime);
    const n = Math.max(1, Math.floor(length / VIDEO_STEP));
    const w = v.videoWidth, h = v.videoHeight, cut = Math.min(w, h);
    if (!cut) throw new Error('Cette vidéo ne peut pas être lue ici.');
    const side = Math.min(STEPS[0][0], cut);
    const frames = [];
    for (let i = 0; i < n; i++) {
      await seek(i * VIDEO_STEP + 0.001);
      const [px, ctx] = canvas(side, side);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(v, (w - cut) / 2, (h - cut) / 2, cut, cut, 0, 0, side, side);
      frames.push({ px, delay: VIDEO_STEP * 1000 });
    }
    return frames;
  } finally {
    v.removeAttribute('src');
    v.load();
    URL.revokeObjectURL(url);
  }
}

/** Vidéo MP4 rangée à la suite d'une photo animée d'Android (JPEG ou HEIC), ou null. */
async function motionVideo(file) {
  if (file.size > MAX_FILE) return null;
  const b = new Uint8Array(await file.arrayBuffer());
  for (let i = b.length - 12; i > 100; i--) {
    // Un fichier MP4 commence par : taille (4 octets), « ftyp », puis sa variante.
    if (b[i] !== 0x66 || b[i + 1] !== 0x74 || b[i + 2] !== 0x79 || b[i + 3] !== 0x70 || b[i - 4] || b[i - 3]) continue;
    if (/^(iso|mp4|avc|qt)/.test(String.fromCharCode(...b.subarray(i + 4, i + 8)))) return new Blob([b.subarray(i - 4)], { type: 'video/mp4' });
  }
  return null;
}

async function fit(frames) {
  for (const s of STEPS) {
    const out = await encode(frames, s);
    if (out) return toDataUrl(out);
  }
  throw new Error('Cette animation est trop lourde.');
}

/** Image animée prête à enregistrer (data:image/gif…), ou null si le fichier est une simple photo. */
export async function animated(file) {
  if (/^video\//.test(file.type) || /\.(mov|mp4|m4v|webm)$/i.test(file.name || '')) return fit(await videoFrames(file));
  const sig = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (String.fromCharCode(...sig) !== 'GIF8') {
    const video = await motionVideo(file);
    // Vidéo illisible : il reste la photo.
    try { return video && await fit(await videoFrames(video)); } catch (e) { console.warn(e); return null; }
  }
  if (file.size > MAX_FILE) throw new Error('Ce GIF est trop lourd (30 Mo au plus).');
  const bytes = new Uint8Array(await file.arrayBuffer());
  let frames;
  try {
    const reader = new GifReader(bytes);
    if (reader.numFrames() < 2) return null;
    if (bytes.length <= MAX_BYTES && Math.max(reader.width, reader.height) <= 320) return toDataUrl(bytes);
    frames = await decode(reader, Math.min(STEPS[0][0], reader.width, reader.height));
  } catch (e) {
    console.warn(e);
    return null;
  }
  return fit(frames);
}
