import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { relireLimiteServeur } from "../services/media-service"
import {
  clearSessionUser,
  loadSessionUser,
  normalizePhoneNumber,
  saveSessionUser,
  type SessionUser,
} from "../data/session-user"
import { clearSessionToken, loadRefreshToken, loadSessionToken } from "../data/session-auth"
import { drainOfflineOutbox, resteAEnvoyer } from "../services/messages-service"
import { viderFileStatuts } from "../services/outbox-statuts"
import {
  enregistrerAppareilCourant,
  getOrCreateWebDeviceId,
} from "../services/appareils-service"
import {
  RAISON_EVICTION,
  annoncerCleGroupeArrivee,
  disconnectRealtime,
  subscribeToEmballages,
  subscribeToMembreParti,
  subscribeToTrousseau,
  subscribeToRenvoi,
  subscribeToSessionRevoked,
  subscribeToWsConnected,
} from "../services/websocket-service"
import { demanderRenvois, servirRenvois } from "../services/e2ee-renvois"
import { oublierTrousseau, rattraper, releverEmballages } from "../services/e2ee-groupe-fil"
import { chiffrerGroupesPrets } from "../services/e2ee-groupe-admin"
import { releverEtRanger } from "../services/e2ee-releve"
import { MESSAGE_BLOCAGE, MESSAGE_EFFACEMENT, MESSAGE_EVICTION, poseMessageDeconnexion } from "../data/session-message"
import { RAISON_BLOCAGE, RAISON_EFFACEMENT, appliquerEffacements } from "../services/effacement-distant"
import { surSessionFermee } from "../lib/api-client"
import { purgeLocalAccountData, CACHE_OWNER_KEY } from "../services/session-reset"
import { prendreLaMain, rangerCompte, retirerCompte, estGarde } from "../services/comptes-navigateur"
import { oublierCetAppareil, preparerCetAppareil } from "../services/e2ee-service"
import {
  refermer as refermerSauvegarde,
  vider as viderSauvegarde,
} from "../services/e2ee-sauvegarde"
import { confierMotDePasse } from "../services/restauration-en-attente"
import {
  deletePrototypeAccount,
  migrateLegacyPrototypeAccounts,
  updatePrototypeAccountProfile,
} from "../data/prototype-auth"
import {
  completeRegistration,
  registerSansEmail,
  deleteCurrentAccount,
  loginWithCode,
  loginWithPassword,
  logoutAllSessions,
  revokeSession,
  type LoginPayload,
  type RegistrationDraft,
  restoreAuthenticatedUser,
  storeAuthenticatedSession,
} from "../services/auth-api"

interface AuthContextValue {
  isReady: boolean
  user: SessionUser | null
  isAuthenticated: boolean
  login: (payload: LoginPayload) => Promise<SessionUser>
  /**
   * Seconde étape d'une connexion en deux étapes : le code reçu dans
   * l'application. [password] est celui de la première étape, pour restaurer
   * l'historique chiffré comme après une connexion ordinaire.
   */
  loginAvecCode: (defiId: string, code: string, password: string) => Promise<SessionUser>
  /**
   * Connexion de l'espace développeur : la même vérification, mais sans
   * démarrer la messagerie (clés de chiffrement, restauration).
   * Lève `DeuxEtapesRequises` quand le compte demande un code.
   */
  loginDeveloppeur: (payload: LoginPayload) => Promise<SessionUser>
  loginDeveloppeurAvecCode: (defiId: string, code: string) => Promise<SessionUser>
  register: (draft: RegistrationDraft, otp: string) => Promise<SessionUser>
  /** Inscription sans adresse : rend AUSSI le code de recuperation, montre une seule fois. */
  registerWithoutEmail: (
    draft: Omit<RegistrationDraft, "email">,
  ) => Promise<{ user: SessionUser; idRecuperation: string }>
  /** Se déconnecter : le compte RESTE dans ce navigateur (11/12/2026). */
  logout: () => Promise<void>
  /**
   * « Dissocier » le compte ouvert : il QUITTE ce navigateur — identité de
   * chiffrement retirée du serveur, données effacées, retiré de la liste.
   */
  quitterCeNavigateur: () => Promise<void>
  logoutEverywhere: () => Promise<void>
  updateUser: (user: SessionUser) => void
  deleteAccount: (password: string) => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

/**
 * Identifiant stable du compte, pour le verrou des caches locaux.
 *
 * C'est l'Alanya ID qui sert de cle, et non l'UUID backend : `phone` est toujours
 * renseigne dans une session, alors que `id` est optionnel et absent de certains
 * chemins de restauration. Une cle qui change de nature d'un chemin a l'autre
 * ferait croire a un changement de compte et purgerait les caches de
 * l'utilisateur lui-meme — constate en test : le verrou voyait « compte-A » a la
 * connexion et l'Alanya ID a la restauration. Deux comptes ont toujours deux
 * Alanya ID distincts, la protection reste donc entiere.
 */
function accountKey(user: SessionUser) {
  return normalizePhoneNumber(user.phone) || (user.id ?? "")
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null)
  const [isReady, setIsReady] = useState(false)

