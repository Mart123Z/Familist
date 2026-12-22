// Sauvegarde hebdomadaire dans Google Drive : Familist/Sauvegardes/{date}/, un dossier partagé avec personne.
// - L'administrateur de la famille garde tout ce qu'il voit : les tâches de la famille, les siennes, les repas et les courses.
// - Les autres gardent seulement leurs tâches privées, que l'administrateur ne peut pas lire.
// Elle se fait quand l'application est ouverte et que l'accès à Drive est ouvert : il n'y a pas de serveur.
import { collection, getDocsFromServer } from 'firebase/firestore';
import { db } from './firebase.js';
import { getState } from './store.js';
import { updateMe } from './actions.js';
import { loadContext } from './backupIO.js';
import { buildBackup } from './backup.js';
import { ymd } from './util.js';
import { newFileId, sendFile } from './drive.js';

const WEEK = 7 * 86400000;
export const backupDue = (s) => !!(s.profile && s.profile.gd) && Date.now() - (s.profile.gdBackup || 0) > WEEK;

const safe = (n) => String(n || '').replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 80);
const jsonFile = (x) => new Blob([JSON.stringify(x, null, 2)], { type: 'application/json' });

/** Range les tâches par personne (celle qui s'en occupe, sinon l'auteur) puis par catégorie. */
export function byPerson(ctx) {
  const people = new Map();
  ctx.tasks.filter((t) => !t.trashed).forEach((t) => {
    const id = t.who || t.owner;
    const m = ctx.members.find((x) => x.id === id);
    const name = safe(m ? m.name : id === ctx.uid ? ctx.name : t.who ? 'Ancien membre' : t.ownerName) || 'Sans nom';
    if (!people.has(id)) people.set(id, { id, name, cats: new Map() });
    const { cats } = people.get(id);
    const cat = safe(t.cat) || 'Sans catégorie';
    cats.set(cat, [...(cats.get(cat) || []), t]);
  });
  return [...people.values()];
}

/** Écrit la sauvegarde du jour. Reprise après une coupure : les fichiers déjà écrits ne sont pas refaits. */
export async function runDriveBackup(d, parent) {
  const s = getState();
  const uid = s.user.uid;
  const admin = !!s.family && s.family.admin === uid;
  const all = await loadContext({ needServer: true });
  const ctx = s.member && !admin ? { ...all, tasks: all.tasks.filter((t) => t.owner === uid && t.vis === 'private') } : all;
  const date = ymd(new Date());
  // Une deuxième sauvegarde le même jour va dans son propre dossier.
  const again = s.profile.gdBackup && ymd(new Date(s.profile.gdBackup)) === date;
  const now = new Date();
  const label = again ? `${date} ${String(now.getHours()).padStart(2, '0')}h${String(now.getMinutes()).padStart(2, '0')}` : date;
  const day = await d.folder(parent, 'day-' + label.replace(' ', '-'), label);
  const put = async (folder, name, blob) => {
    if (d.files.some((f) => f.name === name && (f.parents || []).includes(folder))) return;
    await sendFile(await newFileId(), { name, parents: [folder], appProperties: { k: 'backup' } }, blob);
  };

  await put(day, 'Export complet des tâches.json', jsonFile(buildBackup(ctx)));
  if (admin) {
    const cols = ['menus', 'dishes', 'shops', 'items'];
    const snaps = await Promise.all(cols.map((c) => getDocsFromServer(collection(db, 'families', s.profile.familyId, c))));
    await put(day, 'Repas et courses.json', jsonFile(Object.fromEntries(cols.map((c, i) => [c, snaps[i].docs.map((x) => ({ id: x.id, ...x.data() }))]))));
  }
  const people = byPerson(ctx);
  if (people.length) {
    const { tasksPdf } = await import('./tasksPdf.js');
    const root = await d.folder(day, 'people', 'Tâches par personne');
    for (const p of people) {
      const dir = await d.folder(root, 'p-' + p.id, p.name);
      const tasks = [...p.cats.values()].flat();
      await put(dir, `Toutes les tâches - ${p.name}.pdf`, tasksPdf({ ...ctx, tasks }));
      for (const [cat, list] of p.cats) await put(dir, cat + '.json', jsonFile(buildBackup({ ...ctx, tasks: list })));
    }
  }
  await updateMe({ gdBackup: Date.now() });
}
