import { ApiError, apiRequest } from "../lib/api-client"
import { chargeRangee, type DescripteurMedia } from "./e2ee-media"
import { langueInitiale, traduire } from "../i18n"
import {
  type ChatMessageMock,
  type MessageStatus,
  type MessageType,
  type ReactionMessage,
} from "../mocks/chat-data"
import { getMyUserId } from "../data/session-user"
import {
  forwardMessageOverSocket,
  publishRead,
  publishPinMessage,
  sendDeleteMessage,
  sendEditMessage,
  sendMessageOverSocket,
  type WsMessagePayload,
} from "./websocket-service"
import {
  cacheMessages,
  cacheMessage,
  dequeueOffline,
  getOfflineQueue,
  getOfflineQueueForConversation,
  loadCachedMessages,
  patchOfflineQueueItem,
  removeMessageFromCache,
  enqueueOffline,
} from "./indexeddb-cache"
import { uploadMedia } from "./media-service"
import { televerser, type Reprise } from "./envoi-morceaux"
import {
  chargePour,
  estChiffree,
  etatConnu,
  envoyerChiffre,
  lireEtatE2ee,
  modifierChiffre,
  noteEtatChiffrement,
} from "./e2ee-fil"
import { releverEtRanger } from "./e2ee-releve"
import { CleGroupeAbsente, lireMessageGroupe, rattraper, type ChiffreGroupe } from "./e2ee-groupe-fil"

/*
 * 🔁 UN MESSAGE DE GROUPE N'ÉCHOUE PLUS FAUTE DE CLÉ (11/11/2026, lot 1 du
 * chiffrement des groupes v2) — jumeau de `chat_screen.dart`. Clé du groupe
 * pas encore là, ou qui vient de changer (`VERSION_PERIMEE`) : l'envoi attend
 * et réessaie seul, de plus en plus espacé — la clé arrive le plus souvent en
 * quelques secondes. La bulle reste « en cours d'envoi ». Au bout de ces
 * délais (12 minutes et demie), l'erreur remonte comme avant.
 */
const DELAIS_CLE_GROUPE_MS = [3, 5, 10, 15, 30, 30, 60, 60, 120, 120, 300].map((s) => s * 1000)

async function envoyerChiffreAvecAttente(
  ...args: Parameters<typeof envoyerChiffre>
): ReturnType<typeof envoyerChiffre> {
  for (let tentative = 0; ; tentative++) {
    try {
      return await envoyerChiffre(...args)
    } catch (err) {
      if (!(err instanceof CleGroupeAbsente) || tentative >= DELAIS_CLE_GROUPE_MS.length) throw err
      await new Promise((r) => setTimeout(r, DELAIS_CLE_GROUPE_MS[tentative]))
    }
  }
}
import { entreeCacheDechiffree } from "./e2ee-entree-cache"
import { cacheClairRecu, cacheModificationRecue } from "./indexeddb-cache"
import { archiver, rattraperDepuisArchive } from "./e2ee-sauvegarde"
import { demanderRenvoisBientot } from "./e2ee-renvois"

/** Message tel que renvoye par le backend Next.js (REST et WebSocket). */
export interface BackendMessage {
  /** Le serveur le deduit de l existence d une enveloppe chiffree. */
  chiffre?: boolean
  /**
   * Le chiffré d'un message de GROUPE chiffré (lot 4, chapitre 34) : un seul
   * pour tous les membres, rendu avec chaque message, jamais consommé.
   */
  groupe?: ChiffreGroupe
  id: string
  convId: string
  senderId: string // UUID de l'expediteur
  content: string | null
  type?: string // TEXT | IMAGE | FILE | AUDIO | VIDEO
  status?: string // SENT | DELIVERED | READ
  createdAt?: string
  replyToId?: string | null
  replyTo?: {
    id: string
    senderId: string
    type: string
    content: string | null
    isDeleted: boolean
  } | null
  deletedAt?: string | null
  /**
   * Date de la derniere modification, ou null si le message n'a jamais ete
   * modifie. Servie par `GET /api/conversations/{id}/messages` comme par le
   * cache IndexedDB, qui la range au meme nom.
   */
  editedAt?: string | null
  /** Une réaction par personne au plus. */
  reactions?: ReactionMessage[]
  /**
   * Appel que ce message PROLONGE : renseigne, c'est une messagerie vocale
   * laissee apres un appel sans reponse.
   *
   * Facultatif : un backend anterieur ne l'envoie pas, et le message s'affiche
   * alors comme le vocal ordinaire qu'il est — ce qui reste juste.
   */
  callId?: string | null
  /**
   * Les mentions `@` du message.
   *
   * Facultatif : un backend anterieur ne les envoie pas, et le message
   * s'affiche alors comme une phrase ordinaire — le texte portant deja
   * « @Dominique » en clair. C'est tout l'interet de ne pas avoir encode les
   * mentions DANS le texte.
   */
  mentions?: Array<{ userId: string; libelle: string }>
  media?: Array<{
    id: string
    url: string
    filename: string
    mimeType: string
    sizeBytes: number
    durationMs: number | null
  }>
}

/**
 * Ouvre les messages de GROUPE chiffrés d'une page, et range leur clair.
 *
 * 🔴 À LA DIFFÉRENCE DU TÊTE-À-TÊTE, RIEN NE SE CONSOMME : le chiffré reste
 * sur le serveur et se relit à chaque chargement, avec le trousseau du coffre.
 * Le cache n'est donc pas la seule copie — il sert à l'affichage immédiat et
 * hors ligne, comme pour un message en clair.
 *
 * ⚠️ UN ÉCHEC LAISSE LA BULLE VIDE (clé pas encore reçue, signature refusée) :
 * l'écran affiche « indisponible sur cet appareil ». Jamais de texte deviné.
 *
 * Rend les identifiants ouverts : le rapprochement par le cache, plus bas, ne
 * doit pas les écraser par une version plus ancienne (message modifié).
 */
async function eclairerGroupe(
  chatId: string,
  backend: BackendMessage[],
  messages: ChatMessageMock[],
): Promise<Set<string>> {
  // v2 (lot 4) : des membres attendent peut-être leur emballage ; ce
  // navigateur le leur dépose s'il a les clés. En arrière-plan, une fois par
  // demi-minute.
  void rattraper(chatId)
  const ouverts = new Set<string>()
  const parId = new Map(messages.map((m) => [m.id, m]))
  /*
   * 🔁 LE CACHE D'ABORD (11/11/2026, lot 1 du chiffrement des groupes v2) —
   * jumeau de `e2ee_groupe_eclairage.dart`. Ce qui a déjà été déchiffré une
   * fois dans ce navigateur n'est plus redéchiffré ni revérifié à chaque
   * ouverture : c'était le coût de chaque chargement de groupe. Un message
   * MODIFIÉ a un nouveau chiffré : il est toujours relu. L'expéditeur de la
   * ligne en cache doit être le même.
   */
  const connus = new Map<string, { texte?: string; media?: DescripteurMedia; senderId?: string }>()
  try {
    for (const c of await loadCachedMessages(chatId, 1000)) {
      const l = c as { id: string; content?: string | null; mediaChiffre?: DescripteurMedia; senderId?: string }
      const r = chargeRangee(l.id, l.content, l.mediaChiffre)
      if (r.texte || r.media) connus.set(l.id, { texte: r.texte || undefined, media: r.media, senderId: l.senderId })
    }
  } catch {
    // Cache indisponible : on déchiffre comme avant.
  }
  for (const b of backend) {
    if (!b.groupe || b.deletedAt) continue
    const m = parId.get(b.id)
    if (!m) continue
    const connu = b.editedAt ? undefined : connus.get(b.id)
    if (connu && connu.senderId === b.senderId) {
      if (connu.texte) m.content = connu.texte
      if (connu.media) m.mediaChiffre = connu.media
      ouverts.add(b.id)
      continue
    }
    const r = await lireMessageGroupe(chatId, b.id, b.senderId, b.groupe)
    if (typeof r === "string") {
      if (r === "CLE_ABSENTE") m.attenteCle = true
      continue
    }
    m.content = r.texte
    if (r.media) m.mediaChiffre = r.media
    ouverts.add(b.id)
    const quand = b.createdAt ? new Date(b.createdAt).getTime() : Date.now()
    if (r.modifie) {
      void cacheModificationRecue({
        id: b.id,
        conversationId: chatId,
        senderId: b.senderId,
        content: r.texte,
        editedAt: b.editedAt ?? new Date(quand).toISOString(),
      }).catch(() => undefined)
    } else {
      void cacheClairRecu(
        entreeCacheDechiffree({
          id: b.id,
          convId: chatId,
          expediteurId: b.senderId,
          texte: r.texte,
          quand,
          ...(r.media ? { media: r.media } : {}),
          ...(r.reponseA ? { reponseA: r.reponseA } : {}),
          ...(r.genre ? { genre: r.genre } : {}),
        }),
      ).catch(() => undefined)
    }
  }
  return ouverts
}

