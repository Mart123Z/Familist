// Parcours complet dans un vrai navigateur, sur les émulateurs Firebase : npm run test:e2e
// Deux personnes (Alice et Bob) utilisent l'application en même temps.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import gifenc from 'gifenc';
import { GifReader } from 'omggif';

const { GIFEncoder } = gifenc;
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const PORT = 5199;
const URL = `http://localhost:${PORT}/`;
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { env: { ...process.env, VITE_EMULATORS: '1' }, stdio: 'pipe' });
await new Promise((ok, ko) => {
  server.stdout.on('data', (d) => String(d).includes('Local') && ok());
  server.on('exit', () => ko(new Error('Vite ne démarre pas')));
});

const browser = await chromium.launch();
const errors = [];
async function person() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_|net::/.test(m.text()) && errors.push(m.text()));
  await page.goto(URL);
  return page;
}
// Le bouton + est caché tant qu'un champ a le focus (clavier ouvert sur téléphone).
const fabShown = async (page) => {
  for (let k = 0; k < 20; k++) {
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.waitForTimeout(150);
    if (await page.getByRole('button', { name: 'Ajouter : Tâche' }).isVisible()) return;
  }
  throw new Error('le bouton « + » ne revient pas');
};
const fabTask = async (page) => {
  await fabShown(page);
  await page.getByRole('button', { name: 'Ajouter : Tâche' }).click();
};
const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
const step = (t) => console.log('•', t);
const stamp = Date.now();

