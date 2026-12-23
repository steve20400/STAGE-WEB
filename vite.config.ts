import { execSync } from "node:child_process"
import { realpathSync } from "node:fs"
import { resolve } from "node:path"
import { defineConfig, loadEnv, searchForWorkspaceRoot, type Plugin } from "vite"
import react from "@vitejs/plugin-react"

/**
 * LA POLITIQUE DE SÉCURITÉ DU CONTENU (CSP) — ticket 5.2 du plan E2EE.
 *
 * 🔴 CE QU'ELLE PROTÈGE, ET QUE RIEN D'AUTRE NE PROTÈGE. Le coffre chiffré
 * empêche d'EMPORTER les clés privées : elles sont scellées par une clé non
 * extractible, et le navigateur refuse de les exporter. Il n'empêche PAS un
 * script hostile de s'en SERVIR SUR PLACE — de déchiffrer les messages dans
 * l'onglet et de les envoyer ailleurs.
 *
 * La CSP est la seule défense contre cela : elle dit d'où le code peut venir,
 * et où les données peuvent aller.
 *
 * ⚠️ `script-src` N'A PAS `'unsafe-inline'`, ET C'EST TOUT L'INTÉRÊT. Le reste
 * de la politique peut être discuté ; cette ligne-là est la fonctionnalité. La
 * construction de production ne produit AUCUN script en ligne — vérifié dans
 * `dist/index.html` — donc rien ne pousse à l'assouplir.
 *
 * ⚠️ `style-src` GARDE `'unsafe-inline'`, et ce n'est pas un oubli. L'application
 * pose 38 balises `<style>` et 209 attributs `style` — mesurés, pas supposés.
 * Les remplacer par des empreintes ou des nonces demanderait de réécrire toute
 * la mise en forme. Le risque résiduel est l'exfiltration par sélecteur CSS,
 * très inférieur à l'exécution de code.
 *
 * ⚠️ CE QU'UNE BALISE `<meta>` NE SAIT PAS FAIRE : `frame-ancestors`,
 * `report-uri` et `sandbox` sont ignorés là. Ils doivent être posés en EN-TÊTE
 * HTTP par le serveur. Le nécessaire est écrit dans `docs/CSP-DEPLOIEMENT.md` —
 * sans lui, la protection contre le détournement de clic reste absente.
 */
/**
 * Les deux seaux Backblaze où vivent les médias, vers lesquels
 * `/api/media/<id>` redirige.
 *
 * ⚠️ À TENIR ALIGNÉ SUR LE `.env` DU BACKEND : `B2_BUCKET` (fichiers des
 * conversations, adresse signée) et `B2_PUBLIC_BUCKET` (avatars, adresse
 * publique), sur l'hôte `B2_ENDPOINT`. Changer de seau ou de région sans
 * changer cette liste refait disparaître tous les médias du web — en silence,
 * sauf dans la console.
 */
const SEAUX_MEDIAS = [
  "https://alanyawork.s3.eu-central-003.backblazeb2.com",
  "https://profilemedia.s3.eu-central-003.backblazeb2.com",
  /*
   * 🔴 LE SEAU PRIVÉ CHEZ CLOUDFLARE R2 (10/10/2026). Le backend y bascule les
   * fichiers des conversations quand `STOCKAGE_PRIVE=r2` ; `/api/media/<id>`
   * redirige alors vers une adresse signée de cet hôte. Présent AVANT la
   * bascule, pour que le web soit prêt le jour où l'on change l'interrupteur —
   * et sans effet tant qu'on ne l'a pas changé.
   *
   * ⚠️ L'HÔTE EXACT DU SEAU (`<seau>.<compte>.r2.cloudflarestorage.com`), pas
   * `*.r2.cloudflarestorage.com` : le seau d'un tiers n'a rien à faire ici.
   */
  "https://alanyawork.e53d325a4f33b8e8b855ce6753faab6c.r2.cloudflarestorage.com",
  /*
   * 🔴 LES DEUX SEAUX PUBLICS CHEZ CLOUDFLARE R2 (11/10/2026), par leur adresse
   * publique `r2.dev` — celle de `R2_PUBLIC_URL` et `R2_PROFIL_URL` dans le
   * `.env` du backend. Si l'une change (passage à un sous-domaine), la changer
   * ICI AUSSI, le même jour.
   *
   *   · `profilemedia`  — accueils de répondeur, sonneries (`STOCKAGE_PUBLIC=r2`) ;
   *   · `alanyaprofile` — photos de profil et de groupe (`STOCKAGE_PROFIL=r2`) :
   *     `/api/avatars/<id>` renvoie vers lui. Absent d'ici, chaque photo de
   *     profil du web disparaîtrait, le mobile n'ayant pas de CSP.
   *
   * ⚠️ L'HÔTE EXACT, pas `*.r2.dev` : n'importe qui peut ouvrir un seau r2.dev.
   */
  "https://pub-b6b5b3d84ceb453c84791a974cec15dc.r2.dev",
  "https://pub-c88dbb88deb1457294bc23ee31719f87.r2.dev",
]