interface ListMessagesResponse {
  messages: BackendMessage[]
  nextCursor?: string | null
}

function mapType(type?: string): MessageType {
  const t = (type ?? "").toUpperCase()
  if (t === "IMAGE") return "image"
  if (t === "AUDIO") return "audio"
  // VIDEO etait replie sur "file" : une video envoyee depuis le mobile
  // s'affichait donc comme une piece jointe, sans lecteur.
  if (t === "VIDEO") return "video"
  if (t === "FILE") return "file"
  if (t === "SYSTEM") return "system"
  // Sans ces deux lignes, une fiche de contact ou une position reçue retombait
  // sur "text" et affichait sa charge JSON brute dans la bulle.
  if (t === "CONTACT") return "contact"
  if (t === "LOCATION") return "location"
  if (t === "STICKER") return "sticker"
  return "text"
}

function mapStatus(status?: string): MessageStatus {
  const s = (status ?? "").toUpperCase()
  if (s === "DELIVERED") return "delivered"
  if (s === "READ") return "read"
  /*
   * 🔴 `PENDING` RETOMBAIT SUR « ENVOYE », ce qui etait un MENSONGE.
   *
   * C'est l'etat que le cache local pose sur un message ecrit hors ligne, qui
   * n'a donc jamais quitte l'appareil. Apres un rechargement de page, la bulle
   * relue depuis le cache affichait la coche simple : l'utilisateur croyait son
   * message parti alors qu'il attendait encore le reseau — et pouvait fermer
   * l'onglet en toute confiance.
   *
   * La pastille d'attente dit la verite, et c'est elle que la file d'attente
   * remplacera par une vraie coche quand le message partira.
   */
  if (s === "PENDING") return "sending"
  return "sent"
}

function toBackendType(type: MessageType): string {
  if (type === "image") return "IMAGE"
  if (type === "audio") return "AUDIO"
  // "video" manquait : il retombait sur le return final, donc une video
  // partait etiquetee TEXT. Le mobile affichait alors « [TEXT] », et le
  // serveur WebSocket rejetait meme le message en silence, car il refuse un
  // TEXT sans contenu (ws-server.mjs, handleSend).
  if (type === "video") return "VIDEO"
  if (type === "file") return "FILE"
  if (type === "system") return "SYSTEM"
  if (type === "contact") return "CONTACT"
  if (type === "location") return "LOCATION"
  if (type === "sticker") return "STICKER"
  return "TEXT"
}

/**
 * Taille d'une piece jointe, telle qu'elle s'affiche sous la bulle.
 *
 * L'unite se traduit : « Ko » et « Mo » sont des abreviations francaises, et
 * elles restaient telles quelles pour un lecteur anglophone ou russophone.
 */
export function formatBytes(size?: number): string | undefined {
  if (!size || size <= 0) return undefined
  const langue = langueInitiale()
  if (size < 1024 * 1024) {
    return traduire(langue, "v2_size_kb", { taille: Math.max(1, Math.round(size / 1024)) })
  }
  return traduire(langue, "v2_size_mb", { taille: (size / 1024 / 1024).toFixed(1) })
}

/** Transforme la reponse backend vers le type front, en distinguant "me" vs autre. */
export function toFrontMessage(
  m: BackendMessage | WsMessagePayload,
  myId: string | null
): ChatMessageMock {
  const isMine = myId !== null && m.senderId === myId
  // Le PREMIER media alimente les champs simples, que tout le rendu lit deja.
  // La liste complete voyage a cote, pour les messages qui en portent plusieurs
  // — ce que fait le mobile quand on envoie un lot de fichiers d'un coup.
  const media = m.media?.[0]
  const deletedAt = (m as BackendMessage).deletedAt ?? null

  // Le cache IndexedDB repasse par cette fonction (`fetchMessagesCacheFirst` le
  // relit en `BackendMessage`), et il peut avoir range la date en horodatage
  // numerique la ou le REST envoie une chaine ISO. `new Date` accepte les deux ;
  // reste a ecarter une valeur illisible, qui donnerait une Date « Invalid »
  // affichee telle quelle.
  const brutEdite = (m as BackendMessage).editedAt ?? null
  const dateEditee = brutEdite ? new Date(brutEdite) : null

  // Un texte que le cache a rangé en charge v2 BRUTE redevient sa légende et
  // son média — voir `chargeRangee`. Sans effet sur un texte ordinaire.
  const rangee = chargeRangee(
    m.id,
    m.content,
    (m as { mediaChiffre?: DescripteurMedia }).mediaChiffre
  )

  return {
    id: m.id,
    senderId: isMine ? "me" : m.senderId,
    content: rangee.texte ?? "",
    type: media?.mimeType?.startsWith("video/") ? "video" : mapType(m.type),
    status: mapStatus(m.status),
    // Ce message est chiffre : le serveur le deduit de l existence d une
    // enveloppe. Sert a placer la banniere du fil.
    chiffre: (m as BackendMessage).chiffre === true,
    // Les mentions accompagnent le message. Absentes d'un backend anterieur :
    // le texte porte deja « @Dominique » en clair, la bulle reste juste.
    mentions: (m as BackendMessage).mentions ?? undefined,
    mentionTousLibelle:
      (m as { mentionTousLibelle?: string | null }).mentionTousLibelle ?? null,
    // Les boutons d'un message officiel (bienvenue de la console).
    boutons: ((m as { boutons?: unknown }).boutons as ChatMessageMock["boutons"] | undefined)?.filter(
      (b) => !!b?.label && !!b?.target,
    ),
    statutCite: (m as { statutCite?: ChatMessageMock["statutCite"] }).statutCite ?? null,
    // Le serveur ne met ce champ que dans la charge des appareils du compte
    // emetteur : le recevoir suffit a avoir le droit de l'afficher.
    nomAgent: (m as { nomAgent?: string | null }).nomAgent ?? null,
    appareilId: (m as { appareilId?: number | null }).appareilId ?? null,
    timestamp: m.createdAt ? new Date(m.createdAt) : new Date(),
    replyTo: m.replyToId ?? undefined,
    replySnapshot: m.replyTo
      ? {
          senderId: myId !== null && m.replyTo.senderId === myId ? "me" : m.replyTo.senderId,
          content: m.replyTo.content,
          type: mapType(m.replyTo.type),
          isDeleted: m.replyTo.isDeleted,
        }
      : undefined,
    callId: (m as BackendMessage).callId ?? null,
    mediaUrl: media?.url,
    mediaMime: media?.mimeType,
    medias: m.media,
    durationMs: media?.durationMs ?? undefined,
    fileName: media?.filename,
    fileSize: formatBytes(media?.sizeBytes),
    isDeleted: Boolean(deletedAt),
    // Le descripteur d'un média chiffré, quand le cache local le porte : le
    // fil relu hors ligne sait encore rouvrir la photo.
    mediaChiffre: rangee.media,
    vueUnique: (m as { vueUnique?: boolean }).vueUnique === true,
    vueUniqueOuverte: (m as { vueUniqueOuverte?: boolean }).vueUniqueOuverte === true,
    vueUniqueEffacee: (m as { vueUniqueEffacee?: boolean }).vueUniqueEffacee === true,
    editedAt: dateEditee && !Number.isNaN(dateEditee.getTime()) ? dateEditee : undefined,
    // ⚠️ Le champ n'existe que si la source le porte : absent d'une trame, il
    // effacerait à la fusion les réactions déjà affichées.
    ...(Array.isArray((m as BackendMessage).reactions)
      ? { reactions: (m as BackendMessage).reactions }
      : {}),
  }
}

/**
 * Taille du premier lot.
 *
 * Etait a 100, ce qui retardait le premier affichage et faisait rendre cent
 * bulles d'un coup. Les messages arrivent du plus recent au plus ancien : trente
 * suffisent a remplir plusieurs hauteurs d'ecran, le reste vient au defilement.
 */
export const INITIAL_PAGE_SIZE = 30

/** Taille des pages suivantes, chargees en remontant l'historique. */
export const OLDER_PAGE_SIZE = 30