  useEffect(() => {
    let isMounted = true

    async function hydrateSession() {
      await migrateLegacyPrototypeAccounts()
      const cachedUser = loadSessionUser()

      if (!cachedUser) {
        if (isMounted) {
          setUser(null)
          setIsReady(true)
        }
        return
      }

      const restoredUser = await restoreAuthenticatedUser()

      if (!isMounted) return

      if (restoredUser) {
        // Un onglet ferme sans se deconnecter, un plantage ou une session expiree
        // laissent les caches en place : le verrou de proprietaire rattrape ces
        // cas-la, que la purge de la deconnexion ne peut pas couvrir.
        await prendreLaMain(accountKey(restoredUser), restoredUser)
        if (!isMounted) return
        saveSessionUser(restoredUser)
        setUser(restoredUser)
        // Voir `publierMesCles` : la reprise de session est le SEUL chemin
        // d'un compte déjà connecté avant cette version.
        void preparerCetAppareil().catch(() => undefined)
      } else {
        clearSessionToken()
        clearSessionUser()
        setUser(null)
      }

      setIsReady(true)
    }

    void hydrateSession()

    return () => {
      isMounted = false
    }
  }, [])

  // Renvoie les messages ecrits hors ligne des qu'une session est active et que
  // le reseau revient (au montage aussi : le navigateur a pu etre ferme entre-temps).
  useEffect(() => {
    if (!user) return

    // Les deux files partent ensemble : elles attendent le meme reseau.
    const drain = () => {
      void drainOfflineOutbox()
      void viderFileStatuts()
    }

    drain()
    window.addEventListener("online", drain)

    /*
     * La limite des médias, demandée au serveur une fois (25/11/2026). Sans
     * elle on garde la valeur de secours du code : l'application refuse alors
     * peut-être un peu trop tôt, ou un peu trop tard, mais elle fonctionne.
     */
    void relireLimiteServeur()

    /*
     * ══════ ET UN RÉESSAI RÉGULIER TANT QU'IL RESTE QUELQUE CHOSE ══════
     *
     * 🐛 UN ENVOI COUPÉ PAR LE RELAIS N'ÉTAIT JAMAIS REPRIS (user, 17/10/2026).
     * Les trois signaux ci-dessus ont un point commun : ils supposent que le
     * réseau est TOMBÉ. Un téléversement de 300 Mo qui meurt sur un 504, lui,
     * échoue alors que la connexion est debout et que le WebSocket n'a pas
     * bougé — donc rien ne se déclenchait, et le fichier dormait en file
     * jusqu'au prochain rechargement de la page.
     *
     * ⚠️ ON NE RÉVEILLE RIEN QUAND LA FILE EST VIDE : la minuterie ne touche à
     * IndexedDB que pour compter, et ne part que s'il y a de quoi faire.
     */
    const minuterie = window.setInterval(() => {
      void resteAEnvoyer().then((reste) => {
        if (reste) drain()
      })
    }, 60_000)

    /*
     * ⚠️ LA RECONNEXION DU WEBSOCKET EST LE SIGNAL FIABLE, pas `online`.
     *
     * L'evenement `online` du navigateur dit seulement « une interface reseau
     * est montee » — pas « le serveur repond ». Un portail captif d'hotel, un
     * Wi-Fi sans Internet, un backend redemarre : dans ces trois cas il ne se
     * declenche JAMAIS, et la file d'attente resterait pleine indefiniment
     * pendant que l'ecran promet un envoi differe.
     *
     * Le WebSocket, lui, ne se declare connecte qu'apres avoir parle au serveur.
     * Les deux signaux coexistent : `online` est plus rapide quand il marche,
     * celui-ci est le seul a marcher a tous les coups.
     */
    const stopWs = subscribeToWsConnected(drain)

    /*
     * Parti ou exclu d'un groupe chiffré : on oublie sa clé, ici même, quel
     * que soit l'écran ouvert (lot 4, chapitre 34).
     */
    const stopParti = subscribeToMembreParti((convId) => {
      void oublierTrousseau(convId).catch(() => undefined)
    })

    // Une clé de groupe m'attend : relevée tout de suite, écran ouvert ou non.
    // Puis le fil ouvert sur ce groupe se relit (13/11/2026).
    // Piste B (15/11/2026) : demander ce qui manque ici, servir ce que
    // d'autres attendent, et servir de nouveau à chaque sonnette.
    void demanderRenvois()
    void servirRenvois()
    const stopRenvoi = subscribeToRenvoi(() => void servirRenvois())

    /*
     * 🐛 LA CLÉ DE COMPTE N'ÉTAIT JAMAIS TENTÉE AU DÉMARRAGE DU SITE (09/12/2026).
     * Elle ne l'était qu'à la connexion par mot de passe, à l'ouverture d'un
     * groupe chiffré ou quand la sauvegarde s'ouvre. Un navigateur resté
     * connecté depuis avant le 13/11 n'en avait donc jamais : on ne pouvait
     * lui emballer aucune clé de groupe (mesure du 09/12 : 9 comptes « web
     * seulement » sans clé de compte). Le mobile, lui, le fait à chaque
     * démarrage (`restaurerTous`).
     *
     * `releverEmballages()` crée la clé de compte si l'archive est ouverte ici,
     * puis range toutes mes clés de groupe. Archive fermée : il ne fait rien.
     */
    void releverEmballages()
      .catch(() => undefined)
      /*
       * Puis les groupes prêts, encore en clair, se chiffrent sans attendre
       * qu'on les ouvre (10/12/2026) : quelques-uns par démarrage.
       */
      .then(() => chiffrerGroupesPrets())
      .catch(() => undefined)

    const stopTrousseau = subscribeToTrousseau((convId) => {
      void releverEtRanger()
        .then(() => annoncerCleGroupeArrivee(convId))
        .catch(() => undefined)
    })

    /*
     * Chiffrement des groupes v2 (lot 4) : une clé m'a été emballée — je la
     * relis ; des membres attendent la leur — je la leur emballe si je l'ai.
     */
    const stopEmballages = subscribeToEmballages((verbe, convId) => {
      if (verbe === "e2ee_manquants") {
        void rattraper(convId, true).catch(() => undefined)
        return
      }
      // La clé est rangée : le fil ouvert sur ce groupe se relit (13/11/2026).
      void releverEmballages(convId)
        .then((n) => {
          if (n > 0) annoncerCleGroupeArrivee(convId)
        })
        .catch(() => undefined)
    })

    return () => {
      window.clearInterval(minuterie)
      window.removeEventListener("online", drain)
      stopWs()
      stopParti()
      stopRenvoi()
      stopTrousseau()
      stopEmballages()
    }
  }, [user])

