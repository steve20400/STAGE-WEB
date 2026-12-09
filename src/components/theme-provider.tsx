import { createContext, useContext, useEffect, useState, type ReactNode } from "react"

/**
 * Les thèmes, comme sur le mobile (05/12/2026) : Clair (`light`, terre cuite
 * et crème), Blanc, Sombre (`dark`, le chocolat du web), Nuit, Noir, et
 * Système. Les valeurs historiques `light` et `dark` restent : un navigateur
 * qui les a retenues garde son thème.
 */
export type Theme = "light" | "blanc" | "dark" | "nuit" | "noir" | "system"
const THEMES: readonly Theme[] = ["light", "blanc", "dark", "nuit", "noir", "system"]
const SOMBRES: readonly Theme[] = ["dark", "nuit", "noir"]
/** Palettes propres au mobile : posées par `data-variante` sur la racine. */
const VARIANTES: readonly Theme[] = ["blanc", "nuit", "noir"]

function lireTheme(v: string | null, repli: Theme): Theme {
  return THEMES.includes(v as Theme) ? (v as Theme) : repli
}
export type Palette = "default" | "soft"

interface ThemeContextValue {
  theme: Theme // preference stockee ("dark" | "light" | "system")
  resolvedTheme: "dark" | "light" // theme reellement applique (system resolu)
  palette: Palette
  setTheme: (t: Theme) => void
  togglePalette: () => void
  toggle: () => void // bascule dark/light directement
}

const ThemeCtx = createContext<ThemeContextValue | null>(null)

// localStorage peut etre inaccessible (navigation privee, contexte embarque) :
// on ne doit jamais planter pour une preference de theme.
function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function safeSet(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // tant pis, la preference ne sera pas memorisee
  }
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeCtx)
  if (!ctx) throw new Error("useTheme must be inside <ThemeProvider>")
  return ctx
}

/**
 * La barre d'état du téléphone (et la barre de titre de l'application
 * installée) prend la couleur de l'en-tête de marque : marron en thème clair,
 * chocolat en sombre. Lue dans `--entete-bg` après chaque changement de thème
 * ou de palette, pour qu'aucune couleur ne soit écrite deux fois.
 */
function majCouleurBarre() {
  const couleur = getComputedStyle(document.documentElement).getPropertyValue("--entete-bg").trim()
  if (!couleur) return
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (!meta) {
    meta = document.createElement("meta")
    meta.name = "theme-color"
    document.head.appendChild(meta)
  }
  meta.content = couleur
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Clair creme par defaut, comme l'app mobile (le sombre reste une option).
  const [theme, setThemeState] = useState<Theme>("light")
  const [resolved, setResolved] = useState<"dark" | "light">("light")
  const [palette, setPaletteState] = useState<Palette>("default")

  useEffect(() => {
    const stored = lireTheme(safeGet("alanya-theme"), "light")
    const storedPalette = (safeGet("alanya-palette") ?? "default") as Palette
    setThemeState(stored)
    setPalette(storedPalette === "soft" ? "soft" : "default")
    applyTheme(stored)
  }, [])

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    const handler = () => {
      if (theme === "system") applyTheme("system")
    }
    mq.addEventListener("change", handler)
    return () => mq.removeEventListener("change", handler)
  }, [theme])

  function applyTheme(t: Theme) {
    const isDark =
      SOMBRES.includes(t) || (t === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)

    const root = document.documentElement
    root.setAttribute("data-theme", isDark ? "dark" : "light")
    // La palette précise (Blanc, Nuit, Noir) ; absente pour Clair et Sombre,
    // qui gardent les couleurs de base de `data-theme`. Système en sombre prend
    // NOIR (10/12/2026, décision du user : le sombre par défaut, comme sur le
    // téléphone).
    const variante = VARIANTES.includes(t) ? t : t === "system" && isDark ? "noir" : null
    if (variante) root.setAttribute("data-variante", variante)
    else root.removeAttribute("data-variante")
    // Pour Tailwind dark mode (class strategy)
    if (isDark) root.classList.add("dark")
    else root.classList.remove("dark")

    setResolved(isDark ? "dark" : "light")
    majCouleurBarre()
  }

  function setTheme(t: Theme) {
    setThemeState(t)
    safeSet("alanya-theme", t)
    // Le dernier clair et le dernier sombre choisis : le bouton de bascule y
    // revient, comme sur le mobile (quelqu'un en Noir qui passe en clair puis
    // revient au sombre retrouve Noir, pas Sombre).
    if (SOMBRES.includes(t)) safeSet("alanya-dernier-sombre", t)
    else if (t !== "system") safeSet("alanya-dernier-clair", t)
    applyTheme(t)
  }

  function setPalette(next: Palette) {
    const paletteValue = next === "soft" ? "soft" : "default"
    setPaletteState(paletteValue)
    safeSet("alanya-palette", paletteValue)
    document.documentElement.setAttribute("data-palette", paletteValue)
    majCouleurBarre()
  }

  function toggle() {
    const next =
      resolved === "dark"
        ? lireTheme(safeGet("alanya-dernier-clair"), "light")
        : // Noir par défaut (10/12/2026), tant qu'aucun sombre n'a été choisi.
          lireTheme(safeGet("alanya-dernier-sombre"), "noir")
    setTheme(next)
  }

  function togglePalette() {
    setPalette(palette === "soft" ? "default" : "soft")
  }

  return (
    <ThemeCtx.Provider
      value={{ theme, resolvedTheme: resolved, palette, setTheme, toggle, togglePalette }}
    >
      {children}
    </ThemeCtx.Provider>
  )
}

//
//   <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
//
export const themeInitScript = `
(function() {
  try {
    var stored = localStorage.getItem('alanya-theme') || 'system';
    var palette = localStorage.getItem('alanya-palette') || 'default';
    var isDark = stored === 'dark' || stored === 'nuit' || stored === 'noir' ||
      (stored === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    if (stored === 'blanc' || stored === 'nuit' || stored === 'noir') document.documentElement.setAttribute('data-variante', stored);
    else if (stored === 'system' && isDark) document.documentElement.setAttribute('data-variante', 'noir');
    document.documentElement.setAttribute('data-palette', palette === 'soft' ? 'soft' : 'default');
    if (isDark) document.documentElement.classList.add('dark');
  } catch(e) {}
})();
`