/** Enregistre un lot du backend dans IndexedDB, pour le cache-first. */
function cacheBackendMessages(backendMessages: BackendMessage[]): void {
  void cacheMessages(
    backendMessages.map((m) => ({
      id: m.id,
      conversationId: m.convId,
      senderId: m.senderId,
      content: m.content,
      type: m.type,
      status: m.status,
      createdAt: m.createdAt ? new Date(m.createdAt).getTime() : Date.now(),
      replyToId: m.replyToId,
      replyTo: m.replyTo,
      deletedAt: m.deletedAt,
      // Sans cette ligne, la mention « modifie » disparaissait au rechargement
      // suivant : le cache-first reaffiche d'abord ce qui est range ici, et il
      // aurait rendu le bon texte sans dire qu'il avait ete modifie.
      editedAt: m.editedAt,
      reactions: m.reactions,
      /*
       * 🐛 SANS CETTE LIGNE, LA MESSAGERIE VOCALE PERDAIT SON APPEL HORS LIGNE.
       *
       * Ce cache n'ecrit PAS le message tel quel : il enumere les champs a
       * garder, un par un. Un champ oublie ici ne disparait pas a l'ecran tout
       * de suite — le reseau le rend a chaque fois qu'il repond — il disparait
       * SEULEMENT quand on relit sans reseau. C'est le pire des oublis : celui
       * qui ne se voit qu'au moment ou l'on ne peut plus rien verifier.
       *
       * `callId` est ce qui relie une messagerie vocale a l'appel manque
       * qu'elle suit. Sans lui, le bloc qui les reunit ne se forme pas, et le
       * vocal retombe en piece jointe — nom de fichier et taille compris.
       */
      callId: m.callId,
      media: m.media,
      // Sans eux, une vue unique relue hors ligne redeviendrait une photo
      // ordinaire, dont la vignette serait refusee par le serveur.
      vueUnique: (m as { vueUnique?: boolean }).vueUnique,
      vueUniqueOuverte: (m as { vueUniqueOuverte?: boolean }).vueUniqueOuverte,
      vueUniqueEffacee: (m as { vueUniqueEffacee?: boolean }).vueUniqueEffacee,
    }))
  )
}

/** GET /api/conversations/{id}/messages — historique (renvoye du plus recent au plus ancien).
 *  Persiste les messages dans IndexedDB pour le cache-first. */
export async function fetchMessages(
  chatId: string,
  /**
   * Combien de messages demander. Par défaut une page d'écran.
   *
   * ⚠️ LA LISTE DES CONVERSATIONS EN DEMANDE TRÈS PEU : elle ne veut qu'un
   * aperçu, et charger trente messages par groupe sur une connexion lente
   * coûterait cher pour une ligne de texte (voir `dernier-message-local.ts`).
   */
  limite: number = INITIAL_PAGE_SIZE
): Promise<ChatMessageMock[]> {
  const response = await apiRequest<ListMessagesResponse>(
    `/api/conversations/${chatId}/messages?limit=${limite}`
  )
  const myId = getMyUserId()
  const backendMessages = response.messages ?? []

  cacheBackendMessages(backendMessages)

  // Le backend pagine en ordre descendant ; l'UI affiche en ordre chronologique.
  const messages = backendMessages.map((m) => toFrontMessage(m, myId)).reverse()

  /*
   * ══════════════ LE CONTENU CHIFFRÉ REJOINT SON MESSAGE ══════════════
   *
   * 🔴 LE SERVEUR REND DES LIGNES SANS TEXTE. Pour une conversation chiffrée,
   * `content` est nul : le texte vit dans les enveloppes, qu'on relève et
   * qu'on déchiffre ICI, puis qu'on rapproche par identifiant de message.
   *
   * ⚠️ LA RELÈVE RAMÈNE TOUT CE QUI ATTEND CET APPAREIL, pas seulement ce fil.
   * C'est voulu : les enveloppes n'ont pas d'autre moment pour être lues, et
   * les laisser en attente parce qu'on regarde ailleurs les ferait s'accumuler
   * jusqu'à la prochaine ouverture de LA bonne conversation.
   *
   * ⚠️ ON NE LA FAIT QUE POUR UN FIL CHIFFRÉ. La déclencher partout ajouterait
   * un appel réseau à chaque ouverture de conversation, pour rien dans
   * l'immense majorité des cas.
   */
  /*
   * ⚠️ UN CHIFFRÉ DE GROUPE DANS LA RÉPONSE SUFFIT À SAVOIR QUE LE FIL EST
   * CHIFFRÉ : on ne laisse pas un état local en retard (membre tout juste
   * ajouté) empêcher de l'ouvrir.
   */
  if (backendMessages.some((b) => b.groupe)) noteEtatChiffrement(chatId, true)

  if (estChiffree(chatId)) {
    // ⚠️ `releverEtRanger` et non `releverEtDechiffrer` : ce qui est relevé
    // pour les AUTRES fils y est rangé aussi — voir `e2ee-releve.ts`.
    // ⚠️ AVANT les messages de groupe : la relève peut apporter le trousseau.
    const clairs = await releverEtRanger()
    const ouvertsGroupe = await eclairerGroupe(chatId, backendMessages, messages)

    /*
     * 🐛 LES MESSAGES QUE J'AI ÉCRITS REVENAIENT VIDES.
     *
     * Le serveur rend `content: null` pour tout message chiffré, et les
     * enveloppes ne sont adressées qu'au DESTINATAIRE : l'expéditeur n'en
     * reçoit aucune. À la relecture du fil, ses propres messages
     * s'affichaient donc en bulles vides — il voyait disparaître ce qu'il
     * venait d'écrire.
     *
     * ⚠️ LE CACHE EST LA SEULE SOURCE POUR SES PROPRES MESSAGES, et c'est
     * pour cela qu'on l'y range à l'envoi. On le relit ici pour tout message
     * chiffré qu'aucune enveloppe n'a éclairé.
     *
     * ⚠️ NE JAMAIS ÉCRASER UN TEXTE CONNU PAR DU VIDE. C'est la règle de fond :
     * une lecture fraîche du serveur est plus à jour sur les métadonnées, mais
     * pour le CONTENU d'un message chiffré elle ne sait rien. La laisser
     * gagner ferait perdre le message à chaque rafraîchissement.
     */
    // Le texte ET le média chiffré (sa clé) : un média sans légende n'a pas de
    // texte, et serait sinon perdu à la relecture (chapitre 23).
    const enCache = new Map<string, { texte?: string; media?: DescripteurMedia }>()
    try {
      const caches = await loadCachedMessages(chatId, INITIAL_PAGE_SIZE)
      for (const c of caches) {
        const l = c as { id: string; content?: string | null; mediaChiffre?: DescripteurMedia }
        // Même réparation qu'à l'affichage : une charge v2 rangée brute.
        const r = chargeRangee(l.id, l.content, l.mediaChiffre)
        if (r.texte || r.media) {
          enCache.set(l.id, { texte: r.texte || undefined, media: r.media })
        }
      }
    } catch {
      // Cache indisponible : on fera sans, et les messages non déchiffrés
      // resteront vides plutôt que de faire échouer tout le fil.
    }

    for (const m of messages) {
      if (ouvertsGroupe.has(m.id)) continue
      const recu = chargePour(clairs, m.id, m.senderId, chatId)
      const cache = m.chiffre ? enCache.get(m.id) : undefined
      const clair = recu?.texte ?? cache?.texte
      const media = recu?.media ?? cache?.media
      if (clair === undefined && !media) continue
      if (clair !== undefined) m.content = clair
      if (media) m.mediaChiffre = media
      /*
       * ⚠️ PLUS DE MISE EN CACHE NI D'ARCHIVAGE ICI, et c'est voulu.
       *
       * Ce qui vient d'une enveloppe a DÉJÀ été rangé par `releverEtRanger`,
       * avant l'acquittement — c'est là que se joue sa survie. Ce qui vient du
       * cache y est déjà, par définition.
       *
       * 🐛 L'ARCHIVAGE D'ICI RENVOYAIT LE CACHE À CHAQUE OUVERTURE. La boucle
       * ne distinguait pas un texte tout juste déchiffré d'un texte relu dans
       * le cache : ouvrir un fil chiffré ré-archivait ses trente derniers
       * messages, soit trois blocs de doublons par ouverture — autant de pris
       * sur la limite de lecture de l'archive côté serveur.
       */
    }

    /*
     * 🔴 LE RATTRAPAGE PAR L'ARCHIVE (10/10/2026) — voir
     * `rattraperDepuisArchive`. Un message en tête-à-tête resté sans texte ni
     * média n'avait pas d'enveloppe pour CET appareil (navigateur ouvert après
     * l'envoi) : un autre appareil du compte l'a peut-être lu et archivé
     * depuis. Les messages de groupe ne sont pas concernés : leur chiffré se
     * relit sur le serveur.
     */
    const deGroupe = new Set(backendMessages.filter((b) => b.groupe).map((b) => b.id))
    const manquants = messages.filter(
      (m) => m.chiffre && !m.isDeleted && !m.content && !m.mediaChiffre && !deGroupe.has(m.id),
    )
    if (manquants.length > 0) {
      const trouves = await rattraperDepuisArchive(async (a) => {
        await cacheClairRecu(entreeCacheDechiffree(a))
      })
      for (const m of manquants) {
        const a = trouves.get(m.id)
        if (!a || a.convId !== chatId || a.expediteurId !== m.senderId) continue
        if (a.texte) m.content = a.texte
        if (a.media) m.mediaChiffre = a.media
      }
      /*
       * 🔁 CE QUI RESTE VIDE APRÈS L'ARCHIVE, L'EXPÉDITEUR PEUT LE RENVOYER
       * (04/12/2026) : chiffré avant que ce navigateur s'inscrive, il n'a
       * d'enveloppe que pour d'autres appareils. Seuls les messages des AUTRES
       * se réclament : les miens ne sont pas concernés par le renvoi.
       */
      const moi = getMyUserId()
      if (manquants.some((m) => !m.content && !m.mediaChiffre && m.senderId !== moi)) {
        demanderRenvoisBientot()
      }
    }
  }

  return messages
}

