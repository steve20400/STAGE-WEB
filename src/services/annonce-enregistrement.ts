import { publicAsset } from "../lib/asset-url"
import { langueInitiale } from "../i18n"
import { appliquerSortie } from "./audio-output"
import { sendCallRecording } from "./websocket-service"

/**
 * « CET APPEL EST ENREGISTRÉ » (12/12/2026, demande du user).
 *
 * L'enregistrement est annonce AUX DEUX PERSONNES, par un message vocal et une
 * mention a l'ecran, AVANT de commencer. Meme deroulement que le mobile
 * (`call_controller.dart`) :
 *   1. `/accept` dit a l'agent que cet appel est a enregistrer ;
 *   2. la conversation etablie, son application demande l'annonce ;
 *   3. celle de l'autre personne affiche la mention, joue le message, puis
 *      confirme (`recu`) ;
 *   4. a la confirmation — et seulement la — l'agent voit et entend la meme
 *      chose, et l'enregistrement commence.
 *
 * Une application d'avant ne confirme jamais : l'appel n'est pas enregistre, et
 * le serveur refuserait de toute facon un enregistrement non annonce.
 */

interface Branchements {
  /** Affiche ou retire la mention de l'ecran d'appel. */
  afficher: (visible: boolean) => void
  /** Commence a enregistrer ; faux si c'est impossible. */
  demarrer: (callId: string, companyId: number) => boolean
  /** L'appel en cours, ou nul. */
  appelActif: () => string | null
  sortie: () => string | null
}

const RELANCE_MS = 4000
const ESSAIS_MAX = 5

let prevu: { callId: string; companyId: number } | null = null
let annonce: string | null = null
let enLecture = false
let lance = false
let minuteur: ReturnType<typeof setInterval> | null = null
let liens: Branchements | null = null

export function brancherAnnonce(b: Branchements) {
  liens = b
}

/** Au decrochage : cet appel sera a enregistrer, une fois annonce. */
export function prevoirEnregistrement(callId: string, companyId: number) {
  prevu = { callId, companyId }
}

/**
 * Demande l'annonce, et la redemande toutes les 4 s tant que l'autre
 * application n'a pas confirme. `arrivee` : quelqu'un vient d'entrer dans
 * l'appel, il doit etre prevenu lui aussi.
 */
export function demanderAnnonce(arrivee = false) {
  const cible = prevu
  if (!cible || liens?.appelActif() !== cible.callId) return
  if (lance) {
    if (arrivee) sendCallRecording(cible.callId, "annonce")
    return
  }
  if (minuteur !== null && !arrivee) return
  arreterRelance()
  let essais = 1
  sendCallRecording(cible.callId, "annonce")
  minuteur = setInterval(() => {
    if (essais >= ESSAIS_MAX || liens?.appelActif() !== cible.callId) {
      // ⚠️ `minuteur` reste pose : chaque nouveau flux relancerait sinon une
      // serie de demandes a une application qui ne sait pas repondre.
      if (minuteur !== null) clearInterval(minuteur)
      return
    }
    essais += 1
    sendCallRecording(cible.callId, "annonce")
  }, RELANCE_MS)
}

function arreterRelance() {
  if (minuteur !== null) clearInterval(minuteur)
  minuteur = null
}

/** Joue le message. Vrai s'il a ete entendu jusqu'au bout. */
async function direAnnonce(): Promise<boolean> {
  const langue = langueInitiale() === "fr" ? "fr" : "en"
  // Chemin passe par publicAsset() et jamais ecrit en dur : un chemin absolu
  // pointe sur la racine du domaine, ce qui ne vaut que tant que
  // l'application y est servie. C'est ce qui avait rendu TOUTES les sonneries
  // muettes du temps de /webapp/ (voir src/lib/asset-url.ts).
  const audio = new Audio(publicAsset(`sounds/annonce_enregistrement_${langue}.mp3`))
  appliquerSortie(audio, liens?.sortie() ?? null)
  try {
    await new Promise<void>((resolve, reject) => {
      const delai = setTimeout(() => reject(new Error("lecture bloquee")), 8000)
      audio.onended = () => {
        clearTimeout(delai)
        resolve()
      }
      audio.onerror = () => {
        clearTimeout(delai)
        reject(new Error("son illisible"))
      }
      audio.play().catch((e) => {
        clearTimeout(delai)
        reject(e)
      })
    })
    return true
  } catch (e) {
    console.error("[annonce-enregistrement]", e)
    return false
  }
}

/** La trame `call_recording` du serveur. */
export async function surAnnonceEnregistrement(callId: string, action: string): Promise<void> {
  // Un autre de mes onglets ou appareils porte cet appel : rien a faire ici.
  if (!liens || liens.appelActif() !== callId) return

  if (action === "annonce") {
    if (enLecture) return
    // Deja prevenu pour cet appel (transfert, nouvelle demande) : on confirme
    // sans rejouer le message.
    if (annonce !== callId) {
      annonce = callId
      liens.afficher(true)
      enLecture = true
      const joue = await direAnnonce()
      enLecture = false
      if (liens.appelActif() !== callId) return
      if (!joue) {
        // Le message n'a pas ete entendu : on ne confirme pas, la prochaine
        // demande de l'agent le rejouera.
        annonce = null
        liens.afficher(false)
        return
      }
    }
    sendCallRecording(callId, "recu")
  } else if (action === "recu") {
    if (!prevu || prevu.callId !== callId || lance) return
    arreterRelance()
    if (!liens.demarrer(callId, prevu.companyId)) {
      prevu = null
      sendCallRecording(callId, "fin")
      return
    }
    lance = true
    if (annonce !== callId) {
      annonce = callId
      liens.afficher(true)
      void direAnnonce()
    }
  } else if (action === "fin") {
    if (annonce !== callId || lance) return
    annonce = null
    liens.afficher(false)
  }
}

/** Fin de l'appel : rien ne survit d'un appel a l'autre. */
export function oublierAnnonce() {
  arreterRelance()
  prevu = null
  annonce = null
  lance = false
}
