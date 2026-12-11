/**
 * LES COMPTES GARDÉS DANS CE NAVIGATEUR (11/12/2026) — jumeau de
 * `comptes_telephone.dart` sur le mobile.
 *
 * Demande du user : « Se déconnecter » GARDE le compte ici — on y revient avec
 * son seul mot de passe, messages compris ; « Dissocier » le RETIRE. Trois
 * comptes au plus.
 *
 * 🔴 CE QUI EST RANGÉ : exactement ce que la déconnexion effaçait jusqu'ici
 * (`purgeLocalAccountData`) — la base de la messagerie, le coffre de
 * chiffrement, les caches du compte en `localStorage` et les clés
 * `alanya.e2ee.*`. On le recopie dans une base à part, `alanya-comptes-ranges`,
 * puis on purge comme avant. À la connexion de ce compte, on le remet en place.
 *
 * ⚠️ LE COFFRE N'EST PAS RANGÉ PAR COMPTE ICI, contrairement au téléphone : une
 * seule base, une seule clé. Il voyage donc avec le reste, sa clé comprise —
 * non extractible, recopiée par le navigateur sans passer par le JavaScript
 * (`exporterCoffre`). Rien n'est rangé en clair qui ne l'était déjà.
 *
 * ⚠️ LES APERÇUS DE MÉDIAS (`previewMedia`) NE SONT PAS RANGÉS : c'est un
 * cache qui se refait, et il pèse lourd.
 *
 * 🔴 LE PROPRIÉTAIRE DES DONNÉES EN PLACE (`alanya-cache-owner-v1`) dit à qui
 * elles appartiennent : à l'entrée d'un autre compte, celles d'un compte gardé
 * sont rangées chez lui, celles d'un compte qui n'est plus gardé sont effacées.
 * Jamais un compte ne s'ouvre sur les données d'un autre.
 */
import { initIndexedDB } from "../indexedDB/schema"
import { exporterCoffre, importerCoffre } from "./coffre-chiffre"
import { ACCOUNT_CACHE_KEYS, CACHE_OWNER_KEY, purgeLocalAccountData } from "./session-reset"

export interface CompteGarde {
  /** La clé du compte dans ce navigateur (`accountKey`, le numéro normalisé). */
  cle: string
  id?: string
  nom: string
  /** Le numéro public : l'identifiant envoyé à la connexion. */
  numero: string
  avatar?: string | null
}

/** Décision du user (11/12/2026). */
export const MAXIMUM_COMPTES = 3

const CLE_LISTE = "alanya-comptes-navigateur-v1"
const EVENEMENT = "alanya-comptes-navigateur"
const BASE = "alanya-comptes-ranges"
const MAGASIN = "rangements"
const NON_RANGES = new Set(["previewMedia"])
const PREFIXE_E2EE = "alanya.e2ee."

interface Rangement {
  cle: string
  rangeLe: number
  messagerie: Record<string, { enLigne: boolean; lignes: [IDBValidKey, unknown][] }>
  coffre: Awaited<ReturnType<typeof exporterCoffre>> | null
  local: Record<string, string>
}

/* ══════════════ LA LISTE ══════════════ */

export function listeComptes(): CompteGarde[] {
  try {
    const l = JSON.parse(localStorage.getItem(CLE_LISTE) ?? "[]")
    return Array.isArray(l)
      ? l.filter((c) => c && typeof c.cle === "string" && typeof c.numero === "string")
      : []
  } catch {
    return []
  }
}

function ecrireListe(l: CompteGarde[]) {
  try {
    localStorage.setItem(CLE_LISTE, JSON.stringify(l))
  } catch {
    /* stockage plein : la liste reste telle quelle */
  }
  window.dispatchEvent(new Event(EVENEMENT))
}

/** Prévient [rappel] à chaque changement de la liste ; rend le désabonnement. */
export function surChangementComptes(rappel: () => void): () => void {
  window.addEventListener(EVENEMENT, rappel)
  return () => window.removeEventListener(EVENEMENT, rappel)
}