/**
 * Page precedente de l'historique, en remontant.
 *
 * Le curseur est l'identifiant du plus ancien message deja affiche, exactement
 * comme le mobile (`chat_repository.dart`) : le backend accepte donc ce parametre,
 * et le web n'avait simplement jamais fait de pagination — il demandait un gros
 * lot unique et n'offrait aucun moyen de remonter plus loin.
 *
 * Renvoie les messages en ordre chronologique, et un lot vide quand on a atteint
 * le debut de la conversation.
 */
export async function fetchOlderMessages(
  chatId: string,
  cursor: string
): Promise<ChatMessageMock[]> {
  const response = await apiRequest<ListMessagesResponse>(
    `/api/conversations/${chatId}/messages?cursor=${encodeURIComponent(cursor)}&limit=${OLDER_PAGE_SIZE}`
  )
  const myId = getMyUserId()
  const backendMessages = response.messages ?? []

  cacheBackendMessages(backendMessages)

  const messages = backendMessages.map((m) => toFrontMessage(m, myId)).reverse()
  // Les messages de groupe chiffrés se relisent à chaque page (lot 4).
  if (backendMessages.some((b) => b.groupe)) await eclairerGroupe(chatId, backendMessages, messages)
  return messages
}

/**
 * Stratégie cache-first pour les messages :
 * 1. Appelle onCached() immédiatement avec les messages IndexedDB (~2ms)
 * 2. Fetch le backend en arrière-plan
 * 3. Appelle onFresh() avec les messages frais
 *
 * Utilisée par chat.tsx pour un affichage instantané de l'historique.
 */
/**
 * Je ne fais plus partie de ce groupe (recette du 10/12/2026) : le serveur
 * refuse le fil avec `PLUS_MEMBRE`, et dit si j'ai été retiré, et par qui.
 */
export interface DepartGroupe {
  exclu: boolean
  par: string | null
}

export function lireDepartGroupe(err: unknown): DepartGroupe | null {
  if (!(err instanceof ApiError) || err.status !== 403) return null
  const e = (err.payload as { error?: { code?: string; exclu?: unknown; par?: unknown } } | undefined)?.error
  if (e?.code !== "PLUS_MEMBRE") return null
  return { exclu: e.exclu === true, par: typeof e.par === "string" && e.par !== "" ? e.par : null }
}

export async function fetchMessagesCacheFirst(
  chatId: string,
  onCached: (messages: ChatMessageMock[]) => void,
  onFresh: (messages: ChatMessageMock[]) => void,
  onDepart?: (depart: DepartGroupe) => void,
): Promise<void> {
  const myId = getMyUserId()

  // Étape 1 : lecture cache instantanée
  try {
    const cached = await loadCachedMessages(chatId, INITIAL_PAGE_SIZE)
    if (cached.length > 0) {
      onCached(cached.map((m) => toFrontMessage(m as unknown as BackendMessage, myId)))
    }
  } catch {
    // IndexedDB indisponible, on attend le réseau
  }

  // Étape 2 : fetch réseau si en ligne
  if (!navigator.onLine) return

  try {
    const fresh = await fetchMessages(chatId)
    onFresh(fresh)
  } catch (err) {
    // Plus membre : les messages déjà lus restent affichés (comme sur
    // WhatsApp), et l'écran remplace la zone de saisie par une phrase.
    const depart = lireDepartGroupe(err)
    if (depart) onDepart?.(depart)
    // Sinon, erreur réseau — le cache est déjà affiché
  }
}

/** POST /api/conversations/{id}/read + notification temps reel aux autres participants. */
export async function markChatAsRead(chatId: string): Promise<void> {
  publishRead(chatId)
  try {
    await apiRequest<void>(`/api/conversations/${chatId}/read`, { method: "POST" })
  } catch {
    // Pas critique : le pointeur de lecture sera mis a jour a la prochaine ouverture.
  }
}

export interface SendOptions {
  replyToId?: string
  mediaId?: string
  /** Les comptes vises par un `@`. Le serveur les refiltre sur les membres. */
  mentions?: Array<{ userId: string; libelle: string }>
  /**
   * Le message mentionne TOUT le groupe : le texte tape apres le « @ ».
   *
   * Un libelle et non un booleen — c'est lui qui permet de surligner, et il
   * depend de la langue de l'AUTEUR. Absent = pas de mention collective.
   */
  mentionTousLibelle?: string
  /**
   * Le statut auquel ce message repond.
   *
   * Le serveur RECOPIE le statut cite plutot que d'y pointer : un statut est
   * purge au bout de 24 h, et une citation qui le referencerait disparaitrait
   * avec lui. Il verifie aussi qu'on avait le droit de le voir.
   */
  statutCite?: string
}

interface DeliveryPayload {
  content?: string
  msgType: string
  tempId: string
  mediaId?: string
  replyToId?: string
  mentions?: Array<{ userId: string; libelle: string }>
  /**
   * Le message mentionne TOUT le groupe : le texte tape apres le « @ ».
   *
   * Un libelle et non un booleen — c'est lui qui permet de surligner, et il
   * depend de la langue de l'AUTEUR. Absent = pas de mention collective.
   */
  mentionTousLibelle?: string
  /**
   * Le statut auquel ce message repond.
   *
   * Le serveur RECOPIE le statut cite plutot que d'y pointer : un statut est
   * purge au bout de 24 h, et une citation qui le referencerait disparaitrait
   * avec lui. Il verifie aussi qu'on avait le droit de le voir.
   */
  statutCite?: string
}

/**
 * Achemine un message : d'abord le WebSocket ({ type: "send" }), car c'est lui
 * qui declenche la diffusion temps reel aux autres participants sur ce backend ;
 * a defaut, le POST REST (persistance sans broadcast).
 */
async function deliverMessage(
  chatId: string,
  payload: DeliveryPayload
): Promise<BackendMessage | WsMessagePayload> {
  try {
    return await sendMessageOverSocket(chatId, payload)
  } catch {
    return await apiRequest<BackendMessage>(`/api/conversations/${chatId}/messages`, {
      method: "POST",
      body: {
        content: payload.content,
        type: payload.msgType,
        mediaId: payload.mediaId,
        replyToId: payload.replyToId,
        // Le repli REST porte les MEMES mentions que le WebSocket : sans cela,
        // la notification dependrait de l'etat du reseau au moment de l'envoi.
        mentions: payload.mentions,
        // Le serveur decide : `mentionneTous` n'a d'effet qu'en groupe, et le
        // libelle est indispensable au surlignage.
        mentionneTous: payload.mentionTousLibelle ? true : undefined,
        mentionTousLibelle: payload.mentionTousLibelle,
        statutCite: payload.statutCite,
      },
    })
  }
}

/** Persiste en IndexedDB un message confirme par le backend. */
function cacheDeliveredMessage(message: BackendMessage | WsMessagePayload): void {
  void cacheMessage({
    id: message.id,
    conversationId: message.convId,
    senderId: message.senderId,
    content: message.content,
    type: message.type,
    status: message.status,
    createdAt: message.createdAt ? new Date(message.createdAt).getTime() : Date.now(),
    replyToId: message.replyToId,
    replyTo: message.replyTo,
    deletedAt: (message as BackendMessage).deletedAt ?? null,
    // Jumeau de `cacheBackendMessages` : sans lui, une messagerie vocale
    // confirmee a l'instant perdrait son appel des la premiere relecture hors
    // ligne, et se relirait en piece jointe.
    callId: message.callId ?? null,
    media: message.media,
  })
}

