// Photos en pleine qualité dans Google Drive.
//
// Chacun garde ses propres photos dans son propre Drive :
//   Familist/Partagé avec la famille/{liste, Repas, Courses…}   lisible par les membres reliés à Drive
//   Familist/Privé/{Perso, Pro…}                                partagé avec personne
// Le partage est posé sur le seul dossier « Partagé avec la famille ». Quand une tâche change de côté,
// sa photo change de dossier, et le partage suit. Rien n'est jamais supprimé du Drive.
import { doc, runTransaction } from 'firebase/firestore';
import { db } from './firebase.js';
import { getState, setState, subscribe } from './store.js';
import { updateMe } from './actions.js';
import { getLists, listTitle } from './lists.js';
import { photoInfo, tagPhoto } from './photo.js';
import { ymd } from './util.js';
import { backupDue, runDriveBackup } from './driveBackup.js';
import { driveConfigured, driveToken, forgetToken, listenReplies, onDriveReply, readReply } from './driveAuth.js';
import { queueAdd, queueAll, queueDel, queueGet, queuePut } from './driveQueue.js';

const API = 'https://www.googleapis.com/drive/v3/';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder';
const DAY = 86400000;

const setDrive = (patch) => setState({ drive: { ...getState().drive, ...patch } });

/* ---------- Appels à Drive ---------- */

export class DriveError extends Error {
  constructor(status, reason) { super(`Drive ${status} ${reason}`); this.status = status; this.reason = reason; }
}

export async function call(path, { body, ...opt } = {}) {
  const token = driveToken();
  if (!token) throw new DriveError(401, 'expired');
  const r = await fetch(/^https:/.test(path) ? path : API + path, {
    ...opt,
    headers: { ...opt.headers, Authorization: 'Bearer ' + token, ...(body && !(body instanceof Blob) ? { 'Content-Type': 'application/json' } : {}) },
    body: body && !(body instanceof Blob) ? JSON.stringify(body) : body
  });
  if (r.ok) return r;
  if (r.status === 401) { forgetToken(); setDrive({ on: false }); }
  const e = await r.json().catch(() => null);
  throw new DriveError(r.status, (e && e.error && e.error.errors && e.error.errors[0] && e.error.errors[0].reason) || '');
}
const json = async (...a) => (await call(...a)).json();

export const newFileId = async () => (await json('files/generateIds?count=1&space=drive')).ids[0];

/** Envoie un fichier sous un identifiant déjà réservé : recommencer ne crée jamais de doublon. */
export async function sendFile(id, meta, blob) {
  try {
    const r = await call(UPLOAD + '?uploadType=resumable&fields=id', { method: 'POST', body: { id, ...meta }, headers: { 'X-Upload-Content-Type': blob.type } });
    await call(r.headers.get('Location'), { method: 'PUT', body: blob });
  } catch (e) {
    if (e.status !== 409) throw e; // 409 : déjà envoyé
  }
}

/** Tout ce que l'application a créé dans ce Drive, avec de quoi retrouver ou créer ses dossiers. */
async function openDrive() {
  const files = [];
  let page = '';
  do {
    const q = new URLSearchParams({ q: "trashed=false and 'me' in owners", pageSize: '1000', fields: 'nextPageToken,files(id,name,parents,createdTime,appProperties)' });
    if (page) q.set('pageToken', page);
    const r = await json('files?' + q);
    files.push(...r.files);
    page = r.nextPageToken;
  } while (page);
  const prop = (f, k) => (f.appProperties || {})[k];
  const byId = new Map(files.map((f) => [f.id, f]));
  const folder = async (parent, key, name) => {
    let f = files.find((x) => prop(x, 'k') === key && (!parent || (x.parents || []).includes(parent)));
    if (!f) {
      const body = { name, mimeType: FOLDER, appProperties: { k: key, n: name.slice(0, 40) }, ...(parent ? { parents: [parent] } : {}) };
      f = { ...body, ...(await json('files?fields=id,parents', { method: 'POST', body })) };
      files.push(f);
      byId.set(f.id, f);
    } else if (prop(f, 'n') !== name.slice(0, 40)) {
      // La liste a été renommée dans l'application.
      await call('files/' + f.id, { method: 'PATCH', body: { name, appProperties: { n: name.slice(0, 40) } } });
      f.appProperties.n = name.slice(0, 40);
    }
    return f.id;
  };
  return { files, byId, prop, folder };
}

