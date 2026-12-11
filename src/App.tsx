import { lazy, Suspense, useState } from 'react'
import { Ecran, Entete, Modale } from './ecrans/Communs'
import { Historique } from './ecrans/Historique'
import { ModeLocal } from './ecrans/ModeLocal'
import { ContenuInstallation, ContenuRegles } from './ecrans/Regles'

// Le mode en ligne (et Firebase) n'est téléchargé qu'à la demande.
const ModeEnLigne = lazy(() => import('./ecrans/ModeEnLigne').then((m) => ({ default: m.ModeEnLigne })))

type Vue = 'accueil' | 'local' | 'historique' | 'enligne'

/** Lien d'invitation : ?partie=ABCD ouvre directement « Rejoindre une partie ». */
function codeDuLien(): string | undefined {
  const c = (new URLSearchParams(location.search).get('partie') ?? '').trim().toUpperCase()
  return /^[A-Z]{4}$/.test(c) ? c : undefined
}

export default function App() {
  const [codeLien] = useState(codeDuLien)
  const [vue, setVue] = useState<Vue>(() => (codeLien || dejaEnLigne() ? 'enligne' : 'accueil'))
  const [modale, setModale] = useState<'regles' | 'installer' | null>(null)

  return (
    <div className="app">
      {vue === 'local' && <ModeLocal quitter={() => setVue('accueil')} />}
      {vue === 'historique' && <Historique retour={() => setVue('accueil')} />}
      {vue === 'enligne' && (
        <Suspense
          fallback={
            <Ecran>
              <Entete titre="Jouer en ligne" />
              <div className="spacer"></div>
              <p className="center lead">Chargement…</p>
              <div className="spacer"></div>
            </Ecran>
          }
        >
          <ModeEnLigne quitter={() => setVue('accueil')} codeInitial={codeLien} />
        </Suspense>
      )}
      {vue === 'accueil' && (
        <Ecran>
          <div className="entree">
            <h1 className="entree-mot">Dictionnaire</h1>
            <p className="entree-pron">
              <em>n.m.</em>/dik.sjɔ.nɛʁ/
            </p>
            <ol className="sens">
              <li>Recueil des mots d’une langue, avec leur définition.</li>
              <li className="vif">
                <span className="surligne anime" style={{ animationDelay: '.4s' }}>
                  Jeu où l’on invente de fausses définitions pour piéger ses amis.
                </span>
                <span className="ex">« Personne n’a cru que la zymase était une enzyme. »</span>
              </li>
            </ol>
          </div>
          <div className="gap8">
            <button className="btn btn-p" onClick={() => setVue('local')}>
              Jouer sur un seul téléphone
            </button>
            <button className="btn btn-s" onClick={() => setVue('enligne')}>
              Jouer en ligne, chacun son téléphone
            </button>
          </div>
          <div className="liens">
            <button onClick={() => setModale('regles')}>Règles</button>
            <button onClick={() => setVue('historique')}>Parties jouées</button>
            <button onClick={() => setModale('installer')}>Installer l’appli</button>
          </div>
        </Ecran>
      )}
      {modale === 'regles' && (
        <Modale titre="Comment jouer ?" fermer={() => setModale(null)}>
          <ContenuRegles />
        </Modale>
      )}
      {modale === 'installer' && (
        <Modale titre="Installer le jeu" fermer={() => setModale(null)}>
          <ContenuInstallation />
        </Modale>
      )}
    </div>
  )
}


/** Une partie en ligne était en cours dans cet onglet (rechargement) : on la rouvre. */
function dejaEnLigne(): boolean {
  try {
    return !!sessionStorage.getItem('ljdd_partie_en_ligne')
  } catch {
    return false
  }
}
