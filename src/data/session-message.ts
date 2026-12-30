/**
 * Pourquoi la session s'est fermee, quand ce n'est pas l'utilisateur qui l'a
 * voulu.
 *
 * Conserve dans `sessionStorage` et non `localStorage` : le message doit
 * survivre a la redirection vers l'ecran de connexion — qui remonte toute
 * l'application — mais pas a la fermeture du navigateur. Une explication vieille
 * de trois jours n'explique plus rien.
 *
 * Deux ecrivains, un seul lecteur :
 *
 *  - `auth-provider` quand l'evenement temps reel arrive, navigateur ouvert ;
 *  - `tryRefreshTokens` quand l'onglet etait FERME au moment de l'eviction et
 *    ne l'apprend qu'a sa reouverture — le seul cas que le temps reel ne peut
 *    pas couvrir.
 */
const CLE = "alanya-message-deconnexion"

export const MESSAGE_EVICTION = "Votre compte a été ouvert sur un autre appareil."

/**
 * Un jeton copié a circulé : la chaîne de cet appareil a été coupée.
 *
 * ⚠️ ON NE DIT PAS « ouvert sur un autre appareil » : ce n'est pas ce qui s'est
 * passé, et présenter un incident de sécurité comme une seconde connexion
 * ordinaire priverait l'utilisateur de la seule information qui compte.
 */
export const MESSAGE_REJEU = "Session fermée par sécurité. Reconnectez-vous."

/**
 * La réponse de la dernière rotation du jeton s'est perdue pour de bon (onglet
 * ou application fermés à cet instant précis) : le serveur refuse l'ancien
 * jeton (`JETON_DEJA_TOURNE`). Ni une éviction, ni un incident : il suffit de
 * se reconnecter.
 */
export const MESSAGE_JETON_PERDU = "Votre session doit être rouverte. Reconnectez-vous."

/** La session a été fermée ailleurs : « Appareils connectés », reprise du compte (10/12/2026). */
export const MESSAGE_REVOCATION = "Cette session a été fermée depuis un autre appareil."

/** L'administration a bloqué ce compte (30/12/2026). */
export const MESSAGE_BLOCAGE = "Votre compte a été suspendu. Contactez votre administrateur."
export const MESSAGE_EFFACEMENT =
  "Votre compte a été suspendu et ses données ont été effacées de ce navigateur. Contactez votre administrateur."

export function poseMessageDeconnexion(message: string): void {
  try {
    sessionStorage.setItem(CLE, message)
  } catch {
    // Mode privé ou stockage plein : on perd l'explication, pas la session.
  }
}

/**
 * Lit le message ET l'efface : il ne doit pas reapparaitre au prochain retour
 * sur l'ecran de connexion.
 */
export function consommeMessageDeconnexion(): string | null {
  try {
    const valeur = sessionStorage.getItem(CLE)
    if (valeur) sessionStorage.removeItem(CLE)
    return valeur
  } catch {
    return null
  }
}
