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
- `src/data/mots.json` : dictionnaire de 5 054 mots rares (voir « Crédits et licences »)
- `src/stockage.ts` : historique et mots déjà joués, stockés sur le téléphone

## Crédits et licences

- Les définitions de `src/data/mots.json` proviennent du [Wiktionnaire](https://fr.wiktionary.org/) (contributeurs du Wiktionnaire), sous licence [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.fr). Elles ont été nettoyées et parfois raccourcies (première définition retenue, mise en forme). Le fichier `src/data/mots.json` est donc lui-même distribué sous CC BY-SA 4.0.
- La sélection des mots rares s'appuie sur les fréquences de [wordfreq](https://github.com/rspeer/wordfreq) (données CC BY-SA 4.0) et sur la liste de mots du dictionnaire Hunspell français [`dictionary-fr`](https://www.npmjs.com/package/dictionary-fr) (MPL-2.0), utilisés seulement pour le tri.
