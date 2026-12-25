# LaneLab Overlay (prototype Windows)

Affiche la fiche de matchup LaneLab par-dessus League of Legends.

## Périmètre

Le panneau ne montre que du contenu connu avant la partie, ce que Riot accepte pour un overlay. Le build s'adapte aux dix
champions, visibles dès l'écran de chargement, puis ne bouge plus. Ne pas y ajouter :
chronos (même manuels) de sorts ou de sorts d'invocateur, alertes de niveau, conseils selon l'or, les objets ou le score.
Dès que l'app sert à d'autres joueurs, elle doit être enregistrée chez Riot.

L'app lit deux adresses de l'API locale du jeu (`activeplayername`, `playerlist`) et n'y garde que champion, équipe et
poste. Aucune lecture mémoire, aucune injection, aucun crochet clavier.

## Forme

Pendant la partie, trois blocs d'icônes (`ui/Blocks.tsx`), un par question. La fiche (`ui/Sheet.tsx`) s'ouvre quand le matchup est
reconnu, puis se replie. `ui/Screen.tsx` place le tout, sur le jeu comme dans l'aperçu des réglages. Avant d'ajouter un élément :
une seule question par bloc, une icône plutôt qu'un mot, et rien qui bouge pendant la partie.

## Construire

```bash
npm install && (cd overlay && npm install && npx install-electron)
npm run overlay:build
xvfb-run -a node scripts/smoke-overlay.mjs   # parcours complet avec une fausse partie
npm run overlay:package                      # app Windows dans overlay/release/
```

`detect.ts` reconnaît le matchup, `advice.ts` prépare build, ordre des sorts et set d'objets (purs, testés), `main.ts` interroge le jeu et place les fenêtres, `ui/` réutilise les
composants du site.