/**
 * Les types qu'un fil chiffré sait porter dans une enveloppe : le texte, et
 * la fiche JSON d'un contact ou d'une position (06/10/2026).
 *
 * 🐛 SEUL LE TEXTE ÉTAIT COUVERT. Un contact prenait le chemin du clair, que
 * le serveur refuse dans un fil chiffré : il ne partait jamais.
 */
function chiffrable(type: MessageType): boolean {
  return type === "text" || type === "contact" || type === "location" || type === "sticker"
}

/** La citation et le genre, sous la forme de l'archive (`MessageArchive`). */
function optionsArchive(type: MessageType, options: SendOptions) {
  const { genre, replyToId } = optionsChiffre(type, options)
  return { ...(genre ? { genre } : {}), ...(replyToId ? { reponseA: replyToId } : {}) }
}

/** Ce que l'envoi chiffré doit savoir de plus que le texte : genre et citation. */
function optionsChiffre(type: MessageType, options: SendOptions) {
  return {
    genre:
      type === "contact"
        ? ("CONTACT" as const)
        : type === "location"
          ? ("LOCATION" as const)
          : type === "sticker"
            ? ("STICKER" as const)
            : undefined,
    replyToId: options.replyToId,
    // La reponse a un statut garde sa citation dans un fil chiffre (01/11/2026).
    statutCite: options.statutCite,
  }
}

/**
 * Envoie un message. On privilegie le WebSocket ({ type: "send" }) car c'est lui
 * qui declenche la diffusion temps reel aux autres participants sur ce backend ;
 * en cas d'echec, on retombe sur le POST REST (persistance sans broadcast).
 * Si complètement hors ligne, le message est mis en file d'attente (outbox).
 */
export async function sendChatMessage(
  chatId: string,
  content: string,
  type: MessageType = "text",
  options: SendOptions = {}
): Promise<ChatMessageMock> {
  const myId = getMyUserId()
  const tempId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const msgType = toBackendType(type)

  /*
   * ══════════════ LE CHEMIN CHIFFRÉ, ET IL S'ARRÊTE ICI ══════════════
   *
   * 🔴 UNE BRANCHE QUI SORT, PAS UN DÉTOUR. Tout ce qui suit — file hors
   * ligne, affichage optimiste, remise par WebSocket, repli REST — suppose
   * que le serveur voit le texte. Aucun de ces mécanismes ne s'applique à un
   * message chiffré, et les adapter un par un reviendrait à mêler deux
   * régimes dans la même fonction : c'est exactement ce qu'on a refusé de
   * faire dans la table `message`, et pour les mêmes raisons.
   *
   * ⚠️ CE QU'ON PERD, ET QU'IL FAUT SAVOIR :
   *
   *   · LA FILE HORS LIGNE. Un message chiffré ne part pas si le réseau est
   *     coupé — on le dit tout de suite au lieu de le mettre en attente. La
   *     file recopierait le TEXTE EN CLAIR dans IndexedDB, ce qui reviendrait
   *     à ranger en clair ce qu'on vient de chiffrer ;
   *
   *   · LA REMISE INSTANTANÉE. Le destinataire lira à sa prochaine relève.
   *
   * ⚠️ SEUL LE TEXTE EST COUVERT. Un média chiffré demanderait de chiffrer le
   * fichier lui-même, ce qui est un autre chantier. On laisse donc passer les
   * médias par le chemin ordinaire plutôt que de les refuser en silence — mais
   * ils NE SONT PAS chiffrés, et l'écran doit finir par le dire.
   */
  /*
   * 🔴 ÉTAT INCONNU → ON DEMANDE AVANT D'ENVOYER. Un fil jamais vu par ce
   * client (ni par la liste, ni par la mémoire) partait en clair par défaut ;
   * le serveur le refusait s'il était chiffré… après l'avoir reçu. Voir
   * `etatConnu` dans `e2ee-fil.ts`.
   */
  if (chiffrable(type) && (content ?? "").trim() !== "" && !etatConnu(chatId)) {
    await lireEtatE2ee(chatId).catch(() => undefined)
  }

  if (estChiffree(chatId) && chiffrable(type) && (content ?? "").trim() !== "") {
    if (!navigator.onLine) {
      throw new Error(
        "Pas de réseau : un message chiffré ne peut pas être mis en attente.",
      )
    }
    const cree = await envoyerChiffreAvecAttente(chatId, content, optionsChiffre(type, options))

    /*
     * 🔴 LE CLAIR EST MIS EN CACHE, COMME N'IMPORTE QUEL MESSAGE — décision du
     * user, 21/09/2026, après que la question a été posée.
     *
     * ⚠️ CE QUE CELA COÛTE, ET QU'IL FAUT ASSUMER : `cacheMessage` écrit dans
     * IndexedDB, qui n'est PAS chiffré. Le texte d'une conversation chiffrée
     * est donc lisible par qui obtient l'appareil ou exécute un script sur
     * cette origine. Le chiffrement protège le TRANSPORT et le SERVEUR ; il ne
     * protège plus l'appareil.
     *
     * ⚠️ CE QUE CELA APPORTE, ET POURQUOI C'EST DÉFENDABLE : sans cache, un fil
     * chiffré redeviendrait vide à chaque rechargement — les enveloppes ayant
     * été acquittées, PERSONNE ne peut les relire, pas même le serveur. On
     * échangerait une protection contre le vol d'appareil contre une perte
     * d'historique à la première actualisation.
     *
     * Le jour où le coffre passera à IndexedDB chiffré (dette du chapitre 1),
     * ce cache-ci devra le rejoindre — et la question cessera de se poser.
     */
    void cacheMessage({
      id: cree.id,
      conversationId: chatId,
      senderId: myId ?? "",
      content,
      type: msgType,
      ...(options.replyToId ? { replyToId: options.replyToId } : {}),
      status: "SENT",
      createdAt: new Date(cree.createdAt).getTime(),
    })

    /*
     * 🔴 ARCHIVÉ AU MÊME ENDROIT QUE MIS EN CACHE, et jamais ailleurs.
     *
     * Ce qui est affiché à l'utilisateur doit être ce qui est sauvegardé.
     * Deux chemins distincts finiraient par diverger, et la divergence ne se
     * verrait qu'au moment de restaurer — c'est-à-dire trop tard, quand
     * l'appareil d'origine n'existe plus.
     *
     * ⚠️ SANS EFFET SI LA SAUVEGARDE N'EST PAS ACTIVE : `archiver` sort
     * aussitôt. Aucun clair ne s'accumule pour une archive qui n'existe pas.
     */
    archiver({
      id: cree.id,
      convId: chatId,
      expediteurId: myId ?? "",
      texte: content,
      quand: new Date(cree.createdAt).getTime(),
      ...optionsArchive(type, options),
    })

    return {
      id: cree.id,
      senderId: "me",
      content,
      type,
      status: "sent",
      timestamp: new Date(cree.createdAt),
      replyTo: options.replyToId,
    }
  }

  // Hors ligne → outbox pour envoi ultérieur
  if (!navigator.onLine) {
    const pending = await enqueueOffline({
      conversationId: chatId,
      senderId: myId ?? undefined,
      content: content || undefined,
      type: msgType,
      mediaId: options.mediaId,
      replyToId: options.replyToId,
    })
    // Persiste le message optimiste en cache pour affichage immédiat
    await cacheMessage({
      id: pending.tempId,
      conversationId: chatId,
      senderId: myId ?? "",
      content: content || null,
      type: msgType,
      status: "PENDING",
      createdAt: pending.createdAt,
    })
    return {
      id: pending.tempId,
      senderId: "me",
      content: content ?? "",
      type,
      status: "sending",
      timestamp: new Date(pending.createdAt),
    }
  }

  let message: BackendMessage | WsMessagePayload
  try {
    message = await deliverMessage(chatId, {
      content: content || undefined,
      msgType,
      tempId,
      mediaId: options.mediaId,
      replyToId: options.replyToId,
      mentions: options.mentions,
      mentionTousLibelle: options.mentionTousLibelle,
      statutCite: options.statutCite,
    })
  } catch (err) {
    /**
     * Blocage : le message reste « en cours d'envoi », pour toujours.
     *
     * C'est le comportement demande — ni confirmation, ni erreur. L'expediteur
     * ne doit pas apprendre qu'il a ete bloque (sauf avis systeme, decide par
     * le serveur selon les accuses de lecture du bloque).
     *
     * On s'appuie sur le refus du serveur plutot que sur une liste locale : lui
     * seul fait autorite, et cela evite de promener l'etat de blocage dans tout
     * l'ecran de discussion. Le message n'est PAS mis en file d'attente : la
     * file reessaie au retour du reseau, et il repartirait indefiniment.
     */
    /*
     * 🐛 « UN MESSAGE D'ERREUR S'AFFICHE À L'ENVOI ».
     *
     * Le client ne sait qu'une conversation est chiffrée qu'après avoir lu
     * son état — ce qui prend un aller-retour. Deux situations lui font
     * prendre le chemin du CLAIR sur un fil qui ne l'accepte plus :
     *
     *   · on écrit dans la seconde qui suit l'ouverture, avant la réponse ;
     *   · le CORRESPONDANT vient d'activer le chiffrement, et rien ne nous
     *     l'a encore dit.
     *
     * Le serveur refuse alors, à juste titre — il ne peut pas ranger du clair
     * dans un fil chiffré. Mais afficher cette erreur à quelqu'un qui n'a
     * rien fait de mal, et dont le message EST envoyable, serait absurde.
     *
     * ⚠️ ON REJOUE PAR LE CHEMIN CHIFFRÉ AU LIEU D'ÉCHOUER. C'est le serveur
     * qui vient de nous apprendre l'état réel : on le note, et on recommence.
     *
     * ⚠️ UNE SEULE FOIS. Si le second essai échoue aussi, c'est autre chose —
     * pas de clés, correspondant hors périmètre — et il faut le dire.
     */
    if (estRefusChiffrement(err) && chiffrable(type) && (content ?? "").trim() !== "") {
      noteEtatChiffrement(chatId, true)
      const cree = await envoyerChiffreAvecAttente(chatId, content, optionsChiffre(type, options))
      void cacheMessage({
        id: cree.id,
        conversationId: chatId,
        senderId: myId ?? "",
        content,
        type: msgType,
        ...(options.replyToId ? { replyToId: options.replyToId } : {}),
        status: "SENT",
        createdAt: new Date(cree.createdAt).getTime(),
      })
      /*
       * ⚠️ ARCHIVÉ ICI AUSSI — c'est le TROISIÈME chemin par lequel un message
       * chiffré part, et il est facile à oublier : on n'y arrive qu'après un
       * refus du serveur, donc jamais pendant un essai ordinaire.
       *
       * La règle qui l'attrape est simple et vaut d'être suivie partout :
       * PARTOUT OÙ L'ON MET EN CACHE, ON ARCHIVE. Un `cacheMessage` sans
       * `archiver` à côté est un message que la restauration ne rendra pas.
       */
      archiver({
        id: cree.id,
        convId: chatId,
        expediteurId: myId ?? "",
        texte: content,
        quand: new Date(cree.createdAt).getTime(),
        ...optionsArchive(type, options),
      })
      return {
        id: cree.id,
        senderId: "me",
        content,
        type,
        status: "sent",
        timestamp: new Date(cree.createdAt),
        replyTo: options.replyToId,
      }
    }

    if (estRefusPourBlocage(err)) {
      await cacheMessage({
        id: tempId,
        conversationId: chatId,
        senderId: myId ?? "",
        content: content || null,
        type: msgType,
        status: "PENDING",
        createdAt: Date.now(),
      })
      return {
        id: tempId,
        senderId: "me",
        content: content ?? "",
        type,
        status: "sending",
        timestamp: new Date(),
      }
    }
    throw err
  }
  cacheDeliveredMessage(message)
  return toFrontMessage(message, myId)
}

