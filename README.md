# Le jeu du dictionnaire

Jeu de bluff lexical pour téléphone : un Maître choisit un mot rare, les autres inventent de fausses définitions, puis chacun tente de trouver la vraie.

**Jouer :** https://jbalatac.github.io/prj-ljdd/

Le jeu s'installe comme une appli (PWA) depuis le navigateur du téléphone, sans passer par un store.

## Modes

- **Un seul téléphone** : on se passe le téléphone, fonctionne hors ligne. ✅
- **En ligne** : chacun sur son téléphone, à distance, via Firebase. 🚧 en cours

## Développement

```bash
npm install
npm run dev      # serveur local
npm run build    # version de production dans dist/
```

Chaque envoi sur `main` met le site en ligne automatiquement (GitHub Actions → GitHub Pages).

## Structure

- `src/game/` : règles du jeu (mélange, calcul des points), sans interface
- `src/ecrans/` : écrans React
- `src/data/mots.json` : dictionnaire (provisoire, 74 mots ; à remplacer par une liste issue du Wiktionnaire)
- `src/stockage.ts` : historique et mots déjà joués, stockés sur le téléphone
