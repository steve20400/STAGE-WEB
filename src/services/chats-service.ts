import { loadLocalConversations } from "../data/local-conversations"
import { nomPour } from "./noms-donnes"
import { loadLocalGroups, toConversationMock } from "../data/local-groups"
import { type ConversationMock, type MessageType } from "../mocks/chat-data"
import { getMyUserId, loadSessionUser, toInitials } from "../data/session-user"
import { apiRequest } from "../lib/api-client"
import { estChiffree, noteEtatChiffrement } from "./e2ee-fil"
import { changerCle, partagerApresAjout, type BilanDistribution } from "./e2ee-groupe-admin"
import { avecDerniersTextesLocaux } from "./dernier-message-local"
import { langueInitiale, traduire } from "../i18n"
import {
  cacheConversations,
  loadCachedConversations,
  loadCachedConversation,
} from "./indexeddb-cache"
import { memoriserReglages } from "./traduction-conversation"

/**
 * Aggregation purement locale (localStorage + groupes crees en local).
 * Conserve pour le dashboard tant qu'il n'a pas son propre endpoint.
 */
export function getChatConversations(): ConversationMock[] {
  const localConversations = loadLocalConversations()
  const groupFallbacks = loadLocalGroups()
    .map(toConversationMock)
    .filter(
      (conversation) =>
        !localConversations.some((localConversation) => localConversation.id === conversation.id)
    )
  return [...localConversations, ...groupFallbacks]
}

/**
 * Conversation de la liste, augmentee de ce que le web seul a besoin de savoir.
 *
 * `ConversationMock` est la forme partagee par tous les ecrans ; ce complement
 * n'existe que pour la conversation avec soi-meme, et vit donc ici plutot que
 * dans le type commun. Comme il l'etend, tout ce qui attend une
 * `ConversationMock` accepte encore une `ConversationListItem`.
 */
export interface ConversationListItem extends ConversationMock {
  /**
   * Mes notes personnelles — le « Moi » de WhatsApp.
   *
   * Vient du serveur tel quel (voir `BackendConversation.isSelf`). On ne le
   * rededuit jamais de la forme des membres : c'est SA definition, et une
   * seconde regle finirait par diverger de la sienne.
   */
  isSelf?: boolean
  /**
   * Rangée dans les archives — le « F9 » du serveur (`isArchived`).
   *
   * ⚠️ LA LISTE ORDINAIRE NE LES CONTIENT PAS : `GET /api/conversations` les
   * écarte d'office. On ne les voit qu'en demandant `?archived=true`.
   */
  isArchived?: boolean
  /** Qui a envoye le dernier message : sert a nommer les avis systeme. */
  lastMessageSenderId?: string | null
}

/** Conversation telle que renvoyee par GET /api/conversations. */
interface BackendConversation {
  id: string
  isGroup: boolean
  /** La conversation est-elle chiffree de bout en bout ? Absent = non. */
  e2eeActif?: boolean
  /** Fil avec le compte officiel « Alanya Work » (on n'y repond pas). Absent = non. */
  officiel?: boolean
  /** Le badge a cote du nom, decide par le serveur (`src/lib/badges.ts`). */
  badge?: { type: string; image: string; libelle: string } | null
  title: string | null
  /** Rangée dans les archives (F9). Absent = non. */
  isArchived?: boolean
  /**
   * Vrai pour la conversation du compte avec lui-meme (non-groupe, un seul
   * participant). Le serveur l'envoie explicitement pour qu'aucun client n'ait
   * a reconnaitre cette forme par lui-meme.
   */
  isSelf?: boolean
  avatarUrl?: string | null
  members?: Array<{
    id: string
    pseudo: string | null
    publicNumber: string
    role?: string
    /**
     * Photo de profil du membre. Facultatif : un backend anterieur ne l'envoie
     * pas, et l'ecran retombe alors sur les initiales.
     */
    avatarUrl?: string | null
    /**
     * Jusqu'ou ce membre a lu. `null` = il n'a jamais ouvert la conversation.
     *
     * Facultatif : un backend anterieur ne l'envoie pas, et le compteur se
     * contente alors des lectures observees en direct.
     */
    lastReadAt?: string | null
    /** 1 = en ligne. Masque a 0 par le backend si le pair cache sa presence. */
    isOnline?: number
    lastSeen?: string | null
  }>
  lastMessage?: {
    id: string
    content: string | null
    type: string
    senderId: string
    createdAt: string
  } | null
  unread?: number
  /**
   * Notifications coupees pour MOI dans cette conversation.
   *
   * Facultatif : un backend anterieur ne l'envoie pas, et l'interrupteur part
   * alors de « non ». Il ne coupe que la POUSSEE — la conversation continue de
   * se mettre a jour en direct chez qui la regarde.
   */
  sourdine?: boolean
  sourdineJusqua?: string | null
  mentionsSeulement?: boolean
  arriveeAConfirmer?: boolean
  /**
   * Reglages de traduction de cette conversation, pour ce compte.
   *
   * Facultatifs : un backend anterieur ne les envoie pas, et tout se comporte
   * alors comme avant — detection automatique, et suivi du reglage general.
   */
  langueSource?: string | null
  traductionAuto?: boolean | null
  /** Verrou pose par un appareil du compte courant, ou null. */
  lock?: { appareilId: number; detenteur: string | null; expiresAt: string } | null
  /** Ce compte peut réserver (rattaché à une entreprise, 14/12/2026). */
  reservable?: boolean
  updatedAt?: string
}

