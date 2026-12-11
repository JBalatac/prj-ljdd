import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CONSEILS } from '../data/dictionnaire'
import type { Mot } from '../game/types'
import { ajouterPartie, marquerMotJoue } from '../stockage'
import {
  actionChoisirMot,
  actionDevenirHote,
  actionEnvoyerDefinition,
  actionForcerVote,
  actionJaiLu,
  actionLancer,
  actionMancheSuivante,
  actionPasserMaitre,
  actionQuitterAttente,
  actionTerminer,
  actionVoter,
  classement,
  DELAI_REPRISE_HOTE_MS,
  DUREES_REDAC,
  estConnecte,
  finDePhase,
  MAX_TEXTE,
  MIN_JOUEURS,
  motsDeLaPartie,
  nettoyerCode,
  nomDe,
  nonMaitres,
  normaliser,
  peutLancer,
  successeurHote,
  transitionHote,
  votesParDefinition,
} from '../enligne/deroule'
import { codeMemorise, creerPartie, memoriserCode, modeFaux, obtenirService, rejoindrePartie } from '../enligne/service'
import { ErreurEnLigne, type Ecritures, type PartieEnLigne, type ServiceEnLigne } from '../enligne/types'
import { Annonce, Classement, Ecran, Entete, Menu, Modale } from './Communs'
import { EcranDico } from './ModeLocal'
import { ContenuRegles } from './Regles'

type Agir = (f: (p: PartieEnLigne) => Ecritures) => Promise<boolean>

interface Ctx {
  p: PartieEnLigne
  s: ServiceEnLigne
  moi: string
  agir: Agir
  entete: (t: string) => ReactNode
}

function message(e: unknown): string {
  if (e instanceof ErreurEnLigne) return e.message
  return 'Une erreur est survenue : ' + ((e as Error)?.message ?? String(e))
}

function lirePrenom(): string {
  try {
    return localStorage.getItem('ljdd_prenom') ?? ''
  } catch {
    return ''
  }
}
function garderPrenom(n: string) {
  try {
    localStorage.setItem('ljdd_prenom', n.trim())
  } catch {
    /* ignoré */
  }
}

function lienPartie(code: string): string {
  return `${location.origin}${import.meta.env.BASE_URL}?partie=${code}${modeFaux() ? '&faux=1' : ''}`
}

/** Heure du serveur, rafraîchie quatre fois par seconde tant qu'un minuteur tourne. */
function useHorloge(s: ServiceEnLigne | null, actif: boolean): number {
  const [t, setT] = useState(() => s?.maintenant() ?? 0)
  useEffect(() => {
    if (!s || !actif) return
    const i = setInterval(() => setT(s.maintenant()), 250)
    return () => clearInterval(i)
  }, [s, actif])
  return t
}

