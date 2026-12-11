export interface Mot {
  mot: string
  nature: string
  definition: string
}

export interface Joueur {
  id: string
  nom: string
}

/** Une définition lue pendant la manche. auteurId === null : la vraie définition. */
export interface Definition {
  auteurId: string | null
  texte: string
  votes: string[] // ids des joueurs ayant voté pour elle
}

export interface MancheJouee {
  maitre: string
  mot: string
  nature: string
  defs: { auteur: string | null; texte: string; votes: string[] }[] // noms, pas ids
}

export interface PartieArchivee {
  date: string
  joueurs: string[]
  classement: { joueur: string; pts: number }[]
  manches: MancheJouee[]
}
