// Sauvegarde des tâches : aller-retour export puis import, sans Firebase. npm run test:unit
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBackup, checkBackup, planBackup, chunk } from '../src/lib/backup.js';

const PHOTO = 'data:image/jpeg;drive=1aB_-;by=A;base64,AAAA';
const lists = [
  { id: 'fam', name: 'Famille', family: true, cats: ['Maison'] },
  { id: 'perso', name: 'Perso', family: false },
  { id: 'pro', name: 'Pro', family: false, cats: ['Clients'], color: '#AF52DE' }
];
const members = [{ id: 'A', name: 'Alice' }, { id: 'B', name: 'Bob' }];
const T = (id, p) => ({
  id, t: id, cat: '', due: '', time: '', who: '', subs: [], note: '', photos: [], comments: [], done: false, archived: false,
  owner: 'A', ownerName: 'Alice', list: 'perso', fam: false, shared: false, vis: 'private', familyId: null, createdAt: 1700000000123, updatedAt: 1700000000456, ...p
});
const FAM = { list: 'fam', fam: true, vis: 'family', familyId: 'F' };
const tasks = [
  T('p1', { note: 'ligne 1\nligne 2', photos: [PHOTO], subs: [{ t: 'a', done: true }, { t: 'b', done: false }], due: '2026-12-24', time: '18:30', ord: 5 }),
  T('p2', { done: true, doneAt: 1700000001000, archived: true }),
  T('p3', { trashed: 1700000002000 }),
  T('w1', { list: 'pro', cat: 'Clients', shared: true, vis: 'family', familyId: 'F' }),
  T('f1', { ...FAM, cat: 'Maison', who: 'B', comments: [{ by: 'B', name: 'Bob', color: '#c2410c', text: 'ok', at: 1700000003000 }] }),
  T('f2', { ...FAM, owner: 'B', ownerName: 'Bob' }),
  T('s1', { owner: 'B', ownerName: 'Bob', list: 'pro', shared: true, vis: 'family', familyId: 'F' }),
  T('o1', { list: 'supprimee' })
];
const ctx = { lists, tasks, uid: 'A', name: 'Alice', familyId: 'F', members };
const file = () => checkBackup(JSON.parse(JSON.stringify(buildBackup(ctx))));

test('chaque tâche est exportée une seule fois, dans la bonne liste', () => {
  const d = file();
  const names = Object.fromEntries(d.listes.map((l) => [l.nom, l.taches.map((t) => t.titre).sort()]));
  assert.deepEqual(names, { Famille: ['f1', 'f2', 's1'], Perso: ['p1', 'p2', 'p3'], Pro: ['w1'], 'Sans liste': ['o1'] });
  assert.equal(d.photos['photo-1'], PHOTO);
});

test('aller-retour : mes tâches reviennent identiques', () => {
  const plan = planBackup(file(), { ...ctx, tasks: [] });
  const back = Object.fromEntries(plan.create.map((t) => [t.id, t]));
  for (const id of ['p1', 'p2', 'p3', 'w1', 'f1']) assert.deepEqual(back[id], tasks.find((t) => t.id === id));
  // Tâche famille de Bob : recréée par Alice, sous un autre identifiant.
  assert.equal(back.r_f2.owner, 'A');
  assert.equal(back.r_f2.ownerName, 'Bob');
  assert.equal(plan.others, 1); // s1 appartient à Bob
  assert.deepEqual(plan.lists.map((l) => l.name), ['Sans liste']);
});

test('réimporter ne crée pas de doublon et n’écrase rien', () => {
  const plan = planBackup(file(), ctx);
  assert.equal(plan.create.length + plan.restore.length, 0);
  assert.equal(plan.skipped, tasks.length);
  const first = planBackup(file(), { ...ctx, tasks: [] });
  assert.equal(planBackup(file(), { ...ctx, tasks: first.create }).create.length, 0);
});

test('une tâche mise à la corbeille depuis la sauvegarde est restaurée', () => {
  const now = tasks.map((t) => (t.id === 'p1' ? { ...t, trashed: 1 } : t));
  assert.deepEqual(planBackup(file(), { ...ctx, tasks: now }).restore, ['p1']);
});

test('un autre compte importe une copie, sans reprendre les identifiants', () => {
  const plan = planBackup(file(), { lists, tasks: [], uid: 'C', name: 'Chloé', familyId: null, members: [] });
  assert.ok(plan.create.every((t) => t.id.startsWith('r_') && t.owner === 'C' && t.vis === 'private'));
  assert.equal(plan.noFamily, 3);
});

test('fichiers refusés', () => {
  assert.throws(() => checkBackup({ items: [] }), /pas une sauvegarde/);
  assert.throws(() => checkBackup({ ...buildBackup(ctx), version: 99 }), /plus récente/);
});

test('paquets limités en taille', () => {
  assert.deepEqual(chunk([{ a: 'x'.repeat(60) }, { a: 'x'.repeat(60) }, { a: 1 }], 400, 100).map((c) => c.length), [1, 2]);
});