export function ModeEnLigne({ quitter, codeInitial }: { quitter: () => void; codeInitial?: string }) {
  const [s, setS] = useState<ServiceEnLigne | null>(null)
  const [erreurConnexion, setErreurConnexion] = useState('')
  const [code, setCode] = useState<string | null>(null)
  const [p, setP] = useState<PartieEnLigne | null>(null)
  const [disparue, setDisparue] = useState(false)
  const [erreur, setErreur] = useState('')
  const [menu, setMenu] = useState(false)
  const [modale, setModale] = useState<'scores' | 'regles' | 'code' | null>(null)
  const pRef = useRef<PartieEnLigne | null>(null)
  useEffect(() => {
    pRef.current = p
  }, [p])

  // Connexion, puis reprise éventuelle d'une partie en cours (après un rechargement).
  useEffect(() => {
    let annule = false
    obtenirService()
      .then(async (svc) => {
        if (annule) return
        const memo = codeMemorise()
        if (memo && memo !== codeInitial) {
          try {
            const brut = await svc.lire(memo)
            const q = brut && normaliser(memo, brut)
            if (q && q.joueurs[svc.uid] && q.phase !== 'fin') {
              if (!annule) {
                setS(svc)
                setCode(memo)
              }
              return
            }
          } catch {
            /* on repart de zéro */
          }
          memoriserCode(null)
        }
        if (!annule) setS(svc)
      })
      .catch((e) => !annule && setErreurConnexion(message(e)))
    return () => {
      annule = true
    }
  }, [codeInitial])

  // Suivi de la partie en direct + présence.
  useEffect(() => {
    if (!s || !code) return
    let derniere: PartieEnLigne | null = null
    const fin = s.ecouter(code, (brut) => {
      if (!brut) {
        // Supprimée : après la fin, on garde l'affichage des scores.
        if (derniere?.phase !== 'fin') {
          setP(null)
          setDisparue(true)
          memoriserCode(null)
        }
        return
      }
      derniere = normaliser(code, brut)
      pRef.current = derniere
      setP(derniere)
    })
    const finPresence = s.presence(code)
    return () => {
      fin()
      finPresence()
    }
  }, [s, code])

  // Retire ?partie=… de l'adresse : un rechargement reprendra la partie sans redemander le code.
  useEffect(() => {
    const u = new URL(location.href)
    if (u.searchParams.has('partie')) {
      u.searchParams.delete('partie')
      history.replaceState(null, '', u.toString())
    }
  }, [])

  const moi = s?.uid ?? ''
  const estHote = !!p && p.hote === moi

  // L'hôte fait avancer la partie : fin de rédaction, de lecture, de vote…
  const enVol = useRef('')
  useEffect(() => {
    if (!s || !code || !estHote) return
    const tic = () => {
      const q = pRef.current
      if (!q || q.hote !== s.uid) return
      const cle = `${q.manche}|${q.phase}|${q.m?.maitre ?? ''}`
      if (enVol.current === cle) return
      const e = transitionHote(q, s.maintenant())
      if (!e) return
      enVol.current = cle
      s.maj(code, e).catch((err) => {
        enVol.current = ''
        setErreur(message(err))
      })
    }
    tic()
    const i = setInterval(tic, 500)
    return () => clearInterval(i)
  }, [s, code, estHote, p])

  // Si l'hôte a disparu, le joueur connecté le plus ancien reprend la main.
  const hoteAbsentDepuis = useRef<number | null>(null)
  const hoteAbsent = !!p && !estConnecte(p, p.hote) && p.phase !== 'fin'
  useEffect(() => {
    if (!s || !code || !hoteAbsent) {
      hoteAbsentDepuis.current = null
      return
    }
    hoteAbsentDepuis.current ??= Date.now()
    const i = setInterval(() => {
      const q = pRef.current
      if (!q || estConnecte(q, q.hote)) return
      if (Date.now() - (hoteAbsentDepuis.current ?? Date.now()) < DELAI_REPRISE_HOTE_MS) return
      if (successeurHote(q) !== s.uid) return
      const e = actionDevenirHote(q, s.uid)
      if (Object.keys(e).length) s.maj(code, e).catch(() => {})
    }, 1000)
    return () => clearInterval(i)
  }, [s, code, hoteAbsent])

  // Fin de partie : on l'inscrit une fois dans l'historique de ce téléphone.
  useEffect(() => {
    if (!p || p.phase !== 'fin' || !p.joueurs[moi]) return
    const cle = `ljdd_enligne_archivee_${p.code}_${p.creeLe}`
    try {
      if (sessionStorage.getItem(cle) || localStorage.getItem(cle)) return
      localStorage.setItem(cle, '1')
    } catch {
      /* au pire, pas de doublon possible dans cette page */
    }
    const now = new Date()
    ajouterPartie({
      date: now.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) + ' à ' + now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      joueurs: p.ordre.map((id) => nomDe(p, id)),
      classement: classement(p).map((c) => ({ joueur: c.nom, pts: c.pts })),
      manches: p.archives,
    })
    memoriserCode(null)
  }, [p, moi])

  // Les messages d'erreur s'effacent d'eux-mêmes.
  useEffect(() => {
    if (!erreur) return
    const t = setTimeout(() => setErreur(''), 5000)
    return () => clearTimeout(t)
  }, [erreur])

  const agir: Agir = async (f) => {
    const q = pRef.current
    if (!s || !code || !q) return false
    try {
      const e = f(q)
      if (Object.keys(e).length) await s.maj(code, e)
      return true
    } catch (err) {
      setErreur(message(err))
      return false
    }
  }

  function entrer(c: string) {
    setDisparue(false)
    memoriserCode(c)
    setCode(c)
  }

  async function quitterPartie() {
    const q = pRef.current
    if (q && s && code) {
      if (q.phase === 'attente') {
        const autres = Object.keys(q.joueurs).filter((id) => id !== moi)
        if (q.hote === moi && autres.length === 0) await s.supprimer(code).catch(() => {})
        else await agir((x) => actionQuitterAttente(x, moi))
      } else if (q.phase === 'fin' && q.hote === moi) {
        // Ménage : la partie terminée est effacée du serveur.
        await s.supprimer(code).catch(() => {})
      }
    }
    memoriserCode(null)
    quitter()
  }

  function demanderQuitter() {
    if (!p || p.phase === 'fin' || confirm(p.phase === 'attente' ? 'Quitter la salle d’attente ?' : 'Quitter la partie ?\n\nLes autres joueurs continueront sans vous.')) quitterPartie()
  }

  const ouvrirMenu = () => setMenu(true)
  const lblManche = p && p.manche > 0 ? `Manche ${p.manche} / ${p.manchesMax}` : 'En ligne'
  const entete = (t: string) => <Entete titre={t} onMenu={ouvrirMenu} />

  const menuItems = [
    ...(p && p.phase !== 'attente' ? [{ label: 'Scores en cours', action: () => setModale('scores') }] : []),
    ...(p ? [{ label: `Code de la partie : ${p.code}`, action: () => setModale('code') }] : []),
    { label: 'Règles du jeu', action: () => setModale('regles') },
    ...(estHote && p && p.phase !== 'attente' && p.phase !== 'fin'
      ? [{ label: 'Terminer la partie maintenant', action: () => confirm('Terminer la partie pour tout le monde ?') && agir((x) => actionTerminer(x, moi)) }]
      : []),
    { label: p ? 'Quitter la partie' : 'Retour à l’accueil', action: p ? demanderQuitter : quitter, danger: true },
  ]

  return (
    <>
      {contenu()}
      {erreur && (
        <div className="bandeau-erreur" role="alert" onClick={() => setErreur('')}>
          {erreur}
        </div>
      )}
      <Menu ouvert={menu} fermer={() => setMenu(false)} items={menuItems} />
      {modale === 'regles' && (
        <Modale titre="Comment jouer ?" fermer={() => setModale(null)}>
          <ContenuRegles />
        </Modale>
      )}
      {modale === 'scores' && p && (
        <Modale titre="Scores en cours" fermer={() => setModale(null)}>
          <p className="sm mb10">{lblManche}</p>
          <Classement lignes={classement(p)} />
        </Modale>
      )}
      {modale === 'code' && p && (
        <Modale titre="Inviter des joueurs" fermer={() => setModale(null)}>
          <Partage code={p.code} />
        </Modale>
      )}
    </>
  )

  function contenu() {
    if (erreurConnexion)
      return (
        <Ecran>
          <Entete titre="Jouer en ligne" />
          <h2>Connexion impossible</h2>
          <p className="mt12">{erreurConnexion}</p>
          <p className="sm mt12">Le mode un seul téléphone, lui, fonctionne sans Internet.</p>
          <div className="spacer"></div>
          <button className="btn btn-s" onClick={quitter}>
            Accueil
          </button>
        </Ecran>
      )
    if (!s) return <Attente texte="Connexion au serveur…" />
    if (disparue)
      return (
        <Ecran>
          <Entete titre="Jouer en ligne" />
          <h2>Partie introuvable</h2>
          <p className="mt12">Cette partie n’existe plus : elle a été terminée ou supprimée par l’hôte.</p>
          <div className="spacer"></div>
          <button className="btn btn-p" onClick={() => (setDisparue(false), setCode(null))}>
            Nouvelle partie en ligne
          </button>
          <button className="btn btn-s mt8" onClick={quitter}>
            Accueil
          </button>
        </Ecran>
      )
    if (!code) return <Entree s={s} codeInitial={codeInitial} entrer={entrer} retour={quitter} />
    if (!p) return <Attente texte="Ouverture de la partie…" />
    if (!p.joueurs[moi])
      return (
        <Ecran>
          <Entete titre="Jouer en ligne" />
          <h2>Vous n’êtes plus dans cette partie</h2>
          <p className="mt12">Elle a commencé sans vous. Demandez à l’hôte d’en créer une nouvelle.</p>
          <div className="spacer"></div>
          <button className="btn btn-s" onClick={() => (memoriserCode(null), quitter())}>
            Accueil
          </button>
        </Ecran>
      )

    const ctx: Ctx = { p, s, moi, agir, entete }
    return (
      <>
        {hoteAbsent && <AvisHote p={p} moi={moi} />}
        {phase(ctx)}
      </>
    )
  }

  function phase(ctx: Ctx) {
    switch (ctx.p.phase) {
      case 'attente':
        return <SalleAttente {...ctx} quitter={demanderQuitter} />
      case 'choix':
        return <Choix key={ctx.p.manche + ctx.p.m!.maitre} {...ctx} lblManche={lblManche} />
      case 'redaction':
        return <Redaction key={ctx.p.manche} {...ctx} />
      case 'lecture':
        return <Lecture {...ctx} />
      case 'vote':
        return <Vote key={ctx.p.manche} {...ctx} />
      case 'resultats':
        return <Resultats {...ctx} lblManche={lblManche} />
      case 'fin':
        return <Fin {...ctx} quitter={quitterPartie} />
    }
  }
}

