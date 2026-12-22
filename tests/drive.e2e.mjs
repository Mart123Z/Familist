// Google Drive de bout en bout, avec un faux Google : npm run test:drive
// Le faux Drive applique la règle de « drive.file » : une application ne voit, pour chaque personne,
// que les fichiers que cette personne a créés avec elle ou choisis dans le sélecteur.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PORT = 5198;
const HOME = `http://localhost:${PORT}/`;
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { env: { ...process.env, VITE_EMULATORS: '1' }, stdio: 'pipe', detached: true });
await new Promise((ok, ko) => {
  server.stdout.on('data', (d) => String(d).includes('Local') && ok());
  server.on('exit', () => ko(new Error('Vite ne démarre pas')));
});

/* ---------- Faux Google ---------- */
const files = new Map(); // id → { id, name, parents, owner, appProperties, createdTime, body, type, perms }
const opened = new Set(); // « compte fichier » : accès donné dans le sélecteur
const tokens = new Map();
const picks = [];
let n = 0;
const up = (f) => (f.parents || []).map((p) => files.get(p)).filter(Boolean);
const readers = (f) => [f.owner, ...(f.perms || []).map((p) => p.emailAddress), ...up(f).flatMap(readers)];
const path = (f) => [...up(f).map(path), f.name].join('/');
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'Location' };

async function fakeGoogle(ctx, email) {
  await ctx.route('https://accounts.google.com/**', (route) => {
    const q = new URL(route.request().url()).searchParams;
    assert.equal(q.get('scope'), 'https://www.googleapis.com/auth/drive.file', 'aucun autre accès n’est demandé');
    const token = 't' + (++n);
    tokens.set(token, email);
    const back = new URLSearchParams({ state: q.get('state'), access_token: token, expires_in: '3600', scope: q.get('scope') });
    if (q.get('trigger_onepick')) {
      const ids = q.get('file_ids').split(',').filter((id) => readers(files.get(id)).includes(email));
      picks.push(q.get('file_ids').split(',').length);
      ids.forEach((id) => opened.add(email + ' ' + id));
      back.set('picked_file_ids', ids.join(','));
    }
    route.fulfill({ status: 302, headers: { location: q.get('redirect_uri') + '#' + back } });
  });
  await ctx.route('https://www.googleapis.com/**', (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const u = new URL(r.url());
    const send = (body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json', ...h }, body: JSON.stringify(body) });
    const me = tokens.get((r.headers().authorization || '').slice(7));
    if (!me) return send({}, 401);
    const sees = (f) => f && (f.owner === me || (opened.has(me + ' ' + f.id) && readers(f).includes(me)));
    if (u.pathname.startsWith('/upload/')) {
      if (r.method() === 'POST') {
        const b = r.postDataJSON();
        if (files.has(b.id)) return send({}, 409);
        files.set(b.id, { ...b, owner: me, createdTime: new Date().toISOString(), draft: true });
        return send({}, 200, { location: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=' + b.id });
      }
      const f = files.get(u.searchParams.get('upload_id'));
      Object.assign(f, { body: r.postDataBuffer(), type: r.headers()['content-type'] || '', draft: false });
      return send({ id: f.id });
    }
    const [, id, sub, pid] = u.pathname.replace('/drive/v3', '').split('/').slice(1);
    if (u.pathname.endsWith('/about')) return send({ user: { emailAddress: me } });
    if (id === 'generateIds') return send({ ids: ['file_' + (++n)] });
    if (!id && r.method() === 'GET') return send({ files: [...files.values()].filter((f) => f.owner === me && !f.draft).map(({ body, ...f }) => f) });
    if (!id) {
      const f = { ...r.postDataJSON(), id: 'dir_' + (++n), owner: me, createdTime: new Date().toISOString() };
      files.set(f.id, f);
      return send(f);
    }
    const f = files.get(id);
    if (!sees(f)) return send({ error: { errors: [{ reason: 'notFound' }] } }, 404);
    if (sub === 'permissions') {
      f.perms = f.perms || [];
      if (r.method() === 'GET') return send({ permissions: [{ id: 'o', type: 'user', role: 'owner', emailAddress: f.owner }, ...f.perms] });
      if (r.method() === 'DELETE') { f.perms = f.perms.filter((p) => p.id !== pid); return route.fulfill({ status: 204, headers: cors }); }
      assert.equal(r.postDataJSON().type, 'user', 'jamais de lien public');
      f.perms.push({ id: 'p' + (++n), ...r.postDataJSON() });
      return send({});
    }
    if (r.method() === 'PATCH') {
      if (u.searchParams.get('addParents')) f.parents = [u.searchParams.get('addParents')];
      const b = r.postDataJSON() || {};
      Object.assign(f, b, { appProperties: { ...f.appProperties, ...b.appProperties } });
      return send({});
    }
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': f.type || 'image/png' }, body: f.body });
  });
}

/* ---------- Deux personnes ---------- */
const browser = await chromium.launch();
const errors = [];
async function person(email, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', hasTouch: true, ...opt });
  await fakeGoogle(ctx, email);
  if (opt.iphone) await ctx.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HOME);
  return page;
}
const step = (t) => console.log('•', t);
const shot = async (p, name) => SHOTS && (await p.waitForTimeout(500), 1) && p.screenshot({ path: `${SHOTS}/${name}.png` });
const until = async (f, what) => {
  for (let k = 0; k < 150; k++) { if (await f()) return; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error('Jamais arrivé : ' + what + '\n' + [...files.values()].map((f) => path(f) + ' ' + JSON.stringify(f.perms || '')).join('\n'));
};
const find = (re) => [...files.values()].find((f) => re.test(path(f)));
const stamp = Date.now();
const code = `test-drive-${stamp}`;

async function signUp(p, name) {
  await p.getByRole('button', { name: 'Créer un compte' }).click();
  await p.getByLabel('Prénom').fill(name);
  await p.getByLabel('E-mail').fill(`${name}${stamp}@exemple.fr`);
  await p.getByLabel('Mot de passe').fill('motdepasse');
  await p.getByRole('button', { name: 'Créer mon compte' }).click();
  await p.getByText('Bienvenue, ' + name).waitFor();
}
const tab = (p, name) => p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name }).click();
// Une vraie grande image (2400 px) : l'aperçu fait 1024 px, l'original doit revenir entier.
const bigPng = async (p, color) => Buffer.from(await p.evaluate((c) => {
  const x = document.createElement('canvas');
  x.width = 2400; x.height = 1800;
  const g = x.getContext('2d');
  g.fillStyle = c; g.fillRect(0, 0, 2400, 1800);
  g.fillStyle = '#fff'; g.font = '160px sans-serif'; g.fillText('Facture 2026', 300, 900);
  return x.toDataURL('image/png').split(',')[1];
}, color), 'base64');
async function newTask(p, list, title, png) {
  await tab(p, 'Tâches');
  await p.getByRole('group', { name: 'Listes' }).getByRole('button', { name: new RegExp('^' + list) }).click();
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.getByRole('button', { name: 'Ajouter : Tâche' }).click();
  await p.keyboard.type(title);
  await p.keyboard.press('Enter');
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.getByText(title).first().click();
  await addPhoto(p, png);
  await p.getByRole('button', { name: 'Enregistrer', exact: true }).click();
}
async function addPhoto(p, png) {
  const before = await p.locator('.photos .photo').count();
  await p.getByRole('button', { name: 'Ajouter une photo' }).click();
  await p.locator('label', { hasText: 'Choisir dans la galerie' }).locator('input').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png });
  await until(async () => (await p.locator('.photos .photo').count()) === before + 1, 'aperçu');
}
const viewed = (p) => p.locator('.viewer > img').evaluate((i) => (i.complete ? i.naturalWidth : 0)).catch(() => 0);

