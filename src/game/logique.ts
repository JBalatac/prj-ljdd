import type { Definition } from './types'

/** Mélange de Fisher-Yates : chaque ordre a la même probabilité. Ne modifie pas l'entrée. */
export function melanger<T>(entree: readonly T[]): T[] {
  const t = [...entree]
  for (let i = t.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[t[i], t[j]] = [t[j], t[i]]
  }
  return t
}

export function nouvelId(): string {
  return Math.random().toString(36).slice(2, 10)
}

/**
 * Points d'une manche :
 * - trouver la vraie définition : +2
 * - chaque vote reçu sur sa fausse définition : +1
 * - le Maître : +1 par votant qui ne trouve pas la vraie
 */
export function calculerPoints(
  defs: readonly Definition[],
  maitreId: string,
  votantIds: readonly string[],
): Record<string, number> {
  const pts: Record<string, number> = { [maitreId]: 0 }
  votantIds.forEach((id) => (pts[id] = 0))
  for (const d of defs) {
    if (d.auteurId === null) {
      d.votes.forEach((v) => (pts[v] = (pts[v] ?? 0) + 2))
      pts[maitreId] += votantIds.length - d.votes.length
    } else {
      pts[d.auteurId] = (pts[d.auteurId] ?? 0) + d.votes.length
    }
  }
  return pts
}

/** Clé de comparaison des prénoms : sans accents, casse ni espaces superflus. */
export function cleNom(nom: string): string {
  return nom.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')
}

/** Première lettre sans accent, en majuscule (É → E). */
export function lettreDe(mot: string): string {
  const l = mot.normalize('NFD').replace(/[̀-ͯ]/g, '').charAt(0).toUpperCase()
  return l === 'Œ' ? 'O' : l === 'Æ' ? 'A' : l
}

export function pluriel(n: number, mot: string): string {
  return `${n} ${mot}${Math.abs(n) > 1 ? 's' : ''}`
}