try {
  // ---------- Alice crée son compte et la famille ----------
  const a = await person();
  step('Alice crée son compte');
  await a.getByRole('button', { name: 'Créer un compte' }).click();
  await shot(a, '01-compte');
  await a.getByLabel('Prénom').fill('Alice');
  await a.getByLabel('E-mail').fill(`alice${stamp}@exemple.fr`);
  await a.getByLabel('Mot de passe').fill('motdepasse');
  await a.getByRole('button', { name: 'Créer mon compte' }).click();
  await a.getByText('Bienvenue, Alice').waitFor();
  await shot(a, '02-rejoindre');

  step('Alice crée l’espace famille (catalogue de 232 produits)');
  await a.getByRole('button', { name: 'Créer un espace famille' }).click();
  const code = `test-famille-${stamp}`;
  await a.getByLabel('Code de votre nouvelle famille').fill(code);
  await a.getByRole('button', { name: 'Créer l’espace famille' }).click();
  await a.getByRole('heading', { name: 'Courses' }).waitFor({ timeout: 30000 });
  await a.getByText('La liste est vide.').waitFor();

  step('Catalogue : ajouter des produits');
  await a.getByRole('button', { name: 'Catalogue' }).click();
  await a.getByRole('heading', { name: 'Boucher' }).waitFor();
  const n = await a.locator('.catrow').count();
  assert.equal(n, 232, 'le catalogue contient 232 produits');
  await a.getByRole('button', { name: 'Ajouter Steak haché à la liste' }).click();
  await a.getByRole('button', { name: 'Plus de Steak haché' }).click();
  await a.getByRole('button', { name: 'Ajouter Bananes à la liste' }).click();
  await a.getByRole('button', { name: 'Ajouter Piles 9V à la liste' }).click();
  await a.getByRole('button', { name: 'Ajouter Beurre bio Super U à la liste' }).click();
  await a.getByLabel('Chercher ou ajouter un produit').fill('bana');
  assert.equal(await a.locator('.catrow').count(), 1, 'la recherche filtre');
  await a.getByLabel('Chercher ou ajouter un produit').fill('Galette des rois');
  await a.getByRole('button', { name: 'Ajouter « Galette des rois » au catalogue' }).click();
  await a.getByRole('dialog', { name: 'Produit' }).waitFor();
  await shot(a, '05-fiche-produit');
  await a.getByLabel('Note pour celui qui fait les courses').fill('Avec la fève');
  await a.getByRole('button', { name: 'Enregistrer' }).click();
  await a.getByLabel('Chercher ou ajouter un produit').fill('');
  step('Catalogue : replier un rayon');
  const before = 233; // 232 + la galette
  await a.waitForFunction((n) => document.querySelectorAll('.catrow').length === n, before);
  const ray = a.locator('.ray', { hasText: 'Produits frais' }).locator('button.raytog');
  await ray.click();
  assert.equal(await ray.getAttribute('aria-expanded'), 'false');
  assert.ok(await a.locator('.catrow').count() < before, 'le rayon replié cache ses produits');
  await ray.scrollIntoViewIfNeeded();
  await shot(a, '04b-rayon-replie');
  await ray.click();
  await a.waitForFunction((n) => document.querySelectorAll('.catrow').length === n, before);
  await shot(a, '04-catalogue');

  step('Catalogue : replier un magasin et tout réorganiser');
  const shopNames = async () => a.locator('.shopbtn h2').allTextContents();
  const shops0 = await shopNames();
  await a.locator('.shopbtn', { hasText: 'Super U' }).click();
  await a.waitForFunction((n) => document.querySelectorAll('.catrow').length < n, before);
  await a.locator('.shopbtn', { hasText: 'Super U' }).click();
  await a.waitForFunction((n) => document.querySelectorAll('.catrow').length === n, before);
  await a.getByRole('button', { name: 'Réorganiser' }).click();
  // Glisser une poignée jusque sous la ligne visée.
  const drag = async (grip, target, below = true) => {
    await grip.scrollIntoViewIfNeeded();
    const g = await grip.boundingBox();
    await a.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await a.mouse.down();
    await a.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + 5, { steps: 2 });
    const t = await target.boundingBox();
    const ty = below ? t.y + t.height * 0.75 : t.y + t.height * 0.25;
    await a.mouse.move(g.x + g.width / 2, ty, { steps: 12 });
    await shot(a, '04d-glisser');
    await a.mouse.up();
  };
  await drag(a.getByRole('button', { name: 'Déplacer le magasin ' + shops0[0] }), a.locator('.shophead', { hasText: shops0[1] }));
  await a.waitForFunction((n) => document.querySelector('.shopbtn h2').textContent === n, shops0[1]);
  const rayNames = async () => a.locator('.ray .rayn').allTextContents();
  const r0 = await rayNames();
  await drag(a.getByRole('button', { name: 'Déplacer le rayon ' + r0[0] }), a.locator('.ray', { hasText: r0[1] }));
  await a.waitForFunction((n) => document.querySelectorAll('.ray .rayn')[1].textContent === n, r0[0]);
  const p0 = await a.locator('.catrow .name').allTextContents();
  // Au doigt, comme sur un téléphone.
  {
    const grip = a.getByRole('button', { name: 'Déplacer ' + p0[0], exact: true });
    await grip.scrollIntoViewIfNeeded();
    const g = await grip.boundingBox();
    const t = await a.locator('.catrow', { hasText: p0[1] }).first().boundingBox();
    const cdp = await a.context().newCDPSession(a);
    const x = g.x + g.width / 2;
    const y0 = g.y + g.height / 2;
    const y1 = t.y + t.height * 0.75;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
    for (let k = 1; k <= 10; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + ((y1 - y0) * k) / 10 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await a.waitForFunction((n) => document.querySelectorAll('.catrow .name')[1].textContent === n, p0[0]);
  // Changer un produit de rayon : le dernier d'un rayon va dans le rayon suivant.
  const pair = await a.evaluate(() => {
    for (const g of document.querySelectorAll('.raygrp')) {
      const nx = g.nextElementSibling;
      if (!nx || !nx.classList.contains('raygrp') || !g.querySelector('.ray') || !nx.querySelector('.ray')) continue;
      const rows = g.querySelectorAll('.catrow');
      const first = nx.querySelector('.catrow');
      if (rows.length && first) return [rows[rows.length - 1].querySelector('.name').textContent, first.querySelector('.name').textContent, nx.querySelector('.rayn').textContent];
    }
    return null;
  });
  assert.ok(pair, 'deux rayons voisins');
  await drag(a.getByRole('button', { name: 'Déplacer ' + pair[0], exact: true }), a.locator('.catrow', { hasText: pair[1] }).first());
  await a.locator('.raygrp', { hasText: pair[2] }).locator('.catrow', { hasText: pair[0] }).waitFor();
  await shot(a, '04c-reorganiser');
  await a.getByRole('button', { name: 'Terminé' }).click();

  step('À acheter : panier, Pas trouvé, Terminer les courses');
  await a.getByRole('button', { name: /À acheter/ }).click();
  await a.getByText('5 produits à prendre').waitFor();
  await a.getByRole('button', { name: 'Mettre Steak haché dans le panier' }).click();
  await a.locator('.row', { hasText: 'Piles 9V' }).getByRole('button', { name: 'Pas trouvé' }).click();
  await a.getByText('Pas trouvés · 1').waitFor();
  await a.getByRole('button', { name: /Dans le panier/ }).click();
  await shot(a, '03-courses');
  await a.getByRole('button', { name: 'Terminer les courses' }).click();
  await a.getByRole('dialog').getByRole('button', { name: 'Terminer les courses' }).click();
  await a.getByText('1 produit à prendre').waitFor();
  await a.getByText('Reporté').waitFor();

  step('Menus');
  await a.getByRole('navigation').getByRole('button', { name: 'Repas' }).click();
  await a.locator('.wkr.today .wkc').first().click();
  await a.getByLabel('Au menu').fill('Poulet rôti');
  await a.getByRole('button', { name: 'Enregistrer' }).click();
  await a.locator('.wkr.today', { hasText: 'Poulet rôti' }).waitFor();
  await a.locator('.wkr.today .wkc').nth(1).click();
  await a.getByLabel('Au menu').fill('Soupe de potiron, tartines au fromage et salade verte');
  await a.getByRole('button', { name: 'Enregistrer' }).click();
  await a.locator('.wkr.today', { hasText: 'Soupe de potiron' }).waitFor();
  // Toute la semaine tient sur l'écran du téléphone.
  const box = await a.locator('.wkpage.cur .wkr').last().boundingBox();
  assert.ok(box.y + box.height <= 844 - 70, 'dimanche visible sans défiler : ' + (box.y + box.height));
  await shot(a, '06-menus');
  {
    // Revenir aux semaines passées, plusieurs fois de suite.
    const label = () => a.getByRole('button', { name: 'Revenir à cette semaine' }).textContent();
    const now = await label();
    await a.getByRole('button', { name: 'Semaine précédente' }).click();
    const prev1 = await label();
    await a.getByRole('button', { name: 'Semaine précédente' }).click();
    const prev2 = await label();
    await a.getByRole('button', { name: 'Semaine précédente' }).click();
    const prev3 = await label();
    console.log('   semaines :', now, '|', prev1, '|', prev2, '|', prev3);
    assert.ok(new Set([now, prev1, prev2, prev3]).size === 4, 'chaque appui recule d’une semaine');
    await a.getByRole('button', { name: 'Revenir à cette semaine' }).click();
    assert.equal(await label(), now);
    // Faire défiler le tableau vers le bas : semaine suivante ; vers le haut : semaine d'avant.
    await a.waitForTimeout(1000);
    const pager = a.locator('.wkpager');
    const next = await (async () => { await pager.evaluate((el) => el.scrollBy(0, el.clientHeight)); await a.waitForFunction((n) => document.querySelector('[aria-label="Revenir à cette semaine"]').textContent !== n, now); return label(); })();
    assert.notEqual(next, now);
    // Une semaine à la fois : chaque geste s'arrête sur la semaine voisine.
    await pager.evaluate((el) => el.scrollBy(0, -el.clientHeight));
    await a.waitForFunction((n) => document.querySelector('[aria-label="Revenir à cette semaine"]').textContent === n, now);
    await pager.evaluate((el) => el.scrollBy(0, -el.clientHeight));
    await a.waitForFunction((n) => document.querySelector('[aria-label="Revenir à cette semaine"]').textContent === n, prev1);
    // Le tableau prend toute la hauteur jusqu'aux onglets, sans faire défiler la page.
    const pb = await pager.boundingBox(), nb = await a.locator('nav.tabs').boundingBox();
    assert.ok(pb.y + pb.height <= nb.y && nb.y - (pb.y + pb.height) < 30, `tableau jusqu'aux onglets : ${pb.y + pb.height} / ${nb.y}`);
    await a.getByRole('button', { name: 'Revenir à cette semaine' }).click();
    await a.waitForTimeout(1000);
  }

  step('Repas : un plat avec ses ingrédients, proposé en écrivant le menu');
  await a.getByRole('button', { name: /^Plats · / }).click();
  await a.getByRole('button', { name: '+ Nouveau plat' }).click();
  await a.getByLabel('Nom du plat').fill('Lasagnes de Mamie');
  await a.getByLabel('Ingrédients, un par ligne').fill('500 g de bœuf haché\n12 feuilles de lasagne');
  await a.getByLabel('Recette (facultatif)').fill('Monter les couches puis 40 min au four.');
  await a.getByRole('button', { name: 'Ajouter une photo du plat' }).click();
  await a.locator('label', { hasText: 'Choisir dans la galerie' }).locator('input').setInputFiles({
    name: 'plat.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64')
  });
  await a.locator('.sheet .photos .photo img').waitFor();
  await a.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  await a.getByRole('dialog').getByText('12 feuilles de lasagne').waitFor();
  await a.locator('.sheet .dishphoto img').waitFor();
  await a.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click();
  await a.locator('.dishrow', { hasText: 'Lasagnes de Mamie' }).locator('.dishthumb').waitFor();
  await shot(a, '06b-plats');
  await a.getByRole('button', { name: 'Semaine', exact: true }).click();
  await a.locator('.wkpage.cur .wkr').first().locator('.wkc').first().click();
  await a.getByLabel('Au menu').fill('lasa');
  await a.locator('.sugg', { hasText: 'Lasagnes de Mamie' }).waitFor();
  await shot(a, '06c-recherche');
  await a.getByRole('button', { name: 'Ingrédients et recette : Lasagnes de Mamie' }).click();
  await a.getByRole('dialog').getByText('500 g de bœuf haché').waitFor();
  await a.getByRole('button', { name: '‹ Retour au repas' }).click();
  await a.locator('.suggname', { hasText: 'Lasagnes de Mamie' }).click();
  await a.locator('.mlrow', { hasText: 'Lasagnes de Mamie' }).waitFor();
  assert.equal(await a.getByLabel('Au menu').inputValue(), '');
  await a.getByRole('button', { name: 'Ingrédients et recette : Lasagnes de Mamie' }).waitFor();
  await a.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  await a.locator('.wkr', { hasText: 'Lasagnes de Mamie' }).locator('.wkphoto').waitFor();
  step('Repas : qui cuisine, qui mange, invités');
  await a.locator('.wkr', { hasText: 'Lasagnes de Mamie' }).locator('.wkc', { hasText: 'Lasagnes de Mamie' }).click();
  await a.getByRole('group', { name: 'Qui cuisine ?' }).getByRole('button', { name: 'Alice' }).click();
  await a.getByRole('button', { name: 'Tout le monde' }).click();
  await a.getByRole('button', { name: 'Un invité de plus' }).click();
  await a.getByText('Qui mange ? · 2 personnes').waitFor();
  await shot(a, '06d-qui-mange');
  await a.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  await a.locator('.wkr', { hasText: 'Lasagnes de Mamie' }).locator('.pplone.cook').waitFor();
  assert.equal(await a.locator('.wkr', { hasText: 'Lasagnes de Mamie' }).locator('.ppln').textContent(), '2');
  await a.getByRole('button', { name: /Lasagnes de Mamie, cuisine : Alice, 2 personnes/ }).waitFor();
  {
    const box = await a.locator('.wkpage.cur .wkr').last().boundingBox();
    assert.ok(box.y + box.height <= 844 - 70, 'dimanche toujours visible sans défiler : ' + (box.y + box.height));
  }
  await shot(a, '06e-semaine');
  step('Repas : plusieurs plats dans un repas, et les réordonner');
  await a.locator('.wkc', { hasText: 'Lasagnes de Mamie' }).click();
  await a.getByLabel(/^Au menu/).fill('Taboulé');
  await a.getByLabel(/^Au menu/).press('Enter');
  await a.getByLabel(/^Au menu/).fill('Tarte aux pommes');
  await a.getByRole('dialog').getByRole('button', { name: 'Ajouter', exact: true }).click();
  await a.getByText('Au menu · 3 plats').waitFor();
  await a.getByRole('button', { name: 'Monter Tarte aux pommes' }).click();
  await a.getByRole('button', { name: 'Monter Lasagnes de Mamie' }).waitFor();
  assert.deepEqual(await a.locator('.mlname').allTextContents(), ['Lasagnes de Mamie', 'Tarte aux pommes', 'Taboulé']);
  await a.getByRole('button', { name: 'Descendre Lasagnes de Mamie' }).click();
  assert.deepEqual(await a.locator('.mlname').allTextContents(), ['Tarte aux pommes', 'Lasagnes de Mamie', 'Taboulé']);
  await a.getByRole('button', { name: 'Monter Taboulé' }).click();
  await a.getByRole('button', { name: 'Monter Taboulé' }).click();
  assert.deepEqual(await a.locator('.mlname').allTextContents(), ['Taboulé', 'Tarte aux pommes', 'Lasagnes de Mamie']);
  await shot(a, '06e2-plusieurs-plats');
  await a.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  {
    const cell = a.locator('.wkc', { hasText: 'Taboulé' });
    await cell.locator('.wki.more').waitFor();
    // Avec les photos de profil, la case montre 2 lignes : le premier plat et « +2 autres ».
    assert.deepEqual(await cell.locator('.wki').allTextContents(), ['Taboulé', '+2 autres']);
    await a.getByRole('button', { name: /Taboulé · Tarte aux pommes · Lasagnes de Mamie/ }).waitFor();
    await cell.locator('.wkphoto').waitFor(); // la photo des lasagnes, même en 3e position
    await shot(a, '06e2b-semaine');
    const box = await a.locator('.wkpage.cur .wkr').last().boundingBox();
    assert.ok(box.y + box.height <= 844 - 70, 'dimanche toujours visible : ' + (box.y + box.height));
  }
  await a.locator('.wkc', { hasText: 'Taboulé' }).click();
  await a.getByRole('button', { name: 'Retirer Tarte aux pommes' }).click();
  await a.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  await a.getByRole('button', { name: /Taboulé · Lasagnes de Mamie, cuisine/ }).waitFor();
  await shot(a, '06e3-semaine-plats');
  // La liste des plats reste lisible sur iPad (portrait, paysage) et sur ordinateur.
  for (const [w, h, name] of [[820, 1180, 'ipad'], [1180, 820, 'ipad-paysage'], [1440, 900, 'pc']]) {
    await a.setViewportSize({ width: w, height: h });
    await a.getByRole('button', { name: /Taboulé · Lasagnes de Mamie, cuisine/ }).waitFor();
    await shot(a, '06e4-' + name);
  }
  await a.setViewportSize({ width: 390, height: 844 });
  step('Repas : étiquettes, temps et bandeau de catégories');
  await a.getByRole('button', { name: /^Plats · / }).click();
  await a.getByRole('button', { name: '+ Nouveau plat' }).click();
  await a.getByLabel('Nom du plat').fill('Gratin dauphinois');
  await a.getByRole('group', { name: 'Moment' }).getByRole('button', { name: 'Soir' }).click();
  await a.getByRole('group', { name: 'Température' }).getByRole('button', { name: 'Chaud' }).click();
  {
    // Rester appuyé au bout droit du curseur : le temps dépasse 2 h.
    const range = a.getByLabel('Temps de préparation');
    await range.fill('120');
    await a.locator('.timeval', { hasText: '2 h' }).waitFor();
    const box = await range.boundingBox();
    await a.mouse.move(box.x + box.width - 2, box.y + box.height / 2);
    await a.mouse.down();
    await a.waitForTimeout(1300);
    await a.mouse.up();
    const t = await a.locator('.timeval').textContent();
    assert.ok(/^[2-9] h/.test(t) && t !== '2 h', 'le temps doit dépasser 2 h : ' + t);
    await a.getByRole('button', { name: 'Retirer le temps' }).click();
    await a.getByRole('button', { name: 'Plus de temps' }).click();
    await a.locator('.timeval', { hasText: '35 min' }).waitFor();
  }
  await shot(a, '06f-etiquettes');
  await a.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  await a.getByRole('dialog').locator('.dtag', { hasText: 'Soir' }).waitFor();
  await a.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click();
  const bar = a.getByRole('group', { name: 'Trier par catégorie' });
  await bar.getByRole('button', { name: 'Soir', exact: true }).click();
  await a.locator('.dishrow', { hasText: 'Gratin dauphinois' }).waitFor();
  assert.equal(await a.locator('.dishrow', { hasText: 'Lasagnes de Mamie' }).count(), 0);
  await shot(a, '06g-bandeau');
  await bar.getByRole('button', { name: '✕ Tout' }).click();
  await bar.getByRole('button', { name: /^À ranger/ }).click();
  await a.locator('.dishrow', { hasText: 'Lasagnes de Mamie' }).waitFor();
  assert.equal(await a.locator('.dishrow', { hasText: 'Gratin dauphinois' }).count(), 0);
  await bar.getByRole('button', { name: /^À ranger/ }).click();
  step('Repas : créer, renommer et supprimer ses propres catégories');
  await bar.getByRole('button', { name: 'Créer ou modifier les catégories' }).click();
  await a.getByLabel('Nouvelle catégorie').fill('Apéro');
  await a.getByRole('dialog').getByRole('button', { name: 'Ajouter', exact: true }).click();
  await a.getByRole('button', { name: 'Renommer Apéro' }).click();
  await a.getByLabel('Nouveau nom pour Apéro').fill('Apéritif');
  await a.getByRole('dialog').getByRole('button', { name: 'OK' }).click();
  await a.locator('.tagname', { hasText: 'Apéritif' }).waitFor();
  await shot(a, '06i-categories');
  await a.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click();
  await bar.getByRole('button', { name: 'Apéritif' }).waitFor();
  await a.locator('.dishrow', { hasText: 'Gratin dauphinois' }).click();
  await a.getByRole('dialog').getByRole('button', { name: 'Modifier' }).click();
  await a.getByRole('group', { name: 'Nos catégories' }).getByRole('button', { name: 'Apéritif' }).click();
  await a.getByRole('button', { name: 'Ajouter une catégorie : Type' }).click();
  await a.getByLabel('Nouvelle catégorie : Type').fill('Gratin');
  await a.getByLabel('Nouvelle catégorie : Type').press('Enter');
  await a.getByRole('group', { name: 'Type' }).getByRole('button', { name: 'Gratin', pressed: true }).waitFor();
  await a.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  await a.getByRole('dialog').locator('.dtag', { hasText: 'Apéritif' }).waitFor();
  await a.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click();
  await bar.getByRole('button', { name: 'Gratin', exact: true }).click();
  await a.locator('.dishrow', { hasText: 'Gratin dauphinois' }).waitFor();
  assert.equal(await a.locator('.dishrow').count(), 1);
  await bar.getByRole('button', { name: '✕ Tout' }).click();
  await bar.getByRole('button', { name: 'Créer ou modifier les catégories' }).click();
  await a.getByRole('button', { name: 'Supprimer Apéritif' }).click();
  await a.getByText('Supprimer « Apéritif » ? Elle sera retirée de 1 plat.').waitFor();
  await a.getByRole('dialog').getByRole('button', { name: 'Supprimer', exact: true }).click();
  await a.locator('.tagname', { hasText: 'Apéritif' }).waitFor({ state: 'detached' });
  await a.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click();
  assert.equal(await bar.getByRole('button', { name: 'Apéritif' }).count(), 0);
  assert.equal(await a.locator('.dishrow', { hasText: 'Gratin dauphinois' }).locator('.dtag', { hasText: 'Apéritif' }).count(), 0);
  await a.getByRole('button', { name: 'Semaine', exact: true }).click();
  await a.locator('.wkpage.cur .wkr .wkc:nth-child(3).none').first().click();
  await a.getByText('Idées pour un soir').waitFor();
  await a.locator('.sugg', { hasText: 'Gratin dauphinois' }).waitFor();
  await shot(a, '06h-idees-soir');
  await a.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click();

  step('Tâches : famille, perso partagée');
  await a.getByRole('navigation').getByRole('button', { name: 'Tâches' }).click();
  await a.getByRole('heading', { name: 'Tâches de la famille' }).waitFor();
  step('Saisie rapide et catégories');
  await a.getByRole('button', { name: '+ Nouvelle catégorie' }).click();
  await a.getByLabel('Nom de la catégorie').fill('Maison');
  // La feuille passe par-dessus le bouton « + » et la barre d'onglets.
  const covered = await a.evaluate(() => {
    const hit = (sel) => { const el = document.querySelector(sel); if (!el) return true; const r = el.getBoundingClientRect(); return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.scrim'); };
    return hit('.fab') && hit('nav.tabs');
  });
  if (!covered) throw new Error('La feuille passe sous le bouton + ou la barre d’onglets');
  await a.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  await a.getByLabel('Ajouter à Maison').fill('Appeler le plombier');
  await a.getByLabel('Ajouter à Maison').press('Enter');
  await a.getByLabel('Ajouter à Maison').fill('Changer l’ampoule');
  await a.getByLabel('Ajouter à Maison').press('Enter');
  await a.locator('.section.rem', { hasText: 'Maison' }).getByText('Changer l’ampoule').waitFor();
  await fabTask(a);
  await a.keyboard.type('Sortir les poubelles');
  await a.keyboard.press('Enter');
  await a.getByText('Sortir les poubelles').waitFor();
  await a.getByRole('button', { name: 'Marquer « Changer l’ampoule » comme faite' }).click();
  // La tâche cochée reste visible dans sa catégorie.
  await a.locator('.section.rem', { hasText: 'Maison' }).getByRole('button', { name: 'Remettre « Changer l’ampoule » à faire' }).waitFor();
  await shot(a, '07b-rappels');
  step('Tâches : glisser une tâche dans une autre catégorie');
  await a.getByRole('button', { name: 'Réorganiser' }).click();
  {
    const g = await a.getByRole('button', { name: 'Déplacer « Sortir les poubelles »' }).boundingBox();
    const t = await a.locator('.task', { hasText: 'Appeler le plombier' }).boundingBox();
    await a.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await a.mouse.down();
    await a.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + 5, { steps: 2 });
    await a.mouse.move(g.x + g.width / 2, t.y + t.height * 0.75, { steps: 12 });
    await shot(a, '07d-glisser-tache');
    await a.mouse.up();
  }
  await a.locator('.section.rem', { hasText: 'Maison' }).locator('.task', { hasText: 'Sortir les poubelles' }).waitFor();
  await a.getByRole('button', { name: 'Terminé' }).click();

  step('Tâches : glisser vers la gauche pour supprimer');
  {
    const cdp = await a.context().newCDPSession(a);
    const swipe = async (name, frac) => {
      const r = await a.locator('.task', { hasText: name }).boundingBox();
      const y = r.y + r.height / 2, x0 = r.x + r.width - 30, x1 = x0 - r.width * frac;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
      for (let k = 1; k <= 12; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * k) / 12, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const add = async (name) => {
      await fabTask(a);
      await a.keyboard.type(name);
      await a.keyboard.press('Enter');
      await a.locator('.task', { hasText: name }).waitFor();
      await a.evaluate(() => document.activeElement && document.activeElement.blur());
    };
    // Petit glissement : le bouton Supprimer apparaît.
    await add('Tâche inutile');
    await swipe('Tâche inutile', 0.3);
    const del = a.getByRole('button', { name: 'Supprimer « Tâche inutile »' });
    await a.waitForFunction(() => { return [...document.querySelectorAll('.swipedel')].some((x) => x.offsetWidth > 60); });
    await shot(a, '07e-supprimer');
    await del.click();
    await a.locator('.task', { hasText: 'Tâche inutile' }).waitFor({ state: 'detached' });
    // Glissement jusqu'au bout : supprimée directement.
    await add('Tâche en trop');
    await swipe('Tâche en trop', 0.85);
    await a.locator('.task', { hasText: 'Tâche en trop' }).waitFor({ state: 'detached' });
    // Corbeille : restaurer, puis tout vider.
    await a.getByRole('button', { name: /^Corbeille/ }).click();
    await a.locator('.row', { hasText: 'Tâche inutile' }).getByRole('button', { name: 'Restaurer' }).click();
    await a.locator('.row', { hasText: 'Tâche en trop' }).waitFor();
    await shot(a, '07f-corbeille');
    await a.getByRole('button', { name: 'Fermer' }).click();
    await a.locator('.task', { hasText: 'Tâche inutile' }).waitFor();
    await swipe('Tâche inutile', 0.85);
    await a.locator('.task', { hasText: 'Tâche inutile' }).waitFor({ state: 'detached' });
    await a.getByRole('button', { name: 'Corbeille · 2' }).click();
    await a.getByRole('button', { name: 'Vider la corbeille' }).click();
    await a.getByRole('dialog').getByRole('button', { name: 'Tout supprimer' }).click();
    await a.getByText('La corbeille est vide.').waitFor();
    await a.getByRole('button', { name: 'Fermer' }).click();

    step('Tâches : renommer et supprimer une catégorie');
    await a.getByRole('button', { name: '+ Nouvelle catégorie' }).click();
    await a.getByLabel('Nom de la catégorie').fill('Garage');
    await a.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
    await a.getByLabel('Ajouter à Garage').fill('Ranger les outils');
    await a.getByLabel('Ajouter à Garage').press('Enter');
    await a.locator('.section.rem', { hasText: 'Garage' }).getByText('Ranger les outils').waitFor();
    // Le bouton « + » revient quand le champ perd le focus : on attend, puis on sort la catégorie de dessous.
    await fabShown(a);
    await a.getByRole('button', { name: 'Modifier la catégorie Garage' }).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await a.getByRole('button', { name: 'Modifier la catégorie Garage' }).click();
    await shot(a, '07g-categorie');
    await a.getByRole('dialog').getByRole('button', { name: 'Renommer' }).click();
    await a.getByLabel('Nom de la catégorie').fill('Atelier');
    await a.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
    await a.locator('.section.rem', { hasText: 'Atelier' }).getByText('Ranger les outils').waitFor();
    // Vidée, la catégorie reste.
    await a.getByRole('dialog').waitFor({ state: 'detached' });
    await a.evaluate(() => document.activeElement && document.activeElement.blur());
    await a.locator('.task', { hasText: 'Ranger les outils' }).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await swipe('Ranger les outils', 0.85);
    await a.locator('.task', { hasText: 'Ranger les outils' }).waitFor({ state: 'detached' });
    await a.waitForTimeout(500);
    await a.locator('h2.remh', { hasText: 'Atelier' }).waitFor();
    // On la supprime avec son bouton, après confirmation.
    await a.getByRole('button', { name: 'Modifier la catégorie Atelier' }).click();
    await a.getByRole('dialog').getByRole('button', { name: 'Supprimer la catégorie', exact: true }).click();
    await a.getByRole('dialog').getByRole('button', { name: 'Supprimer', exact: true }).click();
    await a.locator('h2.remh', { hasText: 'Atelier' }).waitFor({ state: 'detached' });
    await cdp.detach();
  }
  await a.getByRole('button', { name: /^Perso \d/ }).click();
  await a.getByRole('heading', { name: 'Perso', level: 1 }).waitFor();
  await fabTask(a);
  await a.keyboard.type('Rendez-vous chez le dentiste');
  await a.keyboard.press('Enter');
  await a.getByText('Rendez-vous chez le dentiste').click();
  await a.getByRole('switch', { name: 'Partager avec la famille' }).click();
  await a.getByRole('button', { name: '+ Ajouter une étape' }).click();
  await a.getByLabel('Étape 1').fill('Retrouver la carte vitale');
  // La zone de note grandit avec le texte : tout se voit, sans défilement interne.
  {
    const note = a.getByLabel('Notes', { exact: true });
    const box = () => note.evaluate((el) => ({ h: el.clientHeight, full: el.scrollHeight }));
    const empty = await box();
    assert.ok(empty.h >= 100, 'zone de note vide trop petite : ' + empty.h);
    await note.fill(Array.from({ length: 14 }, (_, i) => `Ligne ${i + 1} : apporter les papiers et demander le devis au secrétariat`).join('\n') + '\n' + 'x'.repeat(120) + '\n');
    const long = await box();
    assert.ok(long.h > empty.h && long.full <= long.h + 1, 'note coupée : ' + JSON.stringify(long));
    await shot(a, '08b-note-longue');
    await note.fill('Apporter la carte vitale');
    assert.equal((await box()).h, empty.h, 'la zone de note doit revenir à sa taille');
  }
  await shot(a, '08-fiche-tache');
  await a.getByRole('button', { name: 'Enregistrer' }).click();
  await a.getByText('Partagée avec la famille').waitFor();
  await a.getByLabel('Nouvelle tâche').fill('Secret perso');
  await a.getByLabel('Nouvelle tâche').press('Enter');
  await a.getByText('Secret perso').waitFor();
  await shot(a, '07-taches');

  step('Renommer la liste Pro');
  await a.getByRole('button', { name: /^Pro \d/ }).click();
  await a.getByRole('button', { name: 'Modifier la liste' }).click();
  await a.getByLabel('Nom de la liste').fill('Boulot');
  await a.getByRole('radio', { name: 'Vert' }).click();
  await a.getByRole('button', { name: 'Enregistrer' }).click();
  await a.getByRole('heading', { name: 'Boulot', level: 1 }).waitFor();
  await a.waitForFunction(() => [...document.querySelectorAll('.chip')].some((c) => c.textContent.includes('Boulot') && getComputedStyle(c.querySelector('.ldot')).backgroundColor === 'rgb(52, 199, 89)'));
  // Le bandeau des listes garde sa hauteur même quand la page déborde (bug vu sur Android).
  for (let k = 0; k < 14; k++) { await a.getByLabel('Nouvelle tâche').fill('Tâche longue ' + k); await a.getByLabel('Nouvelle tâche').press('Enter'); }
  const chipsH = (await a.locator('.chips').boundingBox()).height;
  assert.ok(chipsH > 30, 'bandeau des listes visible : ' + chipsH);
  await shot(a, '07c-couleur-liste');

  // ---------- Bob rejoint avec le code ----------
  const b = await person();
  step('Bob crée son compte et rejoint avec le code');
  await b.getByRole('button', { name: 'Créer un compte' }).click();
  await b.getByLabel('Prénom').fill('Bob');
  await b.getByLabel('E-mail').fill(`bob${stamp}@exemple.fr`);
  await b.getByLabel('Mot de passe').fill('motdepasse');
  await b.getByRole('button', { name: 'Créer mon compte' }).click();
  await b.getByLabel('Code de la famille').fill('  ' + code.toUpperCase() + ' ');
  await b.getByRole('button', { name: 'Rejoindre ma famille' }).click();
  await b.getByRole('heading', { name: 'Courses' }).waitFor({ timeout: 20000 });
  await b.getByText('Galette des rois').waitFor().catch(() => {});
  await b.getByText('1 produit à prendre').waitFor();

  step('Bob voit la tâche partagée mais pas la tâche privée, et commente');
  await b.getByRole('navigation').getByRole('button', { name: 'Tâches' }).click();
  await b.getByText('Rendez-vous chez le dentiste').waitFor();
  await b.getByText('Partagée par Alice').waitFor();
  assert.equal(await b.getByText('Secret perso').count(), 0, 'Bob ne voit pas la tâche privée');
  await b.getByText('Rendez-vous chez le dentiste').click();
  await b.getByText('Cette tâche appartient à Alice').waitFor();
  await b.getByLabel('Écrire un commentaire').fill('Tu peux me déposer après ?');
  await b.getByRole('button', { name: 'Envoyer' }).click();
  await b.getByText('Tu peux me déposer après ?').waitFor();
  await b.getByRole('button', { name: 'Retour' }).click();

  step('Bob coche la tâche de la famille, Alice le voit');
  await b.getByRole('button', { name: 'Marquer « Appeler le plombier » comme faite' }).click();
  await a.getByRole('button', { name: /^Famille \d/ }).click();
  await a.getByRole('button', { name: 'Remettre « Appeler le plombier » à faire' }).waitFor();
  await a.getByText('2 terminées').waitFor();
  await a.getByText('1 commentaire').waitFor();

  step('Onglet Famille');
  await a.getByRole('navigation').getByRole('button', { name: 'Famille' }).click();
  await a.getByText('Membres · 2').waitFor();
  await a.getByText(code).waitFor();

  step('Photo de profil : emoji, puis photo');
  await a.getByRole('button', { name: 'Modifier', exact: true }).click();
  await a.getByRole('button', { name: 'Emoji', exact: true }).click();
  await a.getByRole('button', { name: '🐻', exact: true }).click();
  // Police et couleur du prénom.
  await a.getByRole('group', { name: 'Police du prénom' }).getByRole('button', { name: 'Rétro' }).click();
  await a.getByRole('button', { name: 'Prénom en #E5484D' }).click();
  await shot(a, '09b-profil-prenom');
  // Cadre autour de la photo de profil.
  await a.getByRole('group', { name: 'Cadres : Pays' }).getByRole('button', { name: 'Cadre France' }).click();
  await a.locator('.avpick .avatar.framed .avframe').waitFor();
  await shot(a, '09c-profil-cadre');
  await a.getByRole('button', { name: 'Enregistrer' }).click();
  await a.locator('.row', { hasText: 'Alice' }).locator('.avatar.emo', { hasText: '🐻' }).waitFor();
  await b.getByRole('navigation').getByRole('button', { name: 'Famille' }).click();
  await b.locator('.row', { hasText: 'Alice' }).locator('.avatar.emo', { hasText: '🐻' }).waitFor();
  await b.waitForFunction(() => [...document.querySelectorAll('.row .pname')].some((n) => n.textContent === 'Alice' && n.style.fontFamily.includes('Pacifico') && n.style.color === 'rgb(229, 72, 77)'));
  await b.locator('.row', { hasText: 'Alice' }).locator('.avatar.framed .avframe').waitFor();
  await a.getByRole('button', { name: 'Modifier', exact: true }).click();
  await a.getByRole('button', { name: 'Photo', exact: true }).click();
  await a.getByRole('button', { name: 'Choisir une photo de profil' }).click();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
  await a.locator('label', { hasText: 'Choisir dans la galerie' }).locator('input').setInputFiles({ name: 'moi.png', mimeType: 'image/png', buffer: png });
  await a.locator('.sheet .avpick .avatar.pic img').waitFor();
  await a.getByRole('button', { name: 'Enregistrer' }).click();
  await a.locator('.row', { hasText: 'Alice' }).locator('.avatar.pic img').waitFor();
  // Bob voit aussi la photo d'Alice.
  await b.locator('.row', { hasText: 'Alice' }).locator('.avatar.pic img').waitFor();
  await shot(a, '09-famille');

  step('Photo de profil : GIF animé (léger gardé tel quel, lourd allégé)');
  // Mêmes images bruitées, en petit et en grand (le grand dépasse la taille d'une fiche Firestore).
  const makeGif = (w, h, frames) => {
    const g = GIFEncoder();
    const palette = Array.from({ length: 256 }, (_, i) => [i, (i * 7) % 256, 255 - i]);
    for (let f = 0; f < frames; f++) {
      g.writeFrame(Uint8Array.from({ length: w * h }, (_, i) => (i * 31 + ((i * i) % 251) + f * 40) % 256), w, h, { palette, delay: 100 });
    }
    g.finish();
    return Buffer.from(g.bytes());
  };
  const light = makeGif(40, 40, 3), heavy = makeGif(480, 360, 30);
  assert.ok(heavy.length > 2e6, 'le GIF lourd dépasse 2 Mo');
  for (const [buffer, same] of [[light, true], [heavy, false]]) {
    const old = await b.locator('.row', { hasText: 'Alice' }).locator('.avatar.pic img').getAttribute('src');
    await a.getByRole('button', { name: 'Modifier', exact: true }).click();
    await a.getByRole('button', { name: 'Choisir une photo de profil' }).click();
    await a.locator('label', { hasText: 'Choisir dans la galerie' }).locator('input').setInputFiles({ name: 'moi.gif', mimeType: 'image/gif', buffer });
    await a.waitForFunction((o) => { const i = document.querySelector('.sheet .avpick .avatar.pic img'); return i && i.src !== o && i.src.startsWith('data:image/gif'); }, old, { timeout: 60000 });
    await a.getByRole('button', { name: 'Enregistrer' }).click();
    // Bob reçoit le GIF, toujours animé.
    await b.waitForFunction((o) => [...document.querySelectorAll('.row .avatar.pic img')].some((i) => i.src !== o && i.src.startsWith('data:image/gif') && i.naturalWidth), old);
    const got = Buffer.from((await b.locator('.row', { hasText: 'Alice' }).locator('.avatar.pic img').getAttribute('src')).split(',')[1], 'base64');
    const r = new GifReader(got);
    assert.ok(r.numFrames() > 1, 'le GIF reste animé');
    if (same) assert.ok(got.equals(buffer), 'un GIF léger est gardé tel quel');
    else {
      assert.ok(got.length <= 300000, 'un GIF lourd est allégé');
      assert.equal(r.width, r.height, 'un GIF lourd est recadré en carré');
      const total = Array.from({ length: r.numFrames() }, (_, i) => r.frameInfo(i).delay).reduce((x, y) => x + y);
      assert.equal(total, 300, 'la durée ne change pas');
    }
  }

  step('Photo de profil : vidéo (3 secondes au plus) et photo animée');
  // Vidéo de 4 secondes, filmée dans le navigateur ; la photo animée est un JPEG suivi d'une vidéo MP4.
  const film = (type, ms) => a.evaluate(async ([mimeType, time]) => {
    const c = Object.assign(document.createElement('canvas'), { width: 320, height: 240 });
    const x = c.getContext('2d');
    let k = 0;
    const draw = setInterval(() => { x.fillStyle = `hsl(${k * 9} 80% 50%)`; x.fillRect(0, 0, 320, 240); x.fillStyle = '#fff'; x.fillRect(60 + (k++ * 5) % 200, 90, 40, 40); }, 40);
    const rec = new MediaRecorder(c.captureStream(25), { mimeType });
    const parts = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    const end = new Promise((r) => { rec.onstop = r; });
    rec.start();
    await new Promise((r) => setTimeout(r, time));
    rec.stop();
    await end;
    clearInterval(draw);
    const b64 = async (blob) => { const u = new Uint8Array(await blob.arrayBuffer()); let t = ''; u.forEach((v) => { t += String.fromCharCode(v); }); return btoa(t); };
    return [await b64(new Blob(parts)), c.toDataURL('image/jpeg').split(',')[1]];
  }, [type, ms]).then((l) => l.map((t) => Buffer.from(t, 'base64')));
  const [[clip], [mp4, jpeg]] = await Promise.all([film('video/webm', 4000), film('video/mp4;codecs=vp9', 1500)]);
  for (const file of [
    { name: 'moi.webm', mimeType: 'video/webm', buffer: clip },
    { name: 'moi.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([jpeg, mp4]) }
  ]) {
    const before = await a.locator('.row', { hasText: 'Alice' }).locator('.avatar.pic img').getAttribute('src');
    await a.getByRole('button', { name: 'Modifier', exact: true }).click();
    await a.getByRole('button', { name: 'Choisir une photo de profil' }).click();
    if (file.name === 'moi.webm') await shot(a, '09d-choix-animation');
    await a.locator('label', { hasText: 'Choisir dans la galerie' }).locator('input').setInputFiles(file);
    await a.waitForFunction((o) => { const i = document.querySelector('.sheet .avpick .avatar.pic img'); return i && i.src !== o && i.src.startsWith('data:image/gif'); }, before, { timeout: 60000 });
    const g = new GifReader(Buffer.from((await a.locator('.sheet .avpick .avatar.pic img').getAttribute('src')).split(',')[1], 'base64'));
    const cs = Array.from({ length: g.numFrames() }, (_, i) => g.frameInfo(i).delay).reduce((x, y) => x + y);
    if (file.name === 'moi.webm') assert.ok(cs > 270 && cs <= 300, `la vidéo est coupée à 3 secondes (${cs})`);
    else {
      assert.ok(cs > 80 && cs < 200, `la photo animée garde sa durée (${cs})`);
      // On peut préférer la photo fixe.
      await a.getByRole('button', { name: 'Garder la photo sans mouvement' }).click();
      await a.locator('.sheet .avpick .avatar.pic img[src^="data:image/jpeg"]').waitFor();
    }
    await a.getByRole('button', { name: 'Enregistrer' }).click();
    await a.waitForFunction((o) => [...document.querySelectorAll('.row .avatar.pic img')].some((i) => i.src !== o), before);
  }

  step('Tableau blanc : post-it, forme, dessin, gomme');
  await a.getByRole('navigation').getByRole('button', { name: 'Tableau' }).click();
  await a.getByRole('button', { name: 'Post-it' }).click();
  await a.getByLabel('Texte du post-it').fill('Acheter des piles');
  { const v = await a.locator('.bview').boundingBox(); await a.mouse.click(v.x + v.width - 15, v.y + 15); }
  const note = a.locator('.bitem.note', { hasText: 'Acheter des piles' });
  await note.waitFor();
  const nb = await note.boundingBox();
  await a.mouse.move(nb.x + 40, nb.y + 40); await a.mouse.down();
  await a.mouse.move(nb.x + 100, nb.y + 120, { steps: 6 }); await a.mouse.up();
  await a.waitForFunction((y) => document.querySelector('.bitem.note').getBoundingClientRect().y > y + 40, nb.y);
  await a.getByRole('radio', { name: 'Rose' }).click();
  await a.waitForFunction(() => getComputedStyle(document.querySelector('.bitem.note')).backgroundColor === 'rgb(255, 179, 199)');
  await a.getByRole('button', { name: 'Forme' }).click();
  await a.getByRole('menuitem', { name: 'Rond' }).click();
  await a.locator('.bitem.shape ellipse').waitFor();
  await a.getByRole('button', { name: 'Stylo' }).click();
  const vb = await a.locator('.bview').boundingBox();
  await a.mouse.move(vb.x + 40, vb.y + 60); await a.mouse.down();
  await a.mouse.move(vb.x + 160, vb.y + 140, { steps: 10 }); await a.mouse.up();
  await a.locator('.binks path[data-ink]').waitFor();
  // Au doigt, le stylo n'écrit pas tant que l'interrupteur est coupé : le doigt fait défiler.
  {
    const cdp = await a.context().newCDPSession(a);
    const x = vb.x + 200, y0 = vb.y + 300;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
    for (let k = 1; k <= 6; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 - k * 10 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await a.waitForTimeout(500);
    assert.equal(await a.locator('.binks path[data-ink]').count(), 1, 'le doigt n’écrit pas sans l’interrupteur');
  }
  await a.getByRole('button', { name: 'Surligneur' }).click();
  await a.mouse.move(vb.x + 40, vb.y + 200); await a.mouse.down();
  await a.mouse.move(vb.x + 200, vb.y + 200, { steps: 8 }); await a.mouse.up();
  await a.locator('.binks path.hl[data-ink]').waitFor({ state: 'attached' });
  await a.getByRole('button', { name: 'Entourer' }).click();
  await a.mouse.move(vb.x + 30, vb.y + 30); await a.mouse.down();
  await a.mouse.move(vb.x + 200, vb.y + 160, { steps: 8 }); await a.mouse.up();
  await a.locator('.bitem.shape ellipse').nth(1).waitFor();
  await a.getByRole('button', { name: 'Lasso' }).click();
  await a.mouse.move(vb.x + 10, vb.y + 10); await a.mouse.down();
  for (const [dx, dy] of [[340, 10], [340, 520], [10, 520], [10, 12]]) await a.mouse.move(vb.x + dx, vb.y + dy, { steps: 6 });
  await a.mouse.up();
  await a.getByText(/\d+ choisis/).waitFor();
  await shot(a, '11-tableau');
  const mb = await a.locator('.bmulti').boundingBox();
  const noteY = (await note.boundingBox()).y;
  await a.mouse.move(mb.x + 20, mb.y + 20); await a.mouse.down();
  await a.mouse.move(mb.x + 20, mb.y + 80, { steps: 6 }); await a.mouse.up();
  await a.waitForFunction((y) => document.querySelector('.bitem.note').getBoundingClientRect().y > y + 40, noteY);
  await a.getByRole('button', { name: 'Annuler' }).click();
  await a.getByRole('button', { name: 'Stylo' }).click();
  await b.getByRole('navigation').getByRole('button', { name: 'Tableau' }).click();
  await b.locator('.bitem.note', { hasText: 'Acheter des piles' }).waitFor();
  await b.locator('.binks path[data-ink]').first().waitFor({ state: 'attached' });
  await a.getByRole('button', { name: 'Gomme' }).click();
  // On passe la gomme en travers du trait, là où il se trouve maintenant.
  const ib = await a.locator('.binks path[data-ink]:not(.hl)').boundingBox();
  await a.mouse.move(ib.x - 10, ib.y + ib.height / 2); await a.mouse.down();
  await a.mouse.move(ib.x + ib.width + 10, ib.y + ib.height / 2, { steps: 16 }); await a.mouse.up();
  await a.waitForFunction(() => !document.querySelector('.binks path[data-ink]:not(.hl)'));

  step('Tableau : pincer pour zoomer sans limite, place prise, réinitialiser');
  await a.getByRole('button', { name: 'Main' }).click();
  {
    const cdp = await a.context().newCDPSession(a);
    const v = await a.locator('.bview').boundingBox();
    const cx = v.x + v.width / 2, cy = v.y + v.height / 2;
    const pinchTo = async (d0, d1) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx - d0, y: cy, id: 1 }, { x: cx + d0, y: cy, id: 2 }] });
      for (let k = 1; k <= 10; k++) {
        const d = d0 + ((d1 - d0) * k) / 10;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }] });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const pct = async () => parseInt(await a.locator('.bzoom span').textContent(), 10);
    await pinchTo(20, 150);
    await pinchTo(20, 150);
    if (!(await pct() > 300)) throw new Error('Le pincement n’agrandit pas assez : ' + (await pct()) + ' %');
    await pinchTo(150, 15);
    await pinchTo(150, 15);
    if (!(await pct() < 20)) throw new Error('Le pincement ne rétrécit pas assez : ' + (await pct()) + ' %');
    await cdp.detach();
  }
  await a.getByRole('button', { name: 'Tout voir' }).click();
  await a.locator('.bstats', { hasText: /objets? ·/ }).waitFor();
  await shot(a, '11b-tableau-zoom');
  await a.locator('.bstats').getByRole('button', { name: 'Réinitialiser' }).click();
  await a.getByRole('dialog').getByRole('button', { name: 'Tout effacer' }).click();
  await a.waitForFunction(() => !document.querySelector('.bitem, .binks path[data-ink]'));
  await b.locator('.bitem').first().waitFor({ state: 'detached' });
  await b.getByRole('navigation').getByRole('button', { name: 'Famille' }).click();
  await a.getByRole('navigation').getByRole('button', { name: 'Famille' }).click();

  step('Exporter les tâches (JSON et PDF), puis réimporter');
  {
    const save = async (button) => {
      const [dl] = await Promise.all([a.waitForEvent('download'), a.getByRole('button', { name: button }).click()]);
      return { name: dl.suggestedFilename(), path: await dl.path() };
    };
    await a.getByRole('navigation').getByRole('button', { name: 'Tâches' }).click();
    await a.getByLabel('Nouvelle tâche', { exact: true }).fill('Tâche à sauvegarder 🎄');
    await a.keyboard.press('Enter');
    await a.getByText('Tâche à sauvegarder 🎄').waitFor();
    await a.evaluate(() => document.activeElement.blur()); // les onglets sont cachés pendant la saisie
    await a.getByRole('navigation').getByRole('button', { name: 'Famille' }).click();
    await a.getByRole('button', { name: 'Exporter mes tâches' }).click();
    await a.getByRole('button', { name: 'Sauvegarde JSON' }).waitFor();
    if (SHOTS) await a.waitForTimeout(500);
    await shot(a, '12-exporter');
    const json = await save('Sauvegarde JSON');
    assert.match(json.name, /^familist-taches-\d{4}-\d\d-\d\d\.json$/);
    const saved = JSON.parse(readFileSync(json.path, 'utf8'));
    assert.ok(saved.listes.some((l) => l.taches.some((t) => t.titre === 'Tâche à sauvegarder 🎄')));
    const pdf = await save('Document PDF');
    assert.equal(readFileSync(pdf.path).subarray(0, 5).toString(), '%PDF-');
    if (SHOTS) { writeFileSync(`${SHOTS}/taches.json`, readFileSync(json.path)); writeFileSync(`${SHOTS}/taches.pdf`, readFileSync(pdf.path)); }
    await a.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click();
    // La tâche est supprimée pour de bon, puis revient grâce à la sauvegarde.
    await a.getByRole('navigation').getByRole('button', { name: 'Tâches' }).click();
    await a.getByRole('button', { name: 'Tâche à sauvegarder 🎄', exact: true }).click();
    await a.getByRole('button', { name: 'Supprimer la tâche' }).click();
    await a.getByRole('dialog').last().getByRole('button', { name: 'Supprimer', exact: true }).click();
    await a.getByRole('button', { name: /^Corbeille/ }).click();
    await a.getByRole('button', { name: 'Vider la corbeille' }).click();
    await a.getByRole('button', { name: 'Tout supprimer' }).click();
    await a.getByText('La corbeille est vide.').waitFor();
    await a.getByRole('navigation').getByRole('button', { name: 'Famille' }).click();
    const load = async (f) => {
      await a.getByRole('button', { name: 'Importer', exact: true }).click();
      await a.getByLabel('Fichier à importer').setInputFiles(f);
    };
    await load({ name: 'taches.json', mimeType: 'application/json', buffer: readFileSync(json.path) });
    await a.getByText('Sauvegarde Familist', { exact: true }).waitFor();
    if (SHOTS) await a.waitForTimeout(500);
    await shot(a, '13-importer');
    await a.getByRole('button', { name: /^Importer \d+ tâche/ }).click();
    await a.getByRole('dialog').waitFor({ state: 'detached' });
    await a.getByRole('navigation').getByRole('button', { name: 'Tâches' }).click();
    await a.getByText('Tâche à sauvegarder 🎄').waitFor();
    await a.getByRole('navigation').getByRole('button', { name: 'Famille' }).click();
    await load({ name: 'taches.json', mimeType: 'application/json', buffer: readFileSync(json.path) });
    await a.getByRole('button', { name: 'Tout est déjà là' }).waitFor();
    await a.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click();
    // Le même bouton reconnaît l'export de l'ancienne application, et refuse le reste.
    await load({ name: 'export_brut.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ items: [], tasks: [{ id: 'x', t: 'Vieille tâche', by: { n: 'Alice' } }], profiles: [{ id: 'alice', n: 'Alice' }] })) });
    await a.getByText('Export de l’ancienne application', { exact: true }).waitFor();
    await a.getByRole('button', { name: 'Importer 1 éléments' }).waitFor();
    await a.getByLabel('Fichier à importer').setInputFiles({ name: 'autre.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await a.getByText(/Fichier non reconnu/).waitFor();
    await a.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click();
    // Les menus de l'ancienne app sont parfois des listes (et parfois vides) : les semaines passées s'affichent quand même.
    const ago = new Date(); ago.setDate(ago.getDate() - ((ago.getDay() + 6) % 7) - 14);
    const day = (n) => { const d = new Date(ago); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    await load({ name: 'export_brut.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
      items: [], tasks: [], profiles: [],
      menus: [{ id: day(0), m: ['Choucroute'], s: [] }, { id: day(1), m: [], s: ['Raviolis', 'Tiramisu'] }, { id: day(2), m: 'Poulet curry' }]
    })) });
    await a.getByRole('button', { name: /^Importer \d+ éléments/ }).click();
    await a.getByRole('dialog').waitFor({ state: 'detached' });
    await a.getByRole('navigation').getByRole('button', { name: 'Repas' }).click();
    await a.getByRole('button', { name: 'Semaine précédente' }).click();
    await a.getByRole('button', { name: 'Semaine précédente' }).click();
    await a.locator('.wkc', { hasText: 'Choucroute' }).waitFor();
    await a.locator('.wkc', { hasText: 'Tiramisu' }).waitFor();
    await a.locator('.wkc', { hasText: 'Poulet curry' }).waitFor();
    await a.getByRole('button', { name: 'Semaine précédente' }).click();
    await a.getByRole('button', { name: 'Revenir à cette semaine' }).click();
    await shot(a, '13b-anciens-menus');
    await a.getByRole('navigation').getByRole('button', { name: 'Famille' }).click();
  }

  step('Taille de l’interface : gardée par compte et par appareil');
  {
    const size = (p) => p.evaluate(() => getComputedStyle(document.documentElement).zoom);
    const go = (name) => a.getByRole('navigation').getByRole('button', { name }).click();
    for (const [name, z] of [['Très petite', '0.75'], ['Petite', '0.87'], ['Très grande', '1.25']]) {
      await a.getByLabel('Taille de l’interface').selectOption({ label: name });
      await a.waitForFunction((v) => getComputedStyle(document.documentElement).zoom === v, z);
      // La page garde la hauteur et la largeur de l'écran.
      const nav = await a.locator('nav.tabs').boundingBox();
      assert.ok(Math.abs(nav.y + nav.height - 844) < 2, `${name} : barre du bas en bas de l’écran (${nav.y + nav.height})`);
      for (const tab of ['Courses', 'Repas', 'Tâches', 'Tableau', 'Famille']) {
        await go(tab);
        const over = await a.evaluate(() => { const m = document.querySelector('main.scroll'); return m.scrollWidth - m.clientWidth; });
        assert.ok(over <= 1, `${name}, ${tab} : rien ne dépasse en largeur (${over})`);
        await shot(a, `14-taille-${z}-${tab}`);
      }
      // Glisser une ligne : la copie flottante reste sous le doigt et la ligne se pose au bon endroit.
      await go('Courses');
      await a.getByRole('button', { name: 'Catalogue' }).click();
      await a.getByRole('button', { name: 'Réorganiser' }).click();
      const names = () => a.locator('.catrow .name').allTextContents();
      const was = await names();
      const row = await a.locator('.catrow').first().boundingBox();
      const grip = a.getByRole('button', { name: 'Déplacer ' + was[0], exact: true });
      const g = await grip.boundingBox();
      await a.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
      await a.mouse.down();
      await a.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + row.height * 1.1, { steps: 8 });
      const ghost = await a.locator('.sortghost').boundingBox();
      const moved = ghost.y + ghost.height / 2 - (row.y + row.height / 2);
      assert.ok(Math.abs(moved - row.height * 1.1) < 3, `${name} : la ligne suit le doigt (${moved} au lieu de ${row.height * 1.1})`);
      await shot(a, `14-taille-${z}-glisser`);
      await a.mouse.up();
      await a.waitForFunction((n) => document.querySelectorAll('.catrow .name')[1].textContent === n, was[0]);
      await a.getByRole('button', { name: 'Terminé' }).click();
      // Dessiner sur le tableau : le trait passe sous la souris.
      await go('Tableau');
      const strokes = await a.locator('.binks path').count();
      await a.getByRole('button', { name: 'Stylo' }).click();
      await a.locator('main.scroll').evaluate((m) => { m.scrollTop = m.scrollHeight; }); // tableau au-dessus de la barre du bas
      const v = await a.locator('.bview').boundingBox();
      const [x, y] = [v.x + v.width * 0.6, v.y + v.height * 0.6];
      await a.mouse.move(x, y);
      await a.mouse.down();
      await a.mouse.move(x + 60, y + 40, { steps: 6 });
      await a.mouse.up();
      await a.waitForFunction((n) => document.querySelectorAll('.binks path').length > n, strokes);
      const after = await a.locator('.bview').boundingBox(); // la barre d'outils peut grandir après le premier trait
      const d = await a.evaluate(([px, py]) => {
        const p = [...document.querySelectorAll('.binks path')].map((q) => q.getBoundingClientRect());
        return Math.min(...p.map((r) => Math.hypot(r.left + r.width / 2 - px, r.top + r.height / 2 - py)));
      }, [x + 30, y + 20 + after.y - v.y]); // milieu du trait
      assert.ok(d < 2, `${name} : le trait est sous la souris (écart ${d})`);
      await go('Famille');
    }
    // Le choix survit au rechargement, et l'autre personne garde sa taille.
    await a.reload();
    await a.getByLabel('Taille de l’interface').waitFor();
    assert.equal(await size(a), '1.25');
    assert.equal(await size(b), '1');
    // Le même compte sur un autre appareil garde la taille normale.
    const c = await person();
    await c.getByLabel('E-mail').fill(`alice${stamp}@exemple.fr`);
    await c.getByLabel('Mot de passe').fill('motdepasse');
    await c.locator('button.btn', { hasText: 'Se connecter' }).click();
    await c.getByRole('navigation').getByRole('button', { name: 'Famille' }).click();
    assert.equal(await c.getByLabel('Taille de l’interface').inputValue(), 'm');
    assert.equal(await size(c), '1');
    await c.context().close();
    // Un autre compte sur le même appareil n'hérite pas du choix.
    await a.getByRole('button', { name: 'Se déconnecter' }).click();
    await a.getByLabel('E-mail').waitFor();
    assert.equal(await size(a), '1');
    await a.getByLabel('E-mail').fill(`alice${stamp}@exemple.fr`);
    await a.getByLabel('Mot de passe').fill('motdepasse');
    await a.locator('button.btn', { hasText: 'Se connecter' }).click();
    await a.getByLabel('Taille de l’interface').waitFor();
    assert.equal(await size(a), '1.25');
    await a.getByLabel('Taille de l’interface').selectOption({ label: 'Normale' });
    await a.waitForFunction(() => getComputedStyle(document.documentElement).zoom === '1');
  }

  step('Tâches : par échéance dans chaque catégorie');
  {
    await a.getByRole('navigation').getByRole('button', { name: 'Tâches' }).click();
    await a.getByRole('button', { name: '+ Liste' }).click();
    await a.getByLabel('Nom de la liste').fill('Rénovation');
    await a.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
    await a.getByRole('heading', { name: 'Rénovation' }).waitFor();
    const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const cats = { Travaux: [['Choisir la peinture', null], ['Poser le parquet', 20], ['Payer l’acompte', -2], ['Appeler l’électricien', 1]], Achats: [['Commander les lampes', 5], ['Prendre les mesures', 0]] };
    for (const [cat, tasks] of Object.entries(cats)) {
      await a.getByRole('button', { name: '+ Nouvelle catégorie' }).click();
      await a.getByLabel('Nom de la catégorie').fill(cat);
      await a.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
      for (const [name, due] of tasks) {
        await a.getByLabel('Ajouter à ' + cat).fill(name);
        await a.getByLabel('Ajouter à ' + cat).press('Enter');
        await a.locator('.task', { hasText: name }).waitFor();
        if (due === null) continue;
        await a.evaluate(() => document.activeElement && document.activeElement.blur());
        await a.getByRole('button', { name: 'Ajouter : Tâche' }).waitFor();
        await a.locator('.task .body', { hasText: name }).evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await a.locator('.task .body', { hasText: name }).click();
        await a.getByLabel('Date d’échéance').fill(day(due));
        await a.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
        await a.locator('.task', { hasText: name }).locator('.meta span').first().waitFor();
      }
    }
    // Ce qui est affiché, catégorie par catégorie.
    const shownNow = () => a.evaluate(() => Object.fromEntries([...document.querySelectorAll('.section.rem[data-cat]')].filter((x) => x.dataset.cat)
      .map((x) => [x.dataset.cat, [...x.querySelectorAll('.task .t')].map((t) => t.textContent)])));
    const byHand = Object.fromEntries(Object.entries(cats).map(([c, l]) => [c, l.map(([n]) => n)]));
    const byDue = { Travaux: ['Payer l’acompte', 'Appeler l’électricien', 'Poser le parquet', 'Choisir la peinture'], Achats: ['Prendre les mesures', 'Commander les lampes'] };
    const same = async (want, why) => { assert.deepEqual(await shownNow(), want, why); assert.deepEqual(Object.keys(await shownNow()), Object.keys(want), why + ' (catégories)'); };
    const order = a.getByRole('group', { name: 'Ordre dans chaque catégorie' });
    await same(byHand, 'ordre à la main au départ');
    await order.getByRole('button', { name: 'Échéance' }).click();
    await same(byDue, 'la plus proche d’abord, sans date à la fin');
    await shot(a, '15-echeance');
    for (const [w, h, name] of [[820, 1180, 'ipad'], [1180, 820, 'ipad-paysage'], [1440, 900, 'pc']]) {
      await a.setViewportSize({ width: w, height: h });
      await order.getByRole('button', { name: 'Échéance' }).waitFor();
      await same(byDue, name);
      await shot(a, '15-echeance-' + name);
    }
    await a.setViewportSize({ width: 390, height: 844 });
    // Réorganiser revient à l'ordre fait à la main, resté intact.
    await a.getByRole('button', { name: 'Réorganiser' }).click();
    await same(byHand, 'l’ordre à la main est retrouvé');
    await a.getByRole('button', { name: 'Déplacer « Choisir la peinture »' }).waitFor();
    await order.getByRole('button', { name: 'Échéance' }).click();
    assert.equal(await a.locator('.grip').count(), 0, 'pas de poignée en tri par échéance');
    await same(byDue, 'retour au tri par échéance');
    // Le bloc n'existe que dans le tri par catégorie.
    await a.getByRole('group', { name: 'Trier par' }).getByRole('button', { name: 'Date' }).click();
    await order.waitFor({ state: 'detached' });
    await a.getByRole('group', { name: 'Trier par' }).getByRole('button', { name: 'Catégorie' }).click();
    await same(byDue, 'le choix est retenu');
    await order.getByRole('button', { name: 'Mon ordre' }).click();
  }

  step('Tâches : replier les catégories');
  {
    const sec = a.locator('.section.rem[data-cat="Travaux"]');
    const tog = sec.locator('.cattog');
    await tog.click();
    assert.equal(await tog.getAttribute('aria-expanded'), 'false');
    assert.equal(await sec.locator('.task').count(), 0, 'les tâches sont rangées');
    assert.equal(await tog.locator('.n').textContent(), '4', 'le nombre de tâches reste visible');
    await a.locator('.task', { hasText: 'Commander les lampes' }).waitFor(); // l'autre catégorie reste ouverte
    await shot(a, '16-categorie-repliee');
    // Renommée, elle reste repliée.
    await a.getByRole('button', { name: 'Modifier la catégorie Travaux' }).click();
    await a.getByRole('button', { name: 'Renommer' }).click();
    await a.getByLabel('Nom de la catégorie').fill('Chantier');
    await a.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
    await a.locator('.section.rem[data-cat="Chantier"] .cattog[aria-expanded="false"]').waitFor();
    // Le choix survit au rechargement.
    await a.reload();
    await a.locator('.section.rem[data-cat="Chantier"] .cattog[aria-expanded="false"]').click();
    await a.locator('.task', { hasText: 'Poser le parquet' }).waitFor();
  }

  step('Ordinateur : replier le menu et la colonne des listes');
  {
    await a.setViewportSize({ width: 1600, height: 900 });
    const w = async (q) => (await a.locator(q).boundingBox()).width;
    const w0 = await w('.detail3'), mid = await w('.mid3');
    await a.getByRole('button', { name: 'Replier le menu' }).click();
    const w1 = await w('.detail3');
    assert.ok(w1 > w0 + 100, 'la fiche prend la place du menu');
    await a.getByRole('button', { name: 'Replier les listes et le tri' }).click();
    assert.equal(await a.locator('.side3').isVisible(), false);
    assert.ok(await w('.detail3') > w1 + 200, 'et celle des listes');
    assert.ok(Math.abs(await w('.mid3') - mid) < 3, 'la liste des tâches garde sa largeur');
    await a.reload();
    await a.getByRole('button', { name: 'Déplier les listes et le tri' }).click();
    await a.locator('.side3').waitFor();
    await a.getByRole('button', { name: 'Déplier le menu' }).click();
    assert.equal(await w('.detail3'), w0);
    await a.setViewportSize({ width: 390, height: 844 });
    await a.getByRole('navigation').getByRole('button', { name: 'Famille' }).click();
  }

  step('Thème sombre');
  await a.getByLabel('Thème').selectOption('dark');
  await a.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await a.getByRole('navigation').getByRole('button', { name: 'Courses' }).click();
  await shot(a, '10-sombre');
  await a.getByRole('navigation').getByRole('button', { name: 'Famille' }).click();
  await a.getByLabel('Thème').selectOption('auto');

  step('Alice retire Bob, qui revient à l’écran du code');
  await a.locator('.row', { hasText: 'Bob' }).getByRole('button', { name: 'Retirer' }).click();
  await a.getByRole('dialog').getByRole('button', { name: 'Retirer' }).click();
  await a.getByText('Membres · 1').waitFor();
  await b.getByText('Vous ne faites plus partie de cette famille').waitFor({ timeout: 15000 });

  assert.deepEqual(errors, [], 'aucune erreur dans la console');
  console.log('\nParcours complet réussi.');
} catch (e) {
  console.error('\nÉchec :', e.message);
  if (errors.length) console.error('Erreurs de la page :', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
  process.exit(process.exitCode || 0);
}
