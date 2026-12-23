import { ApiError, apiRequest } from "../lib/api-client"
import { langueInitiale, traduire } from "../i18n"
import { cacheCallLog, loadCachedCallLogs } from "./indexeddb-cache"
import { createPrivateChat } from "./chats-service"
import { loadContacts } from "../data/contacts"
import { normalizePhoneNumber } from "../data/session-user"

export type CallDirection = "in" | "out" | "missed"
export type CallType = "audio" | "video"
export type CallStatus = "ended" | "missed" | "declined" | "no_answer" | "busy"

export interface CallRecord {
  id: string
  /** Conversation a laquelle l'appel est rattache (pour l'afficher dans le fil). */
  convId: string | null
  /** Numero Alanya du correspondant (ou id de conversation pour un groupe). */
  contactId: string
  contactName: string
  contactInitials: string
  /**
   * Photo de profil du correspondant. Le backend ne l'envoie pas avec
   * l'historique : on la retrouve dans le repertoire local, par Alanya ID.
   */
  contactAvatar?: string | null
  contactColor: keyof typeof CALL_COLORS
  direction: CallDirection
  type: CallType
  status: CallStatus
  duration?: string
  ts: Date
  isGroup?: boolean
}

// Sans photo, l'initiale blanche sur l'or du mobile (05/12/2026).
export const CALL_COLORS = {
  amber: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
  blue: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
  violet: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
  teal: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
  rose: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
}

const COLOR_WHEEL: (keyof typeof CALL_COLORS)[] = ["amber", "blue", "violet", "teal", "rose"]

function pickColor(id: string): keyof typeof CALL_COLORS {
  let sum = 0
  for (let i = 0; i < id.length; i++) sum += id.charCodeAt(i)
  return COLOR_WHEEL[sum % COLOR_WHEEL.length]
}

/** Appel tel que renvoye par GET /api/calls sur le backend Next.js. */
interface BackendCall {
  id: string
  convId: string | null
  type: string // AUDIO | VIDEO
  status: string // RINGING | ONGOING | ENDED | MISSED | REJECTED
  isOutgoing: boolean
  isGroup: boolean
  peerName: string
  peerNumber: string | null
  participantCount: number
  startedAt: string
  answeredAt: string | null
  endedAt: string | null
  durationSec: number | null
}

interface ListCallsResponse {
  calls: BackendCall[]
}

function toInitials(name: string) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("")
  return initials || "??"
}

function mapStatus(c: BackendCall): CallStatus {
  if (c.status === "REJECTED") return "declined"
  if (c.status === "BUSY") return "busy"
  /*
   * 🐛 `NO_ANSWER` MANQUAIT, ET IL S'AFFICHAIT DONC COMME UN APPEL DECROCHE.
   *
   * C'est pourtant le statut le plus courant d'un appel sans reponse : le
   * serveur le pose quand la sonnerie expire, et c'est exactement celui que
   * produit le repondeur. Il tombait dans le `return "ended"` final — un appel
   * que personne n'a pris se presentait donc comme une conversation qui a eu
   * lieu, juste au-dessus de la messagerie vocale qui prouvait le contraire.
   *
   * MISSED est produit quand le destinataire laisse sonner ou termine avant
   * reponse. Cote appelant, le meme evenement se presente comme « Sans reponse ».
   */
  if (c.status === "NO_ANSWER" || c.status === "MISSED" || c.status === "RINGING") {
    return c.isOutgoing ? "no_answer" : "missed"
  }
  // Le backend clôt un appel annulé avant réponse en ENDED ; answeredAt permet
  // de le distinguer d'un appel réellement décroché, sans changement backend.
  if (c.status === "ENDED" && !c.answeredAt) return c.isOutgoing ? "no_answer" : "missed"
  return "ended"
}

function mapDirection(c: BackendCall): CallDirection {
  if (c.isOutgoing) return "out"
  // ⚠️ `NO_ANSWER` ET `BUSY` MANQUAIENT ICI AUSSI : un appel entrant jamais
  // decroche etait range parmi les appels recus, avec la fleche correspondante.
  if (
    c.status === "MISSED" ||
    c.status === "NO_ANSWER" ||
    c.status === "BUSY" ||
    c.status === "REJECTED"
  ) {
    return "missed"
  }
  // Meme raison que dans `mapStatus` : un ENDED sans `answeredAt` n'a jamais
  // ete decroche.
  if (c.status === "ENDED" && !c.answeredAt) return "missed"
  return "in"
}

function formatDuration(seconds: number | null): string | undefined {
  if (!seconds || seconds <= 0) return undefined
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
}

/**
 * Photos de profil connues localement, indexees par Alanya ID normalise.
 * Construite une fois par lot d'appels plutot qu'a chaque ligne : lire le
 * repertoire est une lecture de localStorage, pas gratuite.
 */
