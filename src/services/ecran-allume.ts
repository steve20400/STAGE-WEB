/**
 * L'ECRAN RESTE ALLUME PENDANT UNE REUNION (24/12/2026, demande du user).
 *
 * Sans toucher a l'ordinateur ou au telephone, l'ecran s'eteignait au milieu de
 * la reunion ; sur telephone, le navigateur coupait alors la camera.
 *
 * Le navigateur reprend ce droit chaque fois que la page passe a l'arriere-plan :
 * on le redemande a son retour. La ou il n'existe pas, ou s'il est refuse
 * (batterie faible), rien ne change et rien n'echoue.
 */
let voulu = false
let verrou: WakeLockSentinel | null = null
let ecoute = false

async function demander(): Promise<void> {
  if (!voulu || verrou || document.visibilityState !== "visible") return
  try {
    const obtenu = await navigator.wakeLock?.request("screen")
    if (!obtenu) return
    // La reunion a pu finir pendant la demande.
    if (!voulu || verrou) return void obtenu.release().catch(() => undefined)
    verrou = obtenu
    obtenu.addEventListener("release", () => {
      if (verrou === obtenu) verrou = null
    })
  } catch {
    // Refuse par le systeme : l'ecran suivra ses reglages habituels.
  }
}

export function garderEcranAllume(actif: boolean): void {
  if (typeof document === "undefined") return
  voulu = actif
  if (!ecoute) {
    ecoute = true
    document.addEventListener("visibilitychange", () => void demander())
  }
  if (actif) return void demander()
  const ancien = verrou
  verrou = null
  void ancien?.release().catch(() => undefined)
}
