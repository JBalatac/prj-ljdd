import type { MancheJouee } from '../game/types'

/**
 * Données d'une partie en ligne, telles que stockées sous /parties/$code
 * dans Firebase Realtime Database (voir database.rules.json).
 *
 * Attention : la base ne stocke ni tableaux vides ni valeurs null. Les tableaux
 * peuvent revenir sous forme d'objets { "0": …, "1": … } : toujours passer par
 * normaliser() (deroule.ts) avant d'utiliser une partie lue.
 */

export type PhaseEnLigne = 'attente' | 'choix' | 'redaction' | 'lecture' | 'vote' | 'resultats' | 'fin'

export interface JoueurEnLigne {
  nom: string
  arrivee: number // horodatage serveur de l'arrivée : sert à choisir le nouvel hôte
  connecte: boolean
}

/** Une définition dans l'ordre de lecture. auteur === '' : la vraie définition. */
export interface DefLue {
  auteur: string
  texte: string
}

export interface MancheEnLigne {
  maitre: string // uid du Maître du dictionnaire
  debut: number // horodatage serveur du début de la phase en cours
  duree?: number // durée de la phase en secondes (rédaction, vote)
  mot?: { mot: string; nature: string }
  vraie?: string // vraie définition, écrite par le Maître
  defs?: Record<string, string> // uid -> fausse définition
  lus?: Record<string, boolean> // uid -> a lu toutes les définitions
  votes?: Record<string, number> // uid -> index dans lecture
  forcer?: boolean // le Maître demande de passer au vote
  lecture?: DefLue[] // ordre de lecture, identique pour tous
  points?: Record<string, number> // points de la manche, écrits à la révélation
}

export interface PartieEnLigne {
  code: string // pas stocké : clé du nœud
  hote: string // uid
  creeLe: number // horodatage serveur, pour le ménage des vieilles parties
  dureeRedac: number // secondes : 180, 300 ou 600
  phase: PhaseEnLigne
  manche: number
  manchesMax: number
  ordre: string[] // uids, ordre de passage des Maîtres (fixé au lancement)
  joueurs: Record<string, JoueurEnLigne>
  noms: Record<string, string> // clé de prénom -> uid (unicité des prénoms)
  scores: Record<string, number>
  archives: MancheJouee[]
  m: MancheEnLigne | null
}

/** Marqueur « heure du serveur » (identique à serverTimestamp() de Firebase). */
export const HEURE_SERVEUR = { '.sv': 'timestamp' } as const

/** Écritures groupées : chemin relatif à /parties/$code -> valeur (null = suppression). */
export type Ecritures = Record<string, unknown>

/**
 * Tout ce dont le mode en ligne a besoin d'une base de données.
 * Deux implémentations : Firebase (serviceFirebase.ts) et une fausse base
 * en mémoire pour les tests (serviceFaux.ts).
 */
export interface ServiceEnLigne {
  /** Identifiant du joueur sur cet appareil (uid anonyme Firebase). */
  readonly uid: string
  /** Heure du serveur estimée, en millisecondes. */
  maintenant(): number
  /** Crée la partie si le code est libre. Renvoie false si le code est déjà pris. */
  creer(code: string, donnees: Record<string, unknown>): Promise<boolean>
  lire(code: string): Promise<Record<string, unknown> | null>
  /** Mise à jour atomique de plusieurs chemins sous /parties/$code. */
  maj(code: string, ecritures: Ecritures): Promise<void>
  /** Suit la partie en direct. null : la partie n'existe pas (ou plus). */
  ecouter(code: string, cb: (brut: Record<string, unknown> | null) => void): () => void
  /** Signale ce joueur comme connecté, et déconnecté automatiquement s'il perd le réseau. */
  presence(code: string): () => void
  supprimer(code: string): Promise<void>
}

export class ErreurEnLigne extends Error {}
