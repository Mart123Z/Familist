// GIF animés pour la photo de profil. Chargé seulement quand on en choisit un.
// Un GIF du web pèse souvent plusieurs Mo, alors qu'une fiche Firestore est limitée à 1 Mo :
// on le recadre en carré, on le réduit et, s'il le faut, on garde moins d'images et de couleurs.
import { GifReader } from 'omggif';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';

const MAX_FILE = 30e6;
const MAX_BYTES = 300000; // ~400 Ko une fois en texte (base64)
const MAX_FRAMES = 60;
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

/** GIF animé prêt à enregistrer (data:image/gif…), ou null si le fichier n'est pas un GIF animé lisible. */
export async function animatedGif(file) {
  const sig = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (String.fromCharCode(...sig) !== 'GIF8') return null;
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
  for (const s of STEPS) {
    const out = await encode(frames, s);
    if (out) return toDataUrl(out);
  }
  throw new Error('Ce GIF est trop lourd.');
}