  // Inscrit ce navigateur au registre des appareils du compte, et le signale
  // vivant a chaque retour en ligne. L'appel est idempotent cote serveur : il
  // met a jour la ligne existante au lieu d'en creer une seconde.
  useEffect(() => {
    if (!user) return

    const signaler = () => void enregistrerAppareilCourant()

    signaler()
    window.addEventListener("online", signaler)

    return () => window.removeEventListener("online", signaler)
  }, [user])

  /*
   * ══════ PUBLIER LES CLÉS DE CET APPAREIL ══════
   *
   * 🐛 RIEN NE LES PUBLIAIT EN USAGE NORMAL. Seule la page d'essai
   * `/e2ee-test` appelait `preparerCetAppareil`. Résultat : aucun compte
   * ordinaire n'avait de clés, et le cadenas d'une conversation restait
   * définitivement grisé sur « un participant n'a pas publié ses clés » —
   * message exact, mais dont personne ne pouvait rien faire, puisque rien
   * dans l'application ne permettait de les publier.
   *
   * ⚠️ À CHAQUE ENTRÉE EN SESSION, et non une seule fois : connexion,
   * inscription, ET reprise de session au chargement. Un compte déjà connecté
   * quand cette version arrive ne passerait par aucune des deux premières, et
   * n'aurait jamais de clés.
   *
   * ⚠️ IDEMPOTENTE ET SANS DANGER : `preparerCetAppareil` ne régénère pas
   * l'identité si elle existe. La rappeler ne coûte qu'un aller-retour, et
   * c'est ce qui réapprovisionne le stock de pré-clés au passage.
   *
   * ⚠️ NE BLOQUE JAMAIS L'ENTRÉE EN SESSION. Un échec de publication — réseau,
   * serveur trop ancien — doit laisser l'application parfaitement utilisable
   * en clair. Le chiffrement est un supplément, pas une condition.
   */
  const publierMesCles = useCallback(() => {
    void preparerCetAppareil().catch((e) => {
      // eslint-disable-next-line no-console
      console.warn("[e2ee] clés non publiées pour cet appareil", e)
    })
  }, [])

