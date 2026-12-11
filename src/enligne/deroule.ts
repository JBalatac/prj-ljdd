/**
 * Déroulé d'une partie en ligne : fonctions pures, sans Firebase.
 * Chaque action renvoie la liste des écritures à faire sous /parties/$code ;
 * transitionHote() est la machine à états exécutée par le téléphone de l'hôte.
 */
import { calculerPoints, cleNom, melanger } from '../game/logique'
import type { Definition, MancheJouee } from '../game/types'
import { ErreurEnLigne, HEURE_SERVEUR, type Ecritures, type JoueurEnLigne, type MancheEnLigne, type PartieEnLigne, type PhaseEnLigne } from './types'

export const MIN_JOUEURS = 3
export const MAX_JOUEURS = 10
export const DUREE_VOTE = 120 // secondes
export const DUREES_REDAC = [180, 300, 600]
export const MAX_TEXTE = 300
/** Délai laissé après la fin du minuteur pour que les derniers envois arrivent. */
export const GRACE_MS = 1500
/** L'hôte déconnecté depuis plus longtemps que ça est remplacé. */
export const DELAI_REPRISE_HOTE_MS = 8000

// Sans I, L, O : trop faciles à confondre avec 1 et 0.
export const ALPHABET_CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ'

export function genererCode(alea: () => number = Math.random): string {
  let c = ''
  for (let i = 0; i < 4; i++) c += ALPHABET_CODE[Math.floor(alea() * ALPHABET_CODE.length)]
  return c
}

/** Nettoie une saisie de code : majuscules, sans espaces ; renvoie '' si invalide. */
export function nettoyerCode(s: string): string {
  const c = s.trim().toUpperCase().replace(/\s+/g, '')
  return new RegExp(`^[${ALPHABET_CODE}]{4}$`).test(c) ? c : ''
}

