// État partagé de l'application : compte, famille et données synchronisées en direct.
import { useEffect, useState } from 'preact/hooks';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { auth, db, configured } from './firebase.js';

const initial = () => ({
  ready: false, // l'état de connexion est connu
  user: null, // utilisateur Firebase
  profile: null, // users/{uid}
  profileReady: false,
  family: null, // families/{fid}
  member: null, // families/{fid}/members/{uid}
  familyReady: false,
  members: [],
  items: [],
  shops: [],
  menus: {},
  dishes: [],
  myTasks: [],
  famTasks: [],
  board: [],
  pending: false,
  loaded: {}, // collections reçues au moins une fois du serveur
  drive: { on: false, waiting: 0, busy: false }, // Google Drive (lib/drive.js)
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  error: ''
});

let state = initial();
const listeners = new Set();
const emit = () => listeners.forEach((l) => l(state));
export const getState = () => state;
/** Appelle `f(state)` à chaque changement, hors des écrans. */
export const subscribe = (f) => { listeners.add(f); return () => listeners.delete(f); };
export function setState(patch) {
  state = { ...state, ...patch };
  emit();
}

/** Hook : relit l'état à chaque changement. */
export function useStore() {
  const [s, set] = useState(state);
  useEffect(() => {
    listeners.add(set);
    set(state);
    return () => listeners.delete(set);
  }, []);
  return s;
}

const pend = {};
const markPending = (key, v) => {
  pend[key] = v;
  const p = Object.values(pend).some(Boolean);
  if (p !== state.pending) setState({ pending: p });
};

const markLoaded = (key, snap) => {
  if (!snap.metadata.fromCache && !state.loaded[key]) setState({ loaded: { ...state.loaded, [key]: true } });
};

const errMsg = (e) => (e && e.code === 'permission-denied'
  ? 'Accès refusé par les règles Firestore. Vérifiez qu’elles sont bien publiées (guide, étape 4).'
  : 'Connexion impossible : ' + ((e && (e.code || e.message)) || 'erreur inconnue'));

let unsubUser = [];
let unsubFam = [];
let famId = null;
const stop = (arr) => { arr.forEach((u) => u()); arr.length = 0; };

function subFamily(fid) {
  if (fid === famId) return;
  stop(unsubFam);
  famId = fid;
  setState({ family: null, member: null, members: [], items: [], shops: [], menus: {}, dishes: [], famTasks: [], board: [], familyReady: !fid, loaded: { myTasks: state.loaded.myTasks } });
  if (!fid) return;
  const uid = state.user.uid;
  const f = (p) => collection(db, 'families', fid, p);
  const onErr = (e) => setState({ error: errMsg(e) });
  const fromSnap = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  // Le document « membre » dit si l'on fait toujours partie de la famille.
  unsubFam.push(onSnapshot(doc(db, 'families', fid, 'members', uid), (s) => {
    if (!s.exists()) {
      if (!s.metadata.fromCache) setState({ member: null, familyReady: true });
      return;
    }
    const first = !state.member;
    setState({ member: { id: s.id, ...s.data() }, familyReady: true });
    if (first) attachFamilyData(fid, f, onErr, fromSnap);
    syncAvatar();
  }, (e) => { setState({ member: null, familyReady: true }); onErr(e); }));
}

// La photo / l'emoji / les lettres du profil sont recopiés dans la fiche « membre »
// de la famille : c'est elle que lisent les autres membres.
function syncAvatar() {
  const p = state.profile, m = state.member, fid = p && p.familyId;
  if (!p || !m || !fid || m.id !== (state.user && state.user.uid)) return;
  const av = p.av || '', nf = p.nf || '', nc = p.nc || '', fr = p.fr || '', gd = p.gd || '';
  if ((m.av || '') !== av || (m.nf || '') !== nf || (m.nc || '') !== nc || (m.fr || '') !== fr || (m.gd || '') !== gd || (p.name && m.name !== p.name)) {
    updateDoc(doc(db, 'families', fid, 'members', m.id), { av, nf, nc, fr, gd, name: p.name || m.name }).catch(() => {});
  }
}