// ─── Petits morceaux ───

function Attente({ texte }: { texte: string }) {
  return (
    <Ecran>
      <Entete titre="Jouer en ligne" />
      <div className="spacer"></div>
      <p className="center lead">{texte}</p>
      <div className="spacer"></div>
    </Ecran>
  )
}

function AvisHote({ p, moi }: { p: PartieEnLigne; moi: string }) {
  const succ = successeurHote(p)
  return (
    <div className="avis">
      {nomDe(p, p.hote)}, qui mène la partie, est hors ligne.{' '}
      {succ === moi ? 'S’il ne revient pas, vous prendrez le relais dans quelques secondes.' : succ ? `S’il ne revient pas, ${nomDe(p, succ)} prendra le relais.` : ''}
    </div>
  )
}

function Minuteur({ fin, maintenant }: { fin: number | null; maintenant: number }) {
  if (fin === null) return null
  const reste = Math.max(0, Math.ceil((fin - maintenant) / 1000))
  const mn = Math.floor(reste / 60)
  const sec = String(reste % 60).padStart(2, '0')
  return (
    <div className={'minuteur' + (reste <= 15 ? ' urgent' : '')} aria-live="polite">
      {reste > 0 ? `${mn}:${sec}` : 'Temps écoulé'}
    </div>
  )
}

