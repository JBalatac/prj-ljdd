import { useState } from 'react'
import { chargerHistorique } from '../stockage'
import { Classement, Ecran, Entete } from './Communs'

export function Historique({ retour }: { retour: () => void }) {
  const [hist] = useState(chargerHistorique)
  const [detail, setDetail] = useState<number | null>(null)
  const p = detail !== null ? hist[detail] : null

  if (p) {
    return (
      <Ecran>
        <Entete titre={p.date} />
        <div style={{ overflowY: 'auto', flex: 1 }}>
          <h3 style={{ marginBottom: 8 }}>Scores finaux</h3>
          <Classement lignes={p.classement.map((c) => ({ nom: c.joueur, pts: c.pts }))} />
          <div className="filet" style={{ margin: '16px 0' }}></div>
          <h3 style={{ marginBottom: 10 }}>Les manches jouées</h3>
          {p.manches.map((m, mi) => (
            <div key={mi} className="hist-manche">
              <p className="sm" style={{ marginBottom: 4 }}>
                Manche {mi + 1} · Maître : {m.maitre}
              </p>
              <p className="hist-mot">
                {m.mot}{' '}
                <span style={{ fontFamily: "'EB Garamond',serif", fontSize: 13, color: 'var(--gris)', fontStyle: 'italic' }}>
                  {m.nature}
                </span>
              </p>
              <div className="filet" style={{ margin: '6px 0' }}></div>
              {m.defs.map((d, di) => (
                <div key={di} style={{ marginBottom: 8 }}>
                  <p className="hist-def-aut">
                    {d.auteur ?? 'Vraie définition'}{' '}
                    {d.auteur === null ? <span className="hist-tag-vrai">VRAIE</span> : <span className="hist-tag-bluff">BLUFF</span>}
                    {d.auteur !== null && d.votes.length > 0 && (
                      <span style={{ fontSize: 11, color: 'var(--gris)' }}> · dupé : {d.votes.join(', ')}</span>
                    )}
                  </p>
                  <p className="hist-def">{d.texte}</p>
                </div>
              ))}
            </div>
          ))}
        </div>
        <button className="btn btn-s mt14" onClick={() => setDetail(null)}>
          ← Historique
        </button>
      </Ecran>
    )
  }

  return (
    <Ecran>
      <Entete titre="Historique" />
      <h2>Parties précédentes</h2>
      <div className="filet mb10"></div>
      <div style={{ overflowY: 'auto', flex: 1 }}>
        {hist.length === 0 && (
          <p className="sm" style={{ textAlign: 'center', marginTop: 20 }}>
            Aucune partie terminée pour l’instant.
            <br />
            Jouez et revenez !
          </p>
        )}
        {hist.map((p, i) => (
          <div key={i} className="hist-item" onClick={() => setDetail(i)}>
            <div className="hist-date">{p.date}</div>
            <div className="hist-joueurs">{p.joueurs.join(', ')}</div>
            {p.classement[0] && (
              <div className="hist-winner">
                🥇 {p.classement[0].joueur} — {p.classement[0].pts} pt{p.classement[0].pts > 1 ? 's' : ''}
              </div>
            )}
          </div>
        ))}
      </div>
      <button className="btn btn-s mt14" onClick={retour}>
        ← Retour
      </button>
    </Ecran>
  )
}
