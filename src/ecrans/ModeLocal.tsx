import { useMemo, useState, type ReactNode } from 'react'
import { CONSEILS, MOTS, parLettre } from '../data/dictionnaire'
import { calculerPoints, cleNom, melanger, nouvelId } from '../game/logique'
import type { Definition, Joueur, MancheJouee, Mot } from '../game/types'
import { ajouterPartie, marquerMotJoue, motsJoues, oublierMotsJoues } from '../stockage'
import { Annonce, Classement, Ecran, Entete, Menu, Modale } from './Communs'
import { ContenuRegles } from './Regles'

type Phase =
  | 'joueurs'
  | 'annonceMaitre'
  | 'dico'
  | 'confirmMot'
  | 'annonceRedac'
  | 'secret'
  | 'rediger'
  | 'relire'
  | 'tousRediges'
  | 'preparation'
  | 'lecture'
  | 'vote'
  | 'resultats'
  | 'fin'

interface Partie {
  joueurs: Joueur[]
  manchesMax: number
  manche: number
  maitreIdx: number
  scores: Record<string, number>
  manches: MancheJouee[]
  motsDeLaPartie: string[]
}

interface Manche {
  mot: Mot | null
  redacteurs: string[] // ids, ordre de passage
  redIdx: number
  brouillon: string
  defs: Definition[]
  lecture: Definition[]
  lectureIdx: number
  votes: Record<string, number> // id votant -> index dans lecture
  points: Record<string, number>
}

const MIN = 3
const MAX = 10

function nouvelleManche(p: Partie): Manche {
  const maitre = p.joueurs[p.maitreIdx]
  return {
    mot: null,
    redacteurs: melanger(p.joueurs.filter((j) => j.id !== maitre.id).map((j) => j.id)),
    redIdx: 0,
    brouillon: '',
    defs: [],
    lecture: [],
    lectureIdx: 0,
    votes: {},
    points: {},
  }
}

