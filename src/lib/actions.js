// Toutes les écritures dans Firestore.
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, updateProfile,
  GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut
} from 'firebase/auth';
import {
  doc, collection, setDoc, updateDoc, deleteDoc, getDoc, getDocs, writeBatch, increment, arrayUnion, deleteField
} from 'firebase/firestore';
import { auth, db } from './firebase.js';
import { getState } from './store.js';
import { seedCatalog } from '../data/catalog.js';
import { COLORS } from './util.js';

const uid = () => auth.currentUser.uid;
const now = () => Date.now();
const fid = () => getState().profile && getState().profile.familyId;
const fcol = (name) => collection(db, 'families', fid(), name);
const fdoc = (name, id) => doc(db, 'families', fid(), name, id);
const quiet = (p) => p.catch((e) => console.warn(e));
export const newId = () => doc(collection(db, 'tasks')).id;

export const DEFAULT_LISTS = [{ id: 'perso', name: 'Perso' }, { id: 'pro', name: 'Pro' }];
export const DEFAULT_FAMILY_LISTS = [{ id: 'fam', name: 'Famille' }];

/* ---------- Compte ---------- */

export const authMessage = (e) => ({
  'auth/invalid-email': 'Cette adresse e-mail n’est pas valide.',
  'auth/missing-password': 'Saisissez votre mot de passe.',
  'auth/weak-password': 'Le mot de passe doit faire au moins 6 caractères.',
  'auth/email-already-in-use': 'Un compte existe déjà avec cet e-mail. Connectez-vous.',
  'auth/invalid-credential': 'E-mail ou mot de passe incorrect.',
  'auth/wrong-password': 'E-mail ou mot de passe incorrect.',
  'auth/user-not-found': 'Aucun compte avec cet e-mail.',
  'auth/too-many-requests': 'Trop d’essais. Réessayez dans quelques minutes.',
  'auth/network-request-failed': 'Pas de connexion internet.',
  'auth/popup-closed-by-user': 'Connexion Google annulée.',
  'auth/operation-not-allowed': 'Cette méthode de connexion n’est pas activée dans Firebase (guide, étape 3).',
  'auth/unauthorized-domain': 'Ce site n’est pas autorisé dans Firebase (guide, étape 3).'
}[e && e.code] || 'Erreur : ' + ((e && (e.code || e.message)) || 'inconnue'));

export async function signUp(name, email, password) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  await updateProfile(cred.user, { displayName: name.trim() });
  await createProfile(cred.user, name.trim());
}

export const signIn = (email, password) => signInWithEmailAndPassword(auth, email.trim(), password);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email.trim());
export const logOut = () => signOut(auth);

export async function signInGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  // La redirection ne marche que si le site est sur le domaine de Firebase (pas sur GitHub Pages).
  const sameDomain = /\.(firebaseapp\.com|web\.app)$/.test(location.hostname);
  const standalone = sameDomain && (matchMedia('(display-mode: standalone)').matches || navigator.standalone);
  // Sur l'écran d'accueil (iPhone surtout), les fenêtres surgissantes sont bloquées : on redirige.
  if (standalone) return signInWithRedirect(auth, provider);
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') return signInWithRedirect(auth, provider);
    throw e;
  }
}

/** Crée users/{uid} au premier passage (compte e-mail ou Google). */
export async function createProfile(user, name) {
  const ref = doc(db, 'users', user.uid);
  const s = await getDoc(ref);
  if (s.exists()) return;
  await setDoc(ref, {
    name: name || user.displayName || (user.email || '').split('@')[0] || 'Moi',
    email: user.email || '',
    color: COLORS[0],
    familyId: null,
    lists: DEFAULT_LISTS,
    theme: 'auto',
    createdAt: now()
  });
}

export const updateMe = (patch) => updateDoc(doc(db, 'users', uid()), patch);

