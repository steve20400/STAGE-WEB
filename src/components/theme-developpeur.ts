import { useEffect } from "react"

/**
 * L'ESPACE DÉVELOPPEUR EN BLANC OU NOIR (19/12/2026, demande du user : « je
 * préfère que l'espace développeur reprenne le thème blanc/noir qui existe
 * déjà sur le web »). Tant que l'espace est affiché, la page porte la variante
 * « blanc » en clair et « noir » en sombre, quel que soit le thème choisi dans
 * l'application (Clair, Sombre, Nuit…). Les couleurs sont celles de ces deux
 * thèmes dans globals.css : rien n'est écrit deux fois.
 *
 * Le fournisseur de thème peut réécrire `data-variante` après nous (son
 * initialisation passe après les effets de ses enfants, et la bascule clair /
 * sombre le repose) : un observateur remet la bonne variante à chaque fois.
 * En quittant l'espace, on rend la variante du thème choisi par la personne,
 * calculée comme le fait le fournisseur.
 */
const VARIANTES_DU_THEME = ["blanc", "nuit", "noir"]

function varianteVoulue(root: HTMLElement) {
  return root.getAttribute("data-theme") === "dark" ? "noir" : "blanc"
}

function varianteDuTheme(root: HTMLElement): string | null {
  let theme: string | null = null
  try {
    theme = window.localStorage.getItem("alanya-theme")
  } catch {
    // Stockage refusé : thème clair de base.
  }
  if (theme && VARIANTES_DU_THEME.includes(theme)) return theme
  if (theme === "system" && root.getAttribute("data-theme") === "dark") return "noir"
  return null
}

export function useThemeDeveloppeur() {
  useEffect(() => {
    const root = document.documentElement
    const appliquer = () => {
      const voulue = varianteVoulue(root)
      if (root.getAttribute("data-variante") !== voulue) root.setAttribute("data-variante", voulue)
    }
    appliquer()
    const observateur = new MutationObserver(appliquer)
    observateur.observe(root, { attributes: true, attributeFilter: ["data-theme", "data-variante"] })
    return () => {
      observateur.disconnect()
      const v = varianteDuTheme(root)
      if (v) root.setAttribute("data-variante", v)
      else root.removeAttribute("data-variante")
    }
  }, [])
}