  /*
   * L'ENTRÉE EN SESSION, commune à la connexion ordinaire et à la seconde
   * étape d'une connexion en deux étapes (18/10/2026) : après le code, on
   * entre exactement comme après le mot de passe.
   */
  const entrer = useCallback(async (
    session: Parameters<typeof storeAuthenticatedSession>[0],
    password: string,
    /**
     * Faux pour l'espace développeur (07/11/2026) : la session s'ouvre, mais
     * rien de la messagerie ne démarre — ni publication des clés de
     * chiffrement de ce navigateur, ni restauration de l'historique.
     */
    messagerie = true,
  ) => {
    const nextUser = storeAuthenticatedSession(session)
    await prendreLaMain(accountKey(nextUser), nextUser)
    saveSessionUser(nextUser)
    setUser(nextUser)
    setIsReady(true)
    if (!messagerie) return nextUser
    publierMesCles()

    /*
     * 🐛 « JE ME RECONNECTE ET TOUS LES MESSAGES SONT VIDES » (23/09/2026),
     * ET L'ACTIVATION PAR DÉFAUT QUI A SUIVI.
     *
     * La déconnexion efface le coffre ET purge le cache — les deux à juste
     * titre — et les enveloppes sont déjà acquittées. L'historique chiffré
     * disparaissait donc, sans que rien ne prévienne.
     *
     * 🔴 LE MOT DE PASSE EST DÉJÀ LÀ : l'utilisateur vient de le taper. On
     * ouvre l'archive avec, on restaure, on l'oublie. C'est le seul moment du
     * cycle de vie où ce secret existe sans qu'on ait à le redemander — et
     * c'est précisément ce qui rend la serrure « mot de passe » utile malgré
     * sa limite.
     *
     * 🔴 LA RESTAURATION A SA PAGE DÉSORMAIS (28/09/2026) : `/restauration`,
     * entre la connexion et la session, avec sa progression. Elle tournait ici
     * en fond (`void`) et ses échecs finissaient dans la console — « un
     * nouveau navigateur ne charge pas l archive ». Le mot de passe lui est
     * confié EN MÉMOIRE, une fois. Voir `restauration-en-attente.ts`.
     */
    confierMotDePasse(password)

    return nextUser
  }, [publierMesCles])

