import brut from './mots.json'
import type { Mot } from '../game/types'
import { lettreDe } from '../game/logique'

export const MOTS: Mot[] = brut as Mot[]

/** Mots regroupés par lettre (sans accent), seulement les lettres non vides, triées. */
export function parLettre(mots: Mot[]): [string, Mot[]][] {
  const m = new Map<string, Mot[]>()
  for (const x of mots) {
    const l = lettreDe(x.mot)
    if (!m.has(l)) m.set(l, [])
    m.get(l)!.push(x)
  }
  return [...m.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([l, t]) => [l, t.sort((a, b) => a.mot.localeCompare(b.mot, 'fr'))])
}

/** Conseils d'écriture selon la nature grammaticale du mot. */
export const CONSEILS: Record<string, string> = {
  'n.m.': 'Commencez par : « Terme désignant… » ou « Instrument servant à… »',
  'n.f.': 'Commencez par : « Qualité de ce qui… » ou « Action de… »',
  'n.f.pl.': 'Commencez par : « Ensemble de… » ou « Série de… »',
  'adj.': 'Décrivez une qualité : « Qui présente les caractères de… »',
  'v.t.': 'Commencez par : « Soumettre à l’action de… » ou « Rendre… »',
  'v.i.': 'Commencez par : « Se dit du fait de… » ou « Action de… »',
  'n.': 'Commencez par : « Personne qui… » ou « Celui qui… »',
  'v.': 'Commencez par un verbe : « Rendre… », « Mettre en… » ou « Se livrer à… »',
  'adv.': 'Décrivez une manière : « D’une façon… » ou « Avec… »',
  'interj.': 'Décrivez l’usage : « Exclamation marquant… » ou « Cri pour… »',
}
