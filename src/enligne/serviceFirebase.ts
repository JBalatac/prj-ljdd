/**
 * Implémentation Firebase du service en ligne : Realtime Database + connexion anonyme.
 * Ce fichier n'est chargé (import dynamique) qu'à l'ouverture du mode en ligne :
 * le mode un seul téléphone ne télécharge pas Firebase.
 */
import { initializeApp, type FirebaseApp } from 'firebase/app'
import { browserLocalPersistence, indexedDBLocalPersistence, inMemoryPersistence, initializeAuth, onAuthStateChanged, signInAnonymously, type Auth, type User } from 'firebase/auth'
import { get, getDatabase, onDisconnect, onValue, ref, remove, set, update, type Database } from 'firebase/database'
import { firebaseConfig } from './firebaseConfig'
import { ErreurEnLigne, type Ecritures, type ServiceEnLigne } from './types'

const DELAI_CONNEXION_MS = 15000

function avecDelai<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((ok, ko) => {
    const t = setTimeout(() => ko(new ErreurEnLigne('Le serveur ne répond pas. Vérifiez votre connexion Internet.')), ms)
    p.then(
      (v) => (clearTimeout(t), ok(v)),
      (e) => (clearTimeout(t), ko(e)),
    )
  })
}

function estRefus(e: unknown): boolean {
  return String((e as { code?: string })?.code ?? (e as Error)?.message ?? e).toUpperCase().includes('PERMISSION_DENIED')
}

let enCours: Promise<ServiceEnLigne> | null = null

/** Connexion (une seule fois par page). L'uid anonyme est conservé par le navigateur. */
export function connecterFirebase(): Promise<ServiceEnLigne> {
  if (!enCours) enCours = connecter().catch((e) => ((enCours = null), Promise.reject(e)))
  return enCours
}

// Créés une seule fois : une nouvelle tentative de connexion (après une erreur réseau) les réutilise.
let base: { app: FirebaseApp; auth: Auth; db: Database } | null = null

async function connecter(): Promise<ServiceEnLigne> {
  if (!base) {
    const app = initializeApp(firebaseConfig)
    // initializeAuth plutôt que getAuth : on n'embarque pas le code des connexions par fenêtre surgissante.
    const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence] })
    base = { app, auth, db: getDatabase(app) }
  }
  const { auth, db } = base

  const dejaLa = await new Promise<User | null>((ok) => {
    const fin = onAuthStateChanged(auth, (u) => (fin(), ok(u)))
  })
  let user: User
  try {
    user = dejaLa ?? (await avecDelai(signInAnonymously(auth), DELAI_CONNEXION_MS)).user
  } catch (e) {
    if (e instanceof ErreurEnLigne) throw e
    const code = String((e as { code?: string }).code ?? '')
    if (code.includes('network')) throw new ErreurEnLigne('Pas de connexion Internet : le jeu en ligne n’est pas disponible.')
    if (code.includes('operation-not-allowed') || code.includes('admin-restricted'))
      throw new ErreurEnLigne('La connexion anonyme n’est pas activée dans la console Firebase.')
    throw new ErreurEnLigne('Connexion au serveur impossible (' + (code || (e as Error).message) + ').')
  }
  const uid = user.uid

  let decalage = 0
  onValue(ref(db, '.info/serverTimeOffset'), (s) => (decalage = Number(s.val()) || 0))

  const partie = (code: string) => ref(db, `parties/${code}`)

  return {
    uid,
    maintenant: () => Date.now() + decalage,

    async creer(code, donnees) {
      const existe = await avecDelai(get(partie(code)), DELAI_CONNEXION_MS)
      if (existe.exists()) return false
      try {
        await set(partie(code), donnees)
        return true
      } catch (e) {
        if (estRefus(e)) return false // créée entre-temps par quelqu'un d'autre (ou règles refusées)
        throw e
      }
    },

    async lire(code) {
      const s = await avecDelai(get(partie(code)), DELAI_CONNEXION_MS)
      return s.exists() ? (s.val() as Record<string, unknown>) : null
    },

    async maj(code, ecritures: Ecritures) {
      try {
        await update(partie(code), ecritures)
      } catch (e) {
        if (estRefus(e)) throw new ErreurEnLigne('Action refusée par le serveur (la partie a peut-être changé d’étape).')
        throw e
      }
    },

    ecouter(code, cb) {
      return onValue(
        partie(code),
        (s) => cb(s.exists() ? (s.val() as Record<string, unknown>) : null),
        () => cb(null),
      )
    },

    presence(code) {
      const r = ref(db, `parties/${code}/joueurs/${uid}/connecte`)
      const fin = onValue(ref(db, '.info/connected'), (s) => {
        if (s.val() !== true) return
        // À chaque (re)connexion : prévenir le serveur de nous marquer absent si on disparaît.
        onDisconnect(r)
          .set(false)
          .then(() => set(r, true))
          .catch(() => {})
      })
      return () => {
        fin()
        onDisconnect(r).cancel().catch(() => {})
        set(r, false).catch(() => {})
      }
    },

    async supprimer(code) {
      await remove(partie(code))
    },
  }
}