/**
 * Type du dernier message, tel que la liste des discussions le comprend.
 *
 * 🔴 LES TYPES STRUCTURES DOIVENT FIGURER ICI. Le contenu d'un message CONTACT
 * ou LOCATION n'est pas du texte mais du JSON (voir `services/message-payload`,
 * miroir du format que le serveur impose aux trois clients). Tant qu'ils
 * retombaient sur `"text"`, la liste ne pouvait pas les reconnaitre et affichait
 * la charge brute — `{"v":1,"contacts":[…]}` — sous le nom de la conversation,
 * a l'expediteur comme au destinataire.
 *
 * Le RESUME, lui, ne se calcule pas ici mais au rendu (`chats.tsx`) : la langue
 * y est relue a chaque affichage, alors qu'un libelle fige ici garderait la
 * langue du chargement jusqu'au prochain passage sur le reseau.
 */
function mapLastMessageType(type?: string): MessageType {
  const t = (type ?? "").toUpperCase()
  if (t === "IMAGE") return "image"
  if (t === "AUDIO") return "audio"
  if (t === "FILE" || t === "VIDEO") return "file"
  if (t === "CONTACT") return "contact"
  if (t === "LOCATION") return "location"
  if (t === "STICKER") return "sticker"
  return "text"
}

function formatTime(iso?: string): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ""
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  if (sameDay) return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })
}

function pickColorIdx(id: string): number {
  let sum = 0
  for (let i = 0; i < id.length; i++) sum += id.charCodeAt(i)
  return sum % 5
}