function avatarsParNumero(): Map<string, string> {
  const parNumero = new Map<string, string>()
  for (const contact of loadContacts()) {
    if (contact.avatar) parNumero.set(normalizePhoneNumber(contact.phone), contact.avatar)
  }
  return parNumero
}

function toCallRecord(c: BackendCall, avatars?: Map<string, string>): CallRecord {
  const contactId = c.peerNumber ?? c.convId ?? c.id
  return {
    id: c.id,
    convId: c.convId ?? null,
    contactId,
    contactName: c.peerName,
    contactInitials: toInitials(c.peerName),
    contactAvatar: avatars?.get(normalizePhoneNumber(contactId)) ?? null,
    contactColor: pickColor(contactId),
    direction: mapDirection(c),
    type: c.type === "VIDEO" ? "video" : "audio",
    status: mapStatus(c),
    duration: formatDuration(c.durationSec),
    ts: new Date(c.startedAt),
    isGroup: Boolean(c.isGroup),
  }
}

/*
 * ══════════════ LES APPELS SURVIVENT AU HORS-LIGNE ══════════════
 *
 * 🐛 SANS RESEAU, TOUTES LES PASTILLES D'APPEL DISPARAISSAIENT DU FIL. Les
 * messages, eux, sont gardes sur l'appareil : on relisait donc une conversation
 * entiere ou plus aucun appel n'avait jamais eu lieu. Le defaut se voyait
 * surtout sur la messagerie vocale, qui perdait le bloc la reliant a son appel
 * manque et retombait en bulle isolee — mais il les touchait tous.
 *
 * ⚠️ LE MAGASIN INDEXE SUR `conversationId`, ET `CallRecord` DIT `convId`. Sans
 * ce champ en plus, la ligne s'ecrit bien mais ne ressort d'aucune recherche
 * par conversation : elle serait ecrite pour rien. Il est ajoute a l'ecriture
 * et retire a la lecture, pour que le reste du code ne voie qu'un `CallRecord`.
 */

/** Range les appels sur l'appareil. Ne bloque jamais l'affichage. */
async function memoriserAppels(appels: CallRecord[]): Promise<void> {
  await Promise.all(
    appels.map((appel) =>
      cacheCallLog({ ...appel, conversationId: appel.convId ?? "" }).catch(() => undefined),
    ),
  )
}

/** Relit ce qui a ete range. Les dates reviennent en `Date` : IndexedDB les garde. */
function relireAppels(lignes: Record<string, unknown>[]): CallRecord[] {
  return lignes.map((ligne) => {
    const { conversationId: _ignore, ...appel } = ligne as Record<string, unknown> & {
      conversationId?: string
    }
    const r = appel as unknown as CallRecord
    // Une base ouverte par une version anterieure a pu ecrire la date en texte.
    return { ...r, ts: r.ts instanceof Date ? r.ts : new Date(r.ts as unknown as string) }
  })
}

/** GET /api/calls — historique d'appels de l'utilisateur. */
export async function fetchCallsHistory(): Promise<CallRecord[]> {
  try {
    const response = await apiRequest<ListCallsResponse>("/api/calls")
    const avatars = avatarsParNumero()
    const appels = (response.calls ?? []).map((call) => toCallRecord(call, avatars))
    void memoriserAppels(appels)
    return appels
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn("[calls] fetch a echoue", error)
    // ⚠️ ON REND CE QU'ON A, plutot qu'une liste vide. Un historique d'appels
    // vide n'est pas « pas de reseau » : c'est « vous n'avez jamais appele
    // personne », ce qui est faux et le fait croire.
    try {
      return relireAppels(await loadCachedCallLogs())
    } catch {
      return []
    }
  }
}

/**
 * Appels rattaches a une conversation donnee — sert a afficher les evenements
 * d'appel dans le fil de discussion, comme sur WhatsApp.
 */
export async function fetchCallsForConversation(convId: string): Promise<CallRecord[]> {
  try {
    const response = await apiRequest<ListCallsResponse>("/api/calls")
    const avatars = avatarsParNumero()
    const tous = (response.calls ?? []).map((call) => toCallRecord(call, avatars))
    void memoriserAppels(tous)
    return tous.filter((call) => call.convId === convId)
  } catch {
    /*
     * ⚠️ ON RELIT TOUT, ET ON FILTRE ICI — au lieu d'interroger l'index par
     * conversation, qui serait pourtant plus direct.
     *
     * Deux raisons, et chacune suffit. Les lignes ecrites AVANT ce changement
     * n'ont pas de champ `conversationId` : l'index ne les rendrait jamais, et
     * l'historique d'un ancien utilisateur resterait vide hors ligne sans que
     * rien ne l'explique. Et un magasin cree par une version anterieure peut
     * ne pas porter l'index du tout — la demande leverait alors, pour finir en
     * liste vide. Un historique d'appels tient en quelques centaines de lignes :
     * les lire toutes ne coute rien face a ces deux pieges.
     */
    try {
      return relireAppels(await loadCachedCallLogs()).filter((call) => call.convId === convId)
    } catch {
      return []
    }
  }
}