/** Liste des joueurs avec une coche pour ceux qui ont fait l'action attendue. */
function Pointage({ p, ids, fait, libelle }: { p: PartieEnLigne; ids: string[]; fait: (id: string) => boolean; libelle: string }) {
  return (
    <div className="pointage">
      {ids.map((id) => (
        <div key={id} className={'pt-row' + (fait(id) ? ' fait' : '')}>
          <span className="pt-nom">
            {nomDe(p, id)}
            {!estConnecte(p, id) && <span className="hors-ligne"> hors ligne</span>}
          </span>
          <span className="pt-etat">{fait(id) ? libelle : '…'}</span>
        </div>
      ))}
    </div>
  )
}

function Partage({ code }: { code: string }) {
  const [copie, setCopie] = useState('')
  const lien = lienPartie(code)
  async function copier(texte: string, quoi: string) {
    try {
      await navigator.clipboard.writeText(texte)
      setCopie(quoi)
    } catch {
      setCopie('impossible')
    }
  }
  async function partager() {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Le jeu du dictionnaire', text: `Rejoins ma partie du jeu du dictionnaire ! Code : ${code}`, url: lien })
        return
      } catch {
        return // partage annulé
      }
    }
    copier(lien, 'lien')
  }
  return (
    <div>
      <p className="sm center">Code de la partie</p>
      <p className="code-partie">
        <span className="surligne">{code}</span>
      </p>
      <div className="gap8 mt12">
        <button className="btn btn-s btn-sm" onClick={partager}>
          Envoyer le lien d’invitation
        </button>
        <button className="btn btn-s btn-sm" onClick={() => copier(code, 'code')}>
          Copier le code
        </button>
      </div>
      {copie && <p className="sm center mt8">{copie === 'impossible' ? 'Copie impossible : dictez le code à vos amis.' : copie === 'code' ? 'Code copié.' : 'Lien copié.'}</p>}
    </div>
  )
}

// ─── Créer ou rejoindre ───

