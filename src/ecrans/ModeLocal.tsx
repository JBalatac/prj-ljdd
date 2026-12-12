import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CONSEILS, MOTS, parLettre } from "../data/dictionnaire";
import { calculerPoints, cleNom, melanger, nouvelId } from "../game/logique";
import type { Definition, Joueur, MancheJouee, Mot } from "../game/types";
import {
  ajouterPartie,
  marquerMotJoue,
  motsJoues,
  oublierMotsJoues,
} from "../stockage";
import { Annonce, Classement, Ecran, Entete, Menu, Modale } from "./Communs";
import { ContenuRegles } from "./Regles";

type Phase =
  | "joueurs"
  | "annonceMaitre"
  | "dico"
  | "confirmMot"
  | "annonceRedac"
  | "secret"
  | "rediger"
  | "relire"
  | "tousRediges"
  | "preparation"
  | "lecture"
  | "vote"
  | "resultats"
  | "fin";

interface Partie {
  joueurs: Joueur[];
  manchesMax: number;
  manche: number;
  maitreIdx: number;
  scores: Record<string, number>;
  manches: MancheJouee[];
  motsDeLaPartie: string[];
}

interface Manche {
  mot: Mot | null;
  redacteurs: string[]; // ids, ordre de passage
  redIdx: number;
  brouillon: string;
  defs: Definition[];
  lecture: Definition[];
  lectureIdx: number;
  votes: Record<string, number>; // id votant -> index dans lecture
  points: Record<string, number>;
}

const MIN = 3;
const MAX = 10;

function nouvelleManche(p: Partie): Manche {
  const maitre = p.joueurs[p.maitreIdx];
  return {
    mot: null,
    redacteurs: melanger(
      p.joueurs.filter((j) => j.id !== maitre.id).map((j) => j.id),
    ),
    redIdx: 0,
    brouillon: "",
    defs: [],
    lecture: [],
    lectureIdx: 0,
    votes: {},
    points: {},
  };
}

