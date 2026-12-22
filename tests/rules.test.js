// Tests des règles Firestore, sur l'émulateur : npm run test:rules
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, collection, query, where, arrayUnion } from 'firebase/firestore';

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-familist',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 }
  });
});
after(() => env.cleanup());
beforeEach(() => env.clearFirestore());

const as = (uid) => env.authenticatedContext(uid).firestore();
const task = (o) => ({ t: 'Tâche', owner: 'alice', ownerName: 'Alice', list: 'perso', fam: false, shared: false, vis: 'private', familyId: null, comments: [], ...o });

/** Alice crée la famille F1 avec le code « soleil-tulipe-123 », Bob la rejoint. */
async function setupFamily({ bobJoins = true } = {}) {
  const a = as('alice');
  await assertSucceeds(setDoc(doc(a, 'users/alice'), { name: 'Alice', familyId: null }));
  await assertSucceeds(setDoc(doc(a, 'families/F1'), { admin: 'alice', code: 'soleil-tulipe-123', lists: [] }));
  await assertSucceeds(setDoc(doc(a, 'families/F1/members/alice'), { name: 'Alice', color: '#000', role: 'admin', joinedAt: 1 }));
  await assertSucceeds(setDoc(doc(a, 'codes/soleil-tulipe-123'), { familyId: 'F1' }));
  await assertSucceeds(setDoc(doc(a, 'families/F1/items/p0'), { n: 'Pain', q: 0 }));
  await assertSucceeds(updateDoc(doc(a, 'users/alice'), { familyId: 'F1' }));
  if (bobJoins) {
    const b = as('bob');
    await assertSucceeds(setDoc(doc(b, 'users/bob'), { name: 'Bob', familyId: null }));
    await assertSucceeds(getDoc(doc(b, 'codes/soleil-tulipe-123')));
    await assertSucceeds(setDoc(doc(b, 'families/F1/members/bob'), { name: 'Bob', color: '#111', role: 'member', joinedAt: 2, code: 'soleil-tulipe-123' }));
    await assertSucceeds(updateDoc(doc(b, 'users/bob'), { familyId: 'F1' }));
  }
}

test('un compte ne lit que son propre profil', async () => {
  await assertSucceeds(setDoc(doc(as('alice'), 'users/alice'), { name: 'Alice', familyId: null }));
  await assertFails(getDoc(doc(as('bob'), 'users/alice')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'users/alice')));
});

test('créer une famille et la rejoindre avec le code', async () => {
  await setupFamily();
  await assertSucceeds(getDoc(doc(as('bob'), 'families/F1/items/p0')));
});

test('sans le bon code, impossible de rejoindre ou de lire la famille', async () => {
  await setupFamily({ bobJoins: false });
  const c = as('carol');
  await assertFails(getDoc(doc(c, 'families/F1')));
  await assertFails(getDocs(collection(c, 'families/F1/items')));
  await assertFails(setDoc(doc(c, 'families/F1/members/carol'), { name: 'C', role: 'member', code: 'mauvais-code-000' }));
  await assertFails(setDoc(doc(c, 'families/F1/members/carol'), { name: 'C', role: 'admin' }));
  await assertFails(getDocs(collection(c, 'codes')));
  await assertFails(setDoc(doc(c, 'users/carol'), { name: 'C', familyId: 'F1' }));
});

test('on ne peut pas inscrire quelqu’un d’autre ni se nommer administrateur', async () => {
  await setupFamily();
  const b = as('bob');
  await assertFails(setDoc(doc(b, 'families/F1/members/dave'), { name: 'D', role: 'member', code: 'soleil-tulipe-123' }));
  await assertFails(updateDoc(doc(b, 'families/F1/members/bob'), { role: 'admin' }));
  await assertFails(updateDoc(doc(b, 'families/F1'), { admin: 'bob' }));
  await assertFails(updateDoc(doc(b, 'families/F1'), { code: 'autre-code-999' }));
  await assertSucceeds(updateDoc(doc(b, 'families/F1'), { lists: [{ id: 'fam', name: 'Maison' }] }));
  await assertSucceeds(updateDoc(doc(b, 'families/F1/members/bob'), { color: '#222', name: 'Bobby' }));
  await assertFails(setDoc(doc(b, 'codes/code-de-bob-1'), { familyId: 'F1' }));
});

