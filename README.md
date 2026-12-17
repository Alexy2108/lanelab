# Lanelab

Tes fiches de matchups League of Legends, lisibles en 20 secondes sur ton téléphone.

Pour chaque matchup : un verdict, trois consignes, le danger, ta fenêtre, ton setup. Un **mode en game**
avec les chronos des sorts d'invocateur adverses. Des guides de champion, des fondamentaux, une aide à la
draft, une checklist d'après-game, un quiz de révision et le suivi de tes résultats.

L'app s'installe sur l'écran d'accueil et fonctionne **hors ligne** après la première visite.
Aucun compte, aucun serveur : tes données restent sur ton appareil (export et import dans Réglages).

Site : <https://alexy2108.github.io/lanelab/>

## Lancer le projet

Il faut Node 22.18 ou plus récent.

```bash
npm install
npm run dev          # serveur de développement (brouillons inclus, badge « Brouillon »)
npm run build        # build de production dans dist/ (brouillons exclus)
npm run preview      # sert dist/ sur http://localhost:4173/lanelab/
```

| Commande | Rôle |
|---|---|
| `npm test` | Tests unitaires (état et fusion, chronos, quiz, recherche, draft, pipeline de données, contrastes des thèmes) |
| `npm run lint` | Oxlint |
| `npm run validate` | Vérifie tout le contenu de `data/` contre le schéma |
| `npm run data` | Régénère les données lues par l'app (fait automatiquement avant `dev`, `build` et `test`) |
| `npm run sync` | Met à jour `data/game/*` et les icônes depuis Data Dragon (converties en WebP) |
| `npm run icons` | Régénère l'icône de l'app dans `public/icons/` |

Variables utiles :

- `LANELAB_DRAFTS=1 npm run build` : inclut les contenus marqués `"draft": true` dans un build de production.
- `LANELAB_BASE=/autre/ npm run build` : change le chemin de base (par défaut `/lanelab/` en production, `/` en dev).
- `LANELAB_DATA=/chemin/vers/data npm run data` : lit le contenu ailleurs que dans `data/` (pour tester).

### Vérifier le rendu

Trois scripts pilotent Chrome avec Playwright sur le build servi par `npm run preview`.
Playwright n'est pas une dépendance du projet : indique où il est installé avec `PLAYWRIGHT_PATH`
(et Chrome avec `CHROME_PATH`) si les chemins par défaut ne conviennent pas.

```bash
LANELAB_DRAFTS=1 npm run build && npm run preview &
npm run shots            # captures de chaque écran, mobile et bureau (--themes=sombre,clair, --narrow, --large)
npm run smoke            # parcours complet : fiche, résultat, chronos, quiz, export et import
npm run check:offline    # service worker actif, puis tout fonctionne sans réseau
```

## Organisation

```
data/            tout le contenu, en JSON (voir data/README.md)
scripts/         validation, pipeline de données, synchro Data Dragon, icônes, vérifications
src/data/        schéma du contenu (zod, jamais dans le bundle) et types des données générées
src/lib/         logique pure et testée : état, chronos, quiz, recherche, draft, routes
src/app/         stockage local, contenu généré, routeur par hash, service worker
src/components/  icônes, portraits, éléments d'interface
src/pages/       un fichier par écran
src/styles/      thèmes (variables CSS) et styles, sans framework
```

### Le contenu

Tout ce que l'app affiche vient de `data/`. Le format, les règles de rédaction et la marche à suivre
pour ajouter une fiche sont dans [`data/README.md`](data/README.md).

`scripts/build-data.ts` lit `data/`, écarte les fichiers illisibles ou invalides (avec un avertissement,
sans faire échouer le build) et écrit deux copies identiques :

- `src/generated/` : importé par l'app (un petit index chargé au démarrage, un lot par champion chargé à la demande) ;
- `public/data/` : les mêmes JSON, servis tels quels, pour un futur overlay PC ou tout autre outil.

Un contenu marqué `"draft": true` n'apparaît qu'en développement, ou avec `LANELAB_DRAFTS=1`.
L'app ne plante jamais sur un contenu absent : une fiche manquante affiche « Bientôt ».

### Les JSON de `public/data/`

Publiés sous `https://alexy2108.github.io/lanelab/data/`. Les types exacts sont dans
[`src/data/app-types.ts`](src/data/app-types.ts) et [`src/data/schema.ts`](src/data/schema.ts).