export function comptesPlein(): boolean {
  return listeComptes().length >= MAXIMUM_COMPTES
}

export function estGarde(cle: string): boolean {
  return listeComptes().some((c) => c.cle === cle)
}

/**
 * Ajoute le compte à la liste, ou met à jour son nom et sa photo.
 *
 * ⚠️ AU-DELÀ DU MAXIMUM, ON AJOUTE QUAND MÊME : la limite se contrôle avant la
 * connexion (« Utiliser un autre compte »). Une session déjà ouverte qu'on
 * oublierait laisserait ses données sans propriétaire visible.
 */
export function retenirCompte(
  cle: string,
  u: { id?: string; name: string; phone: string; avatar?: string | null },
) {
  const l = listeComptes()
  const c: CompteGarde = { cle, id: u.id, nom: u.name || u.phone, numero: u.phone, avatar: u.avatar ?? null }
  const i = l.findIndex((x) => x.cle === cle)
  if (i >= 0) l[i] = c
  else l.push(c)
  ecrireListe(l)
}

/** Retire le compte de ce navigateur : de la liste, et ce qui était rangé. */
export async function retirerCompte(cle: string): Promise<void> {
  ecrireListe(listeComptes().filter((c) => c.cle !== cle))
  try {
    const db = await ouvrirRangements()
    await requete(db.transaction(MAGASIN, "readwrite").objectStore(MAGASIN).delete(cle))
    db.close()
  } catch (e) {
    console.warn("[comptes] rangement non effacé :", e)
  }
}

/* ══════════════ LA BASE DES RANGEMENTS ══════════════ */

function ouvrirRangements(): Promise<IDBDatabase> {
  return new Promise((resoudre, rejeter) => {
    const r = indexedDB.open(BASE, 1)
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(MAGASIN)) {
        r.result.createObjectStore(MAGASIN, { keyPath: "cle" })
      }
    }
    r.onsuccess = () => resoudre(r.result)
    r.onerror = () => rejeter(r.error ?? new Error("IndexedDB refusé"))
  })
}

function requete<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resoudre, rejeter) => {
    r.onsuccess = () => resoudre(r.result)
    r.onerror = () => rejeter(r.error ?? new Error("requête refusée"))
  })
}