test('l’administrateur retire un membre, qui perd l’accès', async () => {
  await setupFamily();
  await assertFails(deleteDoc(doc(as('bob'), 'families/F1/members/alice')));
  await assertSucceeds(deleteDoc(doc(as('alice'), 'families/F1/members/bob')));
  await assertFails(getDoc(doc(as('bob'), 'families/F1/items/p0')));
  // Bob peut encore modifier son profil et oublier la famille.
  await assertSucceeds(updateDoc(doc(as('bob'), 'users/bob'), { theme: 'dark' }));
  await assertSucceeds(updateDoc(doc(as('bob'), 'users/bob'), { familyId: null }));
});

test('l’administrateur passe la main puis quitte la famille', async () => {
  await setupFamily();
  const a = as('alice');
  await assertSucceeds(updateDoc(doc(a, 'families/F1/members/bob'), { role: 'admin' }));
  await assertSucceeds(updateDoc(doc(a, 'families/F1'), { admin: 'bob' }));
  await assertSucceeds(deleteDoc(doc(a, 'families/F1/members/alice')));
  await assertSucceeds(updateDoc(doc(a, 'users/alice'), { familyId: null }));
});

test('changer le code : l’ancien ne marche plus', async () => {
  await setupFamily({ bobJoins: false });
  const a = as('alice');
  await assertSucceeds(setDoc(doc(a, 'codes/nouveau-code-456'), { familyId: 'F1' }));
  await assertSucceeds(updateDoc(doc(a, 'families/F1'), { code: 'nouveau-code-456' }));
  await assertSucceeds(deleteDoc(doc(a, 'codes/soleil-tulipe-123')));
  const b = as('bob');
  await assertFails(setDoc(doc(b, 'families/F1/members/bob'), { name: 'Bob', role: 'member', code: 'soleil-tulipe-123' }));
  await assertSucceeds(setDoc(doc(b, 'families/F1/members/bob'), { name: 'Bob', role: 'member', code: 'nouveau-code-456' }));
});

test('tâches perso et pro : privées', async () => {
  await setupFamily();
  const a = as('alice');
  await assertSucceeds(setDoc(doc(a, 'tasks/t1'), task()));
  await assertFails(getDoc(doc(as('bob'), 'tasks/t1')));
  await assertFails(setDoc(doc(as('bob'), 'tasks/t2'), task()));
  await assertSucceeds(getDocs(query(collection(a, 'tasks'), where('owner', '==', 'alice'))));
  await assertFails(getDocs(query(collection(as('bob'), 'tasks'), where('owner', '==', 'alice'))));
});

test('tâche perso partagée : visible par la famille, commentaires seulement', async () => {
  await setupFamily();
  const a = as('alice');
  const b = as('bob');
  await assertSucceeds(setDoc(doc(a, 'tasks/t1'), task({ shared: true, vis: 'family', familyId: 'F1' })));
  await assertSucceeds(getDocs(query(collection(b, 'tasks'), where('familyId', '==', 'F1'), where('vis', '==', 'family'))));
  await assertSucceeds(updateDoc(doc(b, 'tasks/t1'), { comments: arrayUnion({ by: 'bob', text: 'ok' }) }));
  await assertFails(updateDoc(doc(b, 'tasks/t1'), { done: true }));
  await assertFails(deleteDoc(doc(b, 'tasks/t1')));
  // Une tâche « partagée » doit être marquée comme telle.
  await assertFails(setDoc(doc(a, 'tasks/t3'), task({ shared: false, vis: 'family', familyId: 'F1' })));
  // Un étranger ne la voit pas.
  await assertFails(getDoc(doc(as('carol'), 'tasks/t1')));
  await assertFails(getDocs(query(collection(as('carol'), 'tasks'), where('familyId', '==', 'F1'), where('vis', '==', 'family'))));
});