/**
 * Le serveur refuse-t-il ce message parce que les deux personnes sont bloquees ?
 *
 * Le code `BLOCKED` est la reponse de la route REST, celle sur laquelle le
 * client bascule quand le WebSocket n'acquitte pas — ce qui est precisement ce
 * qui se passe entre deux personnes bloquees.
 */
/**
 * Le serveur refuse-t-il parce que la conversation est CHIFFRÉE ?
 *
 * ⚠️ DISTINCT DU BLOCAGE, ET IL FAUT QUE ÇA LE RESTE : « cette personne vous
 * a bloqué » et « ce fil est chiffré » appellent des conduites opposées — se
 * taire dans un cas, recommencer autrement dans l'autre.
 */
function estRefusChiffrement(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false
  const charge = err.payload as { error?: { code?: unknown } } | undefined
  return charge?.error?.code === "CONVERSATION_CHIFFREE"
}

function estRefusPourBlocage(err: unknown): boolean {
  if (!(err instanceof ApiError) || err.status !== 403) return false
  // Le code voyage dans la charge : { error: { message, code } }.
  const charge = err.payload as { error?: { code?: unknown } } | undefined
  return charge?.error?.code === "BLOCKED"
}

/**
 * L'ECHEC VIENT-IL DU RESEAU, ou le serveur a-t-il REFUSE ?
 *
 * 🔴 TOUTE LA DIFFERENCE EST LA. Un refus du serveur — fichier trop lourd,
 * personne bloquee, conversation disparue — ne se repare pas en reessayant :
 * mettre l'envoi en file le ferait echouer indefiniment, en silence, et
 * l'utilisateur croirait son message parti. Une panne de reseau, elle, se
 * repare toute seule des que la connexion revient : c'est le seul cas ou garder
 * le fichier et le renvoyer plus tard est le bon comportement.
 *
 * ⚠️ `status === 0` EST LE DISCRIMINANT, et il est fiable : `api-client` ne pose
 * ce zero que lorsqu'AUCUNE reponse HTTP n'est arrivee — coupure, DNS muet,
 * delai depasse. Tout code renvoye par le serveur, meme 500, signifie qu'il a
 * repondu, donc qu'il a decide. On ne met pas sa decision en file d'attente.
 */
/**
 * Les réponses qui veulent dire « le serveur n'a pas répondu », et non
 * « le serveur refuse ».
 *
 * 🐛 UN ENVOI COUPÉ EN ROUTE FAISAIT DISPARAÎTRE LA BULLE (user, 17/10/2026 :
 * « quand ça coupe, surtout sur le web, ça disparaît totalement de la
 * discussion »). On ne reconnaissait qu'une seule panne : le statut 0, celui
 * d'une requête que le navigateur n'a pas pu finir. Mais un téléversement long
 * meurt le plus souvent AUTREMENT — le relais s'impatiente avant le serveur, et
 * répond lui-même :
 *
 *   · 502, 503, 504 — nginx n'a pas obtenu de réponse du serveur à temps ;
 *   · 408 — le relais a jugé la requête trop lente ;
 *   · 429 — on nous demande d'attendre.
 *
 * Aucun de ces cinq ne dit que l'envoi est IMPOSSIBLE : il dit qu'il n'a pas
 * abouti CETTE FOIS. Les traiter comme un refus définitif retirait la bulle et
 * jetait le fichier, alors que le réessayer plus tard a toutes les chances de
 * marcher.
 *
 * ⚠️ 413 N'EN FAIT PAS PARTIE, ET C'EST VOULU. « Fichier trop lourd » est un
 * refus que le temps ne répare pas : le remettre en file le ferait échouer en
 * boucle, en silence, et l'utilisateur croirait son fichier parti. Celui-là se
 * dit. ⚠️ S'il apparaît pour un fichier SOUS notre plafond annoncé, ce n'est
 * pas l'utilisateur qui a tort mais `client_max_body_size` du relais, qui doit
 * suivre `MEDIA_MAX_SIZE_MB`.
 */
const STATUTS_A_REESSAYER = new Set([0, 408, 429, 502, 503, 504])

export function estPanneReseau(err: unknown): boolean {
  if (!navigator.onLine) return true
  return err instanceof ApiError && STATUTS_A_REESSAYER.has(err.status)
}

/**
 * Met un MEDIA en file d'attente, OCTETS COMPRIS, pour l'envoyer au retour du
 * reseau.
 *
 * 🔴 CE SONT LES OCTETS QUI SONT RANGES, PAS UNE REFERENCE — et c'est ce qui
 * manquait. Un media s'envoie en DEUX TEMPS : televerser le fichier pour obtenir
 * un identifiant, puis envoyer le message qui le cite. Hors ligne, le premier
 * temps est impossible, donc il n'existe AUCUN identifiant a mettre en file. La
 * file d'attente, qui n'acceptait qu'un `mediaId`, ne pouvait donc rien faire
 * d'un envoi hors ligne : le fichier etait perdu et l'ecran annoncait un echec.
 *
 * IndexedDB range un `Blob` tel quel — le clonage structure le sait faire — et
 * le fichier survit donc a la fermeture de l'onglet.
 *
 * ⚠️ [tempId] EST CELUI DE LA BULLE DEJA AFFICHEE. Le serveur le renvoie dans
 * son echo, et c'est ainsi que la bulle « en cours d'envoi » devient le message
 * confirme, au lieu d'apparaitre en double a cote de lui.
 */
