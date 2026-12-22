// Originaux des photos en attente d'envoi vers Google Drive, gardés sur l'appareil (IndexedDB).
// Une fois envoyé, on garde seulement l'identifiant Drive, le temps que tous les appareils se mettent à jour.
let dbp;
const open = () => (dbp = dbp || new Promise((ok, ko) => {
  const r = indexedDB.open('familist-drive', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'up' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { dbp = null; ko(r.error); };
}));
const run = async (mode, f) => {
  const st = (await open()).transaction('photos', mode).objectStore('photos');
  return new Promise((ok, ko) => {
    const r = f(st);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
};

export const queueGet = (up) => run('readonly', (s) => s.get(up));
export const queuePut = (e) => run('readwrite', (s) => s.put(e));
export const queueDel = (up) => run('readwrite', (s) => s.delete(up));
export const queueAll = async (uid) => (await run('readonly', (s) => s.getAll())).filter((e) => e.uid === uid);

/** Garde l'original et renvoie son identifiant d'attente. */
export async function queueAdd(uid, file) {
  const up = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join('');
  // Copie en mémoire : sur iPhone, un fichier choisi peut devenir illisible plus tard.
  const blob = new Blob([await file.arrayBuffer()], { type: file.type || 'image/jpeg' });
  await queuePut({ up, uid, blob, at: Date.now() });
  return up;
}