/**
 * L'hôte des avatars GÉNÉRÉS que la plateforme de l'équipe pose en base pour
 * ses comptes — agents et standards des entreprises :
 * `https://api.dicebear.com/7.x/icons/svg?seed=…`.
 *
 * 🐛 SANS LUI, LA PHOTO DE PROFIL DE CES COMPTES ÉTAIT CASSÉE SUR LE WEB, ET
 * SEULEMENT LÀ (signalé par le user le 02/10/2026, compte Chiwen : « rudel »,
 * « Serveur vocal orange Telecom », « Assistance Réclamation »). La base est
 * partagée : ce n'est pas notre API qui écrit ces adresses, elle les rend telles
 * quelles. Le mobile, qui n'a pas de CSP, les affichait (`image_octets.dart`) ;
 * le navigateur, lui, refusait : « Loading the image 'https://api.dicebear.com/…'
 * violates … img-src » — mesuré sur la construction de production.
 *
 * ⚠️ UN HÔTE PRÉCIS, PAS `https:` EN BLOC, pour la même raison que les seaux :
 * une image ne s'exécute pas, mais son adresse peut emporter des données.
 */
const AVATARS_GENERES = "https://api.dicebear.com"

function politiqueSecurite(apiBaseUrl: string, wsUrl: string): string {
  const api = apiBaseUrl.replace(/\/$/, "")

  /*
   * 🐛 L'ADRESSE WEBSOCKET NE SE DÉDUIT PAS DE CELLE DE L'API, et le banc l'a
   * prouvé. `VITE_WS_URL` existe et vaut `wss://alanyavox.com/ws` en
   * production, indépendamment de `VITE_API_BASE_URL`. La politique déduisait
   * `ws://…` de l'API et bloquait donc la VRAIE connexion.
   *
   * ⚠️ CE DÉFAUT AURAIT ÉTÉ SILENCIEUX ET GRAVE : l'application se charge, on
   * se connecte, on lit ses messages — et plus rien n'arrive en temps réel. On
   * aurait cherché du côté du serveur pendant des heures.
   *
   * On lit donc la variable quand elle existe, et on ne déduit qu'à défaut.
   */
  const ws = (wsUrl || api).replace(/^http/, "ws")

  /*
   * ⚠️ LES ORIGINES DE L'API SONT TOUJOURS NOMMÉES, même en production où elles
   * coïncident avec `'self'` (alanyavox.com sert le site ET l'API). La
   * répétition ne coûte rien, et elle garde la politique juste le jour où les
   * deux seront séparés — ce qui arrivera sans qu'on pense à revenir ici.
   */
  /*
   * ⚠️ UNE DIRECTIVE CSP PORTE SUR L'ORIGINE, pas sur le chemin :
   * `wss://alanyavox.com/ws` doit s'écrire `wss://alanyavox.com`. Laisser le
   * chemin restreint la correspondance et bloque tout ce qui n'y ressemble pas
   * exactement.
   */
  const origine = (u: string) => {
    try {
      return new URL(u).origin
    } catch {
      return u
    }
  }
  const origines = [origine(api), origine(ws)]

  const regles: Record<string, string[]> = {
    "default-src": ["'self'"],
    /* Rien ne doit pouvoir réécrire l'URL de base des ressources relatives. */
    "base-uri": ["'self'"],
    /* Plus aucun usage légitime des greffons. */
    "object-src": ["'none'"],
    /*
     * `www.gstatic.com` : le service worker de Firebase y charge le SDK par
     * `importScripts`. Sans lui, les notifications push cessent de fonctionner.
     *
     * 🐛 `'wasm-unsafe-eval'` A ÉTÉ AJOUTÉ APRÈS COUP, ET SON ABSENCE CASSAIT LE
     * CHIFFREMENT LUI-MÊME. Le banc a signalé `script-src → wasm-eval` : sans
     * cette autorisation, le navigateur refuse d'instancier le moindre module
     * WebAssembly. Or DEUX pièces essentielles en sont faites — Argon2id
     * (`hash-wasm`, la serrure « mot de passe ») et Curve25519
     * (`@privacyresearch/curve25519-typescript`, tout le protocole Signal).
     *
     * ⚠️ UNE CSP QUI CASSE LE CHIFFREMENT QU'ELLE PROTÈGE est le pire des deux
     * mondes : on croit avoir durci, et on a désactivé.
     *
     * ⚠️ CE N'EST PAS `'unsafe-eval'`. La directive large autoriserait
     * `eval()` sur du JavaScript, donc l'exécution de code arbitraire — soit
     * exactement ce que cette politique existe pour empêcher.
     * `'wasm-unsafe-eval'` n'ouvre QUE WebAssembly, dont les modules sont
     * livrés avec l'application et ne se fabriquent pas à la volée depuis une
     * chaîne de caractères.
     */
    "script-src": ["'self'", "'wasm-unsafe-eval'", "https://www.gstatic.com"],
    "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    "font-src": ["'self'", "https://fonts.gstatic.com", "data:"],
    /*
     * `blob:` sert aux aperçus de fichiers ; `data:` aux avatars encodés. Les
     * images ne s'exécutent pas — le risque est l'exfiltration par URL.
     *
     * 🐛 LES DEUX SEAUX BACKBLAZE MANQUAIENT, DEPUIS LA POSE DE CETTE POLITIQUE
     * (24/09/2026). `/api/media/<id>` vérifie les droits puis REDIRIGE vers
     * Backblaze (adresse signée pour les fichiers des conversations, adresse
     * publique pour les avatars) — et une CSP s'applique AUSSI à la cible d'une
     * redirection. Photos, vidéos et vocaux ne s'affichaient plus sur le web
     * (console : « img-src 'self' data: blob: », signalé le 02/10/2026).
     *
     * ⚠️ DEUX HÔTES PRÉCIS, PAS `*.backblazeb2.com` : n'importe quel seau
     * Backblaze, y compris celui d'un tiers, n'a rien à faire ici.
     * ⚠️ PAS DANS `connect-src` : les lectures par `fetch` (aperçus de
     * documents) passent par `?flux=1`, sur notre origine — voir
     * `media-preview-cache.ts`.
     */
    /*
     * 🔴 L'ORIGINE DE L'API Y ENTRE LE 05/12/2026 : l'API quitte l'origine du
     * site (alanyavox.com) pour api.alanya.cloud. `'self'` ne la couvrait plus :
     * photos, avatars, badges et vocaux servis par `/api/media/…` auraient été
     * refusés en bloc. Quand l'API et le site partagent l'origine, l'ajout ne
     * change rien.
     */
    "img-src": ["'self'", "data:", "blob:", ...origines, ...SEAUX_MEDIAS, AVATARS_GENERES],
    "media-src": ["'self'", "blob:", "data:", ...origines, ...SEAUX_MEDIAS],
    /*
     * 🔴 LA LIGNE QUI DÉCIDE OÙ LES MESSAGES DÉCHIFFRÉS PEUVENT ALLER. Un script
     * hostile qui lirait le coffre ne pourrait rien en faire sortir ailleurs
     * que vers nos propres serveurs.
     *
     * `*.googleapis.com` est nécessaire à l'enregistrement FCM
     * (`fcmregistrations`, `firebaseinstallations`).
     */
    /*
     * 🔴 LES DEUX SEAUX BACKBLAZE Y ENTRENT LE 03/10/2026 (chapitre 23) : un
     * média chiffré se lit par `fetch` — il faut ses octets pour le déchiffrer
     * — directement depuis Backblaze (décision du user). La barrière tient :
     * ce sont NOS deux seaux, où rien ne s'écrit sans nos clés, et dont les
     * journaux ne sont lisibles que par nous. Un script hostile n'y gagne
     * aucun endroit où déposer ce qu'il aurait lu.
     */
    /*
     * 🐛 `blob:` MANQUAIT : L'APERÇU D'UN PDF ÉTAIT UN CADRE BLANC (user,
     * 06/10/2026). L'aperçu lit le fichier choisi par `fetch(blob:…)`
     * (`loadPreviewBlob`) pour le donner à pdf.js ; `connect-src` le refusait,
     * et le repli `<iframe>` est lui-même interdit par `frame-src 'none'`.
     * Sans risque : une adresse `blob:` ne désigne que des données créées par
     * la page elle-même, elle ne fait sortir aucun octet.
     */
    "connect-src": ["'self'", "blob:", ...origines, "https://*.googleapis.com", ...SEAUX_MEDIAS],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    "form-action": ["'self'"],
    "frame-src": ["'none'"],
  }

  return Object.entries(regles)
    .map(([nom, valeurs]) => `${nom} ${valeurs.join(" ")}`)
    .join("; ")
}