  const login = useCallback(
    async (payload: LoginPayload) => entrer(await loginWithPassword(payload), payload.password),
    [entrer],
  )

  const loginAvecCode = useCallback(
    async (defiId: string, code: string, password: string) =>
      entrer(await loginWithCode(defiId, code), password),
    [entrer],
  )

  /*
   * LA CONNEXION DE L'ESPACE DÉVELOPPEUR (07/11/2026, demande du user) : le
   * même compte et les mêmes vérifications côté serveur (mot de passe, puis
   * code dans l'application si le compte l'exige), mais on ouvre la console
   * développeur, pas la messagerie.
   */
  const loginDeveloppeur = useCallback(
    async (payload: LoginPayload) => entrer(await loginWithPassword(payload), payload.password, false),
    [entrer],
  )

  const loginDeveloppeurAvecCode = useCallback(
    async (defiId: string, code: string) => entrer(await loginWithCode(defiId, code), "", false),
    [entrer],
  )

  const register = useCallback(async (draft: RegistrationDraft, otp: string) => {
    const nextUser = storeAuthenticatedSession(await completeRegistration(draft, otp))
    await prendreLaMain(accountKey(nextUser), nextUser)
    saveSessionUser(nextUser)
    setUser(nextUser)
    setIsReady(true)
    publierMesCles()
    /*
     * 🔴 L'ARCHIVE CHIFFRÉE S'OUVRE AUSSI À L'INSCRIPTION, comme à la connexion.
     *
     * 🐛 SEULE LA CONNEXION CONFIAIT LE MOT DE PASSE à la page de restauration.
     * Un compte créé ici n'avait donc jamais d'archive : `archiver` sortait
     * sans rien faire, et un autre appareil du compte n'avait rien à restaurer
     * — « indisponible sur cet appareil » (signalé le 29/09/2026, même défaut
     * sur le mobile). Pour un compte neuf, la page crée l'archive puis laisse
     * entrer. Prouvé par `scripts/inscription-archive.mjs`.
     *
     * ⚠️ ICI, DANS LE MÊME TOUR QUE `setUser`, et pas dans la page
     * d'inscription : dès le rendu suivant, le garde des pages publiques
     * (`PublicOnlyRoute`) renvoie l'utilisateur connecté — vers
     * `/restauration` s'il trouve un mot de passe confié, sinon vers `/chats`.
     * Un code placé après, dans la page, ne s'exécute jamais.
     */
    confierMotDePasse(draft.password, 15 * 60_000)
    return nextUser
  }, [publierMesCles])

  /**
   * Inscription SANS adresse : le compte est cree sans code de confirmation.
   *
   * Rend le CODE DE RECUPERATION avec la session — il n'est montre qu'une fois,
   * et c'est le seul moyen de reprendre ce compte. L'appelant DOIT le presenter
   * avant de laisser l'utilisateur entrer dans l'application.
   *
   * ⚠️ La session est installee AVANT que le code soit montre, volontairement :
   * si l'ecran suivant echouait, l'utilisateur serait au moins connecte et
   * pourrait retrouver son code dans les reglages. L'inverse — montrer d'abord,
   * connecter ensuite — laisserait un compte cree et inaccessible en cas de
   * pepin.
   */
  const registerWithoutEmail = useCallback(
    async (draft: Omit<RegistrationDraft, "email">) => {
      const { session, idRecuperation } = await registerSansEmail(draft)
      const nextUser = storeAuthenticatedSession(session)
      await prendreLaMain(accountKey(nextUser), nextUser)
      saveSessionUser(nextUser)
      setUser(nextUser)
      setIsReady(true)
      /*
       * 🐛 CE CHEMIN NE PUBLIAIT PAS LES CLÉS (elles ne l'étaient qu'au
       * rechargement suivant) et ne créait pas l'archive. Même geste que
       * `register` ci-dessus.
       */
      publierMesCles()
      confierMotDePasse(draft.password, 15 * 60_000)
      return { user: nextUser, idRecuperation }
    },
    [publierMesCles],
  )