function Entree({ s, codeInitial, entrer, retour }: { s: ServiceEnLigne; codeInitial?: string; entrer: (c: string) => void; retour: () => void }) {
  const [vue, setVue] = useState<'choix' | 'creer' | 'rejoindre'>(codeInitial ? 'rejoindre' : 'choix')
  const [nom, setNom] = useState(lirePrenom)
  const [codeSaisi, setCodeSaisi] = useState(codeInitial ?? '')
  const [duree, setDuree] = useState(300)
  const [erreur, setErreur] = useState('')
  const [occupe, setOccupe] = useState(false)

  async function valider() {
    setErreur('')
    if (!nom.trim()) return setErreur('Indiquez votre prénom.')
    setOccupe(true)
    try {
      garderPrenom(nom)
      if (vue === 'creer') entrer(await creerPartie(s, nom, duree))
      else {
        const c = nettoyerCode(codeSaisi)
        if (!c) throw new ErreurEnLigne('Le code est fait de 4 lettres.')
        await rejoindrePartie(s, c, nom)
        entrer(c)
      }
    } catch (e) {
      setErreur(message(e))
      setOccupe(false)
    }
  }

  if (vue === 'choix')
    return (
      <Ecran>
        <Entete titre="Jouer en ligne" />
        <h2>Chacun sur son téléphone</h2>
        <p className="lead mt12">Jouez à distance : chaque joueur rédige et vote sur son propre téléphone.</p>
        <p className="sm mt12">De {MIN_JOUEURS} à 10 joueurs. Il faut une connexion Internet.</p>
        <div className="spacer"></div>
        <div className="gap8">
          <button className="btn btn-p" onClick={() => setVue('creer')}>
            Créer une partie
          </button>
          <button className="btn btn-s" onClick={() => setVue('rejoindre')}>
            Rejoindre une partie
          </button>
          <button className="btn btn-s btn-sm" onClick={retour}>
            Retour
          </button>
        </div>
      </Ecran>
    )

  return (
    <Ecran>
      <Entete titre={vue === 'creer' ? 'Créer une partie' : 'Rejoindre une partie'} />
      <h2>{vue === 'creer' ? 'Nouvelle partie' : 'Rejoindre'}</h2>
      {vue === 'rejoindre' && (
        <>
          <p className="sm mt14 mb6">Code de la partie</p>
          <input
            type="text"
            className="champ-code"
            value={codeSaisi}
            maxLength={4}
            autoCapitalize="characters"
            autoComplete="off"
            placeholder="ABCD"
            onChange={(e) => setCodeSaisi(e.target.value.toUpperCase())}
          />
        </>
      )}
      <p className="sm mt14 mb6">Votre prénom</p>
      <input type="text" value={nom} maxLength={20} placeholder="Prénom" onChange={(e) => setNom(e.target.value)} />
      {vue === 'creer' && (
        <>
          <p className="sm mt14 mb6">Temps pour rédiger chaque définition</p>
          <div className="vote-choices">
            {DUREES_REDAC.map((d) => (
              <button key={d} className={'vote-chip' + (duree === d ? ' sel' : '')} onClick={() => setDuree(d)}>
                {d / 60} minutes
              </button>
            ))}
          </div>
          <p className="sm mt10">Le vote dure 2 minutes au plus.</p>
        </>
      )}
      {erreur && <p className="erreur">{erreur}</p>}
      <div className="spacer"></div>
      <button className="btn btn-p mt14" disabled={occupe} onClick={valider}>
        {occupe ? 'Un instant…' : vue === 'creer' ? 'Créer la partie' : 'Rejoindre la partie'}
      </button>
      <button className="btn btn-s mt8" onClick={() => (setErreur(''), setVue('choix'))}>
        Retour
      </button>
    </Ecran>
  )
}

// ─── Salle d'attente ───

function SalleAttente({ p, moi, agir, entete, quitter }: Ctx & { quitter: () => void }) {
  const ids = Object.keys(p.joueurs).sort((a, b) => p.joueurs[a].arrivee - p.joueurs[b].arrivee)
  const connectes = ids.filter((id) => estConnecte(p, id)).length
  return (
    <Ecran>
      {entete('Salle d’attente')}
      <Partage code={p.code} />
      <div className="filet"></div>
      <h3 className="mb6">
        Joueurs ({ids.length}) <span className="sm">· rédaction en {p.dureeRedac / 60} minutes</span>
      </h3>
      {ids.map((id, i) => (
        <div key={id} className={'j-item' + (estConnecte(p, id) ? '' : ' absent')}>
          <span className="j-num">{i + 1}.</span>
          <span className="j-nom">
            {p.joueurs[id].nom}
            {id === moi && ' (vous)'}
          </span>
          <span className="sm">{id === p.hote ? 'hôte' : estConnecte(p, id) ? '' : 'hors ligne'}</span>
        </div>
      ))}
      <div className="spacer"></div>
      {p.hote === moi ? (
        <>
          {!peutLancer(p) && <p className="sm center">Il faut au moins {MIN_JOUEURS} joueurs connectés pour commencer.</p>}
          <button className="btn btn-p mt12" disabled={!peutLancer(p)} onClick={() => agir((x) => actionLancer(x, moi))}>
            Lancer la partie ({connectes} joueurs)
          </button>
        </>
      ) : (
        <p className="sm center">{nomDe(p, p.hote)} lancera la partie quand tout le monde sera là.</p>
      )}
      <button className="btn btn-s mt8" onClick={quitter}>
        Quitter
      </button>
    </Ecran>
  )
}

// ─── Choix du mot ───