const rootOf = (d) => d.folder('', 'root', 'Familist');
const sharedOf = async (d, fid) => d.folder(await rootOf(d), 'shared-' + fid, 'Partagé avec la famille');
const privateOf = async (d) => d.folder(await rootOf(d), 'private', 'Privé');

/* ---------- Où va chaque photo ---------- */

/** Toutes les photos des fiches visibles : { src, kind, id, field, title, shared, key, folder }. */
export function photoRefs(s) {
  const out = [];
  const fid = s.member && s.profile ? s.profile.familyId : null;
  const lists = getLists(s);
  const tasks = new Map([...s.famTasks, ...s.myTasks].map((t) => [t.id, t]));
  tasks.forEach((t) => {
    if (!(t.photos || []).length) return;
    const shared = t.vis === 'family' && !!fid && t.familyId === fid;
    const l = lists.find((x) => x.id === t.list && !!x.family === !!t.fam);
    const [key, folder] = !shared ? ['l-' + t.list, (l && !l.family && l.name) || 'Autres tâches']
      : t.fam ? ['f-' + t.list, l ? listTitle(l) : 'Tâches de la famille'] : ['f-shared', 'Tâches partagées'];
    t.photos.forEach((src) => out.push({ src, kind: 'task', id: t.id, field: 'photos', title: t.t, shared, key, folder }));
  });
  if (fid) {
    s.dishes.forEach((d) => (d.ph || []).forEach((src) => out.push({ src, kind: 'dish', id: d.id, field: 'ph', title: d.n, shared: true, key: 'dishes', folder: 'Repas' })));
    s.items.forEach((i) => i.photo && out.push({ src: i.photo, kind: 'item', id: i.id, field: 'photo', title: i.n, shared: true, key: 'items', folder: 'Courses' }));
  }
  return out;
}

const targetOf = async (d, r) => {
  const fid = getState().profile.familyId;
  return d.folder(r.shared ? await sharedOf(d, fid) : await privateOf(d), r.key, r.folder);
};

/** Remplace « en attente » par l'identifiant Drive dans la fiche, sans toucher au reste. */
async function linkPhoto(r, up, driveId, uid) {
  const fid = getState().profile.familyId;
  const ref = r.kind === 'task' ? doc(db, 'tasks', r.id) : doc(db, 'families', fid, r.kind === 'dish' ? 'dishes' : 'items', r.id);
  const fix = (p) => (photoInfo(p).up === up ? tagPhoto(p, { drive: driveId, by: uid }) : p);
  await runTransaction(db, async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists()) return;
    const v = snap.data()[r.field];
    t.update(ref, { [r.field]: Array.isArray(v) ? v.map(fix) : fix(v) });
  });
}

/* ---------- Étapes de la synchronisation ---------- */

const mail = (x) => (x || '').trim().toLowerCase();