  /**
   * Le rangement ou la purge lancés par la dernière sortie de session : la
   * déconnexion l'attend avant de rendre la main (voir `logout`).
   */
  const sortieEnCours = useRef<Promise<void>>(Promise.resolve())

  /**
   * Quitte la session localement, et immediatement : temps reel coupe, jetons et
   * profil effaces, caches du compte purges. Renvoie les jetons retires du
   * stockage, dont les appels d'adieu au serveur ont besoin.
   *
   * L'ordre precedent attendait trois allers-retours reseau — desinscription
   * push, puis revocation — AVANT de vider l'etat local : l'utilisateur restait
   * visuellement connecte pendant tout ce temps, la socket continuait de
   * recevoir, et rien ne bornait l'attente.
   */
  const leaveSessionLocally = useCallback((garder = false) => {
    // Le propriétaire des données en place, lu AVANT la purge qui l'efface.
    let proprietaire: string | null = null
    try {
      proprietaire = localStorage.getItem(CACHE_OWNER_KEY)
    } catch {
      /* stockage inaccessible */
    }
    const tokens = { accessToken: loadSessionToken(), refreshToken: loadRefreshToken() }

    disconnectRealtime()
    clearSessionToken()
    clearSessionUser()
    setUser(null)
    setIsReady(true)

    // Sans cette purge, le compte suivant qui se connecte dans ce navigateur voit
    // les conversations, messages et contacts du precedent, servis par le chemin
    // cache-first.
    /*
     * 🔴 GARDÉ : LES DONNÉES DU COMPTE SONT RANGÉES, PAS EFFACÉES (11/12/2026).
     * Elles reviennent à sa prochaine connexion ; le compte suivant n'en voit
     * rien. Sinon — compte qui quitte ce navigateur, ou qui n'y était pas
     * gardé — on efface comme avant, et il sort de la liste.
     */
    sortieEnCours.current =
      garder && proprietaire && estGarde(proprietaire)
        ? rangerCompte(proprietaire)
        : (async () => {
            await purgeLocalAccountData()
            if (!garder && proprietaire) await retirerCompte(proprietaire)
          })()

    return tokens
  }, [])

  /**
   * Appels d'adieu au serveur, lances sans etre attendus. Les deux sont deja
   * traites comme facultatifs par le code : un echec reseau y est tolere, et le
   * jeton finira de toute facon par expirer.
   */
  const notifyServerOfDeparture = useCallback(
    (
      tokens: { accessToken: string | null; refreshToken: string | null },
      revoke: (tokens: { accessToken: string | null; refreshToken: string | null }) => Promise<void>
    ) => {
      void (async () => {
        try {
          const { unregisterPush } = await import("../services/push-service")
          await unregisterPush(tokens.accessToken)
        } catch (e) {
          console.warn("[Auth] desinscription push impossible :", e)
        }
        try {
          await revoke(tokens)
        } catch (e) {
          console.warn("[Auth] revocation de session impossible :", e)
        }
      })()
    },
    []
  )