function attachFamilyData(fid, f, onErr, fromSnap) {
  if (famId !== fid) return;
  const meta = { includeMetadataChanges: true };
  unsubFam.push(onSnapshot(doc(db, 'families', fid), (s) => setState({ family: s.exists() ? { id: s.id, ...s.data() } : null }), onErr));
  unsubFam.push(onSnapshot(f('members'), { includeMetadataChanges: true }, (s) => {
    markLoaded('members', s);
    setState({ members: fromSnap(s).sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0)) });
  }, onErr));
  unsubFam.push(onSnapshot(f('items'), meta, (s) => {
    markPending('items', s.metadata.hasPendingWrites);
    markLoaded('items', s);
    setState({ items: fromSnap(s).sort((a, b) => (a.ord || 0) - (b.ord || 0)) });
  }, onErr));
  unsubFam.push(onSnapshot(f('shops'), (s) => setState({ shops: fromSnap(s).sort((a, b) => (a.ord || 0) - (b.ord || 0)) }), onErr));
  unsubFam.push(onSnapshot(f('menus'), meta, (s) => {
    markPending('menus', s.metadata.hasPendingWrites);
    const menus = {};
    s.docs.forEach((d) => { menus[d.id] = d.data(); });
    setState({ menus });
  }, onErr));
  // Plats de la famille (nom, ingrédients, recette), triés par nom.
  unsubFam.push(onSnapshot(f('dishes'), { includeMetadataChanges: true }, (s) => {
    markLoaded('dishes', s);
    setState({ dishes: fromSnap(s).sort((a, b) => (a.n || '').localeCompare(b.n || '', 'fr', { sensitivity: 'base' })) });
  }, onErr));
  unsubFam.push(onSnapshot(f('board'), meta, (s) => {
    markPending('board', s.metadata.hasPendingWrites);
    setState({ board: fromSnap(s).sort((a, b) => (a.z || 0) - (b.z || 0)) });
  }, onErr));
  unsubFam.push(onSnapshot(query(collection(db, 'tasks'), where('familyId', '==', fid), where('vis', '==', 'family')), meta, (s) => {
    markPending('famTasks', s.metadata.hasPendingWrites);
    markLoaded('famTasks', s);
    setState({ famTasks: fromSnap(s) });
  }, onErr));
}

export function startStore() {
  if (!configured) {
    setState({ ready: true });
    return;
  }
  const upd = () => setState({ online: navigator.onLine });
  addEventListener('online', upd);
  addEventListener('offline', upd);
  onAuthStateChanged(auth, (user) => {
    stop(unsubUser);
    subFamily(null);
    if (!user) {
      setState({ ...initial(), ready: true, profileReady: true, online: navigator.onLine });
      return;
    }
    setState({ ready: true, user, profile: null, profileReady: false, myTasks: [], error: '' });
    unsubUser.push(onSnapshot(doc(db, 'users', user.uid), (s) => {
      const profile = s.exists() ? s.data() : null;
      if (!profile && s.metadata.fromCache) return;
      setState({ profile, profileReady: true });
      syncAvatar();
      subFamily(profile && profile.familyId ? profile.familyId : null);
    }, (e) => setState({ profileReady: true, error: errMsg(e) })));
    unsubUser.push(onSnapshot(query(collection(db, 'tasks'), where('owner', '==', user.uid)), { includeMetadataChanges: true }, (s) => {
      markPending('myTasks', s.metadata.hasPendingWrites);
      markLoaded('myTasks', s);
      setState({ myTasks: s.docs.map((d) => ({ id: d.id, ...d.data() })) });
    }, (e) => setState({ error: errMsg(e) })));
  });
}

/** Toutes les tâches visibles (les miennes et celles de la famille), sans doublon. */
export function allTasks(s) {
  const m = new Map();
  s.famTasks.forEach((t) => m.set(t.id, t));
  s.myTasks.forEach((t) => m.set(t.id, t));
  return [...m.values()].filter((t) => !t.trashed);
}

/** Tâches mises à la corbeille (on peut les restaurer). */
export function trashedTasks(s) {
  const m = new Map();
  s.famTasks.forEach((t) => m.set(t.id, t));
  s.myTasks.forEach((t) => m.set(t.id, t));
  return [...m.values()].filter((t) => t.trashed).sort((a, b) => b.trashed - a.trashed);
}