export function ModeLocal({ quitter }: { quitter: () => void }) {
  const [phase, setPhase] = useState<Phase>('joueurs')
  const [saisie, setSaisie] = useState<string[]>(['', '', '', ''])
  const [mancheFixe, setMancheFixe] = useState(false)
  const [nbManches, setNbManches] = useState(4)
  const [erreur, setErreur] = useState('')
  const [partie, setPartie] = useState<Partie | null>(null)
  const [m, setM] = useState<Manche | null>(null)
  const [menu, setMenu] = useState(false)
  const [modale, setModale] = useState<'scores' | 'regles' | null>(null)

  const nom = (id: string) => partie?.joueurs.find((j) => j.id === id)?.nom ?? '?'
  const maitre = partie ? partie.joueurs[partie.maitreIdx] : null
  const lblManche = partie ? `Manche ${partie.manche} / ${partie.manchesMax}` : ''

  const ouvrirMenu = () => setMenu(true)
  const entete = (t: string) => <Entete titre={t} onMenu={ouvrirMenu} />

  // ─── Configuration des joueurs ───
  function demarrer() {
    const noms = saisie.map((s, i) => s.trim() || `Joueur ${i + 1}`)
    const cles = noms.map(cleNom)
    const doublon = noms.find((_, i) => cles.indexOf(cles[i]) !== i)
    if (doublon) {
      setErreur(`Deux joueurs s’appellent « ${doublon} ». Ajoutez une initiale pour les distinguer.`)
      return
    }
    setErreur('')
    const joueurs = melanger(noms.map((n) => ({ id: nouvelId(), nom: n })))
    lancerPartie(joueurs, mancheFixe ? nbManches : joueurs.length)
  }

  function lancerPartie(joueurs: Joueur[], manchesMax: number) {
    const p: Partie = {
      joueurs,
      manchesMax,
      manche: 1,
      maitreIdx: 0,
      scores: Object.fromEntries(joueurs.map((j) => [j.id, 0])),
      manches: [],
      motsDeLaPartie: [],
    }
    setPartie(p)
    setM(nouvelleManche(p))
    setPhase('annonceMaitre')
  }

  // ─── Rédaction ───
  function validerDefinition() {
    if (!m || !partie) return
    const texte = m.brouillon.trim()
    const defs = [...m.defs, { auteurId: m.redacteurs[m.redIdx], texte, votes: [] }]
    const redIdx = m.redIdx + 1
    setM({ ...m, defs, redIdx, brouillon: '' })
    setPhase(redIdx >= m.redacteurs.length ? 'tousRediges' : 'annonceRedac')
  }

  function preparerLecture() {
    if (!m?.mot) return
    const lecture = melanger([...m.defs, { auteurId: null, texte: m.mot.definition, votes: [] }])
    setM({ ...m, lecture, lectureIdx: 0 })
    setPhase('preparation')
  }

  // ─── Vote et points ───
  function validerVotes() {
    if (!m || !partie || !maitre || !m.mot) return
    const lecture = m.lecture.map((d) => ({ ...d, votes: [] as string[] }))
    Object.entries(m.votes).forEach(([votant, idx]) => lecture[idx].votes.push(votant))
    const points = calculerPoints(lecture, maitre.id, m.redacteurs)
    const scores = { ...partie.scores }
    Object.entries(points).forEach(([id, pts]) => (scores[id] = (scores[id] ?? 0) + pts))
    const archive: MancheJouee = {
      maitre: maitre.nom,
      mot: m.mot.mot,
      nature: m.mot.nature,
      defs: lecture.map((d) => ({ auteur: d.auteurId === null ? null : nom(d.auteurId), texte: d.texte, votes: d.votes.map(nom) })),
    }
    marquerMotJoue(m.mot.mot)
    setPartie({ ...partie, scores, manches: [...partie.manches, archive], motsDeLaPartie: [...partie.motsDeLaPartie, cleNom(m.mot.mot)] })
    setM({ ...m, lecture, points })
    setPhase('resultats')
  }

  function mancheSuivante() {
    if (!partie) return
    const p = { ...partie, manche: partie.manche + 1, maitreIdx: (partie.maitreIdx + 1) % partie.joueurs.length }
    setPartie(p)
    setM(nouvelleManche(p))
    setPhase('annonceMaitre')
  }

  const classement = useMemo(
    () => (partie ? [...partie.joueurs].sort((a, b) => partie.scores[b.id] - partie.scores[a.id]).map((j) => ({ nom: j.nom, pts: partie.scores[j.id] })) : []),
    [partie],
  )

  function finDePartie() {
    if (!partie) return
    const now = new Date()
    ajouterPartie({
      date: now.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) + ' à ' + now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      joueurs: partie.joueurs.map((j) => j.nom),
      classement: classement.map((c) => ({ joueur: c.nom, pts: c.pts })),
      manches: partie.manches,
    })
    setPhase('fin')
  }

  function rejouer() {
    if (!partie) return
    // Nouvel ordre tiré au sort : le premier Maître change.
    lancerPartie(melanger(partie.joueurs), partie.manchesMax)
  }

  function retourAccueil() {
    if (phase === 'joueurs' || phase === 'fin' || confirm('Retourner à l’accueil ?\n\nLa partie en cours sera perdue.')) quitter()
  }

  const menuItems = [
    ...(partie && phase !== 'joueurs' ? [{ label: '🏆 Scores en cours', action: () => setModale('scores') }] : []),
    { label: '📖 Règles du jeu', action: () => setModale('regles') },
    { label: '🏠 Retour à l’accueil', action: retourAccueil, danger: true },
  ]

  return (
    <>
      {renderPhase()}
      <Menu ouvert={menu} fermer={() => setMenu(false)} items={menuItems} />
      {modale === 'regles' && (
        <Modale titre="Comment jouer ?" fermer={() => setModale(null)}>
          <ContenuRegles />
        </Modale>
      )}
      {modale === 'scores' && partie && (
        <Modale titre="Scores en cours" fermer={() => setModale(null)}>
          <p className="sm mb10">{lblManche}</p>
          <Classement lignes={classement} />
        </Modale>
      )}
    </>
  )

  function renderPhase() {
    switch (phase) {
      case 'joueurs':
        return (
          <Ecran>
            {entete('Configuration')}
            <h2>Les joueurs</h2>
            <p className="sm mt6 mb14">De 3 à 10 joueurs. Idéalement 5 ou 6.</p>
            <div className="filet"></div>
            {saisie.map((s, i) => (
              <div key={i} className="j-item">
                <span className="j-num">{i + 1}.</span>
                <input
                  type="text"
                  value={s}
                  maxLength={20}
                  placeholder={`Joueur ${i + 1}`}
                  onChange={(e) => setSaisie(saisie.map((x, k) => (k === i ? e.target.value : x)))}
                />
                {saisie.length > MIN && (
                  <span className="j-del" onClick={() => setSaisie(saisie.filter((_, k) => k !== i))}>
                    ×
                  </span>
                )}
              </div>
            ))}
            {saisie.length < MAX && (
              <button className="btn btn-s mt12" onClick={() => setSaisie([...saisie, ''])}>
                + Ajouter un joueur
              </button>
            )}
            <div className="filet mt12"></div>
            <label style={{ fontSize: 13, color: 'var(--gris)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={mancheFixe} onChange={(e) => setMancheFixe(e.target.checked)} style={{ accentColor: 'var(--rouge)' }} />
              <span>Choisir le nombre de manches</span>
            </label>
            {mancheFixe ? (
              <div className="dico-wrap" style={{ padding: '11px 12px 9px' }}>
                <p className="sm mb6">
                  Nombre de manches : <strong>{nbManches}</strong>
                  {nbManches < saisie.length && ' — tout le monde ne sera pas Maître'}
                </p>
                <input type="range" min={1} max={10} value={nbManches} onChange={(e) => setNbManches(+e.target.value)} />
              </div>
            ) : (
              <p className="sm mt6">Par défaut : une manche par joueur, chacun est Maître une fois.</p>
            )}
            {erreur && <p className="erreur">{erreur}</p>}
            <div className="spacer"></div>
            <button className="btn btn-p mt14" onClick={demarrer}>
              Valider les joueurs →
            </button>
            <button className="btn btn-s mt8" onClick={quitter}>
              ← Retour
            </button>
          </Ecran>
        )

      case 'annonceMaitre':
        return (
          <Ecran>
            {entete(lblManche)}
            <div className="spacer"></div>
            <Annonce role="Maître du jeu" nom={maitre!.nom}>
              <p style={{ fontSize: 13, fontStyle: 'italic', color: 'var(--gris)' }}>choisit un mot dans le dictionnaire</p>
            </Annonce>
            <div className="spacer"></div>
            <button className="btn btn-p" onClick={() => setPhase('dico')}>
              Je prends le téléphone →
            </button>
          </Ecran>
        )

      case 'dico':
        return <EcranDico entete={entete(lblManche)} exclus={partie!.motsDeLaPartie} choisi={m!.mot} valider={(mot) => (setM({ ...m!, mot }), setPhase('confirmMot'))} />

      case 'confirmMot':
        return (
          <Ecran>
            {entete(lblManche)}
            <h2>Le mot choisi</h2>
            <div className="filet"></div>
            <div className="dico-card mt12">
              <p className="mot-big">{m!.mot!.mot}</p>
              <p className="mot-nat">{m!.mot!.nature}</p>
              <div className="filet" style={{ margin: '7px 0' }}></div>
              <p className="mot-def">{m!.mot!.definition}</p>
            </div>
            <p className="sm mt12 center">Cette définition restera secrète jusqu’à la lecture.</p>
            <div className="spacer"></div>
            <button className="btn btn-p mt14" onClick={() => setPhase('annonceRedac')}>
              Ce mot est parfait →
            </button>
            <button className="btn btn-s mt8" onClick={() => setPhase('dico')}>
              ← Choisir un autre mot
            </button>
          </Ecran>
        )

      case 'annonceRedac': {
        const total = m!.redacteurs.length
        return (
          <Ecran>
            {entete(`Rédaction ${m!.redIdx + 1} / ${total}`)}
            <div className="prog">
              <div className="prog-fill" style={{ width: `${(m!.redIdx / total) * 100}%` }}></div>
            </div>
            <div className="spacer"></div>
            <Annonce role="Rédacteur" nom={nom(m!.redacteurs[m!.redIdx])} couleurOr>
              <p style={{ fontSize: 13, fontStyle: 'italic', color: 'var(--gris)' }}>
                À vous d’inventer une définition pour :
                <br />
                <strong style={{ fontFamily: "'Playfair Display',serif", fontSize: 16 }}>{m!.mot!.mot}</strong>
              </p>
            </Annonce>
            <div className="spacer"></div>
            <button className="btn btn-p" onClick={() => setPhase('secret')}>
              J’ai le téléphone →
            </button>
          </Ecran>
        )
      }

      case 'secret':
        return (
          <Ecran>
            {entete('Confidentialité')}
            <div className="spacer"></div>
            <div className="center">
              <div style={{ fontSize: 52, marginBottom: 12 }}>🤫</div>
              <h3>Gardez l’écran secret</h3>
              <p className="mt12" style={{ fontStyle: 'italic', color: 'var(--gris)' }}>
                Les autres ne doivent pas voir votre définition.
              </p>
            </div>
            <div className="spacer"></div>
            <button className="btn btn-p" onClick={() => setPhase('rediger')}>
              Je suis seul à voir l’écran →
            </button>
          </Ecran>
        )

      case 'rediger':
        return (
          <Ecran>
            {entete('Rédaction')}
            <div className="dico-card mb12">
              <p className="mot-big" style={{ fontSize: 19 }}>
                {m!.mot!.mot}
              </p>
              <p className="mot-nat" style={{ fontSize: 12, marginTop: 2 }}>
                {m!.mot!.nature}
              </p>
              <p style={{ fontSize: 11, color: 'var(--gris)', fontStyle: 'italic', marginTop: 4 }}>
                💡 {CONSEILS[m!.mot!.nature] ?? 'Inspirez-vous du style du dictionnaire.'}
              </p>
            </div>
            <p className="sm mb6">Rédigez votre fausse définition :</p>
            <textarea rows={6} maxLength={300} value={m!.brouillon} onChange={(e) => setM({ ...m!, brouillon: e.target.value })} placeholder="Ex : Se dit d’une plante des marais dont les feuilles…" />
            <p className="sm mt6">Soyez crédible. Trompez vos amis.</p>
            <div className="spacer"></div>
            <button className="btn btn-p mt12" disabled={!m!.brouillon.trim()} onClick={() => setPhase('relire')}>
              Relire ma définition →
            </button>
          </Ecran>
        )

      case 'relire':
        return (
          <Ecran>
            {entete('Validation')}
            <h2>Votre définition</h2>
            <div className="dico-card mt12">
              <p className="mot-big" style={{ fontSize: 17 }}>
                {m!.mot!.mot}
              </p>
              <div className="filet" style={{ margin: '7px 0' }}></div>
              <p className="mot-def">{m!.brouillon.trim()}</p>
            </div>
            <div className="spacer"></div>
            <button className="btn btn-p mt14" onClick={validerDefinition}>
              Valider cette définition →
            </button>
            <button className="btn btn-s mt8" onClick={() => setPhase('rediger')}>
              ← Modifier
            </button>
          </Ecran>
        )

      case 'tousRediges':
        return (
          <Ecran>
            {entete('Lecture')}
            <div className="spacer"></div>
            <div className="center">
              <div className="orn" style={{ fontSize: 24, letterSpacing: 7 }}>
                ❧ ✦ ❧
              </div>
              <h2 className="mt12">Tous ont rédigé !</h2>
              <div className="filet" style={{ margin: '16px auto', width: 90 }}></div>
              <p className="lead" style={{ fontStyle: 'italic' }}>
                Remettez le téléphone à
                <br />
                <strong>{maitre!.nom}</strong>
              </p>
            </div>
            <div className="spacer"></div>
            <button className="btn btn-p" onClick={preparerLecture}>
              Le Maître a le téléphone →
            </button>
          </Ecran>
        )

      case 'preparation':
        return (
          <Ecran>
            {entete('Préparation')}
            <h2 className="mb12">Lisez en silence</h2>
            <p className="lead mb12">Parcourez les définitions pour les lire ensuite sans hésiter.</p>
            <div className="filet"></div>
            <div style={{ marginTop: 8, overflowY: 'auto', maxHeight: 320 }}>
              {m!.lecture.map((d, i) => (
                <div key={i} className="rev-item">
                  <div className="rev-aut">Définition {i + 1}</div>
                  <p className="mot-def" style={{ fontSize: 13 }}>
                    {d.texte}
                  </p>
                </div>
              ))}
            </div>
            <div className="spacer"></div>
            <button className="btn btn-p mt12" onClick={() => setPhase('lecture')}>
              Je suis prêt à lire →
            </button>
          </Ecran>
        )

      case 'lecture': {
        const total = m!.lecture.length
        const dernier = m!.lectureIdx >= total - 1
        return (
          <Ecran>
            {entete('Lecture à voix haute')}
            <div className="badge">
              Définition {m!.lectureIdx + 1} / {total}
            </div>
            <div className="dico-card mt6">
              <p className="mot-big" style={{ fontSize: 17 }}>
                {m!.mot!.mot}
              </p>
              <div className="filet" style={{ margin: '7px 0' }}></div>
              <p className="mot-def">{m!.lecture[m!.lectureIdx].texte}</p>
            </div>
            <p className="sm mt12 center">Lisez cette définition à voix haute.</p>
            <div className="spacer"></div>
            {m!.lectureIdx > 0 && (
              <button className="btn btn-s mt12" onClick={() => setM({ ...m!, lectureIdx: m!.lectureIdx - 1 })}>
                ← Précédente
              </button>
            )}
            {dernier ? (
              <button className="btn btn-or mt8" onClick={() => (setM({ ...m!, votes: {} }), setPhase('vote'))}>
                Passer au vote →
              </button>
            ) : (
              <button className="btn btn-p mt8" onClick={() => setM({ ...m!, lectureIdx: m!.lectureIdx + 1 })}>
                Définition suivante →
              </button>
            )}
          </Ecran>
        )
      }

      case 'vote': {
        const manquants = m!.redacteurs.filter((id) => m!.votes[id] === undefined)
        return (
          <Ecran>
            {entete('Vote')}
            <h2 className="mb6">Qui vote pour quoi ?</h2>
            <p className="sm mb10">Chaque joueur annonce à voix haute le numéro de la définition qu’il croit vraie.</p>
            <div className="dico-card mb10" style={{ borderLeftColor: 'var(--rouge)' }}>
              <p className="mot-big" style={{ fontSize: 16 }}>
                {m!.mot!.mot}
              </p>
            </div>
            {m!.redacteurs.map((id) => (
              <div key={id} className="vote-joueur-row">
                <div className="vote-joueur-nom">{nom(id)}</div>
                <div className="vote-choices">
                  {m!.lecture.map((d, i) =>
                    d.auteurId === id ? null : (
                      <div key={i} className={'vote-chip' + (m!.votes[id] === i ? ' sel' : '')} onClick={() => setM({ ...m!, votes: { ...m!.votes, [id]: i } })}>
                        <span className="vote-num">{i + 1}.</span>
                        {d.texte.split(' ').slice(0, 4).join(' ')}…
                      </div>
                    ),
                  )}
                </div>
              </div>
            ))}
            {manquants.length > 0 && <p className="sm mt10">En attente : {manquants.map(nom).join(', ')}</p>}
            <div className="spacer"></div>
            <button className="btn btn-p mt14" disabled={manquants.length > 0} onClick={validerVotes}>
              Valider tous les votes →
            </button>
          </Ecran>
        )
      }

      case 'resultats': {
        const dernier = partie!.manche >= partie!.manchesMax
        const lignes = [...partie!.joueurs].sort((a, b) => (m!.points[b.id] ?? 0) - (m!.points[a.id] ?? 0)).map((j) => ({ nom: j.nom, pts: m!.points[j.id] ?? 0 }))
        return (
          <Ecran>
            {entete(`Résultats — Manche ${partie!.manche}`)}
            <h2>Révélation</h2>
            <div className="filet"></div>
            <p className="sm mb6">
              Le mot était : <strong>{m!.mot!.mot}</strong>
            </p>
            <div style={{ overflowY: 'auto', maxHeight: 260 }}>
              {m!.lecture.map((d, i) => {
                const vraie = d.auteurId === null
                const nb = d.votes.length
                return (
                  <div key={i} className={'rev-item rev-shown ' + (vraie ? 'vraie' : nb > 0 ? 'bluff' : '')} style={{ animation: `pageTurn .35s ease-out ${i * 0.12}s both` }}>
                    <div className="rev-aut">
                      {vraie ? '✦ Vraie définition' : `Par ${nom(d.auteurId!)}`} — {nb} vote{nb > 1 ? 's' : ''}
                      {nb > 0 && ` (${d.votes.map(nom).join(', ')})`}
                    </div>
                    <p className="mot-def" style={{ fontSize: 13 }}>
                      {d.texte}
                    </p>
                  </div>
                )
              })}
            </div>
            <div className="filet mt12"></div>
            <h3 className="mt12 mb6">Points de la manche</h3>
            <Classement lignes={lignes} prefixe="+" />
            <div className="spacer"></div>
            {dernier ? (
              <button className="btn btn-or mt12" onClick={finDePartie}>
                Voir les scores finaux →
              </button>
            ) : (
              <button className="btn btn-p mt12" onClick={mancheSuivante}>
                Manche suivante →
              </button>
            )}
          </Ecran>
        )
      }

      case 'fin':
        return (
          <Ecran>
            <Entete titre="Fin de partie" />
            <h1 style={{ fontSize: 24 }}>
              Résultats
              <br />
              finaux
            </h1>
            <div className="orn mt6">✦ ✦ ✦</div>
            <div className="filet mb12"></div>
            <Classement lignes={classement} />
            <div className="spacer"></div>
            <button className="btn btn-p mt20" onClick={rejouer}>
              Rejouer avec les mêmes joueurs →
            </button>
            <button className="btn btn-s mt8" onClick={quitter}>
              Accueil
            </button>
          </Ecran>
        )
    }
  }
}

// ─── Feuilletage du dictionnaire ───
function EcranDico({ entete, exclus, choisi, valider }: { entete: ReactNode; exclus: string[]; choisi: Mot | null; valider: (m: Mot) => void }) {
  const [version, setVersion] = useState(0) // force le recalcul après réinitialisation
  const pages = useMemo(() => {
    const deja = motsJoues()
    exclus.forEach((e) => deja.add(e))
    return parLettre(MOTS.filter((x) => !deja.has(cleNom(x.mot))))
  }, [exclus, version])
  const [lettre, setLettre] = useState<string | null>(null)
  const [sel, setSel] = useState<Mot | null>(choisi)
  const page = pages.find(([l]) => l === lettre) ?? pages[0]
  const restants = pages.reduce((n, [, t]) => n + t.length, 0)

  if (restants === 0) {
    return (
      <Ecran>
        {entete}
        <h2>Dictionnaire épuisé</h2>
        <p className="mt12">Tous les mots ont déjà été joués sur ce téléphone.</p>
        <div className="spacer"></div>
        <button className="btn btn-p" onClick={() => (oublierMotsJoues(), setVersion(version + 1))}>
          Remettre tous les mots en jeu
        </button>
      </Ecran>
    )
  }

  return (
    <Ecran>
      {entete}
      <h2>Feuilleter le dictionnaire</h2>
      <div className="dico-wrap mt12">
        <p className="page-lbl">
          Page {page[0]} · {restants} mots jamais joués
        </p>
        <div className="lettres">
          {pages.map(([l]) => (
            <button key={l} className={'lettre' + (l === page[0] ? ' sel' : '')} onClick={() => setLettre(l)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="dico-scroll">
        {page[1].map((x) => (
          <div key={x.mot} className={'dico-entry' + (sel?.mot === x.mot ? ' sel' : '')} onClick={() => setSel(x)}>
            <span className="d-mot">{x.mot}</span>
            <span className="d-nat">{x.nature}</span>
            <div className="d-def">{x.definition}</div>
          </div>
        ))}
      </div>
      <div className="spacer"></div>
      <button
        className="btn btn-s mt10"
        onClick={() => {
          const tous = pages.flatMap(([, t]) => t)
          const x = tous[Math.floor(Math.random() * tous.length)]
          setLettre(pages.find(([, t]) => t.includes(x))![0])
          setSel(x)
        }}
      >
        🎲 Un mot au hasard
      </button>
      <button className="btn btn-p mt8" disabled={!sel} onClick={() => sel && valider(sel)}>
        Valider ce mot →
      </button>
    </Ecran>
  )
}
