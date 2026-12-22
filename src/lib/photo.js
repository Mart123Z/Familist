// Une photo est une chaîne « data:image/jpeg;base64,… » : l'aperçu, affichable directement.
// Si l'original est dans Google Drive, l'en-tête porte en plus son identifiant et son propriétaire :
//   data:image/jpeg;drive=ID;by=UID;base64,…     (original dans le Drive de UID)
//   data:image/jpeg;up=ID;base64,…               (original en attente d'envoi sur l'appareil)
// Les navigateurs ignorent ces paramètres : l'aperçu s'affiche partout, même dans une ancienne version.
const HEAD = /^data:([\w.+-]+\/[\w.+-]+)((?:;[a-z]+=[\w-]+)*);base64,/;

const head = (src) => (typeof src === 'string' ? HEAD.exec(src.slice(0, 400)) : null);

/** { drive, by, up } selon ce que porte la photo. */
export function photoInfo(src) {
  const m = head(src);
  return m ? Object.fromEntries(m[2].split(';').filter(Boolean).map((x) => x.split('='))) : {};
}

/** La même photo, avec d'autres paramètres dans l'en-tête. */
export function tagPhoto(src, params) {
  const m = head(src);
  if (!m) return src;
  const p = Object.entries(params).map(([k, v]) => `;${k}=${v}`).join('');
  return `data:${m[1]}${p};base64,${src.slice(m[0].length)}`;
}