export function ModeLocal({ quitter }: { quitter: () => void }) {
  const [phase, setPhase] = useState<Phase>("joueurs");
  const [saisie, setSaisie] = useState<string[]>(["", "", "", ""]);
  const [mancheFixe, setMancheFixe] = useState(false);
  const [nbManches, setNbManches] = useState(4);
  const [erreur, setErreur] = useState("");
  const [partie, setPartie] = useState<Partie | null>(null);
  const [m, setM] = useState<Manche | null>(null);
  const [menu, setMenu] = useState(false);
  const [modale, setModale] = useState<"scores" | "regles" | null>(null);

  const nom = (id: string) =>
    partie?.joueurs.find((j) => j.id === id)?.nom ?? "?";
  const maitre = partie ? partie.joueurs[partie.maitreIdx] : null;
  const lblManche = partie
    ? `Manche ${partie.manche} / ${partie.manchesMax}`
    : "";

  const ouvrirMenu = () => setMenu(true);
  const entete = (t: string) => <Entete titre={t} onMenu={ouvrirMenu} />;

  // ─── Configuration des joueurs ───
  function demarrer() {
    // Les lignes laissées vides sont ignorées : pas de « Joueur 4 » fantôme.
    const noms = saisie.map((s) => s.trim()).filter((s) => s !== "");
    if (noms.length < MIN) {
      setErreur(
        `Il faut au moins ${MIN} prénoms pour jouer (${noms.length} saisi${noms.length > 1 ? "s" : ""}).`,
      );
      return;
    }
    const cles = noms.map(cleNom);
    const doublon = noms.find((_, i) => cles.indexOf(cles[i]) !== i);
    if (doublon) {
      setErreur(
        `Deux joueurs s’appellent « ${doublon} ». Ajoutez une initiale pour les distinguer.`,
      );
      return;
    }
    setErreur("");
    const joueurs = melanger(noms.map((n) => ({ id: nouvelId(), nom: n })));
    lancerPartie(joueurs, mancheFixe ? nbManches : joueurs.length);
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
    };
    setPartie(p);
    setM(nouvelleManche(p));
    setPhase("annonceMaitre");
  }

  // ─── Rédaction ───
  function validerDefinition() {
    if (!m || !partie) return;
    const texte = m.brouillon.trim();
    const defs = [
      ...m.defs,
      { auteurId: m.redacteurs[m.redIdx], texte, votes: [] },
    ];
    const redIdx = m.redIdx + 1;
    setM({ ...m, defs, redIdx, brouillon: "" });
    setPhase(redIdx >= m.redacteurs.length ? "tousRediges" : "annonceRedac");
  }

  function preparerLecture() {
    if (!m?.mot) return;
    const lecture = melanger([
      ...m.defs,
      { auteurId: null, texte: m.mot.definition, votes: [] },
    ]);
    setM({ ...m, lecture, lectureIdx: 0 });
    setPhase("preparation");
  }

  // ─── Vote et points ───
  function validerVotes() {
    if (!m || !partie || !maitre || !m.mot) return;
    const lecture = m.lecture.map((d) => ({ ...d, votes: [] as string[] }));
    Object.entries(m.votes).forEach(([votant, idx]) =>
      lecture[idx].votes.push(votant),
    );
    const points = calculerPoints(lecture, maitre.id, m.redacteurs);
    const scores = { ...partie.scores };
    Object.entries(points).forEach(
      ([id, pts]) => (scores[id] = (scores[id] ?? 0) + pts),
    );
    const archive: MancheJouee = {
      maitre: maitre.nom,
      mot: m.mot.mot,
      nature: m.mot.nature,
      defs: lecture.map((d) => ({
        auteur: d.auteurId === null ? null : nom(d.auteurId),
        texte: d.texte,
        votes: d.votes.map(nom),
      })),
    };
    marquerMotJoue(m.mot.mot);
    setPartie({
      ...partie,
      scores,
      manches: [...partie.manches, archive],
      motsDeLaPartie: [...partie.motsDeLaPartie, cleNom(m.mot.mot)],
    });
    setM({ ...m, lecture, points });
    setPhase("resultats");
  }

  function mancheSuivante() {
    if (!partie) return;
    const p = {
      ...partie,
      manche: partie.manche + 1,
      maitreIdx: (partie.maitreIdx + 1) % partie.joueurs.length,
    };
    setPartie(p);
    setM(nouvelleManche(p));
    setPhase("annonceMaitre");
  }

  const classement = useMemo(
    () =>
      partie
        ? [...partie.joueurs]
            .sort((a, b) => partie.scores[b.id] - partie.scores[a.id])
            .map((j) => ({ nom: j.nom, pts: partie.scores[j.id] }))
        : [],
    [partie],
  );

  function finDePartie() {
    if (!partie) return;
    const now = new Date();
    ajouterPartie({
      date:
        now.toLocaleDateString("fr-FR", {
          day: "numeric",
          month: "long",
          year: "numeric",
        }) +
        " à " +
        now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      joueurs: partie.joueurs.map((j) => j.nom),
      classement: classement.map((c) => ({ joueur: c.nom, pts: c.pts })),
      manches: partie.manches,
    });
    setPhase("fin");
  }

  function rejouer() {
    if (!partie) return;
    // Nouvel ordre tiré au sort : le premier Maître change.
    lancerPartie(melanger(partie.joueurs), partie.manchesMax);
  }

  function retourAccueil() {
    if (
      phase === "joueurs" ||
      phase === "fin" ||
      confirm("Retourner à l’accueil ?\n\nLa partie en cours sera perdue.")
    )
      quitter();
  }

  const menuItems = [
    ...(partie && phase !== "joueurs"
      ? [{ label: "Scores en cours", action: () => setModale("scores") }]
      : []),
    { label: "Règles du jeu", action: () => setModale("regles") },
    { label: "Retour à l’accueil", action: retourAccueil, danger: true },
  ];

  return (
    <>
      {renderPhase()}
      <Menu ouvert={menu} fermer={() => setMenu(false)} items={menuItems} />
      {modale === "regles" && (
        <Modale titre="Comment jouer ?" fermer={() => setModale(null)}>
          <ContenuRegles />
        </Modale>
      )}
      {modale === "scores" && partie && (
        <Modale titre="Scores en cours" fermer={() => setModale(null)}>
          <p className="sm mb10">{lblManche}</p>
          <Classement lignes={classement} />
        </Modale>
      )}
    </>
  );

  function renderPhase() {
    switch (phase) {
      case "joueurs":
        return (
          <Ecran>
            {entete("Configuration")}
            <h2>Les joueurs</h2>
            <p className="sm mt6 mb14">
              De 3 à 10 joueurs. Idéalement 5 ou 6. Les lignes vides sont
              ignorées.
            </p>
            <div className="filet"></div>
            {saisie.map((s, i) => (
              <div key={i} className="j-item">
                <span className="j-num">{i + 1}.</span>
                <input
                  type="text"
                  value={s}
                  maxLength={20}
                  placeholder={i < MIN ? "Prénom" : "Prénom (facultatif)"}
                  onChange={(e) =>
                    setSaisie(
                      saisie.map((x, k) => (k === i ? e.target.value : x)),
                    )
                  }
                />
                {saisie.length > MIN && (
                  <span
                    className="j-del"
                    onClick={() => setSaisie(saisie.filter((_, k) => k !== i))}
                  >
                    ×
                  </span>
                )}
              </div>
            ))}
            {saisie.length < MAX && (
              <button
                className="btn btn-s mt12"
                onClick={() => setSaisie([...saisie, ""])}
              >
                + Ajouter un joueur
              </button>
            )}
            <div className="filet mt12"></div>
            <label
              style={{
                fontSize: 13,
                color: "var(--gris)",
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <input
                type="checkbox"
                checked={mancheFixe}
                onChange={(e) => setMancheFixe(e.target.checked)}
                style={{ accentColor: "var(--rouge)" }}
              />
              <span>Choisir le nombre de manches</span>
            </label>
            {mancheFixe ? (
              <div className="dico-wrap" style={{ padding: "11px 12px 9px" }}>
                <p className="sm mb6">
                  Nombre de manches : <strong>{nbManches}</strong>
                  {nbManches < saisie.length &&
                    " — tout le monde ne sera pas Maître"}
                </p>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={nbManches}
                  onChange={(e) => setNbManches(+e.target.value)}
                />
              </div>
            ) : (
              <p className="sm mt6">
                Par défaut : une manche par joueur, chacun est Maître une fois.
              </p>
            )}
            {erreur && <p className="erreur">{erreur}</p>}
            <div className="spacer"></div>
            <button className="btn btn-p mt14" onClick={demarrer}>
              Valider les joueurs
            </button>
            <button className="btn btn-s mt8" onClick={quitter}>
              Retour
            </button>
          </Ecran>
        );

      case "annonceMaitre":
        return (
          <Ecran encre>
            {entete(lblManche)}
            <div className="spacer"></div>
            <Annonce role="Maître du jeu" nom={maitre!.nom}>
              <p>
                Prenez le téléphone et choisissez un mot que personne ne
                connaît.
              </p>
            </Annonce>
            <div className="spacer"></div>
            <button className="btn btn-p" onClick={() => setPhase("dico")}>
              Je prends le téléphone
            </button>
          </Ecran>
        );

      case "dico":
        return (
          <EcranDico
            entete={entete(lblManche)}
            exclus={partie!.motsDeLaPartie}
            choisi={m!.mot}
            valider={(mot) => (setM({ ...m!, mot }), setPhase("confirmMot"))}
          />
        );

      case "confirmMot":
        return (
          <Ecran>
            {entete(lblManche)}
            <h2>Votre mot</h2>
            <div className="dico-card mt12">
              <p className="mot-big">{m!.mot!.mot}</p>
              <p className="mot-nat">{m!.mot!.nature}</p>
              <p className="mot-def mt10">{m!.mot!.definition}</p>
            </div>
            <p className="sm mt12 center">
              Cette définition restera secrète jusqu’à la lecture.
            </p>
            <div className="spacer"></div>
            <button
              className="btn btn-p mt14"
              onClick={() => setPhase("annonceRedac")}
            >
              Ce mot est parfait
            </button>
            <button className="btn btn-s mt8" onClick={() => setPhase("dico")}>
              Choisir un autre mot
            </button>
          </Ecran>
        );

      case "annonceRedac": {
        const total = m!.redacteurs.length;
        return (
          <Ecran encre>
            {entete(`Rédaction ${m!.redIdx + 1} sur ${total}`)}
            <div className="prog">
              <div
                className="prog-fill"
                style={{ width: `${(m!.redIdx / total) * 100}%` }}
              ></div>
            </div>
            <div className="spacer"></div>
            <Annonce role="À vous d’écrire" nom={nom(m!.redacteurs[m!.redIdx])}>
              <p>
                Inventez une définition pour
                <br />
                <strong>{m!.mot!.mot}</strong>
              </p>
            </Annonce>
            <div className="spacer"></div>
            <button className="btn btn-p" onClick={() => setPhase("secret")}>
              J’ai le téléphone
            </button>
          </Ecran>
        );
      }

      case "secret":
        return (
          <Ecran encre>
            {entete("Chut")}
            <div className="spacer"></div>
            <div className="ann">
              <p className="ann-nom" style={{ fontSize: 44 }}>
                Écran caché ?
              </p>
              <p>
                Personne ne doit lire votre définition par-dessus votre épaule.
              </p>
            </div>
            <div className="spacer"></div>
            <button className="btn btn-p" onClick={() => setPhase("rediger")}>
              Je suis seul à voir l’écran
            </button>
          </Ecran>
        );

      case "rediger":
        return (
          <Ecran>
            {entete("Rédaction")}
            <div className="dico-card mb12">
              <p className="mot-big">{m!.mot!.mot}</p>
              <p className="mot-nat">{m!.mot!.nature}</p>
              <p className="sm mt10">
                {CONSEILS[m!.mot!.nature] ??
                  "Imitez le style d’un dictionnaire."}
              </p>
            </div>
            <p className="sm mb6">Votre fausse définition</p>
            <textarea
              rows={6}
              maxLength={300}
              value={m!.brouillon}
              onChange={(e) => setM({ ...m!, brouillon: e.target.value })}
              placeholder="Ex : Se dit d’une plante des marais dont les feuilles…"
            />
            <p className="sm mt6">
              Soyez crédible : le but est que les autres votent pour elle.
            </p>
            <div className="spacer"></div>
            <button
              className="btn btn-p mt12"
              disabled={!m!.brouillon.trim()}
              onClick={() => setPhase("relire")}
            >
              Relire ma définition
            </button>
          </Ecran>
        );

      case "relire":
        return (
          <Ecran>
            {entete("Validation")}
            <h2>Votre définition</h2>
            <div className="dico-card mt12">
              <p className="mot-big">{m!.mot!.mot}</p>
              <p className="mot-def mt10">{m!.brouillon.trim()}</p>
            </div>
            <div className="spacer"></div>
            <button className="btn btn-p mt14" onClick={validerDefinition}>
              Valider cette définition
            </button>
            <button
              className="btn btn-s mt8"
              onClick={() => setPhase("rediger")}
            >
              Modifier
            </button>
          </Ecran>
        );

      case "tousRediges":
        return (
          <Ecran encre>
            {entete("Tout le monde a écrit")}
            <div className="spacer"></div>
            <Annonce role="Rendez le téléphone à" nom={maitre!.nom}>
              <p>Le Maître va lire les définitions à voix haute.</p>
            </Annonce>
            <div className="spacer"></div>
            <button className="btn btn-p" onClick={preparerLecture}>
              Le Maître a le téléphone
            </button>
          </Ecran>
        );

      case "preparation":
        return (
          <Ecran>
            {entete("Préparation")}
            <h2 className="mb12">Lisez en silence</h2>
            <p className="lead mb12">
              Parcourez les définitions pour les lire ensuite sans hésiter.
            </p>
            <div className="filet"></div>
            <div style={{ marginTop: 8, overflowY: "auto", maxHeight: 320 }}>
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
            <button
              className="btn btn-p mt12"
              onClick={() => setPhase("lecture")}
            >
              Je suis prêt à lire
            </button>
          </Ecran>
        );

      case "lecture": {
        const total = m!.lecture.length;
        const dernier = m!.lectureIdx >= total - 1;
        return (
          <Ecran>
            {entete("Lecture à voix haute")}
            <div className="badge">
              Définition {m!.lectureIdx + 1} sur {total}
            </div>
            <div className="dico-card mt6">
              <p className="mot-big">{m!.mot!.mot}</p>
              <p className="mot-nat">{m!.mot!.nature}</p>
              <p
                className="mot-def mt12"
                style={{ fontSize: 21, lineHeight: 1.5 }}
              >
                {m!.lecture[m!.lectureIdx].texte}
              </p>
            </div>
            <p className="sm mt12 center">
              Lisez-la à voix haute, sans hésiter.
            </p>
            <div className="spacer"></div>
            {m!.lectureIdx > 0 && (
              <button
                className="btn btn-s mt12"
                onClick={() => setM({ ...m!, lectureIdx: m!.lectureIdx - 1 })}
              >
                Précédente
              </button>
            )}
            {dernier ? (
              <button
                className="btn btn-or mt8"
                onClick={() => (setM({ ...m!, votes: {} }), setPhase("vote"))}
              >
                Passer au vote
              </button>
            ) : (
              <button
                className="btn btn-p mt8"
                onClick={() => setM({ ...m!, lectureIdx: m!.lectureIdx + 1 })}
              >
                Définition suivante
              </button>
            )}
          </Ecran>
        );
      }

      case "vote": {
        const manquants = m!.redacteurs.filter(
          (id) => m!.votes[id] === undefined,
        );
        return (
          <Ecran>
            {entete("Vote")}
            <h2 className="mb6">
              Quelle est la vraie définition de {m!.mot!.mot} ?
            </h2>
            <p className="sm mb10">
              Chaque joueur annonce son numéro, le Maître le note.
            </p>
            {m!.redacteurs.map((id) => (
              <div key={id} className="vote-joueur-row">
                <div className="vote-joueur-nom">{nom(id)}</div>
                <div className="vote-choices">
                  {m!.lecture.map((d, i) =>
                    d.auteurId === id ? null : (
                      <div
                        key={i}
                        className={
                          "vote-chip" + (m!.votes[id] === i ? " sel" : "")
                        }
                        onClick={() =>
                          setM({ ...m!, votes: { ...m!.votes, [id]: i } })
                        }
                      >
                        <span className="vote-num">{i + 1}.</span>
                        {d.texte.split(" ").slice(0, 4).join(" ")}…
                      </div>
                    ),
                  )}
                </div>
              </div>
            ))}
            {manquants.length > 0 && (
              <p className="sm mt10">
                En attente : {manquants.map(nom).join(", ")}
              </p>
            )}
            <div className="spacer"></div>
            <button
              className="btn btn-p mt14"
              disabled={manquants.length > 0}
              onClick={validerVotes}
            >
              Valider tous les votes
            </button>
          </Ecran>
        );
      }

      case "resultats": {
        const dernier = partie!.manche >= partie!.manchesMax;
        const lignes = [...partie!.joueurs]
          .sort((a, b) => (m!.points[b.id] ?? 0) - (m!.points[a.id] ?? 0))
          .map((j) => ({ nom: j.nom, pts: m!.points[j.id] ?? 0 }));
        return (
          <Ecran>
            {entete(lblManche)}
            <h2>{m!.mot!.mot}</h2>
            <p className="sm mb6">Voici qui a écrit quoi.</p>
            <div>
              {m!.lecture.map((d, i) => {
                const vraie = d.auteurId === null;
                const nb = d.votes.length;
                return (
                  <div
                    key={i}
                    className={
                      "rev-item " + (vraie ? "vraie" : nb > 0 ? "bluff" : "")
                    }
                    style={{
                      animation: `arrivee .3s ease-out ${i * 0.1}s both`,
                    }}
                  >
                    <div className="rev-aut">
                      {vraie
                        ? "La vraie définition"
                        : `Inventée par ${nom(d.auteurId!)}`}
                      {vraie
                        ? nb > 0
                          ? `, trouvée par ${d.votes.map(nom).join(", ")}`
                          : ", personne ne l’a trouvée"
                        : nb > 0
                          ? `, a piégé ${d.votes.map(nom).join(", ")}`
                          : ", personne n’y a cru"}
                    </div>
                    <p className="mot-def" style={{ fontSize: 16 }}>
                      {vraie ? (
                        <span
                          className="surligne anime"
                          style={{
                            animationDelay: `${m!.lecture.length * 0.1 + 0.2}s`,
                          }}
                        >
                          {d.texte}
                        </span>
                      ) : (
                        d.texte
                      )}
                    </p>
                  </div>
                );
              })}
            </div>
            <h3 className="mt16 mb6">Points de la manche</h3>
            <Classement lignes={lignes} prefixe="+" />
            <div className="spacer"></div>
            {dernier ? (
              <button className="btn btn-or mt12" onClick={finDePartie}>
                Voir les scores finaux
              </button>
            ) : (
              <button className="btn btn-p mt12" onClick={mancheSuivante}>
                Manche suivante
              </button>
            )}
          </Ecran>
        );
      }

      case "fin":
        return (
          <Ecran>
            <Entete titre="Fin de partie" />
            {(() => {
              const gagnants = classement
                .filter((c) => c.pts === classement[0]?.pts)
                .map((c) => c.nom);
              return (
                <>
                  <p className="sm">
                    {gagnants.length > 1 ? "Ex æquo en tête" : "Vainqueur"}
                  </p>
                  <h1 className="mb14">
                    <span className="surligne anime">
                      {gagnants.join(" et ")}
                    </span>
                  </h1>
                </>
              );
            })()}
            <Classement lignes={classement} />
            <div className="spacer"></div>
            <button className="btn btn-p mt20" onClick={rejouer}>
              Rejouer avec les mêmes joueurs
            </button>
            <button className="btn btn-s mt8" onClick={quitter}>
              Accueil
            </button>
          </Ecran>
        );
    }
  }
}

// ─── Feuilletage du dictionnaire ───
export function EcranDico({
  entete,
  exclus,
  choisi,
  valider,
}: {
  entete: ReactNode;
  exclus: string[];
  choisi: Mot | null;
  valider: (m: Mot) => void;
}) {
  const [version, setVersion] = useState(0); // force le recalcul après réinitialisation
  const pages = useMemo(() => {
    const deja = motsJoues();
    exclus.forEach((e) => deja.add(e));
    return parLettre(MOTS.filter((x) => !deja.has(cleNom(x.mot))));
  }, [exclus, version]);
  const [lettre, setLettre] = useState<string | null>(null);
  const [sel, setSel] = useState<Mot | null>(choisi);
  const page = pages.find(([l]) => l === lettre) ?? pages[0];
  const restants = pages.reduce((n, [, t]) => n + t.length, 0);
  const liste = useRef<HTMLDivElement>(null);
  // Amène le mot choisi (au hasard ou à la main) dans la zone visible.
  useEffect(() => {
    if (!sel || !liste.current) return;
    const el = [
      ...liste.current.querySelectorAll<HTMLElement>("[data-mot]"),
    ].find((e) => e.dataset.mot === sel.mot);
    // On ne fait défiler que la liste, pas toute la page.
    if (el) {
      const boite = liste.current.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      liste.current.scrollTop +=
        r.top - boite.top - (boite.height - r.height) / 2;
    }
    document
      .querySelector<HTMLElement>(".lettres .lettre.sel")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [sel, lettre]);

  if (restants === 0) {
    return (
      <Ecran>
        {entete}
        <h2>Dictionnaire épuisé</h2>
        <p className="mt12">
          Tous les mots ont déjà été joués sur ce téléphone.
        </p>
        <div className="spacer"></div>
        <button
          className="btn btn-p"
          onClick={() => (oublierMotsJoues(), setVersion(version + 1))}
        >
          Remettre tous les mots en jeu
        </button>
      </Ecran>
    );
  }

  return (
    <Ecran>
      {entete}
      <h2>Choisissez un mot</h2>
      <div className="dico-wrap mt12">
        <p className="page-lbl">
          Lettre {page[0]} : {page[1].length.toLocaleString("fr-FR")} mots (
          {restants.toLocaleString("fr-FR")} jamais joués au total)
        </p>
        <div className="lettres">
          {pages.map(([l]) => (
            <button
              key={l}
              className={"lettre" + (l === page[0] ? " sel" : "")}
              onClick={() => setLettre(l)}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      <p className="sm mt8">Touchez un mot pour lire sa définition.</p>
      <div className="dico-scroll" ref={liste}>
        {page[1].map((x) => {
          const actif = sel?.mot === x.mot;
          return (
            <div
              key={x.mot}
              data-mot={x.mot}
              className={"dico-entry" + (actif ? " sel" : "")}
              onClick={() => setSel(actif ? null : x)}
            >
              <span className="d-mot">{x.mot}</span>
              <span className="d-nat">{x.nature}</span>
              {actif && <div className="d-def">{x.definition}</div>}
            </div>
          );
        })}
      </div>
      <div className="spacer"></div>
      <div className="dico-actions">
        <button
          className="btn btn-s"
          onClick={() => {
            const tous = pages.flatMap(([, t]) => t);
            const x = tous[Math.floor(Math.random() * tous.length)];
            setLettre(pages.find(([, t]) => t.includes(x))![0]);
            setSel(x);
          }}
        >
          Un mot au hasard
        </button>
        <button
          className="btn btn-p mt8"
          disabled={!sel}
          onClick={() => sel && valider(sel)}
        >
          {sel ? `Valider « ${sel.mot} »` : "Valider ce mot"}
        </button>
      </div>
    </Ecran>
  );
}