/** Change le prénom ou la couleur, partout. */
export async function saveIdentity({ name, color, av, nf, nc, fr }) {
  const patch = {};
  if (fr !== undefined) patch.fr = fr;
  if (nf !== undefined) patch.nf = nf;
  if (nc !== undefined) patch.nc = nc;
  if (name) patch.name = name.trim();
  if (color) patch.color = color;
  if (av !== undefined) patch.av = av;
  await updateMe(patch);
  if (fid() && getState().member) await updateDoc(fdoc('members', uid()), patch);
}

/* ---------- Famille ---------- */

export const normCode = (c) => c.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const WORDS = ['soleil', 'tulipe', 'cerise', 'olive', 'nuage', 'galet', 'mimosa', 'prune', 'sapin', 'colibri', 'lavande', 'noisette', 'corail', 'myrtille', 'renard', 'hibou', 'loutre', 'ecureuil', 'baleine', 'mouette'];
export function randomCode() {
  const r = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
  return `${WORDS[r(WORDS.length)]}-${WORDS[r(WORDS.length)]}-${100 + r(900)}`;
}

export async function createFamily({ code, color }) {
  const c = normCode(code);
  if (c.length < 8) throw new Error('Le code doit faire au moins 8 caractères.');
  if ((await getDoc(doc(db, 'codes', c))).exists()) throw new Error('Ce code est déjà pris. Choisissez-en un autre.');
  const me = getState().profile;
  const id = doc(collection(db, 'families')).id;
  await setDoc(doc(db, 'families', id), { admin: uid(), code: c, lists: DEFAULT_FAMILY_LISTS, createdAt: now() });
  await setDoc(doc(db, 'families', id, 'members', uid()), { name: me.name, color, role: 'admin', joinedAt: now(), ...(me.av ? { av: me.av } : {}), ...(me.nf ? { nf: me.nf } : {}), ...(me.nc ? { nc: me.nc } : {}), ...(me.fr ? { fr: me.fr } : {}) });
  await setDoc(doc(db, 'codes', c), { familyId: id });
  const { shops, items } = seedCatalog();
  const all = [...shops.map((x) => ['shops', x]), ...items.map((x) => ['items', x])];
  for (let i = 0; i < all.length; i += 400) {
    const b = writeBatch(db);
    all.slice(i, i + 400).forEach(([col, { id: xid, ...data }]) => b.set(doc(db, 'families', id, col, xid), data));
    await b.commit();
  }
  await updateMe({ familyId: id, color });
}

export async function joinFamily({ code, color }) {
  const c = normCode(code);
  const s = await getDoc(doc(db, 'codes', c));
  if (!s.exists()) throw new Error('Code inconnu. Vérifiez-le auprès de la personne qui a créé l’espace famille.');
  const id = s.data().familyId;
  const me = getState().profile;
  await setDoc(doc(db, 'families', id, 'members', uid()), { name: me.name, color, role: 'member', joinedAt: now(), code: c, ...(me.av ? { av: me.av } : {}), ...(me.nf ? { nf: me.nf } : {}), ...(me.nc ? { nc: me.nc } : {}), ...(me.fr ? { fr: me.fr } : {}) });
  // Une fois membre, on voit les couleurs des autres : on évite les doublons.
  const taken = (await getDocs(collection(db, 'families', id, 'members'))).docs.filter((d) => d.id !== uid()).map((d) => d.data().color);
  let final = color;
  if (taken.includes(color)) {
    final = COLORS.find((x) => !taken.includes(x)) || color;
    await updateDoc(doc(db, 'families', id, 'members', uid()), { color: final });
  }
  await updateMe({ familyId: id, color: final });
  return final !== color;
}

export async function leaveFamily() {
  const s = getState();
  if (s.family && s.family.admin === uid()) {
    const next = s.members.find((m) => m.id !== uid());
    if (next) {
      await updateDoc(fdoc('members', next.id), { role: 'admin' });
      await updateDoc(doc(db, 'families', fid()), { admin: next.id });
    }
  }
  await deleteDoc(fdoc('members', uid()));
  await updateMe({ familyId: null });
}

/** Après avoir été retiré de la famille par l'administrateur. */
export const forgetFamily = () => updateMe({ familyId: null });