/**
 * Pose la politique dans `index.html` — À LA CONSTRUCTION SEULEMENT.
 *
 * 🐛 ELLE A D'ABORD ÉTÉ POSÉE AUSSI EN DÉVELOPPEMENT, et l'application ne
 * s'affichait plus : le serveur de Vite injecte ses propres scripts EN LIGNE
 * pour le rechargement à chaud, et `script-src 'self'` les refuse — à juste
 * titre.
 *
 * ⚠️ ASSOUPLIR LA POLITIQUE POUR LE DÉVELOPPEMENT AURAIT ÉTÉ LE PIRE CHOIX :
 * on aurait éprouvé une politique qui n'est pas celle qui part en production.
 * On la pose donc sur l'ARTEFACT LIVRÉ, et le banc `e2ee-csp.mjs` construit
 * puis sert cet artefact pour l'éprouver — c'est le seul qui compte.
 */
function greffonCsp(apiBaseUrl: string, wsUrl: string): Plugin {
  return {
    name: "alanya-csp",
    apply: "build",
    transformIndexHtml(html) {
      return {
        html,
        tags: [
          {
            tag: "meta",
            attrs: {
              "http-equiv": "Content-Security-Policy",
              content: politiqueSecurite(apiBaseUrl, wsUrl),
            },
            injectTo: "head-prepend",
          },
        ],
      }
    },
  }
}

