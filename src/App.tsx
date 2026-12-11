import { useState } from 'react'
import { Ecran, Modale } from './ecrans/Communs'
import { Historique } from './ecrans/Historique'
import { ModeLocal } from './ecrans/ModeLocal'
import { ContenuInstallation, ContenuRegles } from './ecrans/Regles'

type Vue = 'accueil' | 'local' | 'historique'

export default function App() {
  const [vue, setVue] = useState<Vue>('accueil')
  const [modale, setModale] = useState<'regles' | 'installer' | null>(null)

  return (
    <div className="app">
      {vue === 'local' && <ModeLocal quitter={() => setVue('accueil')} />}
      {vue === 'historique' && <Historique retour={() => setVue('accueil')} />}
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
            <button className="btn btn-s" disabled>
              Jouer en ligne, bientôt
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

