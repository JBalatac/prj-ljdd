import { useEffect, useState } from 'react'
import { Ecran, Entete, Modale } from './ecrans/Communs'
import { Historique } from './ecrans/Historique'
import { ModeLocal } from './ecrans/ModeLocal'
import { ContenuInstallation, ContenuRegles } from './ecrans/Regles'

type Vue = 'accueil' | 'local' | 'historique'
const LETTRES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

export default function App() {
  const [vue, setVue] = useState<Vue>('accueil')
  const [modale, setModale] = useState<'regles' | 'installer' | null>(null)

  return (
    <div className="app">
      {vue === 'local' && <ModeLocal quitter={() => setVue('accueil')} />}
      {vue === 'historique' && <Historique retour={() => setVue('accueil')} />}
      {vue === 'accueil' && (
        <Ecran>
          <Entete titre="Édition de poche" />
          <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <LettreDefilante />
            <p className="sm mb6">Éditions du Bluff Littéraire</p>
            <h1>
              Le Jeu du
              <br />
              Dictionnaire
            </h1>
            <div className="orn">❧ ❧ ❧</div>
            <p className="lead" style={{ fontStyle: 'italic', margin: '8px 0 24px' }}>
              Dupez vos amis avec de fausses définitions… ou dénichez la vraie.
            </p>
            <div className="filet2"></div>
            <div className="gap8 mt14">
              <button className="btn btn-p" onClick={() => setVue('local')}>
                ▶ Partie sur un seul téléphone
              </button>
              <button className="btn btn-s" disabled title="Bientôt disponible">
                🌐 Partie en ligne (bientôt)
              </button>
              <button className="btn btn-s" onClick={() => setModale('regles')}>
                📖 Règles du jeu
              </button>
              <button className="btn btn-s" onClick={() => setVue('historique')}>
                🕰 Historique des parties
              </button>
              <button className="btn btn-s" onClick={() => setModale('installer')}>
                📲 Installer sur mon téléphone
              </button>
            </div>
          </div>
          <p className="sm center mt20">Définitions provisoires · Français</p>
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

function LettreDefilante() {
  const [i, setI] = useState(5)
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % 26), 700)
    return () => clearInterval(t)
  }, [])
  return <div className="lettre-bg">{LETTRES[i]}</div>
}