export async function mettreMediaEnFile(
  chatId: string,
  media: {
    tempId: string
    blob: Blob
    filename: string
    mime: string
    type: MessageType
    durationMs?: number
    caption?: string
    replyToId?: string
    /**
     * La réservation obtenue avant la coupure, s'il y en avait une : la file
     * reprendra les morceaux manquants au lieu de tout renvoyer.
     */
    envoi?: Reprise
  }
): Promise<void> {
  const myId = getMyUserId()
  const msgType = toBackendType(media.type)

  await enqueueOffline({
    tempId: media.tempId,
    conversationId: chatId,
    senderId: myId ?? undefined,
    content: media.caption || undefined,
    type: msgType,
    replyToId: media.replyToId,
    mediaBlob: media.blob,
    mediaNom: media.filename,
    mediaMime: media.mime,
    mediaDureeMs: media.durationMs,
    ...(media.envoi ? { envoiId: media.envoi.id, envoiJeton: media.envoi.jeton } : {}),
  })

  // Le message optimiste est aussi mis en cache : sans lui, recharger la page
  // ferait disparaitre de l'ecran un envoi qui, lui, attend toujours son tour.
  await cacheMessage({
    id: media.tempId,
    conversationId: chatId,
    senderId: myId ?? "",
    content: media.caption || null,
    type: msgType,
    status: "PENDING",
    createdAt: Date.now(),
  })
}

/**
 * Les apercus locaux des medias qui attendent le reseau, par identifiant de
 * bulle.
 *
 * 🔴 SANS CELA, RECHARGER LA PAGE CASSE L'APERCU. La bulle en attente affiche
 * son image depuis une URL `blob:`, fabriquee en memoire au moment de l'envoi.
 * Ces URL meurent avec la page : au rechargement, le message revient du cache
 * avec une adresse qui ne pointe plus sur rien, et la bulle montre une image
 * brisee — alors que le fichier, lui, est toujours la, range en base locale.
 *
 * On refabrique donc les URL depuis les octets de la file.
 *
 * ⚠️ L'APPELANT DOIT LIBERER CES URL en quittant l'ecran (`revokeObjectURL`) :
 * chacune retient son fichier en memoire tant qu'elle vit, et une conversation
 * qu'on ouvre et ferme dix fois en retiendrait dix copies.
 */
export async function apercusMediasEnAttente(
  chatId: string
): Promise<Map<string, { url: string; mime?: string; nom?: string; durationMs?: number }>> {
  const apercus = new Map<
    string,
    { url: string; mime?: string; nom?: string; durationMs?: number }
  >()
  try {
    const file = await getOfflineQueueForConversation(chatId)
    for (const item of file) {
      const tempId = typeof item.tempId === "string" ? item.tempId : ""
      if (!tempId || !(item.mediaBlob instanceof Blob)) continue
      apercus.set(tempId, {
        url: URL.createObjectURL(item.mediaBlob),
        mime: typeof item.mediaMime === "string" ? item.mediaMime : undefined,
        nom: typeof item.mediaNom === "string" ? item.mediaNom : undefined,
        durationMs: typeof item.mediaDureeMs === "number" ? item.mediaDureeMs : undefined,
      })
    }
  } catch {
    // IndexedDB indisponible : les bulles resteront sans apercu, ce qui est
    // moins grave que de faire echouer l'ouverture de la conversation.
  }
  return apercus
}

/**
 * La réservation d'envoi rangée à côté d'un fichier en attente, s'il y en a
 * une. C'est elle qui permet de REPRENDRE au lieu de recommencer.
 */
function repriseDeFile(item: { [k: string]: unknown }): Reprise | undefined {
  const id = item.envoiId
  const jeton = item.envoiJeton
  if (typeof id !== "string" || typeof jeton !== "string") return undefined
  return { id, jeton }
}

/** Un seul drain a la fois : "online" et le montage peuvent se declencher ensemble. */
let draining = false

/**
 * Reste-t-il quelque chose à envoyer ?
 *
 * 🔴 SERT À SAVOIR S'IL FAUT RÉESSAYER PLUS TARD, et c'est ce qui manquait. Le
 * drain ne se déclenchait qu'au montage, au retour de `online` et à la
 * reconnexion du WebSocket. Or un téléversement coupé par le relais échoue
 * SANS que le réseau tombe : aucun de ces trois signaux ne se produit, et le
 * fichier attendait jusqu'au prochain rechargement de la page.
 */
export async function resteAEnvoyer(): Promise<boolean> {
  try {
    return (await getOfflineQueue()).length > 0
  } catch {
    return false
  }
}

/**
 * Renvoie les messages ecrits hors ligne (outbox IndexedDB). Sans ce drain, la
 * file d'attente grossit sans jamais partir : le message reste affiche comme
 * « en cours d'envoi » indefiniment. Retourne le nombre de messages envoyes.
 */
export async function drainOfflineOutbox(): Promise<number> {
  if (draining || !navigator.onLine) return 0
  draining = true
  let sent = 0

  try {
    const pending = await getOfflineQueue()
    // Ordre chronologique : les messages doivent arriver dans l'ordre d'ecriture.
    pending.sort((a, b) => Number(a.createdAt ?? 0) - Number(b.createdAt ?? 0))

    for (const item of pending) {
      const chatId = typeof item.conversationId === "string" ? item.conversationId : ""
      const tempId = typeof item.tempId === "string" ? item.tempId : ""
      if (!tempId) continue
      if (!chatId) {
        // Entree corrompue : inutile de bloquer la file dessus.
        await dequeueOffline(tempId)
        continue
      }

      try {
        let mediaId = typeof item.mediaId === "string" ? item.mediaId : undefined

        /*
         * LES OCTETS D'ABORD, LE MESSAGE ENSUITE.
         *
         * ⚠️ L'IDENTIFIANT OBTENU EST RANGE AVANT MEME QUE LE MESSAGE PARTE, et
         * les octets sont jetes dans le meme geste. Sans cela, un envoi qui
         * echoue APRES un televersement reussi ferait tout recommencer au
         * passage suivant : le meme fichier partirait une seconde fois, deux
         * lignes en base pour un seul envoi, et la donnee payee deux fois sur un
         * forfait mobile.
         */
        if (!mediaId && item.mediaBlob instanceof Blob) {
          /*
           * 🔴 EN MORCEAUX, ET EN REPRENANT — pas d'un seul bloc (17/10/2026).
           *
           * 🐛 LA FILE RENVOYAIT LE FICHIER ENTIER PAR `POST /api/media`, et
           * deux choses en découlaient, toutes deux signalées par le user :
           *   · un envoi coupé à 90 % repartait de ZÉRO. Sur une connexion à
           *     1 Mbit/s en montée, un fichier de 300 Mo demande quarante
           *     minutes : il ne finissait jamais ;
           *   · la route d'un seul bloc fait passer les 300 Mo en une requête,
           *     celle que le relais coupe le premier.
           *
           * `televerser` découpe, réessaie morceau par morceau, et avec
           * `reprise` ne redemande au serveur que ce qui lui manque. La
           * réservation est rangée DÈS QU'ELLE EXISTE, avant le premier
           * morceau : sans cela, un arrêt pendant le tout premier envoi
           * perdrait le fil.
           */
          const nom = typeof item.mediaNom === "string" ? item.mediaNom : "fichier"
          const media = await televerser(item.mediaBlob, {
            nom,
            mime: item.mediaBlob.type || "application/octet-stream",
            dureeMs: typeof item.mediaDureeMs === "number" ? item.mediaDureeMs : undefined,
            reprise: repriseDeFile(item),
            onReservation: (r) => {
              void patchOfflineQueueItem(tempId, { envoiId: r.id, envoiJeton: r.jeton })
            },
          })
          mediaId = media.id
          await patchOfflineQueueItem(tempId, { mediaId, mediaBlob: undefined })
        }

        const message = await deliverMessage(chatId, {
          content: typeof item.content === "string" ? item.content : undefined,
          msgType: typeof item.type === "string" ? item.type : "TEXT",
          tempId,
          mediaId,
          replyToId: typeof item.replyToId === "string" ? item.replyToId : undefined,
        })
        cacheDeliveredMessage(message)
      } catch (err) {
        /*
         * ⚠️ ON NE S'ARRETE QUE SUR UNE PANNE RESEAU.
         *
         * Une entree que le serveur REFUSE — fichier trop lourd, conversation
         * supprimee — bloquerait la file POUR TOUJOURS, et tout ce qui attend
         * derriere elle avec. On la retire et on continue : perdre l'envoi qui
         * ne pourra jamais passer vaut mieux que d'en perdre dix qui le
         * pouvaient.
         */
        if (estPanneReseau(err)) break
        await dequeueOffline(tempId)
        await removeMessageFromCache(tempId)
        continue
      }

      await dequeueOffline(tempId)
      // Retire le message optimiste : il est remplace par celui du backend.
      await removeMessageFromCache(tempId)
      sent += 1
    }
  } catch {
    // IndexedDB indisponible : rien a renvoyer.
  } finally {
    draining = false
  }

  return sent
}

