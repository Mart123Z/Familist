# Mettre Familist en ligne

Ce guide se fait entièrement dans le navigateur, sans rien installer. Comptez une vingtaine de minutes.
Tout est gratuit : Firebase reste sur l’offre « Spark », sans carte bancaire.

À la fin, Familist sera à l’adresse `https://VOTRE-PROJET.firebaseapp.com`, et chaque modification
de la branche `main` sur GitHub sera mise en ligne toute seule.

---

## Étape 1 : créer le projet Firebase

1. Ouvrez <https://console.firebase.google.com> et connectez-vous avec votre compte Google.
2. Cliquez sur **Créer un projet**. Nom : `familist` (Firebase ajoute parfois des chiffres, par exemple `familist-4f2a1`).
   Notez cet identifiant : c’est **l’ID du projet**.
3. Google Analytics n’est pas utile : vous pouvez le désactiver.

> C’est un projet neuf, séparé de l’ancienne application. L’ancienne base n’est pas touchée.

## Étape 2 : relier l’application au projet

1. Sur la page d’accueil du projet, cliquez sur l’icône **Web** (`</>`).
2. Surnom de l’application : `Familist`. Ne cochez pas « Firebase Hosting » à cette étape. Cliquez sur **Enregistrer l’application**.
3. Firebase affiche un bloc `const firebaseConfig = { apiKey: "...", ... }`. Gardez cette page ouverte.
4. Sur GitHub, ouvrez le fichier [`src/config.js`](../src/config.js), cliquez sur le crayon (Modifier),
   et remplacez chaque `A_REMPLIR` par la valeur correspondante de Firebase
   (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).
5. Cliquez sur **Commit changes**.

Ces valeurs ne sont pas secrètes : elles servent seulement à trouver le projet. Ce sont les règles de sécurité (étape 4) qui protègent les données.

## Étape 3 : activer les comptes

Dans la console Firebase : **Build › Authentication › Commencer**, puis onglet **Sign-in method** :

1. **E-mail/Mot de passe** : activez la première option, enregistrez.
2. **Google** : activez, choisissez votre e-mail comme « adresse e-mail d’assistance », enregistrez.

Dans l’onglet **Paramètres › Domaines autorisés**, `VOTRE-PROJET.firebaseapp.com` et `VOTRE-PROJET.web.app` sont déjà présents : rien à faire.

Facultatif : dans **Modèles**, vous pouvez passer les e-mails (mot de passe oublié) en français.

## Étape 4 : créer la base de données

1. **Build › Firestore Database › Créer une base de données**.
2. Emplacement : **eur3 (Europe)**. Ce choix est définitif.
3. Mode : **production**. Les vraies règles de Familist seront publiées à l’étape suivante.

## Étape 5 : mise en ligne automatique

GitHub va publier le site et les règles de sécurité à votre place. Il lui faut une clé d’accès à Firebase.

0. Console Firebase : **Build › Hosting › Commencer**, puis cliquez sur **Suivant** jusqu’au bout sans rien installer.
   Cela crée l’adresse du site.
1. Console Firebase : roue dentée **› Paramètres du projet › Comptes de service**.
2. Cliquez sur **Générer une nouvelle clé privée**, puis confirmez. Un fichier `.json` est téléchargé.
   Ne le partagez avec personne et ne le mettez jamais dans le dépôt.
3. Donnez les droits de publication à ce compte :
   ouvrez <https://console.cloud.google.com/iam-admin/iam>, choisissez votre projet en haut,
   cliquez sur le crayon à côté du compte `firebase-adminsdk-…@VOTRE-PROJET.iam.gserviceaccount.com`,
   et ajoutez ces rôles : **Administrateur Firebase**, **Lecteur de clés API** et **Consommateur Service Usage**. Enregistrez.
4. Sur GitHub, dans le dépôt : **Settings › Secrets and variables › Actions › New repository secret**.
   - Nom : `FIREBASE_SERVICE_ACCOUNT`
   - Valeur : tout le contenu du fichier `.json` (ouvrez-le avec un éditeur de texte, copiez tout, collez).
5. Lancez la mise en ligne : onglet **Actions › Mise en ligne › Run workflow**.
   Elle se relancera ensuite toute seule à chaque modification de `main`.

Quand la tâche est verte, Familist est en ligne à `https://VOTRE-PROJET.firebaseapp.com`.

Vous pouvez ensuite supprimer le fichier `.json` de votre ordinateur.

> **Sans GitHub Actions** : copiez le contenu de [`firestore.rules`](../firestore.rules) dans
> **Firestore Database › Règles › Publier**, puis sur un ordinateur avec Node.js :
> `npm ci && npx firebase login && npm run deploy -- VOTRE-PROJET`.

## Étape 6 : premier lancement

