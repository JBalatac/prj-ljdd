/**
 * Tests du déroulé en ligne, contre la fausse base en mémoire (pas de Firebase).
 * Lancer : npx tsx tests/enligne.test.ts
 */
import assert from 'node:assert/strict'
import {
  actionChoisirMot,
  actionDevenirHote,
  actionEnvoyerDefinition,
  actionForcerVote,
  actionJaiLu,
  actionLancer,
  actionMancheSuivante,
  actionVoter,
  ALPHABET_CODE,
  DUREE_VOTE,
  genererCode,
  GRACE_MS,
  nettoyerCode,
  normaliser,
  successeurHote,
  transitionHote,
  voteAutorise,
} from '../src/enligne/deroule'
import { creerPartie, rejoindrePartie } from '../src/enligne/service'
import { BaseMemoire, ServiceFaux } from '../src/enligne/serviceFaux'
import type { PartieEnLigne } from '../src/enligne/types'

let t = 1_000_000
const base = new BaseMemoire(() => t)
const tel = (uid: string) => new ServiceFaux(uid, base)

let ok = 0
async function test(nom: string, f: () => Promise<void> | void) {
  try {
    await f()
    ok++
    console.log('  ok  ' + nom)
  } catch (e) {
    console.error('ÉCHEC ' + nom)
    throw e
  }
}

async function etat(code: string): Promise<PartieEnLigne> {
  const brut = await tel('lecteur').lire(code)
  assert.ok(brut, 'partie absente')
  return normaliser(code, brut)
}

/** Ce que fait le téléphone de l'hôte à chaque tic. */
async function ticHote(code: string): Promise<boolean> {
  const p = await etat(code)
  const e = transitionHote(p, t)
  if (!e) return false
  await tel(p.hote).maj(code, e)
  return true
}

async function agir(uid: string, code: string, f: (p: PartieEnLigne) => Record<string, unknown>) {
  await tel(uid).maj(code, f(await etat(code)))
}

const MOT = { mot: 'zymase', nature: 'n.f.', definition: 'Enzyme de la levure.' }