export const removeMember = (id) => deleteDoc(fdoc('members', id));

export async function changeCode(code) {
  const c = normCode(code);
  if (c.length < 8) throw new Error('Le code doit faire au moins 8 caractères.');
  const old = getState().family.code;
  if (c === old) return;
  if ((await getDoc(doc(db, 'codes', c))).exists()) throw new Error('Ce code est déjà pris.');
  await setDoc(doc(db, 'codes', c), { familyId: fid() });
  await updateDoc(doc(db, 'families', fid()), { code: c });
  if (old) await quiet(deleteDoc(doc(db, 'codes', old)));
}

/* ---------- Courses ---------- */

export const changeQty = (item, delta) => {
  const q = Math.max(0, (item.q || 0) + delta);
  const patch = { q: delta < 0 && q === 0 ? 0 : increment(delta) };
  if (q === 0) Object.assign(patch, { got: false, miss: false, carried: false });
  return quiet(updateDoc(fdoc('items', item.id), patch));
};
export const setItem = (item, patch) => quiet(updateDoc(fdoc('items', item.id), patch));

export async function saveItem(item) {
  const { id, ...data } = item;
  if (id) return quiet(updateDoc(fdoc('items', id), data));
  const ref = doc(fcol('items'));
  const by = getState().profile.name;
  return quiet(setDoc(ref, { q: 0, got: false, miss: false, carried: false, note: '', photo: '', ord: now(), by, ...data }));
}
export const deleteItem = (item) => quiet(deleteDoc(fdoc('items', item.id)));

/** Vide la liste, sauf les produits « Pas trouvé », reportés à la prochaine fois. */
export async function finishShopping() {
  const sel = getState().items.filter((i) => i.q > 0 || i.got || i.miss || i.carried);
  for (let i = 0; i < sel.length; i += 400) {
    const b = writeBatch(db);
    sel.slice(i, i + 400).forEach((it) => b.update(fdoc('items', it.id), it.miss && it.q > 0
      ? { got: false, miss: false, carried: true }
      : { q: 0, got: false, miss: false, carried: false }));
    await quiet(b.commit());
  }
}

export const saveShop = (shop) => {
  const { id, ...data } = shop;
  return quiet(id ? setDoc(fdoc('shops', id), data, { merge: true }) : setDoc(doc(fcol('shops')), data));
};
export async function deleteShop(shop) {
  const items = getState().items.filter((i) => i.s === shop.id);
  const b = writeBatch(db);
  items.slice(0, 450).forEach((i) => b.delete(fdoc('items', i.id)));
  b.delete(fdoc('shops', shop.id));
  await quiet(b.commit());
}
/** Renomme ou supprime un rayon : met aussi à jour les produits concernés. */
export async function renameRay(shop, from, to) {
  const rays = to ? shop.rays.map((r) => (r === from ? to : r)) : shop.rays.filter((r) => r !== from);
  const b = writeBatch(db);
  b.update(fdoc('shops', shop.id), { rays });
  getState().items.filter((i) => i.s === shop.id && i.r === from).forEach((i) => b.update(fdoc('items', i.id), { r: to || '' }));
  await quiet(b.commit());
}

/* ---------- Tableau blanc ---------- */

export const addBoard = (data) => {
  const ref = doc(fcol('board'));
  quiet(setDoc(ref, { ...data, by: uid(), at: now() }));
  return ref.id;
};
export const setBoard = (id, patch) => quiet(updateDoc(fdoc('board', id), patch));
export const delBoard = (id) => quiet(deleteDoc(fdoc('board', id)));
/** Efface tout le tableau (par paquets de 450). */
export const clearBoard = (ids) => {
  for (let i = 0; i < ids.length; i += 450) {
    const b = writeBatch(db);
    ids.slice(i, i + 450).forEach((id) => b.delete(fdoc('board', id)));
    quiet(b.commit());
  }
};

/* ---------- Menus ---------- */

