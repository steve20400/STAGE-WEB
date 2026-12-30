import { apiRequest, ApiError } from "../../../src/lib/api-client"

/*
 * LES APPELS DE LA CONSOLE DÉVELOPPEUR (07/11/2026).
 *
 * Une personne se connecte avec son compte Alanya, puis crée une ENSEIGNE : un
 * nom et un numéro Alanya propres. Les clés, le journal et le webhook
 * appartiennent à l'enseigne, et c'est elle qui envoie les messages de l'API.
 * Voir `backend-alanya/src/lib/developer/enseignes.ts`.
 *
 * 🔴 RIEN N'EST CRÉÉ À LA LECTURE : ouvrir la console ne fait plus de personne
 * un développeur. Une enseigne n'existe que si on la crée.
 */

export interface Enseigne {
  id: string
  nom: string
  /** Le numéro Alanya de l'enseigne : l'expéditeur des messages. */
  numero: string
  /** L'API écrit avec le numéro de la personne elle-même (30/12/2026). */
  numeroExistant?: boolean
  clesActives: number
  creeLe: string
  /**
   * La validation (19/12/2026). En attente, l'enseigne n'écrit qu'au numéro de
   * son propriétaire ; la console Alanya ou la plateforme partenaires la valide.
   */
  statut: StatutEnseigne
  /** Le motif d'un refus ou d'une suspension. */
  motif: string | null
  decideLe: string | null
}

export type StatutEnseigne = "en_attente" | "active" | "refusee" | "suspendue"

export interface EtatEnseignes {
  /** Faux pour un agent, un centre d'appels, un centre vocal. */
  autorise: boolean
  limite: number
  /** Le compte a l'application : un code y sera envoyé avant de créer. */
  confirmationRequise: boolean
  /** Les façons d'avoir un expéditeur ouvertes par l'équipe. Absent : un serveur d'avant. */
  choix?: ChoixNumero
  enseignes: Enseigne[]
}

/** Un numéro neuf pour l'enseigne, ou celui de la personne connectée. */
export type TypeNumero = "nouveau" | "existant"
export type ChoixNumero = Record<TypeNumero, boolean>

export interface Cle {
  id: string
  name: string
  /** Les 12 premiers caractères, les mêmes que dans le journal. */
  prefix: string
  isActive: boolean
  lastUsedAt: string | null
  createdAt: string
}

export interface Webhook {
  url: string
  /** Réaffichable à volonté (décision du 07/11/2026), comme chez Stripe. */
  secretKey: string | null
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface LigneJournal {
  id: string
  endpoint: string
  method: string
  statusCode: number
  latencyMs: number
  keyPrefix: string | null
  createdAt: string
}

export interface Journal {
  logs: LigneJournal[]
  nextCursor: string | null
  total: number
  avgLatencyMs: number
  successRatePercent: number
}

/** Le `code` d'une erreur du serveur — c'est sur lui qu'on branche, jamais sur le texte. */
export function codeErreur(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null
  const code = (err.payload as { error?: { code?: unknown } } | undefined)?.error?.code
  return typeof code === "string" ? code : null
}

export function messageErreur(err: unknown, repli: string): string {
  return err instanceof Error && err.message ? err.message : repli
}

const parametre = (enseigneId: string) => `enseigne=${encodeURIComponent(enseigneId)}`

export const api = {
  etat: () => apiRequest<EtatEnseignes>("/api/developer/enseignes"),

  creerEnseigne: async (nom: string, numero: TypeNumero) =>
    (await apiRequest<{ enseigne: Enseigne }>("/api/developer/enseignes", { method: "POST", body: { nom, numero } }))
      .enseigne,

  /** Une enseigne refusée repasse en attente de validation. */
  redemanderValidation: async (id: string) =>
    (
      await apiRequest<{ enseigne: Enseigne }>(`/api/developer/enseignes/${encodeURIComponent(id)}/validation`, {
        method: "POST",
      })
    ).enseigne,

  supprimerEnseigne: (id: string) =>
    apiRequest(`/api/developer/enseignes/${encodeURIComponent(id)}`, { method: "DELETE" }),

  /** Envoie un code dans l'application Alanya. */
  demanderCode: () =>
    apiRequest<{ defiId: string; expireDans: number }>("/api/developer/confirmation", { method: "POST" }),

  confirmerCode: (defiId: string, code: string) =>
    apiRequest("/api/developer/confirmation", { method: "PUT", body: { defiId, code } }),

  cles: async (enseigneId: string) =>
    (await apiRequest<{ cles: Cle[] }>(`/api/developer/keys?${parametre(enseigneId)}`)).cles,

  creerCle: (enseigneId: string, nom: string) =>
    apiRequest<{ cleComplete: string; cle: Cle }>("/api/developer/keys", {
      method: "POST",
      body: { enseigneId, nom },
    }),

  revoquerCle: (enseigneId: string, cleId: string) =>
    apiRequest("/api/developer/keys", { method: "DELETE", body: { enseigneId, cleId } }),

  webhook: async (enseigneId: string) =>
    (await apiRequest<{ webhook: Webhook | null }>(`/api/developer/webhooks?${parametre(enseigneId)}`)).webhook,

  enregistrerWebhook: async (enseigneId: string, url: string, changerSecret = false) =>
    (
      await apiRequest<{ webhook: Webhook }>("/api/developer/webhooks", {
        method: "POST",
        body: { enseigneId, url, changerSecret },
      })
    ).webhook,

  supprimerWebhook: (enseigneId: string) =>
    apiRequest("/api/developer/webhooks", { method: "DELETE", body: { enseigneId } }),

  journal: (enseigneId: string) => apiRequest<Journal>(`/api/developer/logs?${parametre(enseigneId)}`),
}

/** Le résultat d'un essai : la réponse exacte de l'API, et sa durée. */
export interface ResultatEssai {
  statut: number
  corps: unknown
  dureeMs: number
}

/** Le testeur de la console : une requête de l'API au nom d'une enseigne, sans clé. */
export function essaiApi(enseigneId: string, route: string, corps: unknown) {
  return apiRequest<ResultatEssai>("/api/developer/essai", { method: "POST", body: { enseigneId, route, corps } })
}

export function essaiFichier(enseigneId: string, fichier: File) {
  const form = new FormData()
  form.append("enseigneId", enseigneId)
  form.append("route", "media")
  form.append("messaging_product", "alanya")
  form.append("file", fichier, fichier.name)
  return apiRequest<ResultatEssai>("/api/developer/essai", { method: "POST", body: form })
}