/** Le vrai chemin de `node_modules`, lien suivi (le dossier lui-même s'il n'en est pas un). */
function vraiNodeModules(): string {
  const chemin = resolve(process.cwd(), "node_modules")
  try {
    return realpathSync(chemin)
  } catch {
    return chemin
  }
}

/**
 * LA VERSION DU SITE (09/12/2026, `src/lib/version-app.ts`).
 *
 * Le numéro de construction est la MINUTE de la construction (minutes depuis
 * 1970) : il ne fait que croître, sans compteur à tenir. En développement
 * (`vite` sans `build`), 0 : jamais relancé ni bloqué par la console.
 * La version lisible ajoute le commit, quand git est là.
 */
function versionDuSite(commande: "build" | "serve") {
  const build = commande === "build" ? Math.floor(Date.now() / 60_000) : 0
  let commit = ""
  try {
    commit = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim()
  } catch {
    commit = ""
  }
  return { build, version: commit ? `${build}-${commit}` : String(build) }
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), "")
  const versionSite = versionDuSite(command)
  const base = env.VITE_APP_BASE_PATH || "/"
  const api = env.VITE_API_BASE_URL || "https://api.alanya.cloud"
  const ws = env.VITE_WS_URL || ""

  return {
    plugins: [react(), greffonCsp(api, ws)],
    define: {
      __ALANYA_BUILD__: JSON.stringify(versionSite.build),
      __ALANYA_VERSION__: JSON.stringify(versionSite.version),
    },
    base: base.endsWith("/") ? base : `${base}/`,
    /*
     * 🐛 L'APERÇU PDF ÉCHOUAIT EN DÉVELOPPEMENT (12/10/2026), et seulement là.
     *
     * Le worker de PDF.js est demandé par son adresse dans `node_modules`. Quand
     * ce dossier est un LIEN vers celui d'une autre copie du dépôt (cas des
     * arbres de travail git : `STAGE-WEB-appels/node_modules` → `STAGE-WEB/`),
     * son vrai chemin sort du projet, et Vite refuse de le servir : 403, « worker
     * PDF indisponible », un PDF envoyé sans nombre de pages ni première page.
     * En production, le worker est un fichier du build : jamais concerné.
     *
     * ⚠️ LA RACINE DU PROJET RESTE AUTORISÉE : une liste explicite REMPLACE celle
     * par défaut. On n'ouvre que le vrai `node_modules`, rien d'autre.
     */
    server: {
      fs: {
        allow: [searchForWorkspaceRoot(process.cwd()), vraiNodeModules()],
      },
    },
  }
})