export const setMenu = (date, key, text) => quiet(setDoc(fdoc('menus', date), { [key]: text.trim() }, { merge: true }));
/** Un repas (k = « m » midi ou « s » soir) : la liste ordonnée des plats (kl, et k en texte : « Entrée · Plat · Dessert »),
 *  qui mange (ke), qui cuisine (kc) et les invités en plus (kg). */
export const MAX_MEAL_DISHES = 12;
export const setMeal = (date, k, { l = [], e = [], c = '', g = 0 }) => {
  const list = l.map((x) => x.trim().slice(0, 200)).filter(Boolean).slice(0, MAX_MEAL_DISHES);
  return quiet(setDoc(fdoc('menus', date), {
    [k]: list.join(' · '), [k + 'l']: list, [k + 'e']: e.slice(0, 50), [k + 'c']: c || '', [k + 'g']: Math.max(0, Math.min(99, g | 0))
  }, { merge: true }));
};

/* ---------- Plats (repas avec ingrédients et recette, partagés avec la famille) ---------- */

/** Crée (id vide) ou modifie un plat. Renvoie son id. */
export const MAX_DISH_PHOTOS = 4;
export function saveDish(id, { n, ing, r, p, ph, tg, t }) {
  const data = {
    n: n.trim().slice(0, 120),
    ing: ing.map((x) => x.trim().slice(0, 200)).filter(Boolean).slice(0, 100),
    r: (r || '').trim().slice(0, 10000),
    p: p > 0 ? Math.min(99, Math.round(p)) : null,
    ph: (ph || []).slice(0, MAX_DISH_PHOTOS),
    tg: [...new Set((tg || []).map((x) => String(x).slice(0, 40)))].slice(0, 30),
    t: t > 0 ? Math.min(1440, Math.round(t)) : null,
    up: now()
  };
  if (id) {
    quiet(updateDoc(fdoc('dishes', id), data));
    return id;
  }
  const ref = doc(fcol('dishes'));
  quiet(setDoc(ref, { ...data, by: uid(), at: now() }));
  return ref.id;
}
export const delDish = (id) => quiet(deleteDoc(fdoc('dishes', id)));

/* ---------- Catégories de plats créées par la famille ---------- */

/** Catégories ajoutées par la famille : [{ n: nom, g: famille d'étiquettes }], dans le document de la famille. */
const dishTagsNow = () => (getState().family && getState().family.dtags) || [];
export async function addDishTag(n, g) {
  const name = n.trim().slice(0, 30);
  if (!name || dishTagsNow().some((t) => t.n === name)) return;
  await updateDoc(doc(db, 'families', fid()), { dtags: [...dishTagsNow(), { n: name, g }] });
}
/** Renomme une catégorie, et la remplace dans tous les plats qui la portent. */
export async function renameDishTag(old, n) {
  const name = n.trim().slice(0, 30);
  if (!name || name === old) return;
  const b = writeBatch(db);
  b.update(doc(db, 'families', fid()), { dtags: dishTagsNow().map((t) => (t.n === old ? { ...t, n: name } : t)) });
  for (const d of getState().dishes) {
    if ((d.tg || []).includes(old)) b.update(fdoc('dishes', d.id), { tg: [...new Set(d.tg.map((x) => (x === old ? name : x)))] });
  }
  await b.commit();
}
/** Supprime une catégorie, et la retire des plats qui la portent (les plats restent). */
export async function delDishTag(n) {
  const b = writeBatch(db);
  b.update(doc(db, 'families', fid()), { dtags: dishTagsNow().filter((t) => t.n !== n) });
  for (const d of getState().dishes) {
    if ((d.tg || []).includes(n)) b.update(fdoc('dishes', d.id), { tg: d.tg.filter((x) => x !== n) });
  }
  await b.commit();
}

/* ---------- Listes de tâches ---------- */

