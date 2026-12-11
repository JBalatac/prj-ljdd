"""
Test bout en bout du mode en ligne avec la FAUSSE base (aucune connexion à Firebase).
Trois onglets du même navigateur = trois téléphones (la fausse base passe par
localStorage + BroadcastChannel ; chaque onglet a son uid en sessionStorage).

Prérequis : `npm run dev` (http://localhost:5173/prj-ljdd/) et Playwright pour Python.
Lancer : python3 tests/e2e_enligne.py [dossier_captures]
"""
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = "http://localhost:5173/prj-ljdd/"
CAPTURES = Path(sys.argv[1] if len(sys.argv) > 1 else "captures-enligne")
CAPTURES.mkdir(parents=True, exist_ok=True)
CHROME = "/usr/bin/google-chrome"

erreurs = []


def capture(page, nom):
    page.wait_for_timeout(700)  # laisse finir les animations d'arrivée
    page.screenshot(path=str(CAPTURES / f"{nom}.png"), full_page=True)


def nouvel_onglet(ctx, nom):
    p = ctx.new_page()
    p.on("dialog", lambda d: d.accept())
    p.on("pageerror", lambda e: erreurs.append(f"{nom}: {e}"))
    p.on("console", lambda m: m.type == "error" and erreurs.append(f"{nom} console: {m.text}"))
    return p