/* ----------------- Endpoints WebRTC ----------------- */

export interface StartedCall {
  id: string
  convId: string
  type: string
  status: string
  isGroup: boolean
  groupName: string | null
  memberCount: number
  callerName: string
  callees: Array<{
    userId: string
    pseudo: string | null
    publicNumber: string
    /** Photo de profil du destinataire, fournie par POST /api/calls. */
    avatarUrl?: string | null
  }>
  /** `sfu` pour un appel de groupe que le serveur a place en SFU (07/11/2026). */
  moteur?: "mesh" | "sfu"
  /** Personnes au plus dans l'appel (3 pour un appel ordinaire), null pour un groupe (23/12/2026). */
  placesMax?: number | null
}

/** POST /api/calls — cree l'appel (statut RINGING) dans une conversation existante. */
export async function startCallRest(convId: string, type: CallType): Promise<StartedCall> {
  try {
    return await apiRequest<StartedCall>("/api/calls", {
      method: "POST",
      body: { convId, type: type === "video" ? "VIDEO" : "AUDIO" },
    })
  } catch (e) {
    // « Contacts préférés uniquement » chez l'appelé (29/10/2026) : le motif
    // dans la langue de l'utilisateur, et non la phrase française du serveur.
    const code =
      e instanceof ApiError
        ? (e.payload as { error?: { code?: string } } | undefined)?.error?.code
        : undefined
    if (code === "APPEL_CONTACTS_SEULEMENT") {
      throw new Error(traduire(langueInitiale(), "call_err_contacts_only"))
    }
    // Une enseigne de l'espace développeur (07/11/2026) : elle envoie des
    // messages automatiques, personne ne répondrait à l'appel.
    if (code === "APPEL_ENSEIGNE") {
      throw new Error(traduire(langueInitiale(), "call_err_enseigne"))
    }
    throw e
  }
}

/** Demarre un appel direct vers un numero Alanya (cree/retrouve la conversation d'abord). */
export async function startCallToNumber(
  publicNumber: string,
  type: CallType
): Promise<StartedCall> {
  const conversation = await createPrivateChat(publicNumber)
  return startCallRest(conversation.id, type)
}

/**
 * POST /api/queue/callback — un agent rappelle un client SOUS LE NOM DU
 * CENTRE (demande user 15/08/2026), typiquement un abandonne trouve via
 * `fetchAbandonedClients` (queue-service.ts). `centerAlanyaID` doit etre un
 * centre dont l'appelant est agent, sinon 403.
 */
export async function callbackCallRest(
  centerAlanyaID: string,
  customerId: string,
  type: CallType = "audio"
): Promise<StartedCall> {
  return apiRequest<StartedCall>("/api/queue/callback", {
    method: "POST",
    body: { centerAlanyaID, customerId, type: type === "video" ? "VIDEO" : "AUDIO" },
  })
}

export interface AcceptCallResult {
  id: string
  isGroup: boolean
  groupName: string | null
  activeParticipants: Array<{ userId: string; displayName: string }>
  /**
   * Cet appel est-il a enregistrer, APRES l'annonce aux deux personnes
   * (12/12/2026) ? Calcule par le serveur depuis `center.enregistrement` — le
   * client ne fait qu'obeir. Absent chez un serveur anterieur : traite comme
   * faux. Voir `annonce-enregistrement.ts`.
   */
  enregistrementAAnnoncer?: boolean
  /** Entreprise destinataire de l'enregistrement, ou null. */
  enregistrementCompanyId?: number | null
  /** Le moteur de l'appel, `mesh` ou `sfu` (07/11/2026). Absent : mesh. */
  moteur?: "mesh" | "sfu"
  /** Personnes au plus dans l'appel (3 pour un appel ordinaire), null pour un groupe (23/12/2026). */
  placesMax?: number | null
}

/** POST /api/calls/:id/accept — accepte / rejoint l'appel. */
export async function acceptCallRest(callId: string): Promise<AcceptCallResult> {
  return apiRequest<AcceptCallResult>(`/api/calls/${callId}/accept`, { method: "POST" })
}

/**
 * POST /api/call-recordings — depose l'enregistrement d'une conversation.
 *
 * ⚠️ Le contrat vit cote serveur (`src/app/api/call-recordings/route.ts`) :
 * DEUX medias (voix agent + voix client), le serveur les mixe. `cleEnvoi`, posee
 * par le client, rend le depot idempotent — un reessai apres coupure rend 200
 * avec l'enregistrement existant. Miroir exact du mobile.
 */
