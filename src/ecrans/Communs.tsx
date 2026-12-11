import type { ReactNode } from 'react'

export function Entete({ titre, onMenu }: { titre: ReactNode; onMenu?: () => void }) {
  return (
    <div className="hdr">
      <div className="hdr-left">
        <span>{titre}</span>
      </div>
      <div className="hdr-right">
        {onMenu ? (
          <button className="burger" onClick={onMenu} aria-label="Menu">
            <span></span>
            <span></span>
            <span></span>
          </button>
        ) : (
          <span className="logo-txt">Le jeu du Dictionnaire</span>
        )}
      </div>
    </div>
  )
}

export function Ecran({ children }: { children: ReactNode }) {
  return <div className="screen active">{children}</div>
}

export function Annonce({ role, nom, couleurOr, children }: { role: string; nom: string; couleurOr?: boolean; children?: ReactNode }) {
  return (
    <div className="ann">
      <div className="orn mb6">✦</div>
      <p className="ann-role" style={couleurOr ? { color: 'var(--or)' } : undefined}>
        {role}
      </p>
      <p className="ann-nom">{nom}</p>
      <div className="filet" style={{ margin: '14px auto', width: 70 }}></div>
      {children}
    </div>
  )
}

const MEDAILLES = ['🥇', '🥈', '🥉']

export function Classement({ lignes, prefixe = '' }: { lignes: { nom: string; pts: number }[]; prefixe?: string }) {
  return (
    <div>
      {lignes.map((l, i) => {
        // Ex æquo : même rang, donc même médaille.
        const rang = lignes.findIndex((x) => x.pts === l.pts)
        return (
        <div key={l.nom + i} className={'sc-row' + (rang === 0 && !prefixe ? ' top' : '')}>
          <span className="sc-nom">
            {prefixe ? '' : (MEDAILLES[rang] ?? '') + ' '}
            {l.nom}
          </span>
          <span className="sc-pts">
            {prefixe}
            {l.pts} pt{l.pts > 1 ? 's' : ''}
          </span>
        </div>
        )
      })}
    </div>
  )
}

export function Menu({ ouvert, fermer, items }: { ouvert: boolean; fermer: () => void; items: { label: string; action: () => void; danger?: boolean }[] }) {
  return (
    <>
      <div className={'burger-overlay' + (ouvert ? ' open' : '')} onClick={fermer}></div>
      <div className={'burger-menu' + (ouvert ? ' open' : '')}>
        <h3>Le jeu du Dictionnaire</h3>
        {items.map((it) => (
          <div
            key={it.label}
            className={'burger-item' + (it.danger ? ' danger' : '')}
            onClick={() => {
              fermer()
              it.action()
            }}
          >
            {it.label}
          </div>
        ))}
      </div>
    </>
  )
}

export function Modale({ titre, fermer, children }: { titre: string; fermer: () => void; children: ReactNode }) {
  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && fermer()}>
      <div className="modal-box" style={{ maxHeight: '85dvh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3>{titre}</h3>
          <span style={{ fontSize: 22, cursor: 'pointer', color: 'var(--gris)' }} onClick={fermer}>
            ×
          </span>
        </div>
        {children}
      </div>
    </div>
  )
}
