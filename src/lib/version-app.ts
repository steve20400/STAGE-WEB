/**
 * LA VERSION DE CE SITE (09/12/2026).
 *
 * Envoyée au serveur à chaque requête (`X-Alanya-Version`) et à la connexion
 * temps réel : la console voit les versions en service, cible ses annonces
 * et ses fenêtres, et peut exiger une version minimale (le site se recharge
 * alors de lui-même). Côté serveur : `backend-alanya/src/lib/version-client.ts`.
 *
 * Le numéro de construction est la minute de la construction ; 0 en
 * développement.
 */
export const BUILD_SITE: number = __ALANYA_BUILD__
export const VERSION_SITE: string = __ALANYA_VERSION__

/** `web/<build>/<version>` : la forme qu'attend le serveur. */
export function enteteVersion(): string {
  return `web/${BUILD_SITE}/${VERSION_SITE}`
}

/**
 * Les paramètres de version de la connexion temps réel. `appareil` est
 * l'identifiant de ce navigateur (`cookies_WebID`, celui du registre des
 * appareils) : lu ici sans le créer, pour ne pas dépendre du service des
 * appareils.
 */
export function parametresVersion(): string {
  let appareil = ""
  try {
    appareil = window.localStorage.getItem("cookies_WebID") ?? ""
  } catch {
    appareil = ""
  }
  const p = new URLSearchParams({ plateforme: "web", build: String(BUILD_SITE), version: VERSION_SITE })
  if (appareil) p.set("appareil", appareil.slice(0, 64))
  return p.toString()
}