function toFrontConversation(c: BackendConversation): ConversationListItem {
  const isSelf = c.isSelf === true

  /*
   * LES REGLAGES DE TRADUCTION SONT RANGES AU PASSAGE, et non demandes a part.
   *
   * 🔴 LE CACHE DOIT ETRE CHAUD AVANT LE PREMIER MESSAGE AFFICHE. La liste des
   * conversations les porte deja ; les redemander par un appel dedie a
   * l'ouverture d'une discussion ferait partir la premiere fournee de messages
   * en detection automatique — exactement ce que ce reglage supprime — puis se
   * retraduire une seconde plus tard sous les yeux de l'utilisateur.
   *
   * `memoriserReglages` ne previent que si quelque chose a change : cette
   * fonction tourne pour chaque conversation a chaque rafraichissement.
   */
  memoriserReglages(c.id, {
    langueSource: c.langueSource ?? null,
    auto: c.traductionAuto ?? null,
  })

  /*
   * LE TITRE DU « MOI » EST TRADUIT ICI, PAS PRIS TEL QUEL.
   *
   * Le serveur rend « Moi » — le mot francais, en dur dans la route. Il convient
   * a un client francais et a lui seul, alors que le web parle neuf langues. On
   * le remplace donc par la traduction de la langue courante.
   *
   * Lue au chargement et non au rendu : c'est la limite de l'endroit. L'ecran
   * des discussions reprend la traduction a chaque rendu (voir `ConvItem`), un
   * changement de langue s'y voit donc aussitot ; les autres ecrans la rattrapent
   * a leur prochain chargement.
   */
  const name = isSelf ? traduire(langueInitiale(), "l2_me") : (c.title ?? "Conversation")

  // GET /api/conversations renvoie isOnline pour chaque membre (deja masque a 0
  // par le backend si le pair a choisi de cacher sa presence).
  const myId = getMyUserId()
  /*
   * Mes notes n'ont pas de correspondant, donc pas de pastille verte.
   *
   * Le `find` ci-dessous suffirait presque — le seul membre EST moi, il serait
   * ecarte. Presque : quand la session locale est incomplete, `getMyUserId()`
   * rend `null`, plus rien n'est ecarte, et je me verrais annonce « en ligne »
   * au-dessus de mes propres notes. `isSelf` tranche avant d'en arriver la.
   */
  const peer = c.isGroup || isSelf ? undefined : c.members?.find((m) => m.id !== myId)

  /*
   * ⚠️ LE CACHE DU CHIFFREMENT S ALIMENTE ICI, et c est le seul endroit qui
   * voie passer TOUTES les conversations. Sans lui, l envoi devrait demander
   * au serveur, a chaque message, si le fil est chiffre — un aller-retour de
   * plus pour une reponse qui ne change presque jamais.
   *
   * ⚠️ UN CHAMP ABSENT VAUT « EN CLAIR » : un serveur plus ancien ne l envoie
   * pas, et le client doit alors se comporter exactement comme avant.
   */
  noteEtatChiffrement(c.id, c.e2eeActif === true)

  /*
   * 🔴 LE NOM QUE J'AI DONNÉ L'EMPORTE (18/10/2026, demande du patron) : « ce
   * nom-là, quand tu m'écris, c'est ce nom-là qui doit s'afficher ». Le mobile
   * le fait depuis le 18/10 ; le web affichait encore le nom du profil.
   *
   * ⚠️ ICI ET NON DANS LES ÉCRANS : c'est le point de passage de TOUTES les
   * conversations. Appliquer la règle dans chaque composant en oublierait un.
   * ⚠️ NI EN GROUPE NI POUR MES NOTES : il n'y a pas un correspondant unique à
   * renommer, et `peer` vaut alors `undefined`.
   */
  const nomAffiche = nomPour(peer?.id, name)

  return {
    id: c.id,
    isSelf,
    officiel: c.officiel === true,
    badge: c.badge ?? null,
    name: nomAffiche,
    initials: toInitials(nomAffiche),
    colorIdx: pickColorIdx(c.id),
    lastMessage: c.lastMessage?.content ?? "",
    lastMessageType: mapLastMessageType(c.lastMessage?.type),
    lastMessageSenderId: c.lastMessage?.senderId ?? null,
    time: formatTime(c.updatedAt ?? c.lastMessage?.createdAt),
    unread: c.unread ?? 0,
    sourdine: c.sourdine ?? false,
    // La sourdine complete et la banniere d'arrivee (01/11/2026).
    sourdineJusqua: c.sourdineJusqua ?? null,
    mentionsSeulement: c.mentionsSeulement === true,
    arriveeAConfirmer: c.arriveeAConfirmer === true,
    online: peer?.isOnline === 1,
    isGroup: Boolean(c.isGroup),
    members: c.members?.map((m) => toInitials(m.pseudo ?? m.publicNumber)),
    membersInfo: c.members,
    avatar: c.avatarUrl ?? null,
    lock: c.lock ?? null,
    reservable: c.reservable === true,
    isArchived: c.isArchived === true,
  }
}

/**
 * GET /api/conversations — Liste des conversations de l'utilisateur.
 * Persiste le résultat dans IndexedDB pour un affichage instantané au prochain chargement.
 * En cas d'erreur, retombe sur le cache IndexedDB puis sur les conversations locales.
 */
