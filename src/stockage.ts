import type { PartieArchivee } from './game/types'
import { cleNom } from './game/logique'

// Le stockage du navigateur peut être indisponible (navigation privée, etc.) : on ne plante jamais.
function lire<T>(cle: string, defaut: T): T {
  try {
    const v = localStorage.getItem(cle)
    return v ? (JSON.parse(v) as T) : defaut
  } catch {
    return defaut
  }
}
function ecrire(cle: string, valeur: unknown) {
  try {
    localStorage.setItem(cle, JSON.stringify(valeur))
  } catch {
    /* ignoré */
  }
}

const CLE_HISTO = 'ljdd_historique'
const CLE_MOTS = 'ljdd_mots_joues'

export function chargerHistorique(): PartieArchivee[] {
  return lire<PartieArchivee[]>(CLE_HISTO, [])
}
export function ajouterPartie(p: PartieArchivee) {
  ecrire(CLE_HISTO, [p, ...chargerHistorique()].slice(0, 100))
}

/** Mots déjà joués sur ce téléphone, pour ne pas les reproposer. */
export function motsJoues(): Set<string> {
  return new Set(lire<string[]>(CLE_MOTS, []))
}
export function marquerMotJoue(mot: string) {
  const s = motsJoues()
  s.add(cleNom(mot))
  ecrire(CLE_MOTS, [...s])
}
export function oublierMotsJoues() {
  ecrire(CLE_MOTS, [])
}