1. Ouvrez `https://VOTRE-PROJET.firebaseapp.com` sur votre téléphone.
   Utilisez bien l’adresse en `firebaseapp.com` : la connexion Google y marche aussi depuis l’écran d’accueil.
2. Créez votre compte, puis **Créer un espace famille**. Le catalogue de 232 produits est ajouté automatiquement.
3. Dans l’onglet **Famille**, touchez **Partager** pour envoyer le code aux autres. Chacun crée son compte puis entre le code.
4. Installez l’application :
   - **iPhone** : Safari › bouton Partager › **Sur l’écran d’accueil**.
   - **Android** : Chrome › menu › **Installer l’application**.

## Étape 7 : photos et sauvegarde dans Google Drive

Tout se passe dans la console Google Cloud du **même projet** que Firebase. C'est gratuit, sans compte de facturation.

1. Activez l’API Drive : <https://console.cloud.google.com/apis/library/drive.googleapis.com>, choisissez le projet, **Activer**.
   Faites de même pour le sélecteur de fichiers : <https://console.cloud.google.com/apis/library/picker.googleapis.com>.
2. Ouvrez <https://console.cloud.google.com/auth/clients> et cliquez sur le client **Web client (auto created by Google Service)**.
   Dans **URI de redirection autorisés**, ajoutez (sans toucher à celle qui existe) :
   - `https://VOTRE-PROJET.firebaseapp.com/drive.html`
   - `https://mart123z.github.io/Familist/drive.html` si vous utilisez aussi GitHub Pages.
   L’ID de ce client doit être celui de `driveClientId` dans [`src/config.js`](../src/config.js).
3. Ouvrez <https://console.cloud.google.com/auth/audience>. L’état de publication doit être **En production**.
   En mode « Test », seuls les comptes ajoutés à la main peuvent se relier, et leur accord expire au bout de 7 jours.
4. Ouvrez <https://console.cloud.google.com/auth/scopes> et ajoutez l’autorisation `.../auth/drive.file`.
   Elle est classée « non sensible » par Google : pas d’examen de sécurité à passer.

Pour désactiver Google Drive dans l’application, videz `driveClientId`.

Ce qu’il faut savoir :

- L’accès donné par Google dure environ une heure. Ensuite, un appui le rouvre. Rien ne part vers Drive quand l’application est fermée.
- Chaque membre doit autoriser une fois, dans le sélecteur de Google, les photos ajoutées par les autres.
- Quand un membre part, chacun lui retire l’accès à ses photos à la prochaine ouverture de Familist avec Drive relié.
- Familist ne supprime jamais un fichier du Drive. Une photo retirée d’une fiche partagée va dans « Privé/Retirées ».

---

## Variante : site sur GitHub Pages

Le dépôt publie aussi le site sur GitHub Pages à chaque modification de `main`
(workflow « GitHub Pages », à activer dans **Settings › Pages › Source : GitHub Actions**).
Adresse : `https://mart123z.github.io/Familist/`.

Dans ce cas, il faut en plus :

1. Faire les étapes 1 à 4 ci-dessus (projet Firebase et `src/config.js`).
2. Dans **Authentication › Paramètres › Domaines autorisés**, ajouter `mart123z.github.io`.
3. Publier les règles à la main : copier le contenu de [`firestore.rules`](../firestore.rules) dans
   **Firestore Database › Règles**, puis **Publier** (à refaire si ce fichier change).

La connexion par e-mail marche partout. La connexion Google peut échouer dans l’application installée sur iPhone :
c’est la limite de GitHub Pages, que l’adresse en `firebaseapp.com` (étape 5) n’a pas.

## En cas de problème

| Message | Que faire |
| --- | --- |
| « Familist n’est pas encore relié à Firebase » | `src/config.js` contient encore `A_REMPLIR` (étape 2). |
| « Accès refusé par les règles Firestore » | Les règles ne sont pas publiées : relancez la mise en ligne (étape 5). |
| « Cette méthode de connexion n’est pas activée » | Étape 3. |
| « Ce site n’est pas autorisé dans Firebase » | Ajoutez l’adresse du site dans Authentication › Paramètres › Domaines autorisés. |
| La mise en ligne échoue avec « Permission denied » | Vérifiez les trois rôles de l’étape 5.3. |

## Pour les développeurs

```bash
npm ci
npm run emulators          # émulateurs Firebase (Java 25 nécessaire), dans un premier terminal
npm run dev:emu            # l'application sur http://localhost:5173, reliée aux émulateurs
npm run test:rules         # tests des règles de sécurité
npm run test:e2e           # parcours complet à deux personnes dans Chromium (Playwright)
npm run test:drive         # Google Drive de bout en bout, avec un faux Google
npm run build              # version de production dans dist/
```