export async function fetchChatConversations(): Promise<ConversationListItem[]> {
  try {
    const response = await apiRequest<{ conversations: BackendConversation[] }>(
      "/api/conversations"
    )
    /*
     * ⚠️ LES FILS CHIFFRÉS PRENNENT LEUR DERNIER TEXTE DANS LE CACHE LOCAL : le
     * serveur ne l’a pas et rend `lastMessage: null`. Voir
     * `dernier-message-local.ts`.
     */
    const brutes = await avecDerniersTextesLocaux(response.conversations ?? [])
    const conversations = brutes.map(toFrontConversation)

    // Persiste en IndexedDB pour le cache-first
    void cacheConversations(
      (response.conversations ?? []).map((c) => ({
        id: c.id,
        isGroup: c.isGroup,
        // Le drapeau voyage avec la conversation : sans lui, au demarrage a
        // froid, la liste relit le cache, ne reconnait plus mes notes et leur
        // rend le titre francais fige au dernier passage sur le reseau.
        isSelf: c.isSelf,
        // Sans lui, l’affichage depuis le cache ne saurait pas qu’un fil est
        // chiffré, donc qu’il faut chercher son dernier texte en local.
        e2eeActif: c.e2eeActif,
        // Sans lui, un demarrage a froid proposerait la saisie au compte officiel.
        officiel: c.officiel,
        badge: c.badge,
        title: c.title,
        avatarUrl: c.avatarUrl,
        members: c.members,
        lastMessage: c.lastMessage,
        unread: c.unread,
        // Le verrou voyage avec la conversation qui le porte : au prochain
        // demarrage, la liste affiche la reservation immediatement, sans
        // attendre le reseau. Sans cette ligne le cache la perdait, et une
        // conversation reservee paraissait libre une fraction de seconde.
        //
        // Pas de magasin IndexedDB dedie : le verrou n'a pas de vie propre, il
        // est un attribut de la conversation. Un second magasin serait une
        // deuxieme source de verite a garder d'accord avec la premiere.
        lock: c.lock ?? null,
        reservable: c.reservable === true,
        updatedAt: c.updatedAt ? new Date(c.updatedAt).getTime() : Date.now(),
      }))
    )

    return conversations
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn("[chats] fetch a echoue, tentative cache IndexedDB", error)
    // Tentative de fallback IndexedDB
    try {
      const cached = await loadCachedConversations()
      if (cached.length > 0) {
        return cached.map((c) => toFrontConversation(c as unknown as BackendConversation))
      }
    } catch {
      // IndexedDB indisponible, on continue
    }
    return getChatConversations()
  }
}

/**
 * Stratégie cache-first pour les conversations :
 * 1. Appelle onCached() immédiatement avec les données IndexedDB (~2ms)
 * 2. Fetch le backend en arrière-plan
 * 3. Appelle onFresh() avec les données fraîches
 *
 * Utilisée par chats.tsx pour un affichage instantané.
 */
export async function fetchChatConversationsCacheFirst(
  onCached: (conversations: ConversationListItem[]) => void,
  onFresh: (conversations: ConversationListItem[]) => void
): Promise<void> {
  // Étape 1 : lecture cache instantanée
  try {
    const cached = await avecDerniersTextesLocaux(
      (await loadCachedConversations()) as unknown as BackendConversation[],
    )
    if (cached.length > 0) {
      onCached(cached.map(toFrontConversation))
    }
  } catch {
    // IndexedDB indisponible, on attend le réseau
  }

  // Étape 2 : fetch réseau si en ligne
  if (!navigator.onLine) return

  try {
    const fresh = await fetchChatConversations()
    onFresh(fresh)
  } catch {
    // Erreur réseau — le cache est déjà affiché
  }
}

/**
 * POST /api/conversations — Cree (ou recupere si elle existe deja) une conversation
 * directe avec le numero Alanya du contact. Renvoie l'id backend.
 *
 * Composer SON PROPRE numero est un usage prevu : le serveur rend alors la
 * conversation du compte avec lui-meme et le signale par `isSelf`. Aucun appelant
 * n'a de cas particulier a traiter — c'est le meme appel, et l'ecran de
 * discussion s'ouvre pareil.
 */
/**
 * PATCH /api/conversations/:id/archive — ranger une discussion, ou l'en sortir.
 *
 * 🔴 LE MOBILE L'A DEPUIS LE 18/10/2026, LE WEB NON. Le serveur, lui, le porte
 * depuis longtemps (`isArchived`, « F9 ») : il n'y avait qu'à s'en servir.
 */