| Fichier | Contenu |
|---|---|
| `index.json` | `patch`, `ddragon`, `mine` (mes 6 champions et leur rôle), `champions` (id Data Dragon, nom français, classes), `pools` (champions joués par rôle), `sheets` (une entrée par fiche : `me`, `enemy`, `role`, `difficulty`, `verdict`, `patch`), `guides`, `lessons`, `summoners`, `items`, `runes`, `sources`, `images` (icônes présentes dans le build, servies sous `img/<type>/<id>.webp`) |
| `champions/<Id>.json` | Tout sur un de mes champions : `guide` complet, `sheets` (fiches complètes), `stats` (winrates relevés), `kits` (sorts, cooldowns et descriptions de mon champion et de chaque adversaire qui a une fiche ; `icons` liste les touches dont l'icône existe, servie sous `img/spells/<Id>-<touche>.webp`) |
| `learn.json` | `lessons` complètes, `draft` (aide à la draft), `postgame` (checklist d'après-game) |
| `game.json` | Données de jeu complètes : `champions`, `kits` de tous les champions, `items`, `runes`, `summoners`, `pools` |

Chaque fichier porte `"schema": 1`. Ce numéro changera si une forme devient incompatible.
Ces JSON ne sont pas mis en cache par le service worker : l'app lit ses propres copies.

### Les données personnelles

Parties, favoris, progression du quiz et bilans sont dans `localStorage` (`lanelab:state`), dans une forme
prête pour une future synchro téléphone + PC : identifiants stables, `updatedAt` sur chaque
enregistrement, suppressions gardées comme pierres tombales. La fusion est une fonction pure,
`mergeStates(a, b)` dans [`src/lib/state.ts`](src/lib/state.ts) ; l'import d'un fichier l'utilise déjà.
Le thème, la taille du texte et les chronos sont propres à l'appareil et ne sont ni exportés ni fusionnés.

### Les chronos

Les cooldowns des sorts d'invocateur viennent de `data/game/summoners.json`. Les valeurs de secours et la
hâte (Bottes de lucidité, rune Savoir cosmique) sont des constantes nommées dans un seul fichier,
[`src/lib/summoners.ts`](src/lib/summoners.ts) : **à vérifier à chaque patch**.

## Déploiement

Le site est publié sur GitHub Pages depuis la branche `gh-pages` (réglages du dépôt : Pages, source
« Deploy from a branch », branche `gh-pages`, dossier racine) :

```bash
npm run build && bash scripts/publish-pages.sh
```

Les données et icônes officielles de Riot (`data/game/`, `public/img/`) sont dans le dépôt. Pour les
mettre à jour après un patch : `npm run sync` en local, ou le workflow manuel « Synchroniser les données
Riot » (onglet Actions), qui enregistre le résultat sur `main`. Sans icônes, l'app affiche des initiales
à la place des portraits.

Les icônes sont précachées par le service worker, donc téléchargées dès la première visite : la synchro
convertit chaque PNG de Riot en WebP, à la taille utile pour l'app (128 px pour les portraits, 64 px pour
les objets, runes et sorts d'invocateur, voir [`scripts/images.ts`](scripts/images.ts)), soit environ
1 Mo en tout. Elle supprime aussi de `public/img/` les fichiers qui ne correspondent plus à
rien (ancien format, objet retiré du jeu). `public/img/versions.json` retient la version Data Dragon de
chaque type d'icônes : quand elle change, la synchro retélécharge tout le type (une icône de champion peut
changer d'un patch à l'autre). Après un changement de taille ou de qualité, relancer
`npm run sync -- --icons-only --force` ; `npm run sync -- --convert` convertit sans réseau des PNG
déposés à la main dans `public/img/`.

Exception : les icônes des sorts et passifs des champions (`public/img/spells/`, 865 fichiers de 64 px)
ne sont pas précachées. Le service worker les garde à la première lecture (cache-first) ; tant qu'une
icône manque, l'app affiche la touche du sort (Q, W, E, R, P).

## Mentions

Lanelab n'est pas approuvé par Riot Games et ne reflète pas les opinions de Riot Games ni de quiconque impliqué officiellement dans la production ou la gestion des propriétés de Riot Games. Riot Games et toutes les propriétés associées sont des marques commerciales ou des marques déposées de Riot Games, Inc.
