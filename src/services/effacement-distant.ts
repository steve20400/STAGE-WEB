import { apiRequest } from "../lib/api-client"
import { getOrCreateWebDeviceId } from "./appareils-service"
import { listeComptes, retirerCompte } from "./comptes-navigateur"
import { CACHE_OWNER_KEY, purgeLocalAccountData } from "./session-reset"
import { viderMedias } from "./stockage-local"

/**
 * EFFACER UN COMPTE DE CE NAVIGATEUR, SUR ORDRE (30/12/2026, réunion) — pendant
 * web de `effacement_distant.dart`.
 *
 * L'ordre attend au serveur. Ce navigateur le relève à l'ouverture du site,
 * avant une connexion et quand sa session est fermée, puis confirme : il est
 * donc suivi même si l'onglet était fermé, et même pour un compte gardé ici
 * mais déconnecté.
 *
 * ⚠️ LE SERVEUR DÉCIDE : sans réponse claire, rien n'est effacé.
 */

/** Raisons portées par `session_revoked` quand l'administration bloque. */
export const RAISON_EFFACEMENT = "effacement"
export const RAISON_BLOCAGE = "blocage"

async function ordres(effaces?: string[]): Promise<string[]> {
  try {
    const r = await apiRequest<{ comptes?: unknown }>("/api/appareils/effacements", {
      method: "POST",
      body: { deviceId: getOrCreateWebDeviceId(), ...(effaces ? { effaces } : {}) },
    })
    return Array.isArray(r?.comptes) ? r.comptes.filter((c): c is string => typeof c === "string" && c !== "") : []
  } catch {
    return []
  }
}

/**
 * Relève les ordres et les exécute. `fermer` quitte le compte ouvert en
 * l'effaçant ; il n'est appelé que si ce compte est visé.
 *
 * Rend vrai si le compte ouvert vient d'être effacé.
 */
export async function appliquerEffacements(
  ouvert?: { id: string | undefined; fermer: () => Promise<void> },
): Promise<boolean> {
  const ids = await ordres()
  if (ids.length === 0) return false
  let courant = false
  for (const id of ids) {
    if (ouvert && ouvert.id === id) {
      courant = true
      await ouvert.fermer()
    }
    const cle = listeComptes().find((c) => c.id === id)?.cle
    if (!cle) continue
    // Ses données sont en place (session expirée, onglet fermé) et non rangées.
    if (localStorage.getItem(CACHE_OWNER_KEY) === cle) await purgeLocalAccountData()
    await retirerCompte(cle)
  }
  // Le cache des médias est commun aux comptes : il se retélécharge.
  await viderMedias().catch(() => 0)
  await ordres(ids)
  return courant
}
