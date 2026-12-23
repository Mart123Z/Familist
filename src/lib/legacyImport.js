// Import des données de l'ancienne application « Listes familiales ».
// Le fichier attendu est l'export brut (export_brut.json) : { items, tasks, menus, cats, profiles, shops }.
// planImport() ne fait que calculer ce qui serait importé ; runImport() écrit, avec les règles
// de sécurité habituelles (chacun crée ses propres tâches pro, privées).
import { doc, writeBatch } from 'firebase/firestore';
import { db } from './firebase.js';
import { getState } from './store.js';
import { seedCatalog } from '../data/catalog.js';

const norm = (x) => String(x || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
// Même identifiant de profil que l'ancienne app (« Martinz » → « martinz »).
export const oldPid = (n) => String(n || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '') || 'u';

/** Vérifie un export déjà lu avec JSON.parse. */
export function parseExport(d) {
  if (!d || !Array.isArray(d.items) || !Array.isArray(d.tasks)) throw new Error('Fichier non reconnu : ce n’est ni une sauvegarde Familist, ni un export de l’ancienne application.');
  return d;
}

/** Les profils de l'ancienne app, avec le membre de la nouvelle famille qui porte le même prénom. */
export function guessPeople(old, members) {
  return (old.profiles || []).filter((p) => !p.removed).map((p) => {
    const m = members.find((x) => norm(x.name) === norm(p.n))
      || members.find((x) => norm(x.name).startsWith(norm(p.n)) || norm(p.n).startsWith(norm(x.name)));
    return { pid: p.id, name: p.n, memberId: m ? m.id : '' };
  });
}

const comments = (coms, people) => (coms || []).map((c) => {
  const pr = people.find((p) => p.pid === oldPid(c.by && c.by.n));
  return { by: (pr && pr.memberId) || '', name: (c.by && c.by.n) || '', color: '#8E8E93', text: c.txt || '', at: Date.parse(c.d) || 0 };
}).filter((c) => c.text);

/**
 * Calcule l'import, sans rien écrire.
 * people : [{ pid, name, memberId }] ; me : l'ancien profil de la personne connectée (pour ses tâches pro).
 */
export function planImport(old, state, people, me) {
  const seed = new Map(seedCatalog().items.map((x) => [x.id, x]));
  const shopsByName = new Map(state.shops.map((x) => [norm(x.name), x]));
  const oldShopName = new Map((old.shops || []).map((x) => [x.id, x.name]));
  const plan = { shops: [], rays: [], itemsNew: [], itemsChanged: [], menus: [], famTasks: [], myTasks: [], skipped: 0 };

  // Magasins et rayons manquants.
  const shopFor = (name) => shopsByName.get(norm(name));
  (old.shops || []).forEach((os) => {
    let ns = shopFor(os.name);
    if (!ns) {
      ns = { id: 'old_' + os.id, name: os.name, ord: (state.shops.length + plan.shops.length + 1) * 1000, rays: os.rays || [] };
      plan.shops.push(ns);
      shopsByName.set(norm(os.name), ns);
    } else {
      const missing = (os.rays || []).filter((r) => !(ns.rays || []).some((x) => norm(x) === norm(r)));
      if (missing.length) plan.rays.push({ id: ns.id, rays: [...(ns.rays || []), ...missing] });
    }
  });

  // Produits : ceux ajoutés dans l'ancienne app, et les produits du catalogue qui y avaient été modifiés.
  const known = new Set(state.items.map((i) => norm(i.n)));
  const byId = new Map(state.items.map((i) => [i.id, i]));
  old.items.forEach((it) => {
    const shopName = oldShopName.get(it.s) || it.s; // l'ancienne app rangeait le nom du magasin
    const ns = shopFor(shopName);
    const s0 = seed.get(it.id);
    if (s0) {
      const cur = byId.get(it.id);
      if (!cur) return;
      const patch = {};
      if ((it.note || '') !== '' && !cur.note) patch.note = it.note;
      if ((it.r || '') !== (s0.r || '') && cur.r === s0.r) patch.r = it.r;
      if (it.n !== s0.n && cur.n === s0.n) patch.n = it.n;
      if (it.ph && !cur.photo) patch.photo = it.ph;
      if (Object.keys(patch).length) plan.itemsChanged.push({ id: it.id, n: cur.n, patch });
      return;
    }
    if (known.has(norm(it.n))) { plan.skipped++; return; }
    known.add(norm(it.n));
    plan.itemsNew.push({
      id: 'old_' + it.id, n: it.n, s: ns ? ns.id : '', r: it.r || '', q: 0, got: false, miss: false, carried: false,
      note: it.note || '', photo: it.ph || '', ord: it.ord || Date.now(), by: 'Ancienne app'
    });
  });

  // Menus : on remplit seulement les repas encore vides.
  (old.menus || []).forEach((m) => {
    const cur = state.menus[m.id] || {};
    const patch = {};
    // L'ancienne app range parfois un repas en liste : on garde la liste (ml, sl) et le texte joint (m, s).
    for (const k of ['m', 's']) {
      const l = (Array.isArray(m[k]) ? m[k] : [m[k]]).map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean);
      const has = Array.isArray(cur[k]) ? cur[k].length : cur[k];
      if (l.length && !has) { patch[k] = l.join(' · '); patch[k + 'l'] = l; }
    }
    if (Object.keys(patch).length) plan.menus.push({ id: m.id, patch });
  });

  // Tâches.
  const existing = new Set([...state.famTasks, ...state.myTasks].map((t) => t.id));
  const fid = state.profile.familyId;
  const uid = state.user.uid;
  old.tasks.forEach((t) => {
    const id = 'old_' + t.id;
    if (existing.has(id)) { plan.skipped++; return; }
    const author = (t.by && t.by.n) || '';
    const base = {
      t: String(t.t || '').slice(0, 200), cat: t.cat || '', due: t.due || '', time: '',
      subs: (t.subs || []).map((x) => ({ t: x.t || '', done: !!x.done })).filter((x) => x.t),
      note: t.note || '', photos: (t.ph || []).slice(0, 4), done: !!t.done, archived: !!t.arch,
      comments: comments(t.coms, people), createdAt: Date.now(), updatedAt: Date.now(), owner: uid
    };
    if (t.pro) {
      // Tâche pro : seulement pour son propriétaire, dans sa liste « Pro », privée.
      if (!me || oldPid(t.own || author) !== me) return;
      plan.myTasks.push({ id, ...base, ownerName: state.profile.name, list: 'pro', fam: false, shared: false, vis: 'private', familyId: null, who: '' });
    } else {
      const w = people.find((p) => p.pid === oldPid(t.who));
      plan.famTasks.push({ id, ...base, ownerName: author || state.profile.name, list: 'fam', fam: true, shared: false, vis: 'family', familyId: fid, who: (w && w.memberId) || '' });
    }
  });
  return plan;
}

