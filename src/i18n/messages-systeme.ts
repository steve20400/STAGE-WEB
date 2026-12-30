import { nomPour } from "../services/noms-donnes"
import type { Cle } from "./index"

/**
 * Messages systeme : ceux que le serveur depose dans une conversation et qui
 * s'affichent centres, sans appartenir a personne.
 *
 * Leur texte n'est jamais fige en base. Deux raisons :
 * - chacun lit l'application dans SA langue, et un message enregistre en
 *   francais resterait francais pour tout le monde ;
 * - certains avis ne disent pas la meme chose selon qui lit — celui qui a
 *   bloque ne lit pas la meme phrase que celui qui a ete bloque.
 *
 * Le serveur enregistre donc un code et ses parametres, en JSON, et c'est le
 * client qui compose. Ce module est le seul endroit qui connait ce format.
 */

/** Charge utile d'un message systeme, telle qu'enregistree par le serveur. */
interface ChargeSysteme {
  code: string
  [parametre: string]: unknown
}

function texte(valeur: unknown): string {
  return typeof valeur === "string" ? valeur : ""
}

/**
 * Lit la charge d'un message systeme.
 *
 * Renvoie null si le contenu n'est pas une charge reconnaissable : un message
 * systeme plus ancien porte une phrase en clair, et il vaut mieux l'afficher
 * telle quelle qu'afficher du vide.
 */
function lireCharge(contenu: string | null | undefined): ChargeSysteme | null {
  if (!contenu) return null
  const debut = contenu.trimStart()
  if (!debut.startsWith("{")) return null
  try {
    const objet: unknown = JSON.parse(debut)
    if (typeof objet !== "object" || objet === null) return null
    const code = (objet as { code?: unknown }).code
    return typeof code === "string" ? (objet as ChargeSysteme) : null
  } catch {
    return null
  }
}

/**
 * Compose la phrase a afficher pour un message systeme.
 *
 * `monId` sert aux avis dont la formulation depend du lecteur. Un contenu non
 * reconnu est rendu tel quel : mieux vaut une phrase figee dans une seule
 * langue qu'une bulle vide.
 *
 * LE NOM QUE J'AI DONNE L'EMPORTE (29/12/2026) : l'avis porte le nom du profil,
 * et disait « Mbinkeu Carlos » dans une discussion titree « NANA Carlos ».
 * `auteurId` (l'expediteur du message) sert aux avis d'avant, sans identifiants.
 */
export function composerMessageSysteme(
  contenu: string | null | undefined,
  monId: string | null,
  t: (cle: Cle) => string,
  auteurId?: string | null
): string {
  const charge = lireCharge(contenu)
  if (!charge) return contenu ?? ""

  const nom = (id: unknown, nomDuProfil: unknown) => nomPour(texte(id) || null, texte(nomDuProfil))
  const acteur = nom(charge.actorId ?? auteurId, charge.actor)
  // Parti ou entre de lui-meme : l'expediteur du message est la personne nommee.
  const deLuiMeme = texte(charge.actor) === ""
  const cible = nom(charge.targetId ?? (deLuiMeme ? auteurId : null), charge.target)

  switch (charge.code) {
    case "blocked_notice": {
      // Le meme message, lu des deux cotes, ne dit pas la meme chose.
      const jeSuisLeBloqueur = monId !== null && texte(charge.blockerId) === monId
      const modele = jeSuisLeBloqueur ? t("system_you_blocked") : t("system_you_were_blocked")
      const autre = jeSuisLeBloqueur
        ? nom(charge.blockedId, charge.blockedName)
        : nom(charge.blockerId, charge.blockerName)
      return modele.replace("{name}", () => autre)
    }
    case "member_added":
      return t("system_member_added")
        .replace("{target}", () => cible)
        .replace("{actor}", () => acteur)

    case "member_removed":
      return t("system_member_removed")
        .replace("{target}", () => cible)
        .replace("{actor}", () => acteur)

    // Entre par le lien du groupe (18/11/2026) ; avec `actor` quand un admin
    // a accepte sa demande (groupe prive).
    case "member_joined_link": {
      return (deLuiMeme
        ? t("system_member_joined_link")
        : t("system_member_joined_link_approved").replace("{actor}", () => acteur)
      ).replace("{target}", () => cible)
    }

    case "member_left":
      // Un depart volontaire ne nomme personne d'autre : pas d'auteur.
      return t("system_member_left").replace("{target}", () => cible)

    // Groupes chiffres (lot 7, chapitre 36).
    case "e2ee_active":
      return t("system_e2ee_active").replace("{actor}", () => acteur)

    case "e2ee_cle_changee":
      return t("system_e2ee_cle_changee").replace("{actor}", () => acteur)

    // « X a fait une capture d'écran » (29/10/2026), signalée par le mobile.
    case "capture_ecran":
      return t("system_capture_ecran").replace("{actor}", () => acteur)

    // Un numéro relié à l'API (30/12/2026) : son logiciel lit la discussion.
    case "numero_logiciel":
      return t("system_numero_logiciel").replace("{actor}", () => acteur)

    default:
      // Code inconnu — client plus ancien que le serveur. On n'invente pas de
      // phrase : on ne montre rien plutot qu'un JSON brut.
      return ""
  }
}