function Choix({ p, moi, agir, entete, lblManche }: Ctx & { lblManche: string }) {
  const m = p.m!
  const [etape, setEtape] = useState<'annonce' | 'dico' | 'confirm' | 'envoye'>('annonce')
  const [mot, setMot] = useState<Mot | null>(null)

  if (m.maitre !== moi) {
    const absent = !estConnecte(p, m.maitre)
    return (
      <Ecran encre>
        {entete(lblManche)}
        <div className="spacer"></div>
        <Annonce role="Maître du jeu" nom={nomDe(p, m.maitre)}>
          <p>{absent ? 'Le Maître est hors ligne…' : 'choisit un mot que personne ne connaît. Préparez-vous à écrire !'}</p>
        </Annonce>
        <div className="spacer"></div>
        {absent && p.hote === moi && (
          <button className="btn btn-p" onClick={() => agir((x) => actionPasserMaitre(x, moi))}>
            Passer au Maître suivant
          </button>
        )}
      </Ecran>
    )
  }

  if (etape === 'annonce')
    return (
      <Ecran encre>
        {entete(lblManche)}
        <div className="spacer"></div>
        <Annonce role="Maître du jeu" nom="C’est vous !">
          <p>Choisissez un mot que personne ne connaît. Les autres rédigeront une fausse définition.</p>
        </Annonce>
        <div className="spacer"></div>
        <button className="btn btn-p" onClick={() => setEtape('dico')}>
          Ouvrir le dictionnaire
        </button>
      </Ecran>
    )

  if (etape === 'dico') return <EcranDico entete={entete(lblManche)} exclus={motsDeLaPartie(p)} choisi={mot} valider={(x) => (setMot(x), setEtape('confirm'))} />

  return (
    <Ecran>
      {entete(lblManche)}
      <h2>Votre mot</h2>
      <div className="dico-card mt12">
        <p className="mot-big">{mot!.mot}</p>
        <p className="mot-nat">{mot!.nature}</p>
        <p className="mot-def mt10">{mot!.definition}</p>
      </div>
      <p className="sm mt12 center">Cette définition restera secrète jusqu’à la lecture.</p>
      <div className="spacer"></div>
      <button
        className="btn btn-p mt14"
        disabled={etape === 'envoye'}
        onClick={async () => {
          setEtape('envoye')
          if (await agir((x) => actionChoisirMot(x, moi, mot!))) marquerMotJoue(mot!.mot)
          else setEtape('confirm')
        }}
      >
        {etape === 'envoye' ? 'Envoi…' : 'Ce mot est parfait'}
      </button>
      <button className="btn btn-s mt8" disabled={etape === 'envoye'} onClick={() => setEtape('dico')}>
        Choisir un autre mot
      </button>
    </Ecran>
  )
}

// ─── Rédaction ───

function Redaction({ p, s, moi, agir, entete }: Ctx) {
  const m = p.m!
  const maintenant = useHorloge(s, true)
  const fin = finDePhase(p)
  const envoyee = m.defs?.[moi] ?? ''
  const [brouillon, setBrouillon] = useState(envoyee)
  const [edition, setEdition] = useState(!envoyee)
  const ecoule = fin !== null && maintenant >= fin
  const redacteurs = nonMaitres(p)

  // Temps écoulé : on envoie ce qui est écrit, même sans validation.
  const autoEnvoi = useRef(false)
  useEffect(() => {
    if (ecoule && !autoEnvoi.current && m.maitre !== moi && brouillon.trim() && brouillon.trim() !== envoyee) {
      autoEnvoi.current = true
      agir((x) => actionEnvoyerDefinition(x, moi, brouillon))
    }
  }, [ecoule, brouillon, envoyee, m.maitre, moi, agir])

  if (m.maitre === moi)
    return (
      <Ecran>
        {entete('Rédaction')}
        <Minuteur fin={fin} maintenant={maintenant} />
        <div className="dico-card mt10">
          <p className="mot-big">{m.mot?.mot}</p>
          <p className="mot-nat">{m.mot?.nature}</p>
          <p className="mot-def mt10">{m.vraie}</p>
        </div>
        <h3 className="mt16 mb6">Les autres rédigent</h3>
        <Pointage p={p} ids={redacteurs} fait={(id) => !!m.defs?.[id]} libelle="a rendu" />
        <div className="spacer"></div>
        <p className="sm center">La lecture commencera quand tout le monde aura rendu sa définition, ou à la fin du temps.</p>
      </Ecran>
    )

  if (!edition && envoyee)
    return (
      <Ecran>
        {entete('Rédaction')}
        <Minuteur fin={fin} maintenant={maintenant} />
        <h2 className="mt10">Définition envoyée</h2>
        <div className="dico-card mt12">
          <p className="mot-big">{m.mot?.mot}</p>
          <p className="mot-def mt10">{envoyee}</p>
        </div>
        <h3 className="mt16 mb6">En attente des autres</h3>
        <Pointage p={p} ids={redacteurs} fait={(id) => !!m.defs?.[id]} libelle="a rendu" />
        <div className="spacer"></div>
        {!ecoule && (
          <button className="btn btn-s mt12" onClick={() => (setBrouillon(envoyee), setEdition(true))}>
            Modifier ma définition
          </button>
        )}
      </Ecran>
    )

  return (
    <Ecran>
      {entete('Rédaction')}
      <Minuteur fin={fin} maintenant={maintenant} />
      <div className="dico-card mt10 mb12">
        <p className="sm">
          Maître du jeu : <strong>{nomDe(p, m.maitre)}</strong>
        </p>
        <p className="mot-big mt6">{m.mot?.mot}</p>
        <p className="mot-nat">{m.mot?.nature}</p>
        <p className="sm mt10">{CONSEILS[m.mot?.nature ?? ''] ?? 'Imitez le style d’un dictionnaire.'}</p>
      </div>
      <p className="sm mb6">Votre fausse définition</p>
      <textarea rows={6} maxLength={MAX_TEXTE} value={brouillon} disabled={ecoule} onChange={(e) => setBrouillon(e.target.value)} placeholder="Ex : Se dit d’une plante des marais dont les feuilles…" />
      <p className="sm mt6">{ecoule ? 'Temps écoulé.' : 'Soyez crédible : le but est que les autres votent pour elle.'}</p>
      <div className="spacer"></div>
      <button
        className="btn btn-p mt12"
        disabled={!brouillon.trim() || ecoule}
        onClick={async () => {
          if (await agir((x) => actionEnvoyerDefinition(x, moi, brouillon))) setEdition(false)
        }}
      >
        Envoyer ma définition
      </button>
    </Ecran>
  )
}