/** Le numéro d'appareil de chiffrement rangé avec ce compte, s'il y en a un. */
export async function appareilRange(cle: string): Promise<number | null> {
  try {
    const db = await ouvrirRangements()
    const r = (await requete(db.transaction(MAGASIN).objectStore(MAGASIN).get(cle))) as
      | Rangement
      | undefined
    db.close()
    const n = Number(r?.local[`${PREFIXE_E2EE}deviceId`])
    return Number.isInteger(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

/* ══════════════ RANGER, REPRENDRE ══════════════ */

/** Une opération à la fois : ranger et reprendre touchent les mêmes bases. */
let file: Promise<unknown> = Promise.resolve()
function enTour<T>(op: () => Promise<T>): Promise<T> {
  const r = file.then(op)
  file = r.catch(() => undefined)
  return r
}

function clesDuCompte(): string[] {
  const cles: string[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && (ACCOUNT_CACHE_KEYS.includes(k) || k.startsWith(PREFIXE_E2EE))) cles.push(k)
    }
  } catch {
    /* stockage inaccessible */
  }
  return cles
}

async function rangerMaintenant(cle: string): Promise<void> {
  try {
    const db = await initIndexedDB()
    const magasins = Array.from(db.objectStoreNames).filter((s) => !NON_RANGES.has(s))
    const messagerie: Rangement["messagerie"] = {}
    if (magasins.length) {
      const tx = db.transaction(magasins, "readonly")
      await Promise.all(
        magasins.map(async (s) => {
          const m = tx.objectStore(s)
          const [cles, valeurs] = await Promise.all([m.getAllKeys(), m.getAll()])
          messagerie[s] = {
            enLigne: m.keyPath != null,
            lignes: cles.map((k, i) => [k, valeurs[i]] as [IDBValidKey, unknown]),
          }
        }),
      )
    }
    const local: Record<string, string> = {}
    for (const k of clesDuCompte()) {
      const v = localStorage.getItem(k)
      if (v != null) local[k] = v
    }
    const coffre = await exporterCoffre().catch(() => null)
    const rangement: Rangement = { cle, rangeLe: Date.now(), messagerie, coffre, local }
    const base = await ouvrirRangements()
    await requete(base.transaction(MAGASIN, "readwrite").objectStore(MAGASIN).put(rangement))
    base.close()
  } catch (e) {
    // Mieux vaut perdre le cache que le laisser au compte suivant.
    console.warn("[comptes] rangement impossible, données effacées :", e)
  }
  await purgeLocalAccountData()
}

/** Range les données du compte [cle], puis les efface d'ici. Ne lève jamais. */
export function rangerCompte(cle: string): Promise<void> {
  return enTour(() => rangerMaintenant(cle))
}

async function reprendreMaintenant(cle: string): Promise<boolean> {
  let r: Rangement | undefined
  try {
    const base = await ouvrirRangements()
    r = (await requete(base.transaction(MAGASIN).objectStore(MAGASIN).get(cle))) as
      | Rangement
      | undefined
    base.close()
  } catch {
    return false
  }
  if (!r) return false

  // Une page nette d'abord : rien d'un autre ne doit se mêler à ce qui revient.
  await purgeLocalAccountData()
  try {
    const db = await initIndexedDB()
    const magasins = Object.keys(r.messagerie).filter((s) => db.objectStoreNames.contains(s))
    if (magasins.length) {
      const tx = db.transaction(magasins, "readwrite")
      for (const s of magasins) {
        const m = tx.objectStore(s)
        for (const [k, v] of r.messagerie[s].lignes) {
          void (r.messagerie[s].enLigne ? m.put(v) : m.put(v, k))
        }
      }
      await tx.done
    }
    if (r.coffre) await importerCoffre(r.coffre)
    for (const [k, v] of Object.entries(r.local)) {
      try {
        localStorage.setItem(k, v)
      } catch {
        /* stockage plein */
      }
    }
    const base = await ouvrirRangements()
    await requete(base.transaction(MAGASIN, "readwrite").objectStore(MAGASIN).delete(cle))
    base.close()
  } catch (e) {
    console.warn("[comptes] reprise incomplète :", e)
  }
  return true
}

/**
 * Remet en place les données rangées du compte [cle]. Rend vrai s'il en avait.
 */
export function reprendreCompte(cle: string): Promise<boolean> {
  return enTour(() => reprendreMaintenant(cle))
}

/**
 * L'entrée en session du compte [cle] — remplace `claimLocalCaches`.
 *
 * Les données en place sont-elles à un autre ? Gardé, on les range chez lui ;
 * plus gardé (dissocié, ou d'avant cette version), on les efface. Puis on
 * reprend celles de [cle], s'il en avait de rangées, et on le retient.
 */
export async function prendreLaMain(
  cle: string,
  u: { id?: string; name: string; phone: string; avatar?: string | null },
): Promise<void> {
  let precedent: string | null = null
  try {
    precedent = localStorage.getItem(CACHE_OWNER_KEY)
  } catch {
    /* stockage inaccessible */
  }
  if (precedent !== cle) {
    if (precedent) {
      if (estGarde(precedent)) await rangerCompte(precedent)
      else await purgeLocalAccountData()
    }
    await reprendreCompte(cle)
  }
  try {
    localStorage.setItem(CACHE_OWNER_KEY, cle)
  } catch {
    /* stockage inaccessible */
  }
  retenirCompte(cle, u)
}