export async function addList(name, family, color) {
  const l = { id: 'l' + Date.now().toString(36), name: name.trim() };
  if (color) l.color = color;
  if (family) await updateDoc(doc(db, 'families', fid()), { lists: [...(getState().family.lists || DEFAULT_FAMILY_LISTS), l] });
  else await updateMe({ lists: [...(getState().profile.lists || DEFAULT_LISTS), l] });
  return l.id;
}
/** Modifie une liste (nom, couleur…). */
export async function updateList(list, patch) {
  if (list.family) {
    const lists = (getState().family.lists || DEFAULT_FAMILY_LISTS).map((l) => (l.id === list.id ? { ...l, ...patch } : l));
    await updateDoc(doc(db, 'families', fid()), { lists });
  } else {
    const lists = (getState().profile.lists || DEFAULT_LISTS).map((l) => (l.id === list.id ? { ...l, ...patch } : l));
    await updateMe({ lists });
  }
}
export const renameList = (list, name) => updateList(list, { name: name.trim() });
export async function deleteList(list, tasks) {
  if (list.family) {
    await updateDoc(doc(db, 'families', fid()), { lists: getState().family.lists.filter((l) => l.id !== list.id) });
  } else {
    await updateMe({ lists: getState().profile.lists.filter((l) => l.id !== list.id) });
  }
  tasks.forEach((t) => quiet(deleteDoc(doc(db, 'tasks', t.id))));
}

/* ---------- Tâches ---------- */

/** Enregistre une tâche. `list` vient de lists() : { id, family }. */
export function saveTask(task, list) {
  const s = getState();
  const fam = !!list.family;
  const isNew = !task.id;
  const id = task.id || newId();
  const shared = !fam && !!task.shared;
  const data = {
    t: (task.t || '').trim(),
    cat: (task.cat || '').trim(),
    due: task.due || '',
    time: task.time || '',
    who: fam ? task.who || '' : '',
    subs: task.subs || [],
    note: task.note || '',
    photos: task.photos || [],
    list: list.id,
    fam,
    shared,
    vis: fam || shared ? 'family' : 'private',
    familyId: fam || shared ? s.profile.familyId || null : null,
    updatedAt: now()
  };
  if (isNew) {
    Object.assign(data, { owner: uid(), ownerName: s.profile.name, done: false, archived: false, comments: [], createdAt: now() });
    return quiet(setDoc(doc(db, 'tasks', id), data));
  }
  // Une tâche de la famille créée par quelqu'un d'autre : on ne touche pas à sa liste.
  if (task.owner !== uid()) {
    ['list', 'fam', 'shared', 'vis', 'familyId'].forEach((k) => delete data[k]);
  }
  return quiet(updateDoc(doc(db, 'tasks', id), data));
}

export const patchTask = (t, patch) => quiet(updateDoc(doc(db, 'tasks', t.id), patch));
export const toggleTask = (t) => quiet(updateDoc(doc(db, 'tasks', t.id), { done: !t.done, doneAt: t.done ? deleteField() : now() }));
export const toggleSub = (t, i) => quiet(updateDoc(doc(db, 'tasks', t.id), { subs: t.subs.map((x, k) => (k === i ? { ...x, done: !x.done } : x)) }));
export const deleteTask = (t) => quiet(deleteDoc(doc(db, 'tasks', t.id)));
/** Corbeille : la tâche disparaît des listes mais peut être restaurée. */
export const trashTask = (t) => quiet(updateDoc(doc(db, 'tasks', t.id), { trashed: now() }));
export const restoreTask = (t) => quiet(updateDoc(doc(db, 'tasks', t.id), { trashed: null }));
/** Vide la corbeille : suppression définitive. */
export const purgeTasks = (tasks) => {
  const b = writeBatch(db);
  tasks.slice(0, 450).forEach((t) => b.delete(doc(db, 'tasks', t.id)));
  return quiet(b.commit());
};
export const setArchived = (tasks, archived) => {
  const b = writeBatch(db);
  tasks.slice(0, 450).forEach((t) => b.update(doc(db, 'tasks', t.id), { archived }));
  return quiet(b.commit());
};

export function addComment(t, text) {
  const me = getState().profile;
  return quiet(updateDoc(doc(db, 'tasks', t.id), {
    comments: arrayUnion({ by: uid(), name: me.name, color: me.color || COLORS[0], text: text.trim(), at: now() })
  }));
}