// ─── Lecture ───

function Lecture({ p, moi, agir, entete }: Ctx) {
  const m = p.m!
  const lecture = m.lecture ?? []
  const estMaitre = m.maitre === moi
  const lu = !!m.lus?.[moi]
  const lecteurs = nonMaitres(p)
  return (
    <Ecran>
      {entete('Lecture')}
      <div className="dico-card">
        <p className="mot-big">{m.mot?.mot}</p>
        <p className="mot-nat">{m.mot?.nature}</p>
      </div>
      <p className="sm mt12 mb6">{estMaitre ? 'Voici les définitions, dans le même ordre pour tous. Vous pouvez les lire à voix haute.' : 'Lisez attentivement : l’une d’elles est la vraie.'}</p>
      {lecture.map((d, i) => (
        <div key={i} className="rev-item">
          <div className="rev-aut">Définition {i + 1}</div>
          <p className="mot-def">{d.texte}</p>
        </div>
      ))}
      <h3 className="mt16 mb6">Qui a lu ?</h3>
      <Pointage p={p} ids={lecteurs} fait={(id) => !!m.lus?.[id]} libelle="a lu" />
      <div className="spacer"></div>
      {!estMaitre && (
        <button className="btn btn-p mt12" disabled={lu} onClick={() => agir((x) => actionJaiLu(x, moi))}>
          {lu ? 'En attente des autres…' : 'J’ai lu'}
        </button>
      )}
      {(estMaitre || (p.hote === moi && !estConnecte(p, m.maitre))) && (
        <button className="btn btn-or mt12" disabled={m.forcer} onClick={() => agir((x) => actionForcerVote(x, moi))}>
          Passer au vote maintenant
        </button>
      )}
    </Ecran>
  )
}

// ─── Vote ───

function Vote({ p, s, moi, agir, entete }: Ctx) {
  const m = p.m!
  const lecture = m.lecture ?? []
  const maintenant = useHorloge(s, true)
  const fin = finDePhase(p)
  const ecoule = fin !== null && maintenant >= fin
  const envoye = m.votes?.[moi]
  const [choix, setChoix] = useState<number | null>(envoye ?? null)
  const votants = nonMaitres(p)
  const peutVoter = votants.includes(moi)

  // Temps écoulé : un choix non validé est quand même envoyé.
  const autoEnvoi = useRef(false)
  useEffect(() => {
    if (ecoule && !autoEnvoi.current && peutVoter && choix !== null && choix !== envoye) {
      autoEnvoi.current = true
      agir((x) => actionVoter(x, moi, choix))
    }
  }, [ecoule, choix, envoye, peutVoter, moi, agir])

  if (!peutVoter)
    return (
      <Ecran>
        {entete('Vote')}
        <Minuteur fin={fin} maintenant={maintenant} />
        <h2 className="mt10">Les joueurs votent</h2>
        <p className="sm mt6 mb10">Quelle est la vraie définition de {m.mot?.mot} ?</p>
        <Pointage p={p} ids={votants} fait={(id) => m.votes?.[id] !== undefined} libelle="a voté" />
        <div className="spacer"></div>
        <p className="sm center">Les résultats s’afficheront quand tout le monde aura voté, ou au bout de 2 minutes.</p>
      </Ecran>
    )

  return (
    <Ecran>
      {entete('Vote')}
      <Minuteur fin={fin} maintenant={maintenant} />
      <h2 className="mt10 mb6">Quelle est la vraie définition de {m.mot?.mot} ?</h2>
      {lecture.map((d, i) => {
        const sienne = d.auteur === moi
        return (
          <button
            key={i}
            className={'rev-item choix-def' + (choix === i ? ' sel' : '') + (sienne ? ' sienne' : '')}
            disabled={sienne || ecoule}
            onClick={() => setChoix(i)}
          >
            <div className="rev-aut">{sienne ? `Définition ${i + 1}, la vôtre : pas de vote possible` : `Définition ${i + 1}`}</div>
            <p className="mot-def">{d.texte}</p>
          </button>
        )
      })}
      {envoye !== undefined && <p className="sm mt10">Vote enregistré pour la définition {envoye + 1}. Vous pouvez encore changer d’avis.</p>}
      <div className="spacer"></div>
      <button className="btn btn-p mt12" disabled={choix === null || choix === envoye || ecoule} onClick={() => choix !== null && agir((x) => actionVoter(x, moi, choix))}>
        {choix === null ? 'Choisissez une définition' : `Voter pour la définition ${choix + 1}`}
      </button>
    </Ecran>
  )
}