test('tâche de la famille : chaque membre la modifie, sans la déplacer', async () => {
  await setupFamily();
  const a = as('alice');
  const b = as('bob');
  await assertSucceeds(setDoc(doc(a, 'tasks/t1'), task({ list: 'fam', fam: true, vis: 'family', familyId: 'F1' })));
  await assertSucceeds(updateDoc(doc(b, 'tasks/t1'), { done: true, who: 'bob', t: 'Nouveau titre' }));
  await assertFails(updateDoc(doc(b, 'tasks/t1'), { list: 'perso', fam: false, vis: 'private', familyId: null }));
  await assertFails(updateDoc(doc(b, 'tasks/t1'), { owner: 'bob' }));
  await assertSucceeds(deleteDoc(doc(b, 'tasks/t1')));
  // Pas de tâche famille dans une famille dont on n'est pas membre.
  await assertFails(setDoc(doc(as('carol'), 'tasks/t9'), task({ owner: 'carol', list: 'fam', fam: true, vis: 'family', familyId: 'F1' })));
});

test('plats : partagés entre les membres, invisibles pour les autres', async () => {
  await setupFamily();
  const dish = { n: 'Lasagnes', ing: ['500 g de bœuf'], r: 'Au four.', p: 6, by: 'alice', at: 1, up: 1 };
  await assertSucceeds(setDoc(doc(as('alice'), 'families/F1/dishes/d1'), dish));
  // Bob la lit et la complète, sans changer l'auteur.
  await assertSucceeds(getDoc(doc(as('bob'), 'families/F1/dishes/d1')));
  await assertSucceeds(updateDoc(doc(as('bob'), 'families/F1/dishes/d1'), { ing: ['500 g de bœuf', '1 oignon'], up: 2 }));
  await assertFails(updateDoc(doc(as('bob'), 'families/F1/dishes/d1'), { by: 'bob' }));
  // Pas de plat au nom de quelqu'un d'autre, ni sans nom.
  await assertFails(setDoc(doc(as('bob'), 'families/F1/dishes/d2'), { ...dish, by: 'alice' }));
  await assertFails(setDoc(doc(as('bob'), 'families/F1/dishes/d3'), { ...dish, n: '', by: 'bob' }));
  await assertFails(setDoc(doc(as('bob'), 'families/F1/dishes/d4'), { ...dish, n: 'x'.repeat(121), by: 'bob' }));
  // Quelqu'un hors de la famille ne voit rien.
  await assertFails(getDoc(doc(as('carol'), 'families/F1/dishes/d1')));
  await assertFails(setDoc(doc(as('carol'), 'families/F1/dishes/d5'), { ...dish, by: 'carol' }));
  await assertSucceeds(deleteDoc(doc(as('bob'), 'families/F1/dishes/d1')));
});

test('import des anciennes données : partagé pour la famille, tâches pro privées', async () => {
  await setupFamily();
  const a = as('alice');
  const b = as('bob');
  // Bob importe la partie partagée : produits, magasin, menus, tâches de la famille.
  await assertSucceeds(setDoc(doc(b, 'families/F1/shops/old_x'), { name: 'Autres', ord: 7000, rays: [] }));
  await assertSucceeds(setDoc(doc(b, 'families/F1/items/old_y'), { n: 'Brie', s: 'old_x', r: '', q: 0, by: 'Ancienne app' }));
  await assertSucceeds(setDoc(doc(b, 'families/F1/menus/2026-10-24'), { m: 'Soupe' }, { merge: true }));
  await assertSucceeds(setDoc(doc(b, 'tasks/old_t1'), task({ owner: 'bob', ownerName: 'Alice', list: 'fam', fam: true, vis: 'family', familyId: 'F1', who: 'alice', done: true, archived: true })));
  await assertSucceeds(getDoc(doc(a, 'tasks/old_t1')));
  // Alice importe ses tâches pro : privées, invisibles pour Bob.
  await assertSucceeds(setDoc(doc(a, 'tasks/old_t2'), task({ list: 'pro', cat: 'Technique' })));
  await assertFails(getDoc(doc(b, 'tasks/old_t2')));
  // Personne ne peut importer les tâches pro de quelqu'un d'autre à son nom.
  await assertFails(setDoc(doc(b, 'tasks/old_t3'), task({ list: 'pro' })));
});
