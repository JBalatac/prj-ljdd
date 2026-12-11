/**
 * Fausse base en mémoire, pour les tests uniquement (jamais chargée en production :
 * l'import est protégé par import.meta.env.DEV dans ModeEnLigne).
 *
 * - En Node : plusieurs « téléphones » partagent un même objet BaseMemoire.
 * - Dans le navigateur (?faux=1) : la base est copiée dans localStorage et les onglets
 *   du même navigateur se préviennent par BroadcastChannel ; chaque onglet a son uid
 *   (sessionStorage), comme s'il était un téléphone différent.
 *
 * Elle imite le comportement de Firebase utile au jeu : écritures multi-chemins
 * atomiques, null = suppression, horodatage serveur, pas de tableaux vides.
 * Elle reproduit aussi quelques règles de sécurité (database.rules.json), mais pas toutes.
 */
import { HEURE_SERVEUR, type Ecritures, type ServiceEnLigne } from './types'

type Arbre = Record<string, unknown>

const copie = <T>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)))

function estHeureServeur(v: unknown): boolean {
  return !!v && typeof v === 'object' && (v as Record<string, unknown>)['.sv'] === HEURE_SERVEUR['.sv']
}

/** Remplace les marqueurs d'heure serveur, supprime null et objets vides (comme Firebase). */
function resoudre(v: unknown, t: number): unknown {
  if (estHeureServeur(v)) return t
  if (v === null || v === undefined) return undefined
  if (typeof v !== 'object') return v
  const r: Arbre = {}
  Object.entries(v as Arbre).forEach(([k, x], i) => {
    const y = resoudre(x, t)
    if (y !== undefined) r[Array.isArray(v) ? String(i) : k] = y
  })
  return Object.keys(r).length ? r : undefined
}

/** Firebase renvoie un tableau quand les clés sont 0..n-1 : on fait pareil. */
function versSortie(v: unknown): unknown {
  if (!v || typeof v !== 'object') return v
  const o = v as Arbre
  const cles = Object.keys(o)
  const r: Arbre = {}
  cles.forEach((k) => (r[k] = versSortie(o[k])))
  if (cles.length && cles.every((k, i) => k === String(i))) return cles.map((k) => r[k])
  return r
}

/** Remplace seulement les marqueurs d'heure serveur (garde les null = suppressions). */
function horodater(v: unknown, t: number): unknown {
  if (estHeureServeur(v)) return t
  if (!v || typeof v !== 'object') return v
  return Object.fromEntries(Object.entries(v as Arbre).map(([k, x]) => [k, horodater(x, t)]))
}

interface Delta {
  base: string
  ecritures: Ecritures
}

/**
 * Partage entre onglets : chaque écriture est diffusée (et non tout l'arbre), car
 * localStorage n'est pas forcément à jour tout de suite dans les autres onglets.
 * L'arbre complet est aussi sauvé, pour les onglets qui s'ouvrent ou se rechargent.
 */
interface Persistance {
  charger: () => Arbre
  sauver: (a: Arbre) => void
  diffuser: (d: Delta) => void
  surDelta: (f: (d: Delta) => void) => void
}

export class BaseMemoire {
  racine: Arbre = {}
  horloge: () => number
  private abonnes = new Set<() => void>()
  private persistance?: Persistance
  constructor(horloge: () => number = () => Date.now(), persistance?: Persistance) {
    this.horloge = horloge
    this.persistance = persistance
    if (persistance) {
      this.racine = persistance.charger()
      persistance.surDelta((d) => {
        this.appliquer(d)
        persistance.sauver(this.racine)
        this.prevenir()
      })
    }
  }

  lire(chemin: string): unknown {
    let n: unknown = this.racine
    for (const s of chemin.split('/').filter(Boolean)) {
      if (!n || typeof n !== 'object') return undefined
      n = (n as Arbre)[s]
    }
    return copie(n)
  }

  /** Écritures atomiques : tout ou rien. */
  ecrire(base: string, ecritures: Ecritures) {
    const d: Delta = { base, ecritures: horodater(ecritures, this.horloge()) as Ecritures }
    this.appliquer(d)
    this.persistance?.sauver(this.racine)
    this.persistance?.diffuser(d)
    this.prevenir()
  }

  private appliquer({ base, ecritures }: Delta) {
    const t = this.horloge()
    const nouvelle = copie(this.racine)
    for (const [rel, v] of Object.entries(ecritures)) {
      const segs = (base + '/' + rel).split('/').filter(Boolean)
      let n = nouvelle
      for (const s of segs.slice(0, -1)) {
        if (!n[s] || typeof n[s] !== 'object') n[s] = {}
        n = n[s] as Arbre
      }
      const val = resoudre(v, t)
      if (val === undefined) delete n[segs[segs.length - 1]]
      else n[segs[segs.length - 1]] = val
    }
    this.racine = (resoudre(nouvelle, t) as Arbre) ?? {}
  }

  abonner(f: () => void): () => void {
    this.abonnes.add(f)
    return () => this.abonnes.delete(f)
  }

  private prevenir() {
    // Asynchrone, comme un vrai réseau : évite les mises à jour pendant un rendu.
    queueMicrotask(() => this.abonnes.forEach((f) => f()))
  }
}

export class ErreurPermission extends Error {}

export class ServiceFaux implements ServiceEnLigne {
  readonly uid: string
  private base: BaseMemoire
  constructor(uid: string, base: BaseMemoire) {
    this.uid = uid
    this.base = base
  }

  maintenant() {
    return this.base.horloge()
  }