/** Clé de prénom utilisable comme clé Firebase (interdits : . # $ [ ] /). */
export function cleNomFirebase(nom: string): string {
  return cleNom(nom).replace(/[.#$[\]/]/g, '_') || '_'
}

// ─── Lecture des données brutes ───

function enTableau<T>(x: unknown): T[] {
  if (Array.isArray(x)) return x.filter((v) => v !== undefined && v !== null) as T[]
  if (x && typeof x === 'object')
    return Object.keys(x)
      .sort((a, b) => +a - +b)
      .map((k) => (x as Record<string, T>)[k])
      .filter((v) => v !== undefined && v !== null)
  return []
}

function enObjet<T>(x: unknown): Record<string, T> {
  return x && typeof x === 'object' ? (x as Record<string, T>) : {}
}

/** Remet d'aplomb une partie lue dans la base (tableaux, champs absents). */
export function normaliser(code: string, brut: Record<string, unknown>): PartieEnLigne {
  const m = brut.m as Record<string, unknown> | undefined
  const archives = enTableau<Record<string, unknown>>(brut.archives).map(
    (a): MancheJouee => ({
      maitre: String(a.maitre ?? '?'),
      mot: String(a.mot ?? ''),
      nature: String(a.nature ?? ''),
      defs: enTableau<Record<string, unknown>>(a.defs).map((d) => ({
        auteur: typeof d.auteur === 'string' ? d.auteur : null,
        texte: String(d.texte ?? ''),
        votes: enTableau<string>(d.votes),
      })),
    }),
  )
  return {
    code,
    hote: String(brut.hote ?? ''),
    creeLe: Number(brut.creeLe ?? 0),
    dureeRedac: Number(brut.dureeRedac ?? 300),
    phase: (brut.phase as PhaseEnLigne) ?? 'attente',
    manche: Number(brut.manche ?? 0),
    manchesMax: Number(brut.manchesMax ?? 0),
    ordre: enTableau<string>(brut.ordre),
    joueurs: enObjet<JoueurEnLigne>(brut.joueurs),
    noms: enObjet<string>(brut.noms),
    scores: enObjet<number>(brut.scores),
    archives,
    m: m
      ? {
          ...(m as unknown as MancheEnLigne),
          defs: enObjet<string>(m.defs),
          lus: enObjet<boolean>(m.lus),
          votes: enObjet<number>(m.votes),
          points: enObjet<number>(m.points),
          lecture: enTableau(m.lecture),
        }
      : null,
  }
}

// ─── Petites questions sur l'état ───

export const nomDe = (p: PartieEnLigne, uid: string) => p.joueurs[uid]?.nom ?? '?'
export const estConnecte = (p: PartieEnLigne, uid: string) => p.joueurs[uid]?.connecte === true

/** Joueurs autres que le Maître, dans l'ordre de passage. */
export function nonMaitres(p: PartieEnLigne): string[] {
  return p.ordre.filter((id) => id !== p.m?.maitre)
}

/** Fin de la phase en cours (heure serveur), ou null si pas de minuteur. */
export function finDePhase(p: PartieEnLigne): number | null {
  if (!p.m?.duree || !p.m.debut) return null
  return p.m.debut + p.m.duree * 1000
}

/** Mots déjà joués dans cette partie (clés cleNom), à exclure du choix. */
export function motsDeLaPartie(p: PartieEnLigne): string[] {
  return p.archives.map((a) => cleNom(a.mot))
}

/** Joueurs triés par score cumulé (même forme que le mode local). */
export function classement(p: PartieEnLigne): { nom: string; pts: number }[] {
  const ids = p.ordre.length ? p.ordre : Object.keys(p.joueurs)
  return ids.map((id) => ({ nom: nomDe(p, id), pts: p.scores[id] ?? 0 })).sort((a, b) => b.pts - a.pts)
}

/** Joueur connecté arrivé le premier : il devient hôte si l'hôte disparaît. */
export function successeurHote(p: PartieEnLigne): string | null {
  const candidats = Object.entries(p.joueurs)
    .filter(([id, j]) => j.connecte && id !== p.hote)
    .sort(([a, x], [b, y]) => x.arrivee - y.arrivee || a.localeCompare(b))
  return candidats[0]?.[0] ?? null
}

// ─── Actions des joueurs ───

export function donneesNouvellePartie(uid: string, nom: string, dureeRedac: number): Record<string, unknown> {
  const n = verifierNom(nom)
  return {
    hote: uid,
    creeLe: HEURE_SERVEUR,
    dureeRedac,
    phase: 'attente',
    manche: 0,
    manchesMax: 0,
    joueurs: { [uid]: { nom: n, arrivee: HEURE_SERVEUR, connecte: true } },
    noms: { [cleNomFirebase(n)]: uid },
  }
}

function verifierNom(nom: string): string {
  const n = nom.trim().replace(/\s+/g, ' ').slice(0, 20)
  if (!n) throw new ErreurEnLigne('Indiquez votre prénom.')
  return n
}

/** Entrée d'un joueur dans la salle d'attente (ou retour d'un joueur déjà inscrit). */
export function actionRejoindre(p: PartieEnLigne, uid: string, nom: string): Ecritures {
  if (p.joueurs[uid]) return { [`joueurs/${uid}/connecte`]: true } // il revient
  if (p.phase !== 'attente') throw new ErreurEnLigne('Cette partie a déjà commencé : on ne peut plus la rejoindre.')
  if (Object.keys(p.joueurs).length >= MAX_JOUEURS) throw new ErreurEnLigne(`La partie est complète (${MAX_JOUEURS} joueurs au maximum).`)
  const n = verifierNom(nom)
  const cle = cleNomFirebase(n)
  const pris = Object.values(p.joueurs).some((j) => cleNom(j.nom) === cleNom(n)) || (p.noms[cle] && p.noms[cle] !== uid)
  if (pris) throw new ErreurEnLigne(`Quelqu’un s’appelle déjà « ${n} ». Ajoutez une initiale pour vous distinguer.`)
  return {
    [`joueurs/${uid}`]: { nom: n, arrivee: HEURE_SERVEUR, connecte: true },
    [`noms/${cle}`]: uid,
  }
}

/** Un joueur quitte la salle d'attente : on libère sa place et son prénom. */
export function actionQuitterAttente(p: PartieEnLigne, uid: string): Ecritures {
  const j = p.joueurs[uid]
  if (!j || p.phase !== 'attente') return {}
  return { [`joueurs/${uid}`]: null, [`noms/${cleNomFirebase(j.nom)}`]: null }
}

export function peutLancer(p: PartieEnLigne): boolean {
  return Object.values(p.joueurs).filter((j) => j.connecte).length >= MIN_JOUEURS
}

/** L'hôte lance la partie : ordre des Maîtres tiré au sort, une manche par joueur. */
export function actionLancer(p: PartieEnLigne, uid: string): Ecritures {
  if (uid !== p.hote) throw new ErreurEnLigne('Seul l’hôte peut lancer la partie.')
  if (!peutLancer(p)) throw new ErreurEnLigne(`Il faut au moins ${MIN_JOUEURS} joueurs connectés.`)
  const ordre = melanger(Object.keys(p.joueurs).filter((id) => p.joueurs[id].connecte))
  const absents = Object.keys(p.joueurs).filter((id) => !ordre.includes(id))
  const e: Ecritures = {
    phase: 'choix',
    manche: 1,
    manchesMax: ordre.length,
    ordre,
    scores: Object.fromEntries(ordre.map((id) => [id, 0])),
    archives: null,
    m: { maitre: ordre[0], debut: HEURE_SERVEUR },
  }
  // Les joueurs partis avant le lancement ne font pas partie de la partie.
  absents.forEach((id) => {
    e[`joueurs/${id}`] = null
    e[`noms/${cleNomFirebase(p.joueurs[id].nom)}`] = null
  })
  return e
}

/** Le Maître a choisi son mot. */
export function actionChoisirMot(p: PartieEnLigne, uid: string, mot: { mot: string; nature: string; definition: string }): Ecritures {
  if (p.phase !== 'choix' || p.m?.maitre !== uid) throw new ErreurEnLigne('Ce n’est pas à vous de choisir le mot.')
  return { 'm/mot': { mot: mot.mot, nature: mot.nature }, 'm/vraie': mot.definition }
}

export function actionEnvoyerDefinition(p: PartieEnLigne, uid: string, texte: string): Ecritures {
  const t = texte.trim().slice(0, MAX_TEXTE)
  if (p.phase !== 'redaction') throw new ErreurEnLigne('La rédaction est terminée.')
  if (p.m?.maitre === uid || !p.ordre.includes(uid)) throw new ErreurEnLigne('Vous n’écrivez pas de définition dans cette manche.')
  if (!t) throw new ErreurEnLigne('Votre définition est vide.')
  return { [`m/defs/${uid}`]: t }
}

export function actionJaiLu(p: PartieEnLigne, uid: string): Ecritures {
  if (p.phase !== 'lecture') return {}
  return { [`m/lus/${uid}`]: true }
}

export function actionForcerVote(p: PartieEnLigne, uid: string): Ecritures {
  if (p.phase !== 'lecture' || (p.m?.maitre !== uid && p.hote !== uid)) throw new ErreurEnLigne('Seul le Maître peut passer au vote.')
  return { 'm/forcer': true }
}

/** Peut-on voter pour la définition n° idx ? Jamais pour la sienne. */
export function voteAutorise(p: PartieEnLigne, uid: string, idx: number): boolean {
  const d = p.m?.lecture?.[idx]
  return p.phase === 'vote' && !!d && d.auteur !== uid && p.m?.maitre !== uid && p.ordre.includes(uid)
}

export function actionVoter(p: PartieEnLigne, uid: string, idx: number): Ecritures {
  if (p.phase !== 'vote') throw new ErreurEnLigne('Le vote est terminé.')
  if (p.m?.lecture?.[idx]?.auteur === uid) throw new ErreurEnLigne('Vous ne pouvez pas voter pour votre propre définition.')
  if (!voteAutorise(p, uid, idx)) throw new ErreurEnLigne('Ce vote n’est pas possible.')
  return { [`m/votes/${uid}`]: idx }
}

// ─── Actions de l'hôte ───

function nouvelleManche(maitre: string): MancheEnLigne {
  return { maitre, debut: HEURE_SERVEUR as unknown as number }
}

/** Prochain Maître : le suivant dans l'ordre, en sautant les joueurs déconnectés. */
export function maitreSuivant(p: PartieEnLigne, depuis: string): string {
  const i = p.ordre.indexOf(depuis)
  for (let k = 1; k <= p.ordre.length; k++) {
    const id = p.ordre[(i + k) % p.ordre.length]
    if (estConnecte(p, id)) return id
  }
  return p.ordre[(i + 1) % p.ordre.length]
}

export function actionMancheSuivante(p: PartieEnLigne, uid: string): Ecritures {
  if (uid !== p.hote || p.phase !== 'resultats' || !p.m) throw new ErreurEnLigne('Seul l’hôte passe à la manche suivante.')
  if (p.manche >= p.manchesMax) return { phase: 'fin' }
  return { phase: 'choix', manche: p.manche + 1, m: nouvelleManche(maitreSuivant(p, p.m.maitre)) }
}

/** Le Maître a disparu pendant le choix du mot : on passe la main au suivant. */
export function actionPasserMaitre(p: PartieEnLigne, uid: string): Ecritures {
  if (uid !== p.hote || p.phase !== 'choix' || !p.m) throw new ErreurEnLigne('Action réservée à l’hôte.')
  return { m: nouvelleManche(maitreSuivant(p, p.m.maitre)) }
}

export function actionTerminer(p: PartieEnLigne, uid: string): Ecritures {
  if (uid !== p.hote) throw new ErreurEnLigne('Seul l’hôte peut terminer la partie.')
  return { phase: 'fin' }
}

export function actionDevenirHote(p: PartieEnLigne, uid: string): Ecritures {
  return p.hote !== uid && !estConnecte(p, p.hote) && p.joueurs[uid] ? { hote: uid } : {}
}

// ─── Machine à états (téléphone de l'hôte) ───

/**
 * Transition automatique à faire maintenant, ou null.
 * Appelée régulièrement par l'hôte ; `maintenant` est l'heure du serveur.
 */
export function transitionHote(p: PartieEnLigne, maintenant: number, alea: <T>(t: T[]) => T[] = melanger): Ecritures | null {
  const m = p.m
  if (!m) return null
  const fin = finDePhase(p)
  const tempsEcoule = fin !== null && maintenant >= fin + GRACE_MS
  // On n'attend que les joueurs connectés. S'il n'y en a aucun (téléphones en veille…),
  // on ne conclut pas trop vite : on attend la fin du minuteur.
  const attendus = nonMaitres(p).filter((id) => estConnecte(p, id))
  const tousOnt = (fait: (id: string) => boolean) => attendus.length > 0 && attendus.every(fait)

  switch (p.phase) {
    case 'choix':
      if (m.mot && m.vraie) return { phase: 'redaction', 'm/debut': HEURE_SERVEUR, 'm/duree': p.dureeRedac }
      return null

    case 'redaction': {
      const defs = m.defs ?? {}
      const tousOntEcrit = tousOnt((id) => !!(defs[id] ?? '').trim())
      if (!tousOntEcrit && !tempsEcoule) return null
      const fausses = nonMaitres(p)
        .filter((id) => (defs[id] ?? '').trim())
        .map((id) => ({ auteur: id, texte: defs[id].trim().slice(0, MAX_TEXTE) }))
      const lecture = alea([{ auteur: '', texte: m.vraie ?? '' }, ...fausses])
      return { phase: 'lecture', 'm/lecture': lecture, 'm/debut': HEURE_SERVEUR, 'm/duree': null }
    }

    case 'lecture': {
      const lus = m.lus ?? {}
      if (m.forcer || tousOnt((id) => !!lus[id])) return { phase: 'vote', 'm/debut': HEURE_SERVEUR, 'm/duree': DUREE_VOTE }
      return null
    }

    case 'vote': {
      const votes = m.votes ?? {}
      if (!tousOnt((id) => votes[id] !== undefined) && !tempsEcoule) return null
      return resultats(p)
    }

    default:
      return null
  }
}

/** Dépouillement : points (calculerPoints du mode local), scores cumulés, archive. */
export function resultats(p: PartieEnLigne): Ecritures {
  const m = p.m!
  const lecture = m.lecture ?? []
  const defs: Definition[] = lecture.map((d) => ({ auteurId: d.auteur === '' ? null : d.auteur, texte: d.texte, votes: [] }))
  const votants: string[] = []
  for (const id of nonMaitres(p)) {
    const idx = m.votes?.[id]
    if (idx === undefined || !defs[idx] || defs[idx].auteurId === id) continue // vote absent ou interdit : ignoré
    defs[idx].votes.push(id)
    votants.push(id)
  }
  const points = calculerPoints(defs, m.maitre, votants)
  const scores = { ...p.scores }
  Object.entries(points).forEach(([id, pts]) => (scores[id] = (scores[id] ?? 0) + pts))
  const nom = (id: string) => nomDe(p, id)
  const archive: MancheJouee = {
    maitre: nom(m.maitre),
    mot: m.mot?.mot ?? '',
    nature: m.mot?.nature ?? '',
    defs: defs.map((d) => ({ auteur: d.auteurId === null ? null : nom(d.auteurId), texte: d.texte, votes: d.votes.map(nom) })),
  }
  return {
    phase: 'resultats',
    'm/points': points,
    'm/duree': null,
    scores,
    [`archives/${p.manche - 1}`]: archive,
  }
}

/** Votes de la manche regroupés par définition (pour l'écran de révélation). */
export function votesParDefinition(p: PartieEnLigne): string[][] {
  const lecture = p.m?.lecture ?? []
  const t: string[][] = lecture.map(() => [])
  Object.entries(p.m?.votes ?? {}).forEach(([id, idx]) => {
    if (t[idx] && lecture[idx].auteur !== id && id !== p.m?.maitre) t[idx].push(id)
  })
  return t
}
