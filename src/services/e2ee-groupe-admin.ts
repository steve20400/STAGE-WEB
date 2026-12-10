import { apiRequest, ApiError } from "../lib/api-client"
import { getMyUserId } from "../data/session-user"
import {
  chiffrerPour,
  deposer,
  identiteConnue,
  idAppareil,
  maPaireIdentite,
  ouvrirSessions,
  type EnveloppeSortante,
} from "./e2ee-service"
import {
  ecrireChargeTrousseau,
  genererCleGroupe,
  scellerBoite,
  type MotifTrousseau,
  type VersionCle,
} from "./e2ee-groupe"
import { noteGroupe, rangerTrousseau, rattraper, trousseauAvecRepli } from "./e2ee-groupe-fil"
import { noteEtatChiffrement } from "./e2ee-fil"

/**
 * LES GESTES D'ADMINISTRATEUR D'UN GROUPE CHIFFRÉ — lot 5, cours chapitre 35.
 *
 *   · ACTIVER : le serveur réserve la version 1, CET appareil tire la clé et
 *     la distribue à chaque appareil de chaque membre (et aux miens) ;
 *   · AJOUTER : le nouveau membre reçoit TOUT le trousseau — il lit
 *     l'historique (décision du user, « pas comme WhatsApp ») ;
 *   · EXCLURE ou CHANGER LA CLÉ : le serveur réserve la version n + 1, cet
 *     appareil la tire et la distribue aux membres RESTANTS.
 *
 * 🔴 LA CLÉ N'EST RANGÉE QU'APRÈS LA RÉSERVATION DU SERVEUR. Tirée avant, puis
 * refusée (un autre administrateur a été plus rapide), elle resterait dans le
 * trousseau local sous un numéro qui désigne, chez tous les autres, une AUTRE
 * clé : la vraie serait alors refusée à sa réception (« version déjà connue
 * avec une autre clé »), et cet appareil ne lirait plus rien du groupe.
 *
 * ⚠️ RÉSERVER PUIS NE PAS DISTRIBUER BLOQUE LES ENVOIS (navigateur fermé
 * entre les deux) : personne n'a la nouvelle version. Le remède est le geste
 * « changer la clé », par n'importe quel administrateur.
 */

/** Plafond d'un dépôt côté serveur (`ENVELOPPES_MAX`). */
const PAR_DEPOT = 1000

/**
 * Versions par charge « trousseau » (chapitre 38).
 *
 * 🔴 PAS DE LIMITE AU NOMBRE DE CLÉS (décision du user, 10/10/2026). Une
 * enveloppe ne dépasse pas 64 Ko côté serveur ; un trousseau entier y tenait
 * jusqu'à ~560 versions, au-delà la distribution échouait. On le DÉCOUPE :
 * 400 versions font ~34 Ko de clair, ~46 Ko d'enveloppe. Chaque morceau est un
 * trousseau valide, et la réception les fusionne (`fusionnerTrousseau`).
 */
export const VERSIONS_PAR_CHARGE = 400

/** Découpe les versions en morceaux de [taille], dans l'ordre. */
export function decouperVersions(versions: VersionCle[], taille = VERSIONS_PAR_CHARGE): VersionCle[][] {
  const tries = [...versions].sort((a, b) => a.n - b.n)
  const morceaux: VersionCle[][] = []
  for (let i = 0; i < tries.length; i += taille) morceaux.push(tries.slice(i, i + taille))
  return morceaux
}

export interface BilanDistribution {
  /** Combien d'enveloppes sont parties (une par appareil et par morceau). */
  appareils: number
  /** Combien de boîtes permanentes ont été déposées (une par appareil). */
  boites: number
  /** Les membres sans aucun appareil chiffré : ils ne recevront rien. */
  sansAppareil: string[]
  /** Les membres pour qui l'ouverture de session a échoué. */
  echecs: string[]
}

/**
 * Envoie un trousseau, hors fil, à chaque appareil de [destinataires].
 *
 * ⚠️ MOI COMPRIS : mes AUTRES appareils doivent aussi recevoir la clé. CET
 * appareil est exclu — il l'a déjà.
 *
 * ⚠️ UN MEMBRE INJOIGNABLE N'ARRÊTE PAS LES AUTRES : il est compté, et le
 * reste du groupe reçoit sa clé.
 */
