import { apiRequest } from "../lib/api-client"

/**
 * LES PUBLICITÉS DU PANNEAU D'INFORMATIONS (18/12/2026, demande du user).
 *
 * Le panneau de droite d'une conversation montre d'abord une publicité —
 * image ou vidéo — sur les deux tiers de sa hauteur ; les informations de la
 * conversation restent dessous, accessibles en faisant défiler. Au bout de
 * `dureeSecondes` l'encart s'en va et elles reprennent toute la place.
 *
 * 🔴 C'EST ICI QUE SE TIENT LA RÈGLE « UNE FOIS PAR SESSION », et le serveur
 * ne peut pas la tenir à notre place : lui ne sait pas ce qu'est une session
 * de navigateur. Un onglet ouvert, c'est une session ; deux onglets, deux
 * sessions ; un onglet fermé puis rouvert, une nouvelle. `sessionStorage` a
 * exactement cette durée de vie — c'est la bonne mémoire pour cette règle, et
 * la seule.
 *
 * Le COMPTAGE, lui, reste au serveur : c'est ce que l'annonceur achète, et un
 * navigateur ne compte pas sa propre facture.
 */

export interface Publicite {
  id: string
  type: "image" | "video"
  mediaUrl: string
  afficheUrl: string | null
  legende: string | null
  lien: string | null
  /** 0 = l'encart reste tant que la conversation est ouverte. */
  dureeSecondes: number
  frequence: "par_session" | "chaque_ouverture"
  /** Le rang. Les publicites d'un meme rang tournent entre elles. */
  priorite: number
}

const CLE_SESSION = "alanya-publicites-montrees"

/**
 * La liste tient en mémoire le temps d'une page : ouvrir dix conversations ne
 * doit pas faire dix appels pour un contenu qui change une fois par semaine.
 * Cinq minutes suffisent à voir arriver une publicité nouvellement activée.
 */
const DUREE_CACHE_MS = 5 * 60 * 1000
let cache: { quand: number; liste: Publicite[] } | null = null
let enCours: Promise<Publicite[]> | null = null

function dejaMontrees(): Set<string> {
  try {
    const brut = window.sessionStorage.getItem(CLE_SESSION)
    return new Set(brut ? (JSON.parse(brut) as string[]) : [])
  } catch {
    // Navigation privée, stockage refusé : on se souvient de rien, donc la
    // publicité repasse. C'est le bon sens du repli — mieux vaut la montrer
    // une fois de trop que priver l'annonceur de la seule qu'il a payée.
    return new Set()
  }
}

function retenirMontree(id: string) {
  try {
    const vues = dejaMontrees()
    vues.add(id)
    window.sessionStorage.setItem(CLE_SESSION, JSON.stringify([...vues]))
  } catch {
    /* stockage indisponible : la règle « par session » ne tient pas, tant pis */
  }
}

async function listeFraiche(): Promise<Publicite[]> {
  if (cache && Date.now() - cache.quand < DUREE_CACHE_MS) return cache.liste
  // Un seul appel même si deux conversations s'ouvrent en même temps.
  if (enCours) return enCours
  enCours = apiRequest<{ publicites: Publicite[] }>("/api/app/publicites")
    .then((r) => {
      const liste = Array.isArray(r?.publicites) ? r.publicites : []
      cache = { quand: Date.now(), liste }
      return liste
    })
    .catch(() => {
      /*
       * Une publicité absente ne doit JAMAIS empêcher de voir les
       * informations d'une conversation. On retient l'échec aussi longtemps
       * qu'un succès : sans ça, chaque ouverture relancerait un appel qui
       * échoue, sur une connexion qui est déjà en peine.
       */
      cache = { quand: Date.now(), liste: [] }
      return []
    })
    .finally(() => {
      enCours = null
    })
  return enCours
}

/**
 * TOUTE LA FILE à montrer dans cette conversation, dans l'ordre : le rang le
 * plus haut d'abord, et dans un rang la plus récente d'abord.
 *
 * 🔴 UNE LISTE ET NON UNE SEULE (22/12/2026, demande du user). L'encart les
 * fait passer CHACUNE SON TOUR : une durée finie consomme son temps puis cède
 * la place, une durée infinie revient à chaque tour. N'en rendre qu'une
 * revenait à décider ici laquelle ne serait jamais vue — alors que toutes ont
 * été payées.
 *
 * Les « une fois par session » sont marquées vues dès maintenant, toutes
 * ensemble : elles font partie de ce passage-ci, et ne reviendront pas au
 * prochain.
 */
export async function publicitesAMontrer(): Promise<Publicite[]> {
  const liste = await listeFraiche()
  if (liste.length === 0) return []
  const vues = dejaMontrees()
  const retenues = liste.filter((p) => p.frequence === "chaque_ouverture" || !vues.has(p.id))
  for (const p of retenues) {
    if (p.frequence === "par_session") retenirMontree(p.id)
  }
  return retenues
}

/**
 * Prévient le serveur qu'elle a été montrée, ou cliquée.
 *
 * Jamais bloquant et jamais remonté à l'écran : si ce compte-là échoue, la
 * personne ne doit rien en voir. C'est à nous de le constater dans la console,
 * pas à elle.
 */
export function signalerVue(id: string, clic = false): void {
  void apiRequest<void>(`/api/app/publicites/${encodeURIComponent(id)}/vue`, {
    method: "POST",
    body: { clic },
  }).catch(() => undefined)
}

/** Vidé à la déconnexion : la session suivante n'hérite pas de la précédente. */
export function oublierPublicites(): void {
  cache = null
  try {
    window.sessionStorage.removeItem(CLE_SESSION)
  } catch {
    /* rien à oublier si le stockage n'existe pas */
  }
}