/** Le dossier de la famille est lisible par les membres reliés à Drive, et par eux seuls. */
async function syncSharing(d, s) {
  if (s.member && !s.loaded.members) return;
  const fid = s.member ? s.profile.familyId : null;
  const mine = mail(s.profile.gd);
  const wanted = fid ? [...new Set(s.members.filter((m) => m.id !== s.user.uid).map((m) => mail(m.gd)).filter((x) => x && x !== mine))] : [];
  // On ne retire que les accès donnés par l'application, pas ceux ajoutés à la main dans Drive.
  const given = s.profile.gdShared || [];
  const folders = d.files.filter((f) => /^shared-/.test(d.prop(f, 'k') || ''));
  if (wanted.length && !folders.some((f) => d.prop(f, 'k') === 'shared-' + fid)) folders.push(d.byId.get(await sharedOf(d, fid)));
  const all = [...new Set([...given, ...wanted])];
  if (all.length !== given.length) await updateMe({ gdShared: all });
  const refused = [];
  for (const f of folders) {
    const want = d.prop(f, 'k') === 'shared-' + fid ? wanted : [];
    const { permissions } = await json(`files/${f.id}/permissions?pageSize=100&fields=permissions(id,type,role,emailAddress)`);
    const users = permissions.filter((p) => p.type === 'user' && p.role !== 'owner');
    for (const p of users) if (given.includes(mail(p.emailAddress)) && !want.includes(mail(p.emailAddress))) await call(`files/${f.id}/permissions/${p.id}`, { method: 'DELETE' });
    for (const emailAddress of want) {
      if (users.some((p) => mail(p.emailAddress) === emailAddress)) continue;
      try {
        await call(`files/${f.id}/permissions?sendNotificationEmail=false`, { method: 'POST', body: { type: 'user', role: 'reader', emailAddress } });
      } catch (e) {
        if (e.status !== 400 && e.status !== 403) throw e;
        refused.push(emailAddress);
      }
    }
  }
  if (refused.length) console.warn('Partage Drive refusé pour', refused.length, 'compte(s)');
}