export async function archiverConversation(convId: string, archivee: boolean): Promise<void> {
  await apiRequest(`/api/conversations/${convId}/archive`, {
    method: "PATCH",
    body: { archived: archivee },
  })
}

/**
 * Les discussions rangées dans les archives.
 *
 * ⚠️ `?archived=true` NE REND PAS QUE LES ARCHIVÉES : il RETIRE le filtre, et
 * rend donc tout. Le tri se fait ici, comme sur le mobile. Un paramètre qui
 * dit « montre aussi » plutôt que « montre seulement » est un piège, mais
 * c'est le contrat du serveur et deux clients s'y conforment déjà.
 */
export async function fetchConversationsArchivees(): Promise<ConversationListItem[]> {
  const response = await apiRequest<{ conversations: BackendConversation[] }>(
    "/api/conversations?archived=true"
  )
  const brutes = await avecDerniersTextesLocaux(
    (response.conversations ?? []).filter((c) => c.isArchived === true)
  )
  return brutes.map(toFrontConversation)
}

export async function createPrivateChat(
  publicNumber: string
): Promise<{ id: string; isSelf: boolean }> {
  const response = await apiRequest<{ id: string; isGroup: boolean; isSelf?: boolean }>(
    "/api/conversations",
    {
      method: "POST",
      body: { publicNumber },
    }
  )
  return { id: response.id, isSelf: response.isSelf === true }
}

/**
 * La conversation a deux avec cet utilisateur, creee au besoin — meme route que
 * `getOrCreateDirectConversation` du mobile. Sert au « Message » de l'appel
 * entrant : on y ecrit a l'appelant sans connaitre son numero.
 */
export async function ouvrirConversationDirecte(targetUserId: string): Promise<string> {
  const response = await apiRequest<{ id: string }>("/api/conversations/direct", {
    method: "POST",
    body: { targetUserId },
  })
  return response.id
}

/**
 * Ouvre (ou cree) MES notes personnelles — le « Moi » de WhatsApp.
 *
 * Le numero de la session est resolu ici, une fois, plutot que dans chaque ecran
 * qui offre l'entree : le repertoire ne peut pas fournir ce contact, le serveur
 * refusant de s'ajouter soi-meme (`POST /api/contacts` -> 400 SELF). Sans ce
 * point unique, chaque appelant irait rechercher le numero a sa facon.
 *
 * Rejette quand la session locale n'a pas de numero — le serveur ne saurait pas
 * qui ouvrir, et un appel sans numero echouerait de toute facon plus loin.
 */
export async function createSelfChat(): Promise<{ id: string; isSelf: boolean }> {
  const monNumero = (loadSessionUser()?.phone ?? "").replace(/\D/g, "")
  if (monNumero === "") throw new Error("SESSION_SANS_NUMERO")
  return createPrivateChat(monNumero)
}

/**
 * POST /api/conversations — Cree un groupe avec les membres listes
 * (numeros Alanya, en plus du createur ajoute automatiquement).
 */
export async function createGroupChat(
  name: string,
  memberNumbers: string[],
  /** Posee des la creation (14/11/2026) ; le serveur l'accepte depuis le 01/11. */
  description?: string,
  /** Prive (par defaut cote serveur) ou public (18/11/2026). */
  acces?: "prive" | "public",
): Promise<{ id: string }> {
  const propre = description?.trim()
  const response = await apiRequest<{ id: string; isGroup: boolean }>("/api/conversations", {
    method: "POST",
    body: { name, memberNumbers, ...(propre ? { description: propre } : {}), ...(acces ? { acces } : {}) },
  })
  return { id: response.id }
}

/**
 * Recupere une conversation precise par son id.
 * Essaie d'abord le cache IndexedDB pour un résultat instantané,
 * puis la liste backend pour les données les plus fraîches.
 */
