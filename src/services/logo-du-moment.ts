import { useSyncExternalStore } from "react"
import { API_BASE_URL } from "../config/runtime"

/**
 * LE LOGO DE FÊTE DU SITE (10/12/2026, décision du user).
 *
 * La console choisit un logo (Noël, Nouvel An, 20 mai…), tout de suite ou
 * entre deux dates. Sinon, le logo habituel.
 *
 * 🔴 LE MOINS DE RÉSEAU POSSIBLE, ET RIEN DE BLOQUANT AU DÉMARRAGE :
 *   · la dernière réponse est gardée dans ce navigateur : le logo s'affiche
 *     tout de suite, sans attendre le serveur ;
 *   · le serveur n'est redemandé qu'au plus toutes les 30 minutes, ou au
 *     changement qu'il a annoncé (`jusqua` : fin d'une fête, début d'une
 *     autre) — quelques octets ;
 *   · l'image porte son empreinte dans son nom et se garde un an : chaque
 *     logo n'est téléchargé qu'une fois ;
 *   · un nouveau logo ne remplace l'ancien qu'une fois chargé : jamais
 *     d'image cassée ni de clignotement.
 */

const LOGO_HABITUEL = `${import.meta.env.BASE_URL}logo-alanya.png`
const CLE = "alanya-logo-fete"
const RELIRE_APRES_MS = 30 * 60_000

type Memoire = { url: string | null; jusqua: number | null; lu: number }

function lire(): Memoire | null {
  try {
    const m = JSON.parse(localStorage.getItem(CLE) ?? "null") as Memoire | null
    return m && typeof m.lu === "number" ? m : null
  } catch {
    return null
  }
}

function ecrire(m: Memoire): void {
  try {
    localStorage.setItem(CLE, JSON.stringify(m))
  } catch {
    // Stockage refusé : le logo se redemandera au prochain chargement.
  }
}

/** Le logo affiché : celui gardé, s'il n'a pas dépassé son échéance. */
function depuisMemoire(m: Memoire | null): string {
  if (!m?.url) return LOGO_HABITUEL
  if (m.jusqua && Date.now() >= m.jusqua) return LOGO_HABITUEL
  return m.url
}

let courant = depuisMemoire(lire())
const abonnes = new Set<() => void>()
let enCours = false
let minuterie: ReturnType<typeof setTimeout> | undefined

function changer(src: string): void {
  if (src === courant) return
  courant = src
  for (const f of abonnes) f()
}

/** L'image est chargée AVANT d'être montrée. */
function precharger(src: string): Promise<void> {
  return new Promise((ok, ko) => {
    const img = new Image()
    img.onload = () => ok()
    img.onerror = () => ko(new Error("logo"))
    img.src = src
  })
}

/**
 * `frais` : à l'heure d'un changement annoncé, on veut la réponse du serveur,
 * pas une copie gardée par le navigateur (recette du 10/12/2026).
 */
async function relire(frais = false): Promise<void> {
  if (enCours) return
  enCours = true
  try {
    const r = await fetch(`${API_BASE_URL}/api/app/logo`, frais ? { cache: "no-cache" } : undefined)
    if (!r.ok) return
    const d = (await r.json()) as { logo?: { url?: string } | null; jusqua?: string | null }
    const url = d.logo?.url ? `${API_BASE_URL}${d.logo.url}` : null
    const jusqua = d.jusqua ? Date.parse(d.jusqua) : null
    ecrire({ url, jusqua: Number.isFinite(jusqua) ? jusqua : null, lu: Date.now() })
    if (url) await precharger(url)
    changer(url ?? LOGO_HABITUEL)
    programmer(jusqua)
  } catch {
    // Hors ligne ou serveur muet : on garde ce qu'on affiche.
  } finally {
    enCours = false
  }
}

/** Un onglet resté ouvert change de logo à l'heure dite. */
function programmer(jusqua: number | null): void {
  if (minuterie) clearTimeout(minuterie)
  if (!jusqua) return
  const dans = jusqua - Date.now()
  if (dans > 0 && dans < 24 * 3_600_000) minuterie = setTimeout(() => void relire(true), dans + 1_000)
}

let demarre = false
function demarrer(): void {
  if (demarre) return
  demarre = true
  const m = lire()
  const echu = m !== null && m.jusqua !== null && Date.now() >= m.jusqua
  const perime = !m || Date.now() - m.lu > RELIRE_APRES_MS || echu
  if (perime) {
    // Après l'affichage : la question au serveur ne retarde rien.
    setTimeout(() => void relire(echu), 1_500)
  } else {
    programmer(m.jusqua)
  }
}

function abonner(f: () => void): () => void {
  demarrer()
  abonnes.add(f)
  return () => abonnes.delete(f)
}

/** Le logo à afficher, et s'il s'agit d'un logo de fête (fond plein, coins arrondis). */
export function useLogoAlanya(): { src: string; fete: boolean } {
  const src = useSyncExternalStore(abonner, () => courant, () => LOGO_HABITUEL)
  return { src, fete: src !== LOGO_HABITUEL }
}