/** Écrit le plan dans la base (par paquets). */
export async function runImport(plan, { shared = true, mine = true } = {}) {
  const fid = getState().profile.familyId;
  const fdoc = (name, id) => doc(db, 'families', fid, name, id);
  const ops = [];
  if (shared) {
    plan.shops.forEach(({ id, ...d }) => ops.push((b) => b.set(fdoc('shops', id), d)));
    plan.rays.forEach(({ id, rays }) => ops.push((b) => b.update(fdoc('shops', id), { rays })));
    plan.itemsNew.forEach(({ id, ...d }) => ops.push((b) => b.set(fdoc('items', id), d)));
    plan.itemsChanged.forEach(({ id, patch }) => ops.push((b) => b.update(fdoc('items', id), patch)));
    plan.menus.forEach(({ id, patch }) => ops.push((b) => b.set(fdoc('menus', id), patch, { merge: true })));
    plan.famTasks.forEach(({ id, ...d }) => ops.push((b) => b.set(doc(db, 'tasks', id), d)));
  }
  if (mine) plan.myTasks.forEach(({ id, ...d }) => ops.push((b) => b.set(doc(db, 'tasks', id), d)));
  for (let i = 0; i < ops.length; i += 400) {
    const b = writeBatch(db);
    ops.slice(i, i + 400).forEach((op) => op(b));
    await b.commit();
  }
  return ops.length;
}
