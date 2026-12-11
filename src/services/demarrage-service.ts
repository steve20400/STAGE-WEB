import { API_BASE_URL } from "../config/runtime"
import { apiRequest } from "../lib/api-client"

/**
 * CE QUE LA CONSOLE DEMANDE AU DÉMARRAGE (09/12/2026).
 *
 * `GET /api/app/demarrage` rend l'état de mise à jour de CETTE version du site
 * et les fenêtres qui la visent. Côté serveur :
 * `backend-alanya/src/lib/version-client.ts` et `fenetres-app.ts`.
 */

export type EtatMiseAJour = "a_jour" | "conseillee" | "obligatoire"

export interface MiseAJour {
  etat: EtatMiseAJour
  buildMin: number | null
  dernierBuild: number | null
  derniereVersion: string | null
  lienTelechargement: string | null
  lienPlayStore: string | null
  message: string | null
}

export interface BoutonFenetre {
  libelle: string | null
  action: "fermer" | "lien" | "mise_a_jour"
  lien: string | null
}

export interface FenetreServie {
  id: string
  titre: string
  texte: string
  bouton: BoutonFenetre
  /** Un ou deux boutons (11/12/2026), le premier en tête ; absent d'un serveur plus ancien. */
  boutons?: BoutonFenetre[]
  frequence: "une_fois" | "chaque_demarrage"
}

export interface Demarrage {
  miseAJour: MiseAJour
  fenetres: FenetreServie[]
}

export function fetchDemarrage(): Promise<Demarrage> {
  return apiRequest<Demarrage>("/api/app/demarrage", { cache: "no-store" })
}

export async function marquerFenetreVue(id: string): Promise<void> {
  await apiRequest(`/api/app/fenetres/${encodeURIComponent(id)}/vue`, { method: "POST" })
}

/** Ce que montre la page publique de téléchargement (sans connexion). */
export interface Telechargement {
  apk: {
    build: number
    version: string | null
    taille: number
    sha256: string
    deposeLe: string
    lien: string
    /** La version 32 bits des anciens téléphones, quand elle est déposée (10/12/2026). */
    ancien?: { taille: number; sha256: string; lien: string } | null
  } | null
  lienPlayStore: string | null
}

export function fetchTelechargement(): Promise<Telechargement> {
  return apiRequest<Telechargement>("/api/app/telechargement", { cache: "no-store" })
}

/** L'adresse absolue du fichier : il est servi par l'API, pas par le site. */
export function adresseApk(lien: string): string {
  return `${API_BASE_URL.replace(/\/+$/, "")}${lien}`
}
