export function ContenuRegles() {
  const p = { fontSize: 15, lineHeight: 1.55 }
  return (
    <>
      <p className="sm mb14">Le jeu du bluff lexical depuis 1977 (plus ou moins).</p>
      <div className="regle-phase">
        <h3>① Le Maître choisit un mot</h3>
        <p style={p}>
          Le Maître du jeu feuillette le dictionnaire et trouve un mot que <em>personne ne connaît</em>. Il garde la vraie
          définition secrète.
        </p>
      </div>
      <div className="regle-phase">
        <h3>② Chacun invente une définition</h3>
        <p style={p}>
          Chaque joueur (sauf le Maître) rédige une fausse définition <em>crédible</em>. Pas « Zymase : bruit des escargots en
          colère », plutôt une phrase qui sent le dictionnaire.
        </p>
      </div>
      <div className="regle-phase">
        <h3>③ La lecture</h3>
        <p style={p}>
          Toutes les définitions, vraie incluse, sont présentées dans un ordre aléatoire. En mode un téléphone, le Maître les
          lit à voix haute.
        </p>
      </div>
      <div className="regle-phase">
        <h3>④ Le vote</h3>
        <p style={p}>Chacun désigne la définition qu’il croit vraie. On ne peut pas voter pour la sienne.</p>
      </div>
      <div className="filet"></div>
      <h3 className="mb6">Calcul des points</h3>
      <p style={{ fontSize: 15, lineHeight: 1.7 }}>
        <strong>Trouver la vraie définition</strong> : +2 pts.
        <br />
        <strong>Chaque vote reçu</strong> sur sa fausse définition : +1 pt.
        <br />
        <strong>Le Maître</strong> : +1 pt par joueur qui ne trouve pas la vraie.
        <br />
        <em>Le Maître ne gagne rien si tout le monde trouve.</em>
      </p>
      <div className="filet"></div>
      <h3 className="mb6">Astuces du bluffeur</h3>
      <div className="regle-tip">
        Respectez la nature grammaticale du mot. Une définition qui commence par « Action de… » est suspecte pour un adjectif.
      </div>
      <div className="regle-tip">
        Une étymologie inventée (« Du grec… », « Du latin… ») inspire confiance, même quand elle est fausse.
      </div>
      <div className="regle-tip">
        Maître : choisissez un mot dont la vraie définition paraît absurde, les joueurs auront tendance à l’écarter.
      </div>
      <p className="credits">
        Définitions tirées du{' '}
        <a href="https://fr.wiktionary.org/" target="_blank" rel="noopener noreferrer">Wiktionnaire</a>{' '}
        (licence{' '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.fr" target="_blank" rel="noopener noreferrer">
          CC BY-SA 4.0
        </a>
        ), parfois raccourcies. Mots choisis à l’aide des fréquences de{' '}
        <a href="https://github.com/rspeer/wordfreq" target="_blank" rel="noopener noreferrer">wordfreq</a> (CC BY-SA 4.0).
      </p>
    </>
  )
}

export function ContenuInstallation() {
  return (
    <div className="aide-install">
      <p className="aide-install mb10">
        Le jeu s’installe comme une appli, sans passer par un store, et fonctionne ensuite sans connexion en mode un
        téléphone.
      </p>
      <div className="regle-phase">
        <h3>iPhone (Safari)</h3>
        <p style={{ fontSize: 15 }}>
          Touchez le bouton <strong>Partager</strong> (carré avec une flèche), puis <strong>Sur l’écran d’accueil</strong>.
        </p>
      </div>
      <div className="regle-phase">
        <h3>Android (Chrome)</h3>
        <p style={{ fontSize: 15 }}>
          Touchez le menu <strong>⋮</strong>, puis <strong>Installer l’application</strong> (ou « Ajouter à l’écran
          d’accueil »).
        </p>
      </div>
    </div>
  )
}