// ─── Révélation ───

function Resultats({ p, moi, agir, entete, lblManche }: Ctx & { lblManche: string }) {
  const m = p.m!
  const lecture = m.lecture ?? []
  const votes = votesParDefinition(p)
  const nom = (id: string) => nomDe(p, id)
  const points = m.points ?? {}
  const lignes = [...p.ordre].sort((a, b) => (points[b] ?? 0) - (points[a] ?? 0)).map((id) => ({ nom: nom(id), pts: points[id] ?? 0 }))
  const dernier = p.manche >= p.manchesMax
  return (
    <Ecran>
      {entete(lblManche)}
      <h2>{m.mot?.mot}</h2>
      <p className="sm mb6">Voici qui a écrit quoi.</p>
      <div>
        {lecture.map((d, i) => {
          const vraie = d.auteur === ''
          const v = votes[i] ?? []
          return (
            <div key={i} className={'rev-item ' + (vraie ? 'vraie' : v.length > 0 ? 'bluff' : '')} style={{ animation: `arrivee .3s ease-out ${i * 0.1}s both` }}>
              <div className="rev-aut">
                {vraie ? 'La vraie définition' : `Inventée par ${nom(d.auteur)}`}
                {vraie
                  ? v.length > 0 ? `, trouvée par ${v.map(nom).join(', ')}` : ', personne ne l’a trouvée'
                  : v.length > 0 ? `, a piégé ${v.map(nom).join(', ')}` : ', personne n’y a cru'}
              </div>
              <p className="mot-def" style={{ fontSize: 16 }}>
                {vraie ? <span className="surligne anime" style={{ animationDelay: `${lecture.length * 0.1 + 0.2}s` }}>{d.texte}</span> : d.texte}
              </p>
            </div>
          )
        })}
      </div>
      <h3 className="mt16 mb6">Points de la manche</h3>
      <Classement lignes={lignes} prefixe="+" />
      <h3 className="mt16 mb6">Classement</h3>
      <Classement lignes={classement(p)} />
      <div className="spacer"></div>
      {p.hote === moi ? (
        <button className={'btn mt12 ' + (dernier ? 'btn-or' : 'btn-p')} onClick={() => agir((x) => actionMancheSuivante(x, moi))}>
          {dernier ? 'Voir les scores finaux' : 'Manche suivante'}
        </button>
      ) : (
        <p className="sm center mt12">{nom(p.hote)} lancera {dernier ? 'les scores finaux' : 'la manche suivante'}.</p>
      )}
    </Ecran>
  )
}

function Fin({ p, quitter }: Ctx & { quitter: () => void }) {
  const lignes = classement(p)
  const gagnants = lignes.filter((c) => c.pts === lignes[0]?.pts).map((c) => c.nom)
  return (
    <Ecran>
      <Entete titre="Fin de partie" />
      <p className="sm">{gagnants.length > 1 ? 'Ex æquo en tête' : 'Vainqueur'}</p>
      <h1 className="mb14">
        <span className="surligne anime">{gagnants.join(' et ')}</span>
      </h1>
      <Classement lignes={lignes} />
      <p className="sm mt12">La partie est enregistrée dans « Parties jouées » sur ce téléphone.</p>
      <div className="spacer"></div>
      <button className="btn btn-p mt20" onClick={quitter}>
        Accueil
      </button>
    </Ecran>
  )
}