with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path=CHROME, headless=True, args=["--disable-background-networking", "--disable-component-update"])
    ctx = nav.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="fr-FR")
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin="http://localhost:5173")
    ana = nouvel_onglet(ctx, "Ana")
    ana.goto(BASE + "?faux=1")
    ana.evaluate("localStorage.clear(); sessionStorage.clear()")
    ana.reload()

    # 1. Ana crée la partie (3 minutes)
    ana.get_by_role("button", name=re.compile("Jouer en ligne")).click()
    capture(ana, "01-choix-en-ligne")
    ana.get_by_role("button", name="Créer une partie").click()
    ana.get_by_placeholder("Prénom").fill("Ana")
    ana.get_by_role("button", name="3 minutes").click()
    capture(ana, "02-creer")
    ana.get_by_role("button", name="Créer la partie").click()
    code = ana.locator(".code-partie").inner_text().strip()
    assert re.fullmatch(r"[A-HJKMNP-Z]{4}", code), code
    print("Code de la partie :", code)

    # 2. Bob et Cléo rejoignent par le lien d'invitation
    bob = nouvel_onglet(ctx, "Bob")
    bob.goto(f"{BASE}?faux=1&partie={code}")
    expect(bob.locator(".champ-code")).to_have_value(code)
    bob.get_by_placeholder("Prénom").fill("Bob")
    bob.get_by_role("button", name="Rejoindre la partie").click()
    expect(bob.get_by_text("Salle d’attente")).to_be_visible()

    cleo = nouvel_onglet(ctx, "Cléo")
    cleo.goto(f"{BASE}?faux=1&partie={code}")
    cleo.get_by_placeholder("Prénom").fill("  BOB ")
    cleo.get_by_role("button", name="Rejoindre la partie").click()
    expect(cleo.locator(".erreur")).to_contain_text("déjà")
    capture(cleo, "03-prenom-en-double")
    cleo.get_by_placeholder("Prénom").fill("Cléo")
    cleo.get_by_role("button", name="Rejoindre la partie").click()

    lancer = ana.get_by_role("button", name=re.compile("Lancer la partie"))
    expect(lancer).to_have_text(re.compile("3 joueurs"))
    expect(lancer).to_be_enabled()
    capture(ana, "04-salle-attente-hote")
    capture(bob, "05-salle-attente-invite")
    lancer.click()

    # 3. Le Maître choisit un mot
    tels = {"Ana": ana, "Bob": bob, "Cléo": cleo}
    maitre = None
    for _ in range(50):
        for nom, p in tels.items():
            if p.get_by_role("button", name="Ouvrir le dictionnaire").count():
                maitre = nom
        if maitre:
            break
        ana.wait_for_timeout(100)
    assert maitre, "aucun Maître"
    print("Maître :", maitre)
    autres = [n for n in tels if n != maitre]
    capture(tels[autres[0]], "06-attente-du-mot")
    pm = tels[maitre]
    pm.get_by_role("button", name="Ouvrir le dictionnaire").click()
    pm.get_by_role("button", name="Un mot au hasard").click()
    capture(pm, "07-dictionnaire-maitre")
    pm.get_by_role("button", name="Valider ce mot").click()
    mot = pm.locator(".mot-big").inner_text()
    vraie = pm.locator(".mot-def").inner_text()
    print("Mot :", mot)
    pm.get_by_role("button", name="Ce mot est parfait").click()

    # 4. Rédaction sur chaque téléphone
    for i, nom in enumerate(autres):
        p = tels[nom]
        expect(p.locator("textarea")).to_be_visible()
        expect(p.locator(".minuteur")).to_have_text(re.compile(r"^[23]:\d\d$"))
        p.locator("textarea").fill(f"Définition inventée par {nom}, numéro {i + 1}.")
        if i == 0:
            capture(p, "08-redaction")
        p.get_by_role("button", name="Envoyer ma définition").click()
        if i == 0:
            expect(p.get_by_text("Définition envoyée")).to_be_visible()
            capture(pm, "09-maitre-voit-qui-a-rendu")
            # Rechargement en pleine partie : on retrouve sa partie
            p.reload()
            expect(p.get_by_text("Définition envoyée")).to_be_visible()

    # 5. Lecture : même ordre pour tous
    for p in tels.values():
        expect(p.get_by_text("Définition 3", exact=True)).to_be_visible()
    ordres = [[t.strip() for t in p.locator(".rev-item .mot-def").all_inner_texts()] for p in tels.values()]
    assert ordres[0] == ordres[1] == ordres[2], ordres
    assert vraie in ordres[0]
    capture(tels[autres[0]], "10-lecture")
    for nom in autres:
        tels[nom].get_by_role("button", name="J’ai lu").click()

    # 6. Vote : impossible de voter pour sa définition
    for i, nom in enumerate(autres):
        p = tels[nom]
        expect(p.locator(".choix-def").first).to_be_visible()
        sienne = p.locator(".choix-def.sienne")
        expect(sienne).to_have_count(1)
        expect(sienne).to_be_disabled()
        assert nom in sienne.inner_text()
        # le premier votant choisit la vraie, le second la définition du premier
        cible = vraie if i == 0 else f"Définition inventée par {autres[0]}"
        p.locator(".choix-def:not(.sienne)", has_text=cible).click()
        if i == 0:
            capture(p, "11-vote")
            p.get_by_role("button", name=re.compile("Voter pour")).click()
            expect(p.get_by_text("Vote enregistré")).to_be_visible()
            capture(pm, "12-maitre-pendant-le-vote")
        else:
            p.get_by_role("button", name=re.compile("Voter pour")).click()

    # 7. Révélation synchronisée
    for p in tels.values():
        expect(p.get_by_text("Voici qui a écrit quoi.")).to_be_visible()
    texte = tels[autres[0]].locator(".rev-item").all_inner_texts()
    assert any("La vraie définition, trouvée par " + autres[0] in t for t in texte), texte
    assert any(f"Inventée par {autres[0]}, a piégé {autres[1]}" in t for t in texte), texte
    # Points : autres[0] = 2 (vraie) + 1 (piège) = 3 ; Maître = 1 ; autres[1] = 0
    pts = {r.locator(".sc-nom").inner_text().lstrip("0123456789"): r.locator(".sc-pts").inner_text() for r in tels[maitre].locator(".sc-row").all()[:3]}
    print("Points de la manche :", pts)
    assert pts[autres[0]] == "+3 pts" and pts[maitre] == "+1 pt" and pts[autres[1]] == "+0 pt", pts
    for nom, p in tels.items():
        capture(p, f"13-resultats-{nom.lower().replace('é', 'e')}")

    # 8. L'hôte termine la partie (menu) : classement final et historique
    ana.get_by_label("Menu").click()
    ana.get_by_text("Terminer la partie maintenant").click()
    for p in tels.values():
        expect(p.get_by_text("Fin de partie")).to_be_visible()
    capture(cleo, "14-fin-de-partie")
    histo = ana.evaluate("JSON.parse(localStorage.getItem('ljdd_historique') || '[]')")
    assert len(histo) == 1 and histo[0]["manches"][0]["mot"] == mot, histo
    assert {c["joueur"]: c["pts"] for c in histo[0]["classement"]}[autres[0]] == 3
    print("Historique :", histo[0]["classement"])

    # L'hôte retourne à l'accueil : la partie est effacée, les autres gardent les scores affichés
    ana.get_by_role("button", name="Accueil").click()
    ana.wait_for_timeout(300)
    assert code not in (ana.evaluate("localStorage.getItem('ljdd_faux_base')") or "")
    expect(bob.get_by_text("Fin de partie")).to_be_visible()

    nav.close()

if erreurs:
    print("Erreurs JavaScript :", *erreurs, sep="\n  ")
    sys.exit(1)
print("Partie complète jouée sans erreur. Captures dans", CAPTURES)