async function main() {
  console.log('Codes')
  await test('code de 4 lettres sans I, L, O', () => {
    for (let i = 0; i < 500; i++) assert.match(genererCode(), /^[A-HJKMNP-Z]{4}$/)
    assert.ok(!/[ILO]/.test(ALPHABET_CODE))
    assert.equal(nettoyerCode(' ab cd '), 'ABCD')
    assert.equal(nettoyerCode('ABIL'), '')
    assert.equal(nettoyerCode('ABC'), '')
  })

  console.log('Salle d’attente')
  const A = 'uid-ana', B = 'uid-bob', C = 'uid-cleo', D = 'uid-dan'
  const code = await creerPartie(tel(A), 'Ana', 180)
  t += 10
  await rejoindrePartie(tel(B), code, 'Bob')
  t += 10
  await test('prénom en double refusé (accents et casse ignorés)', async () => {
    await rejoindrePartie(tel(C), code, 'Élodie')
    await assert.rejects(rejoindrePartie(tel(D), code, '  elodie '), /déjà/)
  })
  t += 10
  await test('code inconnu refusé', async () => {
    await assert.rejects(rejoindrePartie(tel(D), 'ZZZZ', 'Dan'), /Aucune partie/)
  })
  await test('création : hôte, horodatage serveur, durée', async () => {
    const p = await etat(code)
    assert.equal(p.hote, A)
    assert.equal(typeof p.creeLe, 'number')
    assert.equal(p.dureeRedac, 180)
    assert.equal(p.phase, 'attente')
    assert.deepEqual(Object.keys(p.joueurs).sort(), [A, B, C].sort())
  })
  await test('seul l’hôte lance, et pas à moins de 3 connectés', async () => {
    await assert.rejects(agir(B, code, (p) => actionLancer(p, B)), /hôte/)
    tel(C).couper(code)
    await assert.rejects(agir(A, code, (p) => actionLancer(p, A)), /au moins 3/)
    tel(C).presence(code)
  })
  await rejoindrePartie(tel(D), code, 'Dan')
  await agir(A, code, (p) => actionLancer(p, A))
  await test('lancement : ordre, scores, Maître', async () => {
    const p = await etat(code)
    assert.equal(p.phase, 'choix')
    assert.equal(p.manchesMax, 4)
    assert.equal(p.ordre.length, 4)
    assert.equal(p.m!.maitre, p.ordre[0])
    assert.deepEqual(Object.values(p.scores), [0, 0, 0, 0])
  })
  await test('on ne rejoint plus une partie commencée', async () => {
    await assert.rejects(rejoindrePartie(tel('uid-eve'), code, 'Ève'), /commencé/)
  })

  console.log('Manche 1 : tout le monde joue')
  let p = await etat(code)
  const maitre = p.m!.maitre
  const autres = p.ordre.filter((x) => x !== maitre)
  await test('seul le Maître choisit le mot', async () => {
    await assert.rejects(agir(autres[0], code, (q) => actionChoisirMot(q, autres[0], MOT)), /pas à vous/)
    assert.equal(await ticHote(code), false)
  })
  await agir(maitre, code, (q) => actionChoisirMot(q, maitre, MOT))
  assert.equal(await ticHote(code), true)
  await test('rédaction : minuteur sur l’heure serveur', async () => {
    p = await etat(code)
    assert.equal(p.phase, 'redaction')
    assert.equal(p.m!.debut, t)
    assert.equal(p.m!.duree, 180)
    assert.equal(p.m!.vraie, MOT.definition)
  })
  await test('le Maître n’écrit pas de fausse définition', async () => {
    await assert.rejects(agir(maitre, code, (q) => actionEnvoyerDefinition(q, maitre, 'triche')))
    // même en écrivant directement dans la base (règles imitées par la fausse base)
    await assert.rejects(tel(maitre).maj(code, { [`m/defs/${maitre}`]: 'triche' }), /PERMISSION/)
  })
  await test('on n’écrit pas la définition d’un autre (sauf l’hôte, qui a la main sur la manche)', async () => {
    const [x, y] = autres.filter((id) => id !== A)
    await assert.rejects(tel(x).maj(code, { [`m/defs/${y}`]: 'x' }), /PERMISSION/)
  })
  await agir(autres[0], code, (q) => actionEnvoyerDefinition(q, autres[0], 'Fausse 0'))
  await agir(autres[1], code, (q) => actionEnvoyerDefinition(q, autres[1], 'Fausse 1'))
  await test('on attend le dernier', async () => assert.equal(await ticHote(code), false))
  await agir(autres[2], code, (q) => actionEnvoyerDefinition(q, autres[2], '  Fausse 2  '))
  assert.equal(await ticHote(code), true)
  await test('lecture : vraie + fausses, ordre stocké une fois pour tous', async () => {
    p = await etat(code)
    assert.equal(p.phase, 'lecture')
    const l = p.m!.lecture!
    assert.equal(l.length, 4)
    assert.equal(l.filter((d) => d.auteur === '').length, 1)
    assert.ok(l.some((d) => d.texte === 'Fausse 2'))
    const vuParB = normaliser(code, (await tel(B).lire(code))!).m!.lecture
    assert.deepEqual(vuParB, l)
  })
  for (const id of autres.slice(0, 2)) await agir(id, code, (q) => actionJaiLu(q, id))
  await test('vote seulement quand tous ont lu', async () => assert.equal(await ticHote(code), false))
  await agir(autres[2], code, (q) => actionJaiLu(q, autres[2]))
  assert.equal(await ticHote(code), true)
  p = await etat(code)
  await test('vote : 2 minutes', async () => {
    assert.equal(p.phase, 'vote')
    assert.equal(p.m!.duree, DUREE_VOTE)
  })
  const l = p.m!.lecture!
  const idx = (auteur: string) => l.findIndex((d) => d.auteur === auteur)
  await test('impossible de voter pour sa propre définition', async () => {
    assert.equal(voteAutorise(p, autres[0], idx(autres[0])), false)
    await assert.rejects(agir(autres[0], code, (q) => actionVoter(q, autres[0], idx(autres[0]))), /propre/)
    await assert.rejects(tel(autres[0]).maj(code, { [`m/votes/${autres[0]}`]: idx(autres[0]) }), /PERMISSION/)
    assert.equal(voteAutorise(p, maitre, idx('')), false)
  })
  // autres[0] trouve la vraie ; autres[1] et autres[2] votent pour la définition de autres[0]
  await agir(autres[0], code, (q) => actionVoter(q, autres[0], idx('')))
  await agir(autres[1], code, (q) => actionVoter(q, autres[1], idx(autres[0])))
  await test('fin du vote quand tous ont voté', async () => assert.equal(await ticHote(code), false))
  await agir(autres[2], code, (q) => actionVoter(q, autres[2], idx(autres[0])))
  assert.equal(await ticHote(code), true)
  await test('révélation : points identiques au mode local', async () => {
    p = await etat(code)
    assert.equal(p.phase, 'resultats')
    // autres[0] : +2 (vraie) +2 (deux votes reçus) ; Maître : +2 (deux votants n'ont pas trouvé)
    assert.equal(p.m!.points![autres[0]], 4)
    assert.equal(p.m!.points![maitre], 2)
    assert.equal(p.m!.points![autres[1]], 0)
    assert.equal(p.scores[autres[0]], 4)
    assert.equal(p.archives.length, 1)
    const a = p.archives[0]
    assert.equal(a.mot, 'zymase')
    assert.equal(a.defs.find((d) => d.auteur === null)!.votes.length, 1)
    assert.ok(a.defs.every((d) => Array.isArray(d.votes)))
  })

  console.log('Manche 2 : minuteurs et absents')
  await agir(A, code, (q) => actionMancheSuivante(q, A))
  p = await etat(code)
  const m2 = p.m!.maitre
  await test('le Maître suivant dans l’ordre', async () => {
    assert.equal(p.manche, 2)
    assert.equal(m2, p.ordre[1])
  })
  const autres2 = p.ordre.filter((x) => x !== m2)
  await test('le mot de la manche 1 est exclu', async () => {
    const { motsDeLaPartie } = await import('../src/enligne/deroule')
    assert.deepEqual(motsDeLaPartie(p), ['zymase'])
  })
  await agir(m2, code, (q) => actionChoisirMot(q, m2, { mot: 'ubac', nature: 'n.m.', definition: 'Versant à l’ombre.' }))
  await ticHote(code)
  await agir(autres2[0], code, (q) => actionEnvoyerDefinition(q, autres2[0], 'Bluff A'))
  await agir(autres2[1], code, (q) => actionEnvoyerDefinition(q, autres2[1], 'Bluff B'))
  await test('temps pas écoulé : on attend', async () => {
    t += 180_000 - 1
    assert.equal(await ticHote(code), false)
  })
  await test('temps écoulé (+ délai de grâce) : lecture sans le retardataire', async () => {
    t += GRACE_MS + 1
    assert.equal(await ticHote(code), true)
    p = await etat(code)
    assert.equal(p.phase, 'lecture')
    assert.equal(p.m!.lecture!.length, 3)
    assert.ok(!p.m!.lecture!.some((d) => d.auteur === autres2[2]))
  })
  await test('écrire après la fin est refusé', async () => {
    await assert.rejects(agir(autres2[2], code, (q) => actionEnvoyerDefinition(q, autres2[2], 'trop tard')), /terminée/)
  })
  await test('le Maître peut forcer le passage au vote', async () => {
    const simple = autres2.find((id) => id !== A)!
    await assert.rejects(agir(simple, code, (q) => actionForcerVote(q, simple)), /Maître/)
    await agir(m2, code, (q) => actionForcerVote(q, m2))
    assert.equal(await ticHote(code), true)
    assert.equal((await etat(code)).phase, 'vote')
  })
  p = await etat(code)
  const l2 = p.m!.lecture!
  // autres2[2] se déconnecte et ne vote pas ; autres2[0] vote pour la vraie
  tel(autres2[2]).couper(code)
  await agir(autres2[0], code, (q) => actionVoter(q, autres2[0], l2.findIndex((d) => d.auteur === '')))
  await test('on n’attend pas les déconnectés… mais il manque autres2[1]', async () => assert.equal(await ticHote(code), false))
  await test('vote : fin au bout de 2 minutes', async () => {
    t += DUREE_VOTE * 1000 + GRACE_MS + 1
    assert.equal(await ticHote(code), true)
    p = await etat(code)
    assert.equal(p.phase, 'resultats')
    // seuls les votants comptent : le Maître ne gagne rien sur les absents
    assert.equal(p.m!.points![m2], 0)
    assert.equal(p.m!.points![autres2[0]], 2)
    assert.equal(p.archives.length, 2)
  })

  tel(autres2[2]).presence(code) // le déconnecté revient

  console.log('Hôte et Maître absents')
  await test('l’hôte ne peut pas être remplacé s’il est connecté', async () => {
    await assert.rejects(tel(B).maj(code, { hote: B }), /PERMISSION/)
  })
  await test('hôte déconnecté : le joueur connecté le plus ancien reprend la main', async () => {
    tel(A).couper(code)
    p = await etat(code)
    const succ = successeurHote(p)
    assert.equal(succ, B) // B est arrivé juste après Ana
    await agir(B, code, (q) => actionDevenirHote(q, B))
    assert.equal((await etat(code)).hote, B)
    tel(A).presence(code)
  })
  await test('manche suivante : on saute le Maître déconnecté', async () => {
    p = await etat(code)
    const prevu = p.ordre[2]
    tel(prevu).couper(code)
    await agir(B, code, (q) => actionMancheSuivante(q, B))
    p = await etat(code)
    assert.equal(p.manche, 3)
    assert.notEqual(p.m!.maitre, prevu)
    tel(prevu).presence(code)
  })
  await test('après la dernière manche : fin de partie', async () => {
    await tel(B).maj(code, { phase: 'resultats', manche: 4 })
    await agir(B, code, (q) => actionMancheSuivante(q, B))
    assert.equal((await etat(code)).phase, 'fin')
  })

  console.log('Lecture des données brutes')
  await test('tableaux sous forme d’objet, champs absents', () => {
    const q = normaliser('ABCD', {
      hote: 'x',
      phase: 'vote',
      ordre: { 0: 'x', 1: 'y' },
      archives: { 0: { maitre: 'X', mot: 'm', nature: 'n', defs: [{ texte: 'vraie' }, { auteur: 'Y', texte: 'f', votes: { 0: 'X' } }] } },
      m: { maitre: 'x', debut: 1, lecture: { 0: { auteur: '', texte: 'v' } } },
    })
    assert.deepEqual(q.ordre, ['x', 'y'])
    assert.equal(q.archives[0].defs[0].auteur, null)
    assert.deepEqual(q.archives[0].defs[0].votes, [])
    assert.deepEqual(q.archives[0].defs[1].votes, ['X'])
    assert.equal(q.m!.lecture!.length, 1)
    assert.deepEqual(q.joueurs, {})
  })

  console.log(`\n${ok} tests réussis.`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