  async creer(code: string, donnees: Record<string, unknown>) {
    if (this.base.lire(`parties/${code}`) !== undefined) return false
    this.base.ecrire(`parties/${code}`, Object.fromEntries(Object.entries(donnees)))
    return true
  }

  async lire(code: string) {
    const v = versSortie(this.base.lire(`parties/${code}`))
    return (v as Record<string, unknown>) ?? null
  }

  async maj(code: string, ecritures: Ecritures) {
    this.verifierRegles(code, ecritures)
    this.base.ecrire(`parties/${code}`, ecritures)
  }

  ecouter(code: string, cb: (brut: Record<string, unknown> | null) => void) {
    let dernier = ''
    const envoyer = () => {
      const v = (versSortie(this.base.lire(`parties/${code}`)) as Record<string, unknown>) ?? null
      const s = JSON.stringify(v)
      if (s === dernier) return
      dernier = s
      cb(v)
    }
    const fin = this.base.abonner(envoyer)
    queueMicrotask(envoyer)
    return fin
  }

  presence(code: string) {
    const chemin = `joueurs/${this.uid}/connecte`
    const ici = () => this.base.lire(`parties/${code}/joueurs/${this.uid}`) !== undefined
    if (ici()) this.base.ecrire(`parties/${code}`, { [chemin]: true })
    const parti = () => ici() && this.base.ecrire(`parties/${code}`, { [chemin]: false })
    if (typeof window !== 'undefined') window.addEventListener('pagehide', parti)
    return () => {
      if (typeof window !== 'undefined') window.removeEventListener('pagehide', parti)
      parti()
    }
  }

  /** Simule une coupure réseau (onDisconnect) : utile aux tests. */
  couper(code: string) {
    this.base.ecrire(`parties/${code}`, { [`joueurs/${this.uid}/connecte`]: false })
  }

  async supprimer(code: string) {
    this.base.ecrire('parties', { [code]: null })
  }

  /** Quelques règles de database.rules.json, pour que les tests attrapent les écarts. */
  private verifierRegles(code: string, e: Ecritures) {
    const p = (this.base.lire(`parties/${code}`) ?? {}) as Arbre
    const m = (p.m ?? {}) as Arbre
    const refuse = (msg: string) => {
      throw new ErreurPermission('PERMISSION_DENIED : ' + msg)
    }
    for (const [chemin, v] of Object.entries(e)) {
      const s = chemin.split('/')
      const hote = p.hote === this.uid
      if (['phase', 'manche', 'manchesMax', 'ordre', 'scores', 'archives'].includes(s[0]) && !hote) refuse(chemin)
      if (s[0] === 'm' && (s.length === 1 || ['maitre', 'debut', 'duree', 'lecture', 'points'].includes(s[1])) && !hote) refuse(chemin)
      if (s[0] === 'm' && ['defs', 'lus', 'votes'].includes(s[1])) {
        if (s[2] !== this.uid && !hote) refuse(chemin)
        if (s[1] === 'defs' && (p.phase !== 'redaction' || m.maitre === s[2] || (typeof v === 'string' && v.length > 300))) refuse(chemin)
        if (s[1] === 'lus' && p.phase !== 'lecture') refuse(chemin)
        if (s[1] === 'votes') {
          const lecture = (m.lecture ?? {}) as Record<string, { auteur: string }>
          if (p.phase !== 'vote' || m.maitre === s[2] || !lecture[String(v)] || lecture[String(v)].auteur === s[2]) refuse(chemin)
        }
      }
      if (s[0] === 'm' && (s[1] === 'mot' || s[1] === 'vraie') && (m.maitre !== this.uid || p.phase !== 'choix')) refuse(chemin)
      if (s[0] === 'joueurs' && s[1] !== this.uid && !(hote && v === null)) refuse(chemin)
      if (s[0] === 'joueurs' && s.length === 2 && v !== null && !(p.joueurs as Arbre)?.[s[1]] && p.phase !== 'attente') refuse(chemin)
      if (s[0] === 'noms' && v !== null && v !== this.uid) refuse(chemin)
      if (s[0] === 'noms' && v === null && !hote && (p.noms as Arbre)?.[s[1]] !== this.uid) refuse(chemin)
      if (s[0] === 'noms' && v !== null && (p.noms as Arbre)?.[s[1]] && (p.noms as Arbre)[s[1]] !== this.uid) refuse(chemin)
      if (s[0] === 'hote' && (v !== this.uid || ((p.joueurs as Record<string, { connecte: boolean }>)[String(p.hote)]?.connecte ?? false))) refuse(chemin)
    }
  }
}

/** Version navigateur : onglets du même navigateur = téléphones différents. */
export function creerServiceFauxNavigateur(vitesse = 1): ServiceEnLigne {
  const CLE = 'ljdd_faux_base'
  const canal = new BroadcastChannel('ljdd_faux')
  const base = new BaseMemoire(() => Math.round(Date.now() * vitesse), {
    charger: () => {
      try {
        return JSON.parse(localStorage.getItem(CLE) ?? '{}')
      } catch {
        return {}
      }
    },
    sauver: (a) => localStorage.setItem(CLE, JSON.stringify(a)),
    diffuser: (d) => canal.postMessage(d),
    surDelta: (f) => canal.addEventListener('message', (e) => f(e.data as Delta)),
  })
  let uid = sessionStorage.getItem('ljdd_faux_uid')
  if (!uid) {
    uid = 'faux-' + Math.random().toString(36).slice(2, 8)
    sessionStorage.setItem('ljdd_faux_uid', uid)
  }
  return new ServiceFaux(uid, base)
}