export async function deposerEnregistrementAppel(body: {
  callId?: string
  companyId: number
  mediaAgentId: string
  mediaClientId: string
  dureeMs: number
  cleEnvoi: string
}): Promise<void> {
  await apiRequest("/api/call-recordings", { method: "POST", body })
}

/** POST /api/calls/:id/reject — refuse (direct) ou decline (groupe). */
export async function rejectCallRest(callId: string): Promise<void> {
  await apiRequest<void>(`/api/calls/${callId}/reject`, { method: "POST" })
}

/** POST /api/calls/:id/end — termine l'appel pour tout le monde. */
export async function endCallRest(callId: string): Promise<void> {
  await apiRequest<void>(`/api/calls/${callId}/end`, { method: "POST" })
}

/** POST /api/calls/:id/leave — quitte un appel de groupe sans le terminer. */
export async function leaveCallRest(callId: string): Promise<void> {
  await apiRequest<void>(`/api/calls/${callId}/leave`, { method: "POST" })
}

/**
 * Ids des appels encore actifs cote serveur (RINGING/ONGOING) ou l'on figure.
 * Sert a nettoyer les appels fantomes laisses par un onglet ferme/recharge
 * (le backend n'a pas de timeout : sans nettoyage, il repond 409 BUSY a vie).
 */
export async function listActiveCallIds(): Promise<string[]> {
  const response = await apiRequest<ListCallsResponse>("/api/calls")
  return (response.calls ?? [])
    .filter((c) => c.status === "RINGING" || c.status === "ONGOING")
    .map((c) => c.id)
}

export const FALLBACK_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun2.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
]

/**
 * Serveur TURN par defaut du projet (fourni par l'encadrant), accessible sur
 * open.alanya.cloud en TLS sur le port 443 (seul point d'acces ouvert). C'est
 * ce relais qui fait passer l'audio/video quand les deux participants sont
 * derriere des NAT stricts (4G, box) : sans lui, l'appel "decroche" mais aucun
 * flux ne circule. Utilise par defaut, sans configuration.
 */
const DEFAULT_TURN_SERVERS: RTCIceServer[] = [
  {
    urls: [
      // Le relais fonctionne sur le port 3478 (UDP le plus rapide, TCP en repli).
      "turn:open.alanya.cloud:3478",
      "turn:open.alanya.cloud:3478?transport=tcp",
      // 443/TLS ajoute pour traverser les pare-feux stricts si l'encadrant
      // l'active (aujourd'hui il ne delivre pas de relais, donc simplement ignore).
      "turns:open.alanya.cloud:443?transport=tcp",
    ],
    username: "alanya",
    credential: "alanya2026",
  },
]

/**
 * Relais TURN configure cote front (VITE_TURN_*). Permet de surcharger le
 * serveur par defaut (autre fournisseur, tests). Si aucune variable n'est
 * definie, on retombe sur DEFAULT_TURN_SERVERS (open.alanya.cloud).
 */
function configuredTurnServers(): RTCIceServer[] {
  const urls = String(import.meta.env.VITE_TURN_URLS ?? "")
    .split(",")
    .map((url) => url.trim())
    .filter(Boolean)
  if (urls.length === 0) return DEFAULT_TURN_SERVERS
  return [
    {
      urls,
      username: import.meta.env.VITE_TURN_USERNAME ?? undefined,
      credential: import.meta.env.VITE_TURN_CREDENTIAL ?? undefined,
    },
  ]
}

/** Un relais TURN est-il disponible ? (toujours vrai : serveur par defaut du projet). */
export function isTurnConfigured(): boolean {
  return configuredTurnServers().length > 0
}

function hasTurnServer(servers: RTCIceServer[]): boolean {
  return servers.some((server) => {
    const urls = Array.isArray(server.urls) ? server.urls : [server.urls]
    return urls.some((url) => typeof url === "string" && url.startsWith("turn"))
  })
}

/** GET /api/calls/ice — serveurs STUN/TURN du backend, completes par un TURN public si absent. */
export async function fetchIceServers(): Promise<RTCIceServer[]> {
  let servers: RTCIceServer[]
  try {
    const response = await apiRequest<{ iceServers: RTCIceServer[] }>("/api/calls/ice")
    servers = response.iceServers?.length ? response.iceServers : [...FALLBACK_ICE_SERVERS]
  } catch {
    servers = [...FALLBACK_ICE_SERVERS]
  }

  // Le backend sans identifiants Metered ne renvoie que du STUN : on complete
  // avec le TURN du projet (open.alanya.cloud par defaut, surchargeable via
  // VITE_TURN_*).
  if (!hasTurnServer(servers)) {
    servers = [...servers, ...configuredTurnServers()]
  }

  return servers
}