let failed = false;
try {
  const a = await person('alice@gmail.com');
  await signUp(a, 'Alice');
  await a.getByRole('button', { name: 'Créer un espace famille' }).click();
  await a.getByLabel('Code de votre nouvelle famille').fill(code);
  await a.getByRole('button', { name: 'Créer l’espace famille' }).click();
  await a.getByText('La liste est vide.').waitFor({ timeout: 30000 });
  const png = await bigPng(a, '#2457FF');

  step('Alice ajoute une photo : rien ne part sans son accord');
  await newTask(a, 'Famille', 'Plombier', png);
  await a.getByText('Garder votre photo en pleine qualité dans Google Drive ?').waitFor();
  await shot(a, 'drive-1-bandeau');
  assert.equal(files.size, 0);
  await a.getByRole('button', { name: 'Voir comment' }).click();
  await a.getByText('Aucun lien public').waitFor();
  await shot(a, 'drive-2-explication');
  await a.getByRole('button', { name: 'Relier mon Google Drive' }).click();
  await until(() => find(/^Familist\/Partagé avec la famille\/.+\/Plombier - .+\.png$/), 'photo dans le dossier partagé');
  const photo = find(/Plombier/);
  await until(() => photo.body && photo.body.length === png.length, 'original intact');
  assert.ok(photo.body.equals(png), 'l’original est envoyé sans perte');
  await until(async () => !(await a.locator('.drivebar').count()), 'bandeau parti');

  step('Tâche pro : dossier privé');
  await newTask(a, 'Pro', 'Devis client', await bigPng(a, '#c2410c'));
  await until(() => find(/^Familist\/Privé\/Pro\/Devis client/), 'photo pro');

  step('Sauvegarde de la semaine : par personne et par catégorie, sans partage');
  await until(() => find(/^Familist\/Sauvegardes\/\d{4}-\d\d-\d\d\/Repas et courses\.json$/), 'repas et courses');
  await until(() => find(/Sauvegardes\/.+\/Tâches par personne\/Alice\/Sans catégorie\.json$/), 'tâches par personne');
  const full = find(/Export complet des tâches\.json$/);
  assert.equal(JSON.parse(full.body).application, 'Familist');
  assert.deepEqual(readers(full), ['alice@gmail.com', 'alice@gmail.com', 'alice@gmail.com', 'alice@gmail.com']);

  step('Bob rejoint la famille : aperçu d’abord, puis pleine qualité après son accord');
  const b = await person('bob@gmail.com', { iphone: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' });
  await signUp(b, 'Bob');
  await b.getByLabel('Code de la famille').fill(code);
  await b.getByRole('button', { name: 'Rejoindre ma famille' }).click();
  await tab(b, 'Tâches');
  await b.getByText('Plombier').first().click();
  await b.getByRole('button', { name: 'Voir la photo 1' }).click();
  await until(async () => (await viewed(b)) === 1024, 'aperçu de Bob');
  await b.getByRole('button', { name: 'Voir en pleine qualité' }).click();
  await shot(b, 'drive-3-bob-explication');
  // Bob est dans l'app installée sur iPhone : la page part chez Google puis revient sur la photo.
  await b.getByRole('button', { name: 'Relier mon Google Drive' }).click();
  await until(() => readers(photo).includes('bob@gmail.com'), 'dossier partagé avec Bob');
  const allow = b.getByRole('button', { name: 'Autoriser l’accès' });
  await allow.waitFor();
  await shot(b, 'drive-4-bob-accord');
  await allow.click();
  await until(async () => (await viewed(b)) === 2400, 'pleine qualité chez Bob');
  await shot(b, 'drive-5-bob-pleine-qualite');
  assert.ok(!readers(find(/Devis client/)).includes('bob@gmail.com'), 'la photo pro reste privée');
  await b.locator('.viewer > img').click();
  await b.locator('.viewer.zoomed').waitFor();
  await b.getByRole('button', { name: 'Fermer' }).click();

  step('Une tâche pro partagée puis rendue privée : la photo suit');
  const share = async () => {
    await tab(a, 'Tâches');
    await a.getByRole('group', { name: 'Listes' }).getByRole('button', { name: /^Pro/ }).click();
    await a.getByText('Devis client').first().click();
    await a.getByRole('switch', { name: 'Partager avec la famille' }).click();
    await a.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  };
  await share();
  await until(() => find(/Partagé avec la famille\/Tâches partagées\/Devis client/), 'photo partagée');
  await share();
  await until(() => find(/Privé\/Pro\/Devis client/), 'photo redevenue privée');

  step('Bob quitte la famille : Alice lui retire l’accès');
  await tab(b, 'Famille');
  await b.getByRole('button', { name: 'Quitter la famille' }).click();
  await b.getByRole('dialog').getByRole('button', { name: 'Quitter la famille' }).click();
  await until(() => !readers(photo).includes('bob@gmail.com'), 'accès retiré');

  step('Accès expiré : un appui suffit, sans doublon');
  await a.evaluate(() => localStorage.removeItem('familist:drive-token'));
  await a.reload();
  await newTask(a, 'Famille', 'Jardin', png);
  await a.getByText('À enregistrer dans votre Google Drive : 1 photo.').waitFor();
  await shot(a, 'drive-6-renouveler');
  await a.locator('.drivebar').getByRole('button', { name: 'Enregistrer' }).click();
  await until(() => find(/Jardin/), 'photo envoyée');
  assert.equal([...files.values()].filter((f) => f.appProperties.k === 'photo').length, 3);

  step('Réglages, puis arrêt');
  await tab(a, 'Famille');
  await a.getByRole('button', { name: /Google Drive/ }).click();
  await a.getByText('Dernière sauvegarde').waitFor();
  await shot(a, 'drive-7-reglages');
  await a.getByRole('button', { name: 'Arrêter et retirer le partage' }).click();
  await a.getByText('Google Drive n’est plus relié.').waitFor();
  assert.ok(find(/Plombier/), 'les photos restent dans le Drive');
  assert.deepEqual(errors, []);
  console.log('✓ Google Drive : tout est bon');
} catch (e) {
  failed = true;
  console.error(e, errors);
  let k = 0;
  for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `/tmp/drive-echec-${k++}.png` }).catch(() => {});
}
await browser.close();
process.kill(-server.pid);
process.exit(failed ? 1 : 0);