async function sendQueue(d, s) {
  const uid = s.user.uid;
  const refs = new Map(photoRefs(s).map((r) => [photoInfo(r.src).up, r]));
  for (const e of await queueAll(uid)) {
    const r = refs.get(e.up);
    if (!r) {
      if (Date.now() - e.at > (e.done ? 30 : 3) * DAY && allLoaded(s)) await queueDel(e.up);
      continue;
    }
    if (!e.done) {
      if (!e.driveId) { e.driveId = await newFileId(); await queuePut(e); }
      const ext = { 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif', 'image/gif': 'gif' }[e.blob.type] || 'jpg';
      const name = `${(r.title || 'Photo').replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 80)} - ${ymd(new Date(e.at))}.${ext}`;
      await sendFile(e.driveId, { name, parents: [await targetOf(d, r)], appProperties: { k: 'photo' } }, e.blob);
      delete e.blob;
      e.done = true;
      await queuePut(e);
    }
    await linkPhoto(r, e.up, e.driveId, uid);
  }
}

const allLoaded = (s) => !!s.loaded.myTasks && (!s.member || ['famTasks', 'dishes', 'items'].every((k) => s.loaded[k]));

/** Range mes photos : une tâche devenue privée sort du dossier partagé, et inversement. */
async function tidy(d, s) {
  const uid = s.user.uid;
  if (!allLoaded(s)) return;
  const place = new Map();
  photoRefs(s).forEach((r) => {
    const { drive, by } = photoInfo(r.src);
    // Une même photo dans deux fiches : la fiche privée l'emporte. Personne ne peut ainsi faire partager
    // ma photo privée en la citant dans une fiche de la famille.
    if (drive && by === uid && !(place.has(drive) && r.shared)) place.set(drive, r);
  });
  const queued = new Set((await queueAll(uid)).map((e) => e.driveId));
  for (const f of d.files.filter((x) => d.prop(x, 'k') === 'photo')) {
    const from = d.byId.get((f.parents || [])[0]);
    if (!from || !d.prop(from, 'k')) continue; // déplacée à la main dans Drive : on n'y touche pas
    const r = place.get(f.id);
    let to;
    if (r) to = await targetOf(d, r);
    else if (/^shared-/.test(d.prop(d.byId.get((from.parents || [])[0]) || {}, 'k') || '') && !queued.has(f.id) && Date.now() - Date.parse(f.createdTime) > DAY) {
      to = await d.folder(await privateOf(d), 'removed', 'Retirées'); // plus dans aucune fiche : elle n'est plus partagée
    }
    if (to && to !== from.id) await call(`files/${f.id}?addParents=${to}&removeParents=${from.id}`, { method: 'PATCH', body: {} });
  }
}

async function saveWeek(d) {
  setDrive({ saving: true });
  try { await runDriveBackup(d, await d.folder(await rootOf(d), 'backups', 'Sauvegardes')); } finally { setDrive({ saving: false }); }
}
/** Sauvegarde demandée à la main, sans attendre la semaine. */
export async function backupNow() {
  if (!allLoaded(getState())) throw new Error('Données pas encore chargées');
  await saveWeek(await openDrive());
}

let running = false, again = false;
/** Envoie, range et partage. Sans effet si l'accès à Drive n'est pas ouvert. */
export async function syncDrive() {
  if (running) { again = true; return; }
  const ready = () => { const s = getState(); return s.user && s.profile && s.profile.gd && s.familyReady && s.online && driveToken(); };
  if (!ready()) return;
  running = true;
  setDrive({ busy: true });
  try {
    do {
      again = false;
      const d = await openDrive();
      const s = getState();
      // Ranger avant d'ouvrir le partage : une photo devenue privée n'est jamais montrée à un nouveau membre.
      await tidy(d, s);
      await syncSharing(d, s);
      await sendQueue(d, getState());
      if (ready() && allLoaded(getState()) && backupDue(getState())) await saveWeek(d);
    } while (again && ready());
    setDrive({ error: '' });
  } catch (e) {
    console.warn(e);
    setDrive({ error: e.reason === 'storageQuotaExceeded' ? 'Votre Google Drive est plein.' : e.status === 401 ? '' : 'L’envoi vers Google Drive n’a pas abouti. Il reprendra plus tard.' });
  }
  running = false;
  setDrive({ busy: false });
  countWaiting();
}

/** Nombre de photos enregistrées dans une fiche mais pas encore dans Drive. */
async function countWaiting() {
  const s = getState();
  if (!s.user || !s.profile) return;
  const ups = new Set(photoRefs(s).map((r) => photoInfo(r.src).up).filter(Boolean));
  const n = ups.size ? (await queueAll(s.user.uid).catch(() => [])).filter((e) => ups.has(e.up)).length : 0;
  if (getState().drive.waiting !== n) setDrive({ waiting: n });
}

/** Ce qui compte pour Drive : qui est relié, et où est rangée chaque photo. */
const signature = (s) => JSON.stringify([
  !!s.user && s.user.uid, s.profile && [s.profile.gd, s.profile.familyId], s.members.map((m) => m.gd || ''), s.online, s.loaded,
  photoRefs(s).map((r) => { const i = photoInfo(r.src); return (i.up || i.by) && [i.up, i.drive, r.key, r.folder, r.shared]; }).filter(Boolean)
]);

export function startDrive() {
  if (!driveConfigured) return;
  let last = '', timer = 0, refs = [], had = false;
  listenReplies();
  onDriveReply(async ({ ok, picked, resume, error }) => {
    if (picked.length) remember(picked);
    if (!ok && !picked.length) {
      if (error && error !== 'access_denied') setState({ toast: 'Google Drive n’a pas pu être relié.' });
      else if (!error) setState({ toast: 'L’accès à Google Drive n’a pas été coché.' });
    }
    if (driveToken() && ok) {
      try {
        const email = (await json('about?fields=user(emailAddress)')).user.emailAddress;
        if (getState().profile.gd !== email) await updateMe({ gd: email });
      } catch (e) { console.warn(e); }
    }
    setDrive({ on: !!driveToken(), rev: (getState().drive.rev || 0) + 1, ...(resume ? { resume } : {}) });
    syncDrive();
  });
  const look = (s) => {
    // Les listes gardent la même référence tant qu'elles n'ont pas changé : calcul évité la plupart du temps.
    const now = [s.user, s.profile, s.members, s.member, s.family, s.online, s.loaded, s.myTasks, s.famTasks, s.dishes, s.items];
    if (now.every((x, i) => x === refs[i])) return;
    refs = now;
    if (!s.user && had) { had = false; forgetDrive(); }
    if (!s.user || !s.profile) { last = ''; return; }
    had = true;
    const sig = signature(s);
    if (sig === last) return;
    last = sig;
    clearTimeout(timer);
    timer = setTimeout(() => {
      readReply();
      if (getState().drive.on !== !!driveToken()) setDrive({ on: !!driveToken() });
      countWaiting();
      syncDrive();
    }, 1200);
  };
  subscribe(look);
  // L'accès expire au bout d'une heure : l'écran doit le savoir.
  setInterval(() => { if (getState().user && getState().drive.on !== !!driveToken()) setDrive({ on: !!driveToken() }); }, 60000);
}

/* ---------- Pour les écrans ---------- */

/** Garde l'original d'une photo ajoutée ; renvoie l'aperçu marqué « en attente ». */
export async function keepOriginal(file, preview) {
  if (!driveConfigured || refusedDrive()) return preview;
  try { return tagPhoto(preview, { up: await queueAdd(getState().user.uid, file) }); } catch (e) { console.warn(e); return preview; }
}

const NO = 'familist:drive-no';
export const refusedDrive = () => { try { return localStorage.getItem(NO) === getState().user.uid && !getState().profile.gd; } catch (e) { return false; } };
export async function refuseDrive() {
  const { uid } = getState().user;
  try { localStorage.setItem(NO, uid); } catch (e) { /* plein */ }
  for (const e of await queueAll(uid)) await queueDel(e.up);
  setDrive({ waiting: 0 });
}

/** Arrête Drive : retire le partage, puis oublie la connexion. Les fichiers restent dans le Drive. */
export async function stopDrive() {
  const s = getState();
  const d = await openDrive();
  for (const f of d.files.filter((x) => /^shared-/.test(d.prop(x, 'k') || ''))) {
    const { permissions } = await json(`files/${f.id}/permissions?pageSize=100&fields=permissions(id,type,role,emailAddress)`);
    for (const p of permissions) if (p.type === 'user' && p.role !== 'owner' && (s.profile.gdShared || []).includes(mail(p.emailAddress))) await call(`files/${f.id}/permissions/${p.id}`, { method: 'DELETE' });
  }
  await updateMe({ gd: '', gdShared: [] });
  forgetToken();
  setDrive({ on: false });
}

const OK = 'familist:drive-ok';
const known = () => { try { return JSON.parse(localStorage.getItem(OK)) || []; } catch (e) { return []; } };
const remember = (ids) => { try { localStorage.setItem(OK, JSON.stringify([...new Set([...ids, ...known()])].slice(0, 1000))); } catch (e) { /* plein */ } };

/** Photos des autres à ouvrir en une fois dans le sélecteur de Google : celle demandée d'abord. */
export function toPick(id) {
  const s = getState();
  const seen = new Set(known());
  const others = photoRefs(s).map((r) => photoInfo(r.src)).filter((i) => i.drive && i.by !== s.user.uid && !seen.has(i.drive)).map((i) => i.drive);
  return [...new Set([id, ...others])].slice(0, 40);
}

const CACHE = 'familist-drive';
const cacheKey = (id) => `/__drive/${getState().user.uid}/${id}`;

/** Photo en pleine qualité (Blob), depuis l'appareil si elle y est déjà. null = accès à Drive à rouvrir. */
export async function fullPhoto({ up, drive }) {
  if (up) { const e = await queueGet(up).catch(() => null); if (e && e.blob) return e.blob; drive = e && e.driveId; }
  if (!drive) return undefined;
  const cache = 'caches' in self ? await caches.open(CACHE).catch(() => null) : null;
  const hit = cache && await cache.match(cacheKey(drive));
  if (hit) return hit.blob();
  if (!driveToken()) return null;
  const r = await call(`files/${drive}?alt=media`);
  const blob = await r.blob();
  remember([drive]);
  if (cache) {
    try {
      await cache.put(cacheKey(drive), new Response(blob, { headers: { 'Content-Type': blob.type } }));
      const keys = await cache.keys();
      for (const k of keys.slice(0, Math.max(0, keys.length - 40))) await cache.delete(k);
    } catch (e) { /* plus de place : la photo sera retéléchargée */ }
  }
  return blob;
}

/** À la déconnexion du compte : ne rien laisser sur l'appareil. */
export async function forgetDrive() {
  forgetToken();
  try { localStorage.removeItem(OK); await caches.delete(CACHE); } catch (e) { /* indisponible */ }
}