/**
 * Supprime un message : "me" masque localement, "everyone" efface pour tous
 * (reserve a l'expediteur). La confirmation arrive via l'evenement message_deleted.
 * Supprime également du cache IndexedDB.
 */
export function deleteChatMessage(messageId: string, scope: "me" | "everyone") {
  sendDeleteMessage(messageId, scope)
  // Suppression du cache local
  void removeMessageFromCache(messageId)
}

/** Transfere un message vers d'autres conversations (contenu + medias copies). */
export async function forwardChatMessage(
  messageId: string,
  targetConvIds: string[]
): Promise<number> {
  const results = await forwardMessageOverSocket(messageId, targetConvIds)
  return results.length
}

/**
 * Persiste un message entrant (WebSocket) dans le cache IndexedDB.
 * Appelé par chat.tsx quand un nouveau message arrive via subscribeToConversation.
 */
export async function persistIncomingWsMessage(message: WsMessagePayload): Promise<void> {
  await cacheMessage({
    id: message.id,
    conversationId: message.convId,
    senderId: message.senderId,
    content: message.content,
    type: message.type,
    status: message.status,
    createdAt: message.createdAt ? new Date(message.createdAt).getTime() : Date.now(),
    replyToId: message.replyToId,
    replyTo: message.replyTo,
    // Une messagerie vocale arrivee en direct doit garder son appel, elle
    // aussi : c'est ce lien qui la distingue d'un fichier audio ordinaire.
    callId: message.callId ?? null,
    media: message.media,
  })
}

/**
 * Supprime un message du cache IndexedDB.
 * Appelé lors de la réception d'un événement message_deleted.
 */
export async function removeMessageFromDB(messageId: string): Promise<void> {
  await removeMessageFromCache(messageId)
}

/**
 * Reporte une edition dans le cache IndexedDB.
 *
 * Appelee a la reception d'un evenement `message_edited`. Sans elle, l'ecran
 * affichait bien le nouveau texte, mais le cache gardait l'ancien : au
 * rechargement suivant, le cache-first repeignait la version perimee avant que
 * le reseau ne la corrige — le bug reapparaissait le temps d'un clignotement.
 *
 * ⚠️ LECTURE PUIS ECRITURE, obligatoirement. Le depot ecrit par `db.put`, qui
 * REMPLACE l'enregistrement entier : ecrire seulement `{id, content}` effacerait
 * l'expediteur, les medias, la citation et l'horodatage. On repart donc de
 * l'enregistrement existant, dont on ne change que les deux champs concernes.
 *
 * Limite assumee : on ne fouille que la fenetre recente du cache. Un message
 * plus ancien que cette fenetre n'y est pas retrouve, et son cache reste perime
 * jusqu'au prochain passage du reseau — qui, lui, fait autorite. L'etat React
 * est juste dans tous les cas, c'est ce que voit l'utilisateur.
 */
export async function applyMessageEditToCache(
  convId: string,
  messageId: string,
  content: string,
  editedAt: Date
): Promise<void> {
  try {
    const caches = await loadCachedMessages(convId, 500)
    const existant = caches.find((m) => m.id === messageId)
    if (!existant) return
    await cacheMessage({ ...existant, content, editedAt: editedAt.toISOString() })
  } catch {
    // IndexedDB indisponible (navigation privee, quota) : l'etat React reste
    // juste, seul le cache est en retard. Rien a signaler a l'utilisateur.
  }
}

/** `reactions` avec celle de `userId` remplacée, ou retirée (`emoji` nul). */
export function avecReaction(
  reactions: ReactionMessage[] | undefined,
  userId: string,
  emoji: string | null
): ReactionMessage[] {
  const autres = (reactions ?? []).filter((r) => r.userId !== userId)
  return emoji ? [...autres, { userId, emoji }] : autres
}

/**
 * Reporte une réaction dans le cache, comme une modification : l'affichage
 * relit d'abord le cache, et repeindrait sinon l'état d'avant.
 */
export async function applyReactionToCache(
  convId: string,
  messageId: string,
  userId: string,
  emoji: string | null
): Promise<void> {
  try {
    const existant = (await loadCachedMessages(convId, 500)).find((m) => m.id === messageId)
    if (!existant) return
    const reactions = existant.reactions as ReactionMessage[] | undefined
    await cacheMessage({ ...existant, reactions: avecReaction(reactions, userId, emoji) })
  } catch {
    // Cache indisponible : l'écran reste juste, le réseau fera foi.
  }
}

/**
 * MODIFIE un de mes messages texte — web, 07/10/2026 (« tu n'as pas mis la
 * modification des messages sur le web »).
 *
 * Deux chemins, comme le mobile :
 *   - fil ORDINAIRE : la trame `edit_message` ; le serveur enregistre et
 *     diffuse `message_edited` à tous — mes autres appareils compris ;
 *   - fil CHIFFRÉ : le serveur date, et le nouveau texte part dans des
 *     enveloppes (`modifierChiffre`, cours chapitre 29).
 *
 * ⚠️ LE CACHE ET L'ARCHIVE SUIVENT, comme à l'envoi : ce qui est affiché doit
 * être ce qui est sauvegardé. L'archive garde la date d'ENVOI, pour que le
 * message restauré reprenne sa place dans le fil.
 *
 * Lève si le serveur refuse le chemin chiffré (délai de 2 h dépassé, réseau) :
 * l'appelant remet l'ancien texte. Le refus du chemin ordinaire arrive, lui,
 * par une trame `error` — voir `subscribeToRefusMessage`.
 */
export async function modifierMessage(
  chatId: string,
  messageId: string,
  texte: string,
  options: { chiffre: boolean; envoyeLe: Date }
): Promise<Date> {
  const maintenant = new Date()
  if (options.chiffre && estChiffree(chatId)) {
    const date = (await modifierChiffre(chatId, messageId, texte)) ?? maintenant
    await applyMessageEditToCache(chatId, messageId, texte, date)
    archiver({
      id: messageId,
      convId: chatId,
      expediteurId: getMyUserId() ?? "",
      texte,
      quand: options.envoyeLe.getTime(),
    })
    return date
  }
  sendEditMessage(messageId, texte)
  await applyMessageEditToCache(chatId, messageId, texte, maintenant)
  return maintenant
}

/* ----------------- Message epingle ----------------- */

/** Un message epingle, tel que le serveur le decrit. */
export interface MessageEpingle {
  id: string
  senderId: string
  content: string | null
  type: string
  pinnedBy?: string
  pinnedAt?: string
}

/**
 * LES messages epingles d'une conversation, du plus recent au plus ancien.
 *
 * Un serveur anterieur ne rend que `message`, au singulier : on retombe alors
 * sur une liste d'un element. Le web peut donc etre deploye avant le serveur
 * sans rien casser — il affichera simplement un seul epingle, comme avant.
 */
export async function fetchPinnedMessages(chatId: string): Promise<MessageEpingle[]> {
  const reponse = await apiRequest<{
    pinnedMessageId: string | null
    message: MessageEpingle | null
    messages?: MessageEpingle[]
  }>(`/api/conversations/${chatId}/pinned`)
  if (Array.isArray(reponse.messages)) return reponse.messages
  return reponse.message ? [reponse.message] : []
}

/**
 * Epingle un message, ou detache celui qui l'est (`null`).
 *
 * DEUX CHEMINS, comme le mobile : la socket d'abord — c'est elle qui previent
 * les autres — et le REST en repli. `handlePinMessage` ECHOUE EN SILENCE cote
 * serveur (il sort sans repondre quand le message est introuvable ou qu'on n'est
 * pas participant) : sans le repli, un epinglage rate ne laisserait aucune
 * trace, ni erreur ni changement.
 */
export async function definirMessageEpingle(
  chatId: string,
  messageId: string | null,
  epingle?: boolean
): Promise<void> {
  publishPinMessage(chatId, messageId, epingle)
  try {
    await apiRequest<void>(`/api/conversations/${chatId}/pin-message`, {
      method: "POST",
      body: JSON.stringify({ messageId, epingle }),
    })
  } catch {
    // La socket a peut-etre suffi ; l'echo du serveur fera foi.
  }
}
