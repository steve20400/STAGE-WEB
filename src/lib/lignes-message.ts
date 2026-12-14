/**
 * LES LIGNES D'UN MESSAGE, comme sur WhatsApp (14/12/2026, demande du user).
 *
 * Deux choses, et aucune ne change ce qui est envoye : le message reste du
 * texte brut, lisible par toutes les applications.
 *
 *  1. `decouperLignes` — a l'AFFICHAGE : une ligne « - lait », « • lait »,
 *     « 1. lait » ou « > lait » devient une puce, un numero ou une citation ;
 *  2. `gererFrappeListe` — a la FRAPPE : « - » suivi d'une espace devient une
 *     puce « • », et un retour a la ligne continue la liste tout seul.
 *
 * ⚠️ LA PUCE EST ECRITE « • » DANS LE TEXTE, et non gardee en « - » comme
 * WhatsApp : l'application telephone, qui affiche le texte tel quel, montre
 * ainsi une vraie puce sans mise a jour.
 */

export type BlocMessage =
  | { genre: "texte"; texte: string }
  | { genre: "puce"; texte: string }
  | { genre: "numero"; numero: string; texte: string }
  | { genre: "citation"; texte: string }

function lireLigne(ligne: string): BlocMessage | null {
  let m = /^\s{0,3}[-•] +(\S.*)$/.exec(ligne)
  if (m) return { genre: "puce", texte: m[1] }
  // « * lait » est une puce ; « * lait * » reste du gras, comme sur le mobile.
  m = /^\s{0,3}\* +([^*\s][^*]*)$/.exec(ligne)
  if (m) return { genre: "puce", texte: m[1] }
  m = /^\s{0,3}(\d{1,3}[.)]) +(\S.*)$/.exec(ligne)
  if (m) return { genre: "numero", numero: m[1], texte: m[2] }
  m = /^> ?(\S.*)$/.exec(ligne)
  if (m) return { genre: "citation", texte: m[1] }
  return null
}

/**
 * Decoupe un message en blocs. Les lignes ordinaires qui se suivent restent
 * ENSEMBLE : un gras qui court sur deux lignes doit garder ses deux marqueurs.
 */
export function decouperLignes(texte: string): BlocMessage[] {
  const blocs: BlocMessage[] = []
  let ordinaires: string[] = []
  const vider = () => {
    if (ordinaires.length) blocs.push({ genre: "texte", texte: ordinaires.join("\n") })
    ordinaires = []
  }
  for (const ligne of texte.split(/\r\n|\r|\n/)) {
    const bloc = lireLigne(ligne)
    if (!bloc) {
      ordinaires.push(ligne)
      continue
    }
    vider()
    blocs.push(bloc)
  }
  vider()
  return blocs
}

/**
 * Remplace `[debut, fin[` dans le champ, comme si on l'avait tape.
 *
 * ⚠️ `execCommand` ET NON une ecriture de `value` : c'est le seul moyen de
 * garder l'annulation (Ctrl+Z) du navigateur. Il declenche un vrai evenement
 * `input`, donc l'etat React suit tout seul.
 */
function remplacer(champ: HTMLTextAreaElement, debut: number, fin: number, par: string) {
  champ.setSelectionRange(debut, fin)
  const fait =
    par === ""
      ? debut === fin || document.execCommand("delete")
      : document.execCommand("insertText", false, par)
  if (fait) return
  champ.setRangeText(par, debut, fin, "end")
  champ.dispatchEvent(new Event("input", { bubbles: true }))
}

/**
 * Les listes automatiques. Rend `true` quand la touche a ete traitee.
 *
 * `retourALaLigne` : cette touche Entree doit aller a la ligne, et non envoyer.
 */
export function gererFrappeListe(
  champ: HTMLTextAreaElement,
  touche: string,
  retourALaLigne: boolean
): boolean {
  const curseur = champ.selectionStart
  if (curseur !== champ.selectionEnd) return false
  const texte = champ.value
  const debutLigne = texte.lastIndexOf("\n", curseur - 1) + 1
  const avant = texte.slice(debutLigne, curseur)

  // « - » ou « * » en tete de ligne, puis espace : la puce.
  if (touche === " " && (avant === "-" || avant === "*")) {
    remplacer(champ, debutLigne, curseur, "• ")
    return true
  }

  // Retour arriere juste apres une puce : elle part d'un coup.
  if (touche === "Backspace" && avant === "• ") {
    remplacer(champ, debutLigne, curseur, "")
    return true
  }

  if (touche === "Enter" && retourALaLigne) {
    const m = /^(\s{0,3})([-•*>]|\d{1,3}[.)])( +)(.*)$/.exec(avant)
    if (!m) return false
    const suite = texte.slice(curseur).split("\n", 1)[0]
    // Element vide : un retour a la ligne de plus termine la liste.
    if (m[4].trim() === "" && suite.trim() === "") {
      remplacer(champ, debutLigne, curseur, "")
      return true
    }
    const numero = /^(\d+)([.)])$/.exec(m[2])
    const marque = numero ? `${Number(numero[1]) + 1}${numero[2]}` : m[2]
    remplacer(champ, curseur, curseur, `\n${m[1]}${marque} `)
    return true
  }
  return false
}

/**
 * La puce, quand le clavier ne dit pas quelle touche a ete frappee : les
 * claviers Android annoncent « Unidentified ». On regarde alors le resultat.
 * A appeler depuis l'evenement `input`.
 */
export function puceApresEspace(champ: HTMLTextAreaElement, evenement: Event) {
  if ((evenement as InputEvent).data !== " ") return
  const curseur = champ.selectionStart
  const debutLigne = champ.value.lastIndexOf("\n", curseur - 1) + 1
  if (!/^[-*] $/.test(champ.value.slice(debutLigne, curseur))) return
  // Apres le rendu en cours : ecrire dans le champ depuis son propre evenement
  // perdrait la modification.
  setTimeout(() => {
    if (champ.selectionStart === curseur) remplacer(champ, debutLigne, curseur, "• ")
  }, 0)
}

/**
 * Un ecran tactile sans clavier : la touche Entree va a la ligne, et c'est le
 * bouton qui envoie — comme l'application WhatsApp. Il n'y a pas de Maj+Entree
 * sur ces claviers : sans cela, aller a la ligne y etait impossible.
 */
export function clavierTactile(): boolean {
  return window.matchMedia?.("(hover: none) and (pointer: coarse)").matches ?? false
}