export async function fetchConversationById(
  conversationId: string
): Promise<ConversationListItem | null> {
  // Essai cache IndexedDB d'abord
  try {
    const cached = await loadCachedConversation(conversationId)
    if (cached) {
      // On lance quand même le fetch backend en fond pour mettre à jour
      void fetchChatConversations().catch(() => undefined)
      return toFrontConversation(cached as unknown as BackendConversation)
    }
  } catch {
    // IndexedDB indisponible
  }

  const all = await fetchChatConversations()
  return all.find((c) => c.id === conversationId) ?? null
}

/**
 * POST /api/conversations/:id/members — Ajoute des membres a un groupe existant.
 * Envoie les numeros Alanya des nouveaux membres.
 */
export async function addMembersToGroup(
  convId: string,
  memberNumbers: string[],
): Promise<BilanDistribution | null> {
  const r = await apiRequest<{ rotationRequise?: boolean } | undefined>(`/api/conversations/${convId}/members`, {
    method: "POST",
    body: { publicNumbers: memberNumbers },
  })
  /*
   * 🔴 GROUPE CHIFFRÉ (lot 5, chapitre 35) : sans le trousseau, le nouveau
   * membre verrait un groupe muet. C'est l'appareil de l'administrateur qui
   * l'envoie — le serveur n'a pas la clé.
   *
   * ⚠️ L'AJOUT EST FAIT, QUOI QU'IL ARRIVE ENSUITE : un échec du partage ne
   * l'annule pas. Il est dit, et « changer la clé » le rattrape.
   */
  if (!estChiffree(convId)) return null
  try {
    /*
     * FAÇON A (10/12/2026) : historique caché → une NOUVELLE clé pour tout le
     * groupe, au lieu de donner la clé en cours (donc le passé) aux nouveaux.
     */
    if (r?.rotationRequise) return (await changerCle(convId, "ARRIVEE"))?.bilan ?? null
    return await partagerApresAjout(convId, memberNumbers)
  } catch (err) {
    console.warn("[e2ee] trousseau non partagé avec les nouveaux membres :", err)
    return null
  }
}

export async function removeGroupMember(convId: string, userId: string) {
  const r = await apiRequest(
    `/api/conversations/${convId}/members?userId=${encodeURIComponent(userId)}`,
    { method: "DELETE" },
  )
  /*
   * 🔴 EXCLUSION D'UN GROUPE CHIFFRÉ (décision du user) : l'exclu connaît la
   * clé actuelle. Une nouvelle version, distribuée aux membres RESTANTS, rend
   * illisible tout ce qui s'écrira ensuite. Un départ volontaire, lui, passe
   * par `leaveGroup` et ne change pas la clé.
   */
  if (estChiffree(convId) && userId !== getMyUserId()) {
    try {
      await changerCle(convId, "EXCLUSION")
    } catch (err) {
      console.warn("[e2ee] nouvelle clé non créée après l'exclusion :", err)
    }
  }
  return r
}
export async function setGroupMemberRole(convId: string, userId: string, role: "ADMIN" | "MEMBER") {
  return apiRequest(`/api/conversations/${convId}/members`, {
    method: "PATCH",
    body: { userId, role },
  })
}
export async function leaveGroup(convId: string) {
  return apiRequest(`/api/conversations/${convId}/leave`, { method: "POST" })
}

export async function deleteGroupConversation(convId: string) {
  return apiRequest(`/api/conversations/${convId}/delete`, { method: "DELETE" })
}

/**
 * Coupe ou retablit les notifications de cette conversation, POUR MOI.
 *
 * ⚠️ L'interrupteur qui appelait ceci n'existait pas : il basculait un etat
 * local, annoncait « Conversation mise en sourdine », et rien n'etait envoye
 * nulle part. Le panneau etant demonte a sa fermeture, l'etat ne survivait meme
 * pas a l'ecran — et l'utilisateur continuait d'etre notifie en croyant le
 * contraire.
 *
 * Rend l'etat RETENU PAR LE SERVEUR, et non celui qu'on esperait : c'est lui
 * que l'ecran doit afficher.
 */
export async function definirSourdine(
  conversationId: string,
  sourdine: boolean
): Promise<boolean> {
  const reponse = await apiRequest<{ convId: string; sourdine: boolean }>(
    `/api/conversations/${conversationId}/sourdine`,
    { method: "POST", body: JSON.stringify({ sourdine }) }
  )
  return reponse.sourdine
}
