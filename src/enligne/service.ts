/**
 * Point d'entrée du mode en ligne : choisit la base (Firebase, ou la fausse base
 * de test avec ?faux=1 en développement) et regroupe les opérations de haut niveau.
 */
import { actionRejoindre, donneesNouvellePartie, genererCode, normaliser } from './deroule'
import { ErreurEnLigne, type ServiceEnLigne } from './types'

/** ?faux=1 n'existe qu'en développement (npm run dev) : jamais dans le site publié. */
export function modeFaux(): boolean {
  return import.meta.env.DEV && new URLSearchParams(location.search).has('faux')
}

export async function obtenirService(): Promise<ServiceEnLigne> {
  if (import.meta.env.DEV && modeFaux()) {
    const { creerServiceFauxNavigateur } = await import('./serviceFaux')
    return creerServiceFauxNavigateur(Number(new URLSearchParams(location.search).get('vitesse')) || 1)
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new ErreurEnLigne('Pas de connexion Internet : le jeu en ligne n’est pas disponible.')
  try {
    const { connecterFirebase } = await import('./serviceFirebase')
    return await connecterFirebase()
  } catch (e) {
    if (e instanceof ErreurEnLigne) throw e
    // Le module lui-même n'a pas pu être téléchargé (hors ligne, mise à jour…).
    throw new ErreurEnLigne('Le jeu en ligne n’a pas pu se charger. Vérifiez votre connexion Internet.')
  }
}

export async function creerPartie(s: ServiceEnLigne, nom: string, dureeRedac: number): Promise<string> {
  const donnees = donneesNouvellePartie(s.uid, nom, dureeRedac)
  for (let essai = 0; essai < 8; essai++) {
    const code = genererCode()
    if (await s.creer(code, donnees)) return code
  }
  throw new ErreurEnLigne('Impossible de créer la partie pour le moment. Réessayez.')
}

export async function rejoindrePartie(s: ServiceEnLigne, code: string, nom: string): Promise<void> {
  const brut = await s.lire(code)
  if (!brut) throw new ErreurEnLigne(`Aucune partie ne porte le code ${code}.`)
  const p = normaliser(code, brut)
  await s.maj(code, actionRejoindre(p, s.uid, nom))
}

// ─── Mémoire de la partie en cours (pour la retrouver après un rechargement) ───

const CLE = 'ljdd_partie_en_ligne'

export function memoriserCode(code: string | null) {
  for (const st of [() => sessionStorage, () => localStorage]) {
    try {
      // En mode test, les onglets partagent localStorage : on s'en tient à sessionStorage.
      if (modeFaux() && st() === localStorage) continue
      if (code) st().setItem(CLE, code)
      else st().removeItem(CLE)
    } catch {
      /* stockage indisponible : tant pis, pas de reprise automatique */
    }
  }
}

export function codeMemorise(): string | null {
  for (const st of [() => sessionStorage, () => localStorage]) {
    try {
      if (modeFaux() && st() === localStorage) continue
      const c = st().getItem(CLE)
      if (c) return c
    } catch {
      /* ignoré */
    }
  }
  return null
}
