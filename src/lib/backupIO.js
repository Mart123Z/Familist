// Sauvegarde des tâches : lecture dans la base, écriture de l'import, et remise du fichier à la personne.
import { collection, doc, getDocs, getDocsFromServer, query, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase.js';
import { getState } from './store.js';
import { getLists } from './lists.js';
import { buildBackup, chunk } from './backup.js';

const timeout = (p, ms) => Promise.race([p, new Promise((_, ko) => setTimeout(() => ko(new Error('Le serveur ne répond pas.')), ms))]);

/**
 * Toutes les tâches que la personne a le droit de voir (archives et corbeille comprises).
 * On interroge le serveur, pour ne pas sauvegarder une copie locale incomplète ; hors ligne,
 * on prend celle de l'appareil et `local` vaut true.
 */
export async function loadContext({ needServer = false } = {}) {
  const s = getState();
  const uid = s.user.uid;
  const familyId = s.member ? s.profile.familyId : null;
  const qs = [query(collection(db, 'tasks'), where('owner', '==', uid))];
  if (familyId) qs.push(query(collection(db, 'tasks'), where('familyId', '==', familyId), where('vis', '==', 'family')));
  let snaps, local = false;
  try {
    if (!s.online) throw new Error('Pas de connexion internet.');
    snaps = await timeout(Promise.all(qs.map((q) => getDocsFromServer(q))), 20000);
  } catch (e) {
    if (needServer) throw e;
    local = true;
    snaps = await Promise.all(qs.map((q) => getDocs(q)));
  }
  const m = new Map();
  snaps.forEach((sn) => sn.docs.forEach((d) => m.set(d.id, { id: d.id, ...d.data() })));
  return { tasks: [...m.values()], lists: getLists(s), uid, name: s.profile.name, familyId, members: s.members, local };
}

/** L'objet de sauvegarde des tâches, sans rien télécharger. Échoue si le serveur n'est pas joignable. */
export const exportTasks = async () => buildBackup(await loadContext({ needServer: true }));

/** Écrit l'import. Si un paquet est refusé, on réessaie tâche par tâche. Renvoie { ok, failed }. */
export async function runBackup(plan) {
  const s = getState();
  const patchLists = (current, family) => [
    ...current.map((l) => { const c = plan.cats.find((x) => x.family === family && x.id === l.id); return c ? { ...l, cats: c.cats } : l; }),
    ...plan.lists.filter((l) => l.family === family).map(({ family: _, ...l }) => l)
  ];
  const touched = (family) => plan.lists.some((l) => l.family === family) || plan.cats.some((c) => c.family === family);
  const plain = (family) => getLists(s).filter((l) => l.family === family).map(({ family: _, ...l }) => l);
  // Les listes d'abord : une tâche ne doit jamais arriver dans une liste absente.
  if (touched(true)) await updateDoc(doc(db, 'families', s.profile.familyId), { lists: patchLists(plain(true), true) });
  if (touched(false)) await updateDoc(doc(db, 'users', s.user.uid), { lists: patchLists(plain(false), false) });

  let ok = 0, failed = 0;
  const ops = [
    ...plan.create.map((t) => ({ id: t.id, set: t })),
    ...plan.restore.map((id) => ({ id }))
  ];
  const apply = (b, { id, set }) => {
    if (!set) return b.update(doc(db, 'tasks', id), { trashed: null });
    const { id: _, ...data } = set;
    return b.set(doc(db, 'tasks', id), data);
  };
  for (const part of chunk(ops)) {
    try {
      const b = writeBatch(db);
      part.forEach((o) => apply(b, o));
      await b.commit();
      ok += part.length;
    } catch (e) {
      for (const o of part) {
        try {
          const b = writeBatch(db);
          apply(b, o);
          await b.commit();
          ok++;
        } catch (e2) { console.warn('Tâche non importée', o.id, e2.code); failed++; }
      }
    }
  }
  return { ok, failed };
}

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Enregistre le fichier. Sur iPhone et iPad, une app installée passe par la feuille de partage (« Enregistrer dans Fichiers »). */
export async function giveFile(blob, name) {
  if (isIOS() && navigator.canShare) {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
