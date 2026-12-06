import { apiRequest } from "../lib/api-client"
import { getMyUserId } from "../data/session-user"
import { loadCachedMessages } from "./indexeddb-cache"
import { chiffrerPour, idAppareil, ouvrirSessions, preparerCetAppareil } from "./e2ee-service"
import { creerRenvois, type MessageEnCache } from "./e2ee-renvois-coeur.ts"

/**
 * RENVOI PAR L'EXPÉDITEUR (piste B, 15/11/2026) — le branchement réel.
 *
 * Un message chiffré pour mes seuls anciens appareils, qu'aucun n'a relevé,
 * est illisible ici : personne ne l'a chiffré pour ce navigateur. Je le
 * DEMANDE ; le serveur choisit lui-même les messages éligibles et sonne leurs
 * expéditeurs (`e2ee_renvoi`). Un appareil de l'expéditeur retrouve le clair
 * dans SON cache, le rechiffre pour moi et le dépose. La relève ordinaire
 * remplit ensuite la bulle.
 *
 * La logique est dans `e2ee-renvois-coeur.ts`, éprouvée par
 * `scripts/e2ee-renvois-test.mjs`.
 */
const renvois = creerRenvois({
  api: (chemin, options) => apiRequest(chemin, options as Parameters<typeof apiRequest>[1]),
  monAppareil: idAppareil,
  moi: getMyUserId,
  lireMessages: async (convId) => (await loadCachedMessages(convId, 5000)) as MessageEnCache[],
  ouvrirSessions: (userId) => ouvrirSessions(userId),
  chiffrerPour,
  avertir: (texte, erreur) => console.warn(texte, erreur),
})

/**
 * Demande au serveur les messages qui manquent à cet appareil.
 *
 * 🐛 LA DEMANDE PARTAIT AVANT L'INSCRIPTION DE L'APPAREIL (04/12/2026). Au
 * démarrage, elle était lancée en parallèle de `preparerCetAppareil` : sur un
 * navigateur NEUF, elle arrivait avant que l'identité soit publiée, le serveur
 * répondait « appareil inconnu », et rien ne la refaisait. Vécu : un message
 * envoyé 2,3 s avant l'inscription d'un nouveau navigateur y est resté
 * « indisponible sur cet appareil » ; il a fallu le renvoyer à la main. Le
 * mobile, lui, ne demande qu'après la publication.
 *
 * ⚠️ ELLE ATTEND DONC L'INSCRIPTION, quel que soit l'appelant.
 * `preparerCetAppareil` est idempotente et passe sous le verrou des onglets :
 * l'attendre ne coûte qu'un aller-retour quand l'appareil est déjà inscrit.
 */
export async function demanderRenvois(): Promise<number> {
  try {
    await preparerCetAppareil()
  } catch {
    // Pas d'identité publiée : le serveur ne connaîtrait pas cet appareil.
    return 0
  }
  return renvois.demander()
}

/*
 * 🔁 LA RELANCE QUAND UNE BULLE RESTE VIDE (04/12/2026).
 *
 * Une demande ne se faisait qu'au démarrage. Un message qui arrive ensuite
 * sans enveloppe pour cet appareil — chiffré juste avant son inscription —
 * restait vide jusqu'au rechargement de la page. Le fil appelle donc
 * `demanderRenvoisBientot()` dès qu'une bulle chiffrée reçue reste vide.
 *
 * ⚠️ GROUPÉE ET RETARDÉE. Plusieurs bulles vides en rafale ne font qu'une
 * demande ; elle part au plus tôt 3 s après, le temps que les enveloppes
 * ordinaires arrivent (la trame du message peut les précéder), et jamais
 * moins de 20 s après la précédente. Une demande inutile ne coûte rien de
 * plus : le serveur ne retient que les messages réellement manquants.
 */
const RELANCE_DELAI_MS = 3_000
const RELANCE_ECART_MS = 20_000
let relancePrevue: ReturnType<typeof setTimeout> | null = null
let derniereRelance = 0

export function demanderRenvoisBientot(): void {
  if (relancePrevue) return
  const attente = Math.max(RELANCE_DELAI_MS, derniereRelance + RELANCE_ECART_MS - Date.now())
  relancePrevue = setTimeout(() => {
    relancePrevue = null
    derniereRelance = Date.now()
    void demanderRenvois()
  }, attente)
}
export const servirRenvois = renvois.servir
