/**
 * Controle qu'un paquet construit est servable depuis un sous-repertoire.
 *
 * 🔴 LA PRODUCTION EST A LA RACINE DEPUIS LE 05/12/2026 (auparavant
 * https://alanyavox.com/webapp/). Ce controle reste utile pour deux raisons.
 *
 * D'abord, il verifie que le paquet construit vise bien la base attendue : une
 * construction faite avec l'ancienne valeur produirait des chemins en
 * /webapp/assets/… qui ne mènent plus nulle part.
 *
 * Ensuite, il maintient la discipline des chemins. Un seul chemin absolu
 * assemble a l'execution suffit a casser une fonction entiere, en silence :
 * c'est arrive aux trois sons de l'application, qui repondaient 404 pendant des
 * semaines, et au service worker, dont l'enregistrement echouait faute d'une
 * portee valide. Ces chemins marchent par chance tant que la base vaut « / » ;
 * ils retomberaient le jour ou l'application redemenage. On les refuse donc
 * toujours.
 *
 * Vite reecrit ce qu'il voit — les `href` et `src` du HTML, les `url()` du CSS,
 * les actifs importes. Il ne peut rien pour un chemin assemble a l'execution :
 * c'est exactement ce que ce controle traque.
 *
 * Lance par `npm run verify:webapp`, et par le CI a chaque push.
 */
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join, extname } from "node:path"

const BASE_ATTENDUE = "/"
const echecs = []

function lire(chemin) {
  try {
    return readFileSync(chemin, "utf8")
  } catch {
    return null
  }
}

function fichiers(racine, extensions) {
  const trouves = []
  const parcourir = (dossier) => {
    for (const entree of readdirSync(dossier)) {
      if (entree === "node_modules" || entree === "dist" || entree.startsWith(".")) continue
      const chemin = join(dossier, entree)
      if (statSync(chemin).isDirectory()) parcourir(chemin)
      else if (extensions.includes(extname(chemin))) trouves.push(chemin)
    }
  }
  parcourir(racine)
  return trouves
}

/* 1. Le paquet construit doit viser le sous-repertoire. */
const html = lire("dist/index.html")
if (!html) {
  echecs.push("dist/index.html absent : lancer `npm run build` avant ce controle.")
} else {
  const controles = [
    ["script principal", /src="([^"]+\.js)"/],
    ["manifeste", /href="([^"]*manifest\.json)"/],
  ]
  for (const [libelle, motif] of controles) {
    const trouve = html.match(motif)
    if (!trouve) {
      echecs.push(`${libelle} introuvable dans dist/index.html`)
    } else if (!trouve[1].startsWith(BASE_ATTENDUE)) {
      echecs.push(
        `${libelle} vise ${trouve[1]} au lieu de ${BASE_ATTENDUE} — le chemin de base n'a pas ete applique`
      )
    }
  }
}

/* 1 bis. Plus aucune trace de l'ancienne adresse dans le paquet construit.
 *
 * Un `dist/` reste d'avant le 05/12, ou construit avec l'ancienne valeur de
 * VITE_APP_BASE_PATH, se reconnait a ceci — et il se deploierait sans que rien
 * ne proteste, en renvoyant des 404 sur toutes ses ressources. */
if (html && html.includes("/webapp/")) {
  echecs.push(
    "dist/index.html cite encore /webapp/ : paquet construit avec l'ancienne base."
  )
}

/* 2. Aucun chemin absolu assemble a l'execution. */
const SUSPECTS = [
  { motif: /new Audio\(\s*["'`]\//g, quoi: "new Audio() sur un chemin absolu" },
  {
    motif: /serviceWorker\.register\(\s*["'`]\//g,
    quoi: "service worker enregistre sur un chemin absolu",
  },
  { motif: /scope:\s*["'`]\/["'`]/g, quoi: 'portee de service worker figee a "/"' },
  {
    motif: /getRegistration\(\s*["'`]\/["'`]\s*\)/g,
    quoi: 'getRegistration("/") au lieu du chemin de base',
  },
]

for (const chemin of [...fichiers("src", [".ts", ".tsx"]), ...fichiers("app", [".ts", ".tsx"])]) {
  const contenu = lire(chemin)
  if (!contenu) continue
  for (const { motif, quoi } of SUSPECTS) {
    for (const occurrence of contenu.matchAll(motif)) {
      const ligne = contenu.slice(0, occurrence.index).split("\n").length
      echecs.push(
        `${chemin}:${ligne} — ${quoi}. Utiliser publicAsset() ou import.meta.env.BASE_URL.`
      )
    }
  }
}

if (echecs.length > 0) {
  console.error(`\nHebergement sous ${BASE_ATTENDUE} : ${echecs.length} probleme(s)\n`)
  for (const echec of echecs) console.error(`  - ${echec}`)
  console.error("")
  process.exit(1)
}

console.log(`Hebergement sous ${BASE_ATTENDUE} : rien a signaler.`)
