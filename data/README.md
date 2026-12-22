# Données Lanelab

Tout le contenu de l'app vit ici, en JSON, séparé du code. L'app le charge tel quel,
et un futur overlay PC pourra lire les mêmes fichiers.

Le format exact de chaque fichier est défini dans [`src/data/schema.ts`](../src/data/schema.ts).
Après chaque modification :

```bash
npm run validate                                      # tout vérifier
npm run validate -- data/matchups/Katarina/Ahri.json  # un seul fichier
npm run validate -- --strict                          # refuse aussi les brouillons et les avertissements
```

## Organisation

| Dossier | Contenu |
|---|---|
| `game/champions.json` | Tous les champions (id Data Dragon, nom français, classes) |
| `game/kits/<Id>.json` | Sorts de chaque champion : noms français officiels et cooldowns (Data Dragon) |
| `game/items.json`, `game/runes.json`, `game/summoners.json` | Objets, runes et sorts d'invocateur du patch |
| `game/pools.json` | Champions réellement joués en mid, ADC et support, triés par taux de pick |
| `guides/<Id>.json` | Guide d'un de mes champions : runes, builds, combos, plan de jeu |
| `otp/<Id>.json` | Ce que jouent les OTP d'un de mes champions : chiffres, joueurs, règles de build selon la game |
| `matchups/<Moi>/<Adversaire>.json` | Fiche de matchup mid |
| `matchups/<Moi>/adc-<Adversaire>.json` | Fiche botlane contre un ADC |
| `matchups/<Moi>/support-<Adversaire>.json` | Fiche botlane contre un support |
| `stats/<Moi>.json` | Winrates par matchup relevés sur un site de stats |
| `learn/lessons/<id>.json` | Fondamentaux |
| `learn/draft.json`, `learn/postgame.json` | Aide à la draft, checklist d'après-game |
| `sources.json` | Toutes les sources citées (feuilles de matchups, guides, stats) |

Les champions sont toujours désignés par leur **id Data Dragon** (`MonkeyKing` pour Wukong,
`KSante`, `Leblanc`, `Kaisa`, `Velkoz`…). La liste fait foi : `game/champions.json`.

## Une fiche de matchup

Une fiche a deux étages.

**L'essentiel** se lit en 20 secondes, en champ select ou pendant un temps mort :
`verdict`, `keys` (exactement 3 consignes), `danger`, `window`, `setup`.

**Le détail** sert à réviser entre deux games ou après une défaite :
`phases`, `trading`, `killWindow`, `enemyPlan`, `track`, `mistakes`, `quiz`.

- `difficulty` va de 1 (facile) à 5 (très dur), du point de vue de mon champion.
  3 veut dire « skill matchup ».
- `setup.runes`, `setup.start` et `setup.build` sont des **ids définis dans le guide**
  du champion (`guides/<Moi>.json`). Pour changer un build au prochain patch, on modifie
  le guide une fois, pas 60 fiches. Un ajustement propre au matchup va dans
  `buildNote` ou `runesNote`.
- `track` liste 1 à 3 sorts adverses à surveiller, par touche (`P`, `Q`, `W`, `E`, `R`).
  L'app affiche elle-même le nom français et le cooldown depuis `game/kits`.

## Les règles d'OTP

`otp/<Id>.json` nourrit la page « Build selon la game » (`src/lib/plan.ts`). Une règle dit
**quand** elle s'applique et ce qu'elle **change** :

- `when` (une situation : `tanks`, `dive`, `cc`, `heal`, `ahead`…) ou `enemies` (des champions précis) ;
- `build`, `runes`, `start`, `item` avec sa place `at`, `boots` ou `summoner`. Sans rien de tout ça,
  la règle est un simple conseil ;
- `builds` limite la règle à certains builds du guide ;
- `basis: "otp"` si des OTP le font vraiment (avec `sources`), `"logic"` si c'est un conseil général :
  l'app le dit alors en toutes lettres.

**L'ordre compte** : la première règle qui vise une place la garde. Deux objets interdits ensemble
(`EXCLUSIVE_ITEMS`) ne sont jamais proposés tous les deux, donc la règle de l'anti-soin passe avant
celle de la pénétration d'armure.

Les situations se lisent dans les traits de `learn/draft.json` (`champions`, `damage`).

## Règles de rédaction

1. **Français, tutoiement, ton direct.** Phrases courtes, à l'impératif quand c'est une consigne.
   Le vocabulaire est celui d'un joueur français : trade, all-in, vague, freeze, roam, gank, cooldown.
2. **Une consigne = une action.** « Reste derrière tes sbires » plutôt que « fais attention à son contrôle ».
   Chaque puce doit pouvoir s'appliquer dans la game suivante.
3. **Spécifique au matchup.** Si la phrase marche contre n'importe quel champion, elle n'a rien à faire
   dans la fiche (elle va dans le guide ou dans les fondamentaux).
4. **Noms officiels français** pour les sorts et les objets, avec la touche entre parenthèses à la
   première mention : « Charme (E) ». Les noms viennent de `game/kits` et `game/items.json`.
   L'app remplace ces noms par la touche suivie du nom, partout où elle les reconnaît (`src/lib/spells.ts`) :
   un nom raccourci ou mal écrit n'affichera pas sa touche.
5. **Aucun chiffre inventé.** Un cooldown, une portée ou un niveau précis n'apparaît que s'il vient de
   `game/kits` ou d'une source citée. Dans le doute, décris sans chiffre (« long cooldown »).
6. **Rien de recopié.** Les sources servent à vérifier les faits et à comparer les avis. Le texte est
   toujours réécrit, et chaque source utilisée est listée dans `sources`.
7. **Respecte les longueurs** du schéma. L'essentiel doit tenir sur un écran de téléphone.
8. Pas de tiret cadratin, pas de point-virgule en fin de puce, pas d'émojis.

## Mettre à jour pour un nouveau patch

1. Régénérer `game/` depuis Data Dragon (`npm run sync`).
2. Revoir les `runePages`, `starts` et `builds` de chaque guide.
3. Relire les fiches des champions modifiés par le patch, puis changer leur champ `patch`.