export async function distribuerTrousseau(
  convId: string,
  motif: MotifTrousseau,
  versions: VersionCle[],
  destinataires: string[],
  /**
   * FAÇON A (10/12/2026) : la plus petite version due à chaque membre
   * (`versionMinCle` de la liste des membres). Un arrivant à historique caché
   * ne reçoit que les versions à partir de la sienne — sinon l'ancien système
   * lui donnerait le trousseau entier, donc le passé. Absent : toutes.
   */
  versionMin: Map<string, number | null> = new Map(),
): Promise<BilanDistribution> {
  const moi = getMyUserId()
  const versionsPour = (uid: string) => {
    const min = versionMin.get(uid)
    return min == null ? versions : versions.filter((v) => v.n >= min)
  }
  const enveloppes: EnveloppeSortante[] = []
  const bilan: BilanDistribution = { appareils: 0, boites: 0, sansAppareil: [], echecs: [] }
  /*
   * 🔴 ET UNE BOÎTE PERMANENTE PAR APPAREIL (chapitre 39). L'enveloppe est à
   * usage unique : un appareil qui la rate (ancienne application, relève
   * perdue) n'aurait plus que l'administrateur pour la lui renvoyer. La boîte,
   * scellée pour son identité et signée par la mienne, reste sur le serveur :
   * il la relit quand il veut, sans personne en ligne. Elle porte le trousseau
   * ENTIER (pas de plafond de 64 Ko pour elle), et remplace la précédente.
   */
  const { priv } = await maPaireIdentite()
  const monAppareil = idAppareil()
  const boites: { destinataireId: string; destinataireDevice: number; corps: string }[] = []
  for (const uid of new Set(destinataires)) {
    const siennes = versionsPour(uid)
    // Rien ne lui est encore dû : la nouvelle version arrivera avec la rotation.
    if (siennes.length === 0) continue
    const charges = decouperVersions(siennes).map((morceau) =>
      ecrireChargeTrousseau({ convId, motif, versions: morceau }),
    )
    const chargeEntiere = ecrireChargeTrousseau({ convId, motif, versions: siennes })
    try {
      const appareils = await ouvrirSessions(uid, uid === moi ? monAppareil : undefined)
      if (appareils.length === 0) {
        if (uid !== moi) bilan.sansAppareil.push(uid)
        continue
      }
      for (const charge of charges) enveloppes.push(...(await chiffrerPour(uid, appareils, charge)))
      for (const d of appareils) {
        const cle = await identiteConnue(uid, d)
        if (!cle || !moi) continue
        boites.push({
          destinataireId: uid,
          destinataireDevice: d,
          corps: await scellerBoite(
            chargeEntiere,
            cle,
            { convId, destinataireId: uid, destinataireDevice: d, expediteurId: moi, expediteurDevice: monAppareil },
            priv,
          ),
        })
      }
    } catch (err) {
      console.warn(`[e2ee] trousseau non chiffré pour ${uid.slice(0, 8)} :`, err)
      bilan.echecs.push(uid)
    }
  }
  for (let i = 0; i < enveloppes.length; i += PAR_DEPOT) {
    await deposer(convId, enveloppes.slice(i, i + PAR_DEPOT))
  }
  bilan.appareils = enveloppes.length
  /*
   * ⚠️ PAR LOTS D'ENVIRON 4 Mo : une boîte porte le trousseau entier, et un
   * groupe de 300 membres à deux appareils en dépose 600.
   */
  let lot: typeof boites = []
  let taille = 0
  const envoyerLot = async () => {
    if (lot.length === 0) return
    await apiRequest("/api/e2ee/boites", { method: "PUT", body: { convId, deviceId: monAppareil, boites: lot } })
    bilan.boites += lot.length
    lot = []
    taille = 0
  }
  for (const b of boites) {
    if (lot.length >= PAR_DEPOT || taille + b.corps.length > 4_000_000) await envoyerLot()
    lot.push(b)
    taille += b.corps.length
  }
  await envoyerLot()
  return bilan
}

/** Les membres ACTIFS du groupe, selon le serveur. */
async function membres(
  convId: string,
): Promise<{ id: string; publicNumber?: string; versionMinCle?: number | null }[]> {
  const r = await apiRequest<{ members: { id: string; publicNumber?: string; versionMinCle?: number | null }[] }>(
    `/api/conversations/${encodeURIComponent(convId)}/members`,
  )
  return r.members ?? []
}

/** Les membres, et la plus petite version de clé due à chacun (façon A). */
async function membresEtMinimums(convId: string) {
  const liste = await membres(convId)
  return { ids: liste.map((m) => m.id), versionMin: new Map(liste.map((m) => [m.id, m.versionMinCle ?? null])) }
}

function codeErreur(err: unknown): string | undefined {
  if (!(err instanceof ApiError)) return undefined
  return (err.payload as { error?: { code?: string } } | undefined)?.error?.code
}

/**
 * CHIFFRE AU DÉMARRAGE les groupes prêts (décision du user, 10/12/2026).
 *
 * Le serveur rend les groupes dont je suis membre, encore en clair, et
 * chiffrables tout de suite (`GET /api/e2ee/groupes-a-chiffrer`). On les
 * chiffre UN PAR UN, en arrière-plan, au plus `max` par démarrage : chiffrer
 * un grand groupe coûte, et l'ouverture du site ne doit pas ralentir. Le
 * reste se fera aux démarrages suivants — ou à l'ouverture du groupe, qui
 * reste le filet. Ne lève jamais. Jumeau de `GroupeChiffre.chiffrerGroupesPrets`.
 */