  const logout = useCallback(async () => {
    /*
     * 🔴 RETIRER L IDENTITE CHIFFREE AVANT TOUT LE RESTE.
     *
     * Sans ce geste, elle reste publiee POUR TOUJOURS : les correspondants
     * continuent de chiffrer pour un appareil qui ne lira plus rien — un
     * exemplaire de trop par message, une pre-cle consommee pour rien, et des
     * enveloppes que personne ne relevera jamais.
     *
     * ⚠️ AVANT , QUI EFFACE LE JETON : sans jeton, la
     * route de retrait repondrait 401 et l identite survivrait a la
     * deconnexion.
     *
     * ⚠️ NE LEVE JAMAIS — une deconnexion ne doit pas echouer parce que le
     * reseau est coupe. Le balayage du serveur rattrapera au bout de trente
     * jours de silence.
     */
    /*
     * ⚠️ ON DÉPOSE CE QUI ATTEND AVANT DE REFERMER, et l'ordre compte.
     *
     * Le tampon garde jusqu'à dix messages en mémoire. Refermer sans vider
     * les perdrait pour l'archive — et ce sont les DERNIERS échangés, donc
     * ceux dont on se souvient le mieux et dont l'absence se remarquerait.
     *
     * ⚠️ NE DOIT PAS EMPÊCHER LA DÉCONNEXION : `vider` ne lève jamais, et si
     * le réseau est coupé on referme quand même. Rester connecté parce qu'une
     * sauvegarde a échoué serait le pire des deux maux.
     */
    await viderSauvegarde().catch(() => undefined)
    refermerSauvegarde()
    /*
     * 🔴 L'IDENTITÉ DE CHIFFREMENT RESTE PUBLIÉE (11/12/2026) : le compte reste
     * dans ce navigateur, et les messages reçus entre-temps se déchiffreront à
     * son retour. La retirer, c'est « Dissocier » (`quitterCeNavigateur`).
     */
    notifyServerOfDeparture(leaveSessionLocally(true), revokeSession)
    await sortieEnCours.current
  }, [leaveSessionLocally, notifyServerOfDeparture])

  const quitterCeNavigateur = useCallback(async () => {
    await viderSauvegarde().catch(() => undefined)
    refermerSauvegarde()
    await oublierCetAppareil()
    notifyServerOfDeparture(leaveSessionLocally(false), revokeSession)
    await sortieEnCours.current
  }, [leaveSessionLocally, notifyServerOfDeparture])

  /**
   * Exécute un ordre d'effacement venu de l'administration, s'il y en a un.
   * Rend vrai si le compte ouvert vient d'être effacé et fermé.
   */
  const effacerSurOrdre = useCallback(
    (idCompte?: string) =>
      appliquerEffacements({
        id: idCompte,
        fermer: async () => {
          poseMessageDeconnexion(MESSAGE_EFFACEMENT)
          refermerSauvegarde()
          notifyServerOfDeparture(leaveSessionLocally(false), revokeSession)
          await sortieEnCours.current
        },
      }),
    [leaveSessionLocally, notifyServerOfDeparture],
  )

  // À l'ouverture du site, connecté ou non : l'ordre vise aussi un compte
  // gardé ici mais déconnecté.
  const idOuvert = user?.id
  useEffect(() => {
    if (isReady) void effacerSurOrdre(idOuvert)
  }, [isReady, idOuvert, effacerSurOrdre])

  // Deconnexion a distance : une autre session du compte a revoque un appareil.
  // Chaque client compare l'identifiant recu au sien ; seul le vise s'efface.
  //
  // Place APRES `logout` : le tableau de dependances est evalue au rendu, donc
  // referencer la fonction plus haut leverait une erreur de zone morte.
  //
  // La revocation en base reste la garantie de fond — cet evenement evite
  // simplement d'attendre l'expiration du jeton d'acces (15 min).
  useEffect(() => {
    if (!user) return

    return subscribeToSessionRevoked((deviceId, raison) => {
      if (deviceId !== getOrCreateWebDeviceId()) return
      // Deux causes passent par le meme evenement, et elles n'appellent pas le
      // meme message : une connexion ailleurs, ou un menage que l'utilisateur a
      // fait lui-meme depuis « Sessions actives ». Sans la raison, on
      // annoncerait une intrusion a quelqu'un qui vient de ranger ses appareils.
      if (raison === RAISON_EVICTION) poseMessageDeconnexion(MESSAGE_EVICTION)
      if (raison === RAISON_BLOCAGE || raison === RAISON_EFFACEMENT) poseMessageDeconnexion(MESSAGE_BLOCAGE)
      if (raison !== RAISON_EFFACEMENT) {
        void logout()
        return
      }
      void effacerSurOrdre(user.id).then((fait) => {
        if (!fait) void logout()
      })
    })
  }, [user, logout, effacerSurOrdre])

