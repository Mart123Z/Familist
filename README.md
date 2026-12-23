# Familist

Courses, tâches et menus partagés en famille. Application web installable sur l’écran d’accueil (PWA), sans App Store.

- **Courses** : « À acheter » pour le magasin, « Catalogue » pour remplir la liste (232 produits de départ, par magasin et rayon).
  « Pas trouvé » garde un produit pour la prochaine fois, « Terminer les courses » vide le reste de la liste.
- **Tâches** : listes Famille, Perso et Pro (renommables, on peut en ajouter), catégories, échéance, personne qui s’en occupe,
  étapes, notes, photos, commentaires, archives, tri par catégorie, date ou personne ;
  dans chaque catégorie, les tâches suivent l’ordre fait à la main ou leur échéance. Perso et Pro sont privées ; une tâche peut être partagée avec la famille.
- **Repas** : le menu de la semaine (midi et soir) et les **plats** de la famille, avec ingrédients et recette.
  En écrivant un repas, les plats déjà enregistrés s’affichent sous le champ ; le bouton « i » ouvre leurs ingrédients et leur recette.
- **Famille** : comptes personnels (e-mail ou Google), code familial pour rejoindre, couleur de chacun, thème clair ou sombre,
  taille de l’interface (très petite, petite, normale, très grande) gardée par compte et par appareil.
- **Sauvegarde** : dans l’onglet Famille, « Exporter mes tâches » crée un JSON complet (réimportable) ou un PDF à lire ou imprimer.
  « Importer » reconnaît une sauvegarde Familist ou l’export de l’ancienne application, et n’écrase jamais une tâche existante.
- **Google Drive** (facultatif) : chacun garde ses photos en pleine qualité dans son propre Drive, rangées par liste ; un dossier est partagé
  avec les membres de la famille, un autre avec personne. Une sauvegarde y est ajoutée chaque semaine.
- Fonctionne hors ligne et se synchronise au retour du réseau.

**Mise en ligne : voir [docs/INSTALLATION.md](docs/INSTALLATION.md).**

## Technique

- [Preact](https://preactjs.com) + [Vite](https://vite.dev), `vite-plugin-pwa` pour l’installation et le hors-ligne.
- Firebase : Authentication (e-mail, Google), Firestore (cache local persistant), Hosting.
- Sécurité : [`firestore.rules`](firestore.rules), testées dans [`tests/rules.test.js`](tests/rules.test.js).

```
src/
  config.js          configuration Firebase à remplir
  data/catalog.js    catalogue de départ
  lib/               Firebase, état partagé, écritures, utilitaires
  screens/           écrans (Compte, Famille, Courses, Menus, Tâches…)
  ui/                composants communs et icônes
```

### Données Firestore

| Chemin | Contenu |
| --- | --- |
| `users/{uid}` | prénom, couleur, famille, listes privées, thème |
| `codes/{code}` | famille correspondant à un code |
| `families/{fid}` | administrateur, code, listes de la famille |
| `families/{fid}/members/{uid}` | membres (prénom, couleur, rôle) |
| `families/{fid}/items`, `/shops`, `/menus/{date}` | courses, magasins et rayons, menus |
| `families/{fid}/dishes/{id}` | plats : nom `n`, ingrédients `ing`, recette `r`, personnes `p`, auteur `by` |
| `tasks/{id}` | toutes les tâches ; `vis: "family"` si elles sont dans une liste famille ou partagées |