export async function chiffrerGroupesPrets(max = 5): Promise<number> {
  let groupes: string[] = []
  try {
    const r = await apiRequest<{ groupes?: string[] }>("/api/e2ee/groupes-a-chiffrer", { cache: "no-store" })
    groupes = (r.groupes ?? []).filter((g) => typeof g === "string")
  } catch {
    return 0
  }
  let n = 0
  for (const convId of groupes.slice(0, max)) {
    try {
      const r = await activerGroupe(convId)
      if (!r.deja) n++
    } catch {
      // Pas cette fois : on réessaiera au prochain démarrage.
    }
  }
  return n
}

/**
 * ACTIVE le chiffrement d'un groupe — n'importe quel membre depuis le
 * 10/12/2026 (le serveur le vérifie).
 *
 * `deja` : quelqu'un l'avait déjà activé ; sa clé arrivera par la relève.
 */
export async function activerGroupe(
  convId: string,
): Promise<{ deja: boolean; bilan?: BilanDistribution }> {
  const r = await apiRequest<{ deja: boolean; cleVersion: number }>(
    `/api/conversations/${encodeURIComponent(convId)}/e2ee`,
    { method: "POST", body: { appareil: idAppareil() } },
  )
  noteEtatChiffrement(convId, true)
  noteGroupe(convId, true)
  if (r.deja) return { deja: true }

  const v1: VersionCle = { n: 1, cle: genererCleGroupe(), creeLe: Date.now() }
  const versions = await rangerTrousseau(convId, [v1])
  const bilan = await distribuerTrousseau(
    convId,
    "ACTIVATION",
    versions,
    (await membres(convId)).map((m) => m.id),
  )
  // v2 : les emballages, en plus de l'ancien envoi (lot 4).
  void rattraper(convId, true)
  return { deja: false, bilan }
}

/**
 * Le nouveau membre reçoit TOUT le trousseau : il lira l'historique depuis
 * l'activation (décision du user).
 */
export async function partagerAvecNouveaux(
  convId: string,
  userIds: string[],
): Promise<BilanDistribution> {
  const versions = await trousseauAvecRepli(convId)
  if (versions.length === 0) {
    throw new Error("Cet appareil n'a pas la clé du groupe : impossible de la partager.")
  }
  // v2 : les emballages des nouveaux, en plus de l'ancien envoi (lot 4).
  void rattraper(convId, true)
  // Façon A : un arrivant à historique caché ne reçoit pas le passé.
  const { versionMin } = await membresEtMinimums(convId)
  return distribuerTrousseau(convId, "AJOUT", versions, userIds, versionMin)
}

/**
 * Nouvelle version de la clé : après une EXCLUSION, ou sur demande (MANUEL).
 *
 * Rend `null` si un autre administrateur l'a changée au même moment : sa clé
 * arrive par la relève, et il n'y a rien à faire ici.
 */
export async function changerCle(
  convId: string,
  motif: "EXCLUSION" | "MANUEL" | "ARRIVEE",
): Promise<{ version: number; bilan: BilanDistribution } | null> {
  const etat = await apiRequest<{ cleVersion?: number }>(
    `/api/conversations/${encodeURIComponent(convId)}/e2ee`,
    { cache: "no-store" },
  )
  const attendue = (etat.cleVersion ?? 0) + 1
  try {
    await apiRequest(`/api/conversations/${encodeURIComponent(convId)}/e2ee/versions`, {
      method: "POST",
      body: { attendue, appareil: idAppareil(), motif },
    })
  } catch (err) {
    if (codeErreur(err) === "VERSION_CONFLIT") return null
    throw err
  }
  const neuve: VersionCle = { n: attendue, cle: genererCleGroupe(), creeLe: Date.now() }
  // Avec l'historique que j'ai : les anciennes versions ne s'oublient pas.
  const versions = await rangerTrousseau(convId, [...(await trousseauAvecRepli(convId)), neuve])
  const { ids, versionMin } = await membresEtMinimums(convId)
  /*
   * ⚠️ DANS LE TROUSSEAU, « MANUEL » POUR UNE ARRIVÉE : le motif voyage dans
   * la charge, et les applications déjà installées refusent un motif qu'elles
   * ne connaissent pas. ARRIVEE ne sert qu'au serveur.
   */
  const bilan = await distribuerTrousseau(convId, motif === "ARRIVEE" ? "MANUEL" : motif, versions, ids, versionMin)
  // v2 : la nouvelle version, emballée pour chacun (lot 4).
  void rattraper(convId, true)
  return { version: attendue, bilan }
}

/**
 * Après un ajout par numéro : retrouve les comptes ajoutés et leur partage le
 * trousseau.
 */
export async function partagerApresAjout(
  convId: string,
  numeros: string[],
): Promise<BilanDistribution> {
  const voulus = new Set(numeros)
  const ajoutes = (await membres(convId)).filter((m) => m.publicNumber && voulus.has(m.publicNumber))
  return partagerAvecNouveaux(
    convId,
    ajoutes.map((m) => m.id),
  )
}