  /*
   * LE SERVEUR A FERMÉ CETTE SESSION (10/12/2026). Le rafraîchissement refusé
   * avec un verdict nommé (`SESSION_REVOQUEE`, `SESSION_EVINCEE`…) déconnecte
   * l'écran : avant, il restait ouvert sur une session morte, jetons effacés,
   * sans rien dire. Couvre ce que l'événement temps réel ci-dessus ne couvre
   * pas — un appareil qui a fermé la session sans le prévenir.
   */
  useEffect(() => {
    if (!user) return
    return surSessionFermee(() => {
      // La session a peut-être été fermée pour effacer ce navigateur.
      void effacerSurOrdre(user.id).then((fait) => {
        if (!fait) void logout()
      })
    })
  }, [user, logout, effacerSurOrdre])

  const logoutEverywhere = useCallback(async () => {
    /*
     * 🐛 « DÉCONNECTER PARTOUT » NE TOUCHAIT PAS AU CHIFFREMENT : ni l'archive
     * en attente, ni l'identité publiée — qui restait servie trente jours, et
     * chiffrée pour personne. Même geste que `logout`, dans le même ordre, et
     * avant que le jeton ne parte. Le coffre local, lui, est vidé par
     * `purgeLocalAccountData` (voir `session-reset.ts`).
     */
    await viderSauvegarde().catch(() => undefined)
    refermerSauvegarde()
    await oublierCetAppareil()
    // « Partout » : le compte quitte aussi ce navigateur.
    notifyServerOfDeparture(leaveSessionLocally(false), logoutAllSessions)
    await sortieEnCours.current
  }, [leaveSessionLocally, notifyServerOfDeparture])

  const updateUser = useCallback((nextUser: SessionUser) => {
    saveSessionUser(nextUser)
    updatePrototypeAccountProfile(nextUser)
    setUser(nextUser)
    setIsReady(true)
  }, [])

  const deleteAccount = useCallback(
    async (password: string) => {
      const currentUser = user
      try {
        const { unregisterPush } = await import("../services/push-service")
        await unregisterPush(loadSessionToken())
      } catch (e) {
        console.error("[Auth] Failed to unregister push during deleteAccount:", e)
      }
      // Laisse remonter l'erreur : un mot de passe refuse ne doit pas passer
      // pour une suppression reussie.
      await deleteCurrentAccount(password)
      if (currentUser) {
        deletePrototypeAccount(currentUser.phone)
      }
      // Le compte n'existe plus : ses caches locaux ne doivent pas lui survivre.
      leaveSessionLocally(false)
      await sortieEnCours.current
    },
    [leaveSessionLocally, user]
  )

  const value = useMemo<AuthContextValue>(
    () => ({
      isReady,
      user,
      isAuthenticated: Boolean(user),
      login,
      loginAvecCode,
      loginDeveloppeur,
      loginDeveloppeurAvecCode,
      register,
      registerWithoutEmail,
      logout,
      quitterCeNavigateur,
      logoutEverywhere,
      updateUser,
      deleteAccount,
    }),
    [
      deleteAccount,
      isReady,
      login,
      loginAvecCode,
      loginDeveloppeur,
      loginDeveloppeurAvecCode,
      logout,
      logoutEverywhere,
      quitterCeNavigateur,
      register,
      registerWithoutEmail,
      updateUser,
      user,
    ]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error("useAuth must be used inside <AuthProvider>")
  }

  return context
}
