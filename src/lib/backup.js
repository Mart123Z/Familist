// Sauvegarde des tâches : construction du fichier JSON, lecture, et calcul de ce qu'il faut réimporter.
// Ce fichier ne contient que des fonctions pures (aucun accès à Firebase) : voir tests/backup.test.js.
import { ymd } from './util.js';

export const FORMAT = 'sauvegarde-taches';
export const VERSION = 1;
const ORPHANS = 'sans-liste';

const norm = (x) => String(x || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const str = (x, max) => (typeof x === 'string' ? x : '').slice(0, max);
const arr = (x) => (Array.isArray(x) ? x : []);

/** Date et heure lisibles, avec le fuseau : 2026-12-22T19:22:00.123+01:00. */
export function isoLocal(ms) {
  if (!ms) return null;
  const d = new Date(ms);
  const p = (n, l = 2) => String(n).padStart(l, '0');
  const o = -d.getTimezoneOffset();
  return `${ymd(d)}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`
    + `${o < 0 ? '-' : '+'}${p(Math.floor(Math.abs(o) / 60))}:${p(Math.abs(o) % 60)}`;
}
const fromIso = (x) => Date.parse(x) || 0;

/**
 * Range chaque tâche visible dans une seule liste, dans l'ordre de l'application.
 * lists : celles de getLists() ; renvoie [{ list, tasks }], sans oublier les tâches dont la liste n'existe plus.
 */
export function groupTasks({ lists, tasks, uid, familyId }) {
  const firstFam = lists.find((l) => l.family);
  const groups = lists.map((list) => ({ list, tasks: [] }));
  const orphans = { list: { id: ORPHANS, name: 'Sans liste', family: false }, tasks: [] };
  const at = (l) => groups.find((g) => g.list === l) || orphans;
  tasks.forEach((t) => {
    let l;
    if (t.fam) l = t.familyId === familyId ? lists.find((x) => x.family && x.id === t.list) || firstFam : null;
    else if (t.owner === uid) l = lists.find((x) => !x.family && x.id === t.list);
    else l = firstFam; // tâche perso ou pro qu'un autre membre partage
    at(l).tasks.push(t);
  });
  if (orphans.tasks.length) groups.push(orphans);
  const ord = (t) => (t.ord != null ? t.ord : t.createdAt || 0);
  groups.forEach(({ list, tasks: ts }) => {
    const rank = (c) => { if (!c) return -1; const i = arr(list.cats).indexOf(c); return i < 0 ? 1e6 : i; };
    ts.sort((a, b) => rank(a.cat) - rank(b.cat) || (a.cat || '').localeCompare(b.cat || '', 'fr') || ord(a) - ord(b));
  });
  return groups;
}

/** Construit la sauvegarde : un objet lisible sans l'application, avec les photos rangées à la fin. */
export function buildBackup({ lists, tasks, uid, name, familyId, members, now = Date.now() }) {
  const photos = {};
  let np = 0;
  const who = (id) => (members.find((m) => m.id === id) || {}).name || '';
  const task = (t) => ({
    titre: t.t || '',
    categorie: t.cat || '',
    terminee: !!t.done,
    archivee: !!t.archived,
    dans_la_corbeille: !!t.trashed,
    echeance: t.due || null,
    heure: t.time || null,
    responsable: t.who ? who(t.who) || '?' : null,
    note: t.note || '',
    etapes: arr(t.subs).map((x) => ({ texte: x.t || '', faite: !!x.done })),
    commentaires: arr(t.comments).map((c) => ({ auteur: c.name || '', date: isoLocal(c.at), texte: c.text || '', auteur_id: c.by || '', couleur: c.color || '' })),
    photos: arr(t.photos).map((p) => { const k = 'photo-' + (++np); photos[k] = p; return k; }),
    partagee_avec_la_famille: !!(t.fam || t.shared),
    ...(!t.fam && t.owner !== uid ? { partagee_par_un_autre: true } : {}),
    auteur: t.ownerName || who(t.owner),
    creee_le: isoLocal(t.createdAt),
    modifiee_le: isoLocal(t.updatedAt),
    terminee_le: isoLocal(t.doneAt),
    technique: { id: t.id, auteur_id: t.owner, responsable_id: t.who || '', ordre: t.ord ?? null, corbeille_le: isoLocal(t.trashed) }
  });
  const listes = groupTasks({ lists, tasks, uid, familyId }).map(({ list, tasks: ts }) => ({
    nom: list.name,
    visibilite: list.family ? 'famille' : 'privée',
    categories: arr(list.cats),
    couleur: list.color || null,
    id: list.id,
    taches: ts.map(task)
  }));
  return {
    application: 'Familist',
    type: FORMAT,
    version: VERSION,
    exporte_le: isoLocal(now),
    exporte_par: name || '',
    exporte_par_id: uid,
    explication: 'Sauvegarde des tâches de Familist. « listes » contient chaque liste (famille, perso, pro…) avec ses tâches. '
      + 'Les photos sont à la fin du fichier, dans « photos » : une tâche cite leur nom (photo-1, photo-2…), et chaque photo est une image au format data URL (base64). '
      + 'Pour remettre ces tâches dans Familist : onglet Famille, « Importer ».',
    resume: listes.map((l) => {
      const n = (f) => l.taches.filter(f).length;
      return {
        liste: l.nom,
        a_faire: n((t) => !t.terminee && !t.archivee && !t.dans_la_corbeille),
        terminees: n((t) => t.terminee && !t.archivee && !t.dans_la_corbeille),
        archivees: n((t) => t.archivee && !t.dans_la_corbeille),
        corbeille: n((t) => t.dans_la_corbeille)
      };
    }),
    listes,
    photos
  };
}

export const isBackup = (d) => !!d && d.application === 'Familist' && d.type === FORMAT;

/** Vérifie une sauvegarde déjà lue avec JSON.parse. */
export function checkBackup(d) {
  if (!isBackup(d) || !Array.isArray(d.listes)) throw new Error('Ce fichier n’est pas une sauvegarde de Familist.');
  if (!(d.version <= VERSION)) throw new Error('Cette sauvegarde vient d’une version plus récente de Familist. Mettez l’application à jour.');
  return d;
}

/**
 * Calcule l'import, sans rien écrire. On ne remplace jamais une tâche existante :
 * on recrée celles qui manquent, et on sort de la corbeille celles qui n'y étaient pas dans la sauvegarde.
 */
export function planBackup(d, { lists, tasks, uid, name, familyId, members }) {
  const plan = { lists: [], cats: [], create: [], restore: [], skipped: 0, others: 0, noFamily: 0 };
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const photos = d.photos && typeof d.photos === 'object' ? d.photos : {};
  const memberId = (id, n) => (members.find((m) => m.id === id) || (n && members.find((m) => norm(m.name) === norm(n))) || {}).id || '';
  const known = lists.map((l) => ({ ...l }));

  d.listes.forEach((l, li) => {
    if (!l || typeof l !== 'object') return;
    const family = l.visibilite === 'famille';
    const taches = arr(l.taches).filter((x) => x && typeof x === 'object');
    if (family && !familyId) { plan.noFamily += taches.length; return; }
    const lname = str(l.nom, 40).trim() || 'Liste importée';
    let list = known.find((x) => !!x.family === family && x.id === l.id) || known.find((x) => !!x.family === family && norm(x.name) === norm(lname));
    const fileCats = arr(l.categories).filter((c) => typeof c === 'string' && c).map((c) => c.slice(0, 40));
    if (!list) {
      const id = typeof l.id === 'string' && l.id && !known.some((x) => x.id === l.id) ? l.id : 'l' + Date.now().toString(36) + li;
      list = { id, name: lname, family, cats: [...new Set(fileCats)] };
      if (/^#[0-9a-f]{6}$/i.test(l.couleur || '')) list.color = l.couleur;
      plan.lists.push(list);
      known.push(list);
    } else {
      const missing = [...new Set(fileCats)].filter((c) => !arr(list.cats).includes(c));
      if (missing.length) {
        list.cats = [...arr(list.cats), ...missing];
        plan.cats.push({ id: list.id, family, cats: list.cats });
      }
    }

    taches.forEach((x, ti) => {
      const k = x.technique && typeof x.technique === 'object' ? x.technique : {};
      const srcId = typeof k.id === 'string' && /^[\w-]{1,80}$/.test(k.id) ? k.id : `s${fromIso(d.exporte_le).toString(36)}_${li}_${ti}`;
      const mine = !k.auteur_id || k.auteur_id === d.exporte_par_id;
      // Une tâche qu'un autre membre partageait dans la liste famille : elle lui appartient.
      const sharedByOther = family && !mine && k.auteur_id !== uid && x.partagee_par_un_autre;
      // Une tâche créée par un autre compte ne peut pas reprendre son identifiant (il est peut-être
      // encore pris par une tâche qu'on n'a pas le droit de voir) : on en dérive un, toujours le même.
      const copyId = family ? 'r_' + srcId : `r_${uid.slice(0, 8)}_${srcId}`;
      const cur = byId.get(srcId) || byId.get(copyId);
      if (cur) {
        const editable = cur.owner === uid || (cur.fam && cur.familyId === familyId);
        if (cur.trashed && !x.dans_la_corbeille && editable) plan.restore.push(cur.id);
        else plan.skipped++;
        return;
      }
      if (sharedByOther) { plan.others++; return; }
      const shared = !family && !!x.partagee_avec_la_famille && !!familyId;
      const vis = family || shared ? 'family' : 'private';
      const now = Date.now();
      const id = k.auteur_id === uid ? srcId : copyId;
      const t = {
        t: str(x.titre, 200).trim() || 'Sans titre',
        cat: str(x.categorie, 40),
        due: /^\d{4}-\d{2}-\d{2}$/.test(x.echeance || '') ? x.echeance : '',
        time: x.echeance && /^\d{2}:\d{2}$/.test(x.heure || '') ? x.heure : '',
        who: family ? memberId(k.responsable_id, x.responsable) : '',
        subs: arr(x.etapes).filter((e) => e && e.texte).map((e) => ({ t: String(e.texte), done: !!e.faite })),
        note: typeof x.note === 'string' ? x.note : '',
        photos: arr(x.photos).map((p) => photos[p]).filter((p) => /^data:image\/(jpeg|png|webp|gif)(;[^,;]+)*;base64,/.test(p || '')).slice(0, 4),
        comments: arr(x.commentaires).filter((c) => c && c.texte).map((c) => ({
          by: str(c.auteur_id, 128), name: str(c.auteur, 60), color: /^#[0-9a-f]{3,8}$/i.test(c.couleur || '') ? c.couleur : '#8E8E93', text: String(c.texte), at: fromIso(c.date)
        })),
        done: !!x.terminee,
        archived: !!x.archivee,
        list: list.id,
        fam: family,
        shared,
        vis,
        familyId: vis === 'family' ? familyId : null,
        owner: uid,
        ownerName: (family && str(x.auteur, 60)) || name,
        createdAt: fromIso(x.creee_le) || now,
        updatedAt: fromIso(x.modifiee_le) || now
      };
      if (typeof k.ordre === 'number' && Number.isFinite(k.ordre)) t.ord = k.ordre;
      if (x.terminee && fromIso(x.terminee_le)) t.doneAt = fromIso(x.terminee_le);
      if (x.dans_la_corbeille) t.trashed = fromIso(k.corbeille_le) || now;
      const rec = { id, ...t };
      byId.set(id, rec);
      plan.create.push(rec);
    });
  });
  return plan;
}

/** Paquets d'écritures : Firestore refuse plus de 500 écritures ou 10 Mo à la fois. */
export function chunk(tasks, maxCount = 400, maxChars = 4e6) {
  const out = [];
  let cur = [], size = 0;
  tasks.forEach((t) => {
    const n = JSON.stringify(t).length;
    if (cur.length && (cur.length >= maxCount || size + n > maxChars)) { out.push(cur); cur = []; size = 0; }
    cur.push(t);
    size += n;
  });
  if (cur.length) out.push(cur);
  return out;
}

export const fileName = (ext, now = new Date()) => `familist-taches-${ymd(now)}.${ext}`;
