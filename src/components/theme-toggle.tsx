import { useEffect, useRef, type ReactNode } from "react"
import { useTheme, type Theme } from "./theme-provider"
import { useTranslation } from "../i18n"
import "./theme-toggle.css"

export function ThemeToggle({ className }: { className?: string }) {
  const { t } = useTranslation()
  const { palette, resolvedTheme, toggle, togglePalette } = useTheme()
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isDark = resolvedTheme === "dark"
  const isSoftPalette = palette === "soft"

  useEffect(() => {
    return () => {
      if (clickTimer.current) clearTimeout(clickTimer.current)
    }
  }, [])

  const handlePress = () => {
    if (clickTimer.current) {
      clearTimeout(clickTimer.current)
      clickTimer.current = null
      togglePalette()
      return
    }

    clickTimer.current = setTimeout(() => {
      clickTimer.current = null
      toggle()
    }, 240)
  }

  /*
   * LE BOUTON DE THÈME (20/11/2026, demande du user) : plus de fond blanc, une
   * lune et un soleil plus modernes, et un survol propre — tout est dans
   * theme-toggle.css, plus rien en style écrit ici ni en script de survol.
   * Les deux icônes sont toujours là, superposées : l'une s'efface en tournant
   * quand l'autre apparaît.
   */
  return (
    <button
      type="button"
      onClick={handlePress}
      aria-label={isDark ? t("s2_switch_light") : t("s2_switch_dark")}
      title={t("s2_theme_toggle_hint", {
        mode: isDark ? t("s2_light_mode") : t("s2_dark_mode"),
        palette: isSoftPalette ? t("s2_palette_standard") : t("s2_palette_cream"),
      })}
      className={`bascule-theme${className ? ` ${className}` : ""}`}
      data-sombre={isDark ? "oui" : "non"}
    >
      {/* Lune : en thème clair, elle propose de passer au sombre. */}
      <svg className="bt-lune" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path className="bt-plein" d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.6 6.6 0 0 0 10.7 10.7Z" />
        <path d="M17.5 3.5v3M16 5h3" />
      </svg>
      {/* Soleil : en thème sombre, il propose de revenir au clair. */}
      <svg className="bt-soleil" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle className="bt-plein" cx="12" cy="12" r="4" />
        <path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
      </svg>
    </button>
  )
}

/** Les couleurs d'une miniature : une fenêtre d'application en réduction. */
interface Miniature {
  fond: string
  barre: string
  bord: string
  titre: string
  panneau: string
  moi: string
  autre: string
}

/*
 * Les miniatures reprennent les couleurs des palettes (globals.css) ; celles du
 * mobile viennent de `alanya_theme.dart`. Écrites ici en clair : une miniature
 * montre un thème qui n'est PAS celui de la page, elle ne peut pas lire ses
 * variables.
 */
const MINIATURES: Record<Exclude<Theme, "system">, Miniature> = {
  light: { fond: "#F5EFE6", barre: "#FFFFFF", bord: "#EADBC8", titre: "#8A4B2B", panneau: "#FFFFFF", moi: "#8A4B2B", autre: "#EADBC8" },
  blanc: { fond: "#FFFFFF", barre: "#FFFFFF", bord: "#E5E5EA", titre: "#008B8B", panneau: "#FFFFFF", moi: "#008B8B", autre: "#EFEFEF" },
  dark: { fond: "#150D08", barre: "#1E130C", bord: "#372417", titre: "#C8895E", panneau: "#1E130C", moi: "#C8895E", autre: "#2B1B12" },
  nuit: { fond: "#0B0B18", barre: "#14142A", bord: "#2E2E52", titre: "#C56A42", panneau: "#14142A", moi: "#3B3B7A", autre: "#1E1E3D" },
  noir: { fond: "#000000", barre: "#0D0D0D", bord: "#3A3A3C", titre: "#008B8B", panneau: "#0D0D0D", moi: "#00494A", autre: "#FFFFFF" },
}

function Apercu({ m }: { m: Miniature }) {
  return (
    <div className="ts-apercu" style={{ background: m.fond, borderColor: m.bord }}>
      <div className="ts-apercu-barre" style={{ background: m.barre, borderColor: m.bord }}>
        <span style={{ background: m.bord }} />
        <span style={{ background: m.bord }} />
        <i style={{ background: m.titre }} />
      </div>
      <div className="ts-apercu-corps">
        <div className="ts-apercu-panneau" style={{ background: m.panneau, borderColor: m.bord }} />
        <div className="ts-apercu-fil">
          <b className="moi" style={{ background: m.moi }} />
          <b style={{ background: m.autre }} />
        </div>
      </div>
    </div>
  )
}

/** Système : la moitié claire et la moitié sombre que le navigateur choisira. */
function ApercuSysteme() {
  return (
    <div className="ts-apercu ts-apercu-systeme" style={{ borderColor: "var(--border-subtle)" }}>
      <div style={{ background: MINIATURES.light.fond, color: MINIATURES.light.titre }}>
        <IconeSoleil taille={14} />
      </div>
      <div style={{ background: MINIATURES.dark.fond, color: MINIATURES.dark.titre }}>
        <IconeLune taille={14} />
      </div>
    </div>
  )
}

function Svg({ taille = 18, children }: { taille?: number; children: ReactNode }) {
  return (
    <svg width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}
const IconeSoleil = ({ taille }: { taille?: number }) => (
  <Svg taille={taille}>
    <circle cx="12" cy="12" r="5" />
    <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
  </Svg>
)
const IconeLune = ({ taille }: { taille?: number }) => (
  <Svg taille={taille}>
    <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
  </Svg>
)

export function ThemeSelector() {
  const { t } = useTranslation()
  const { theme, setTheme } = useTheme()

  // Construite à chaque rendu, et non au niveau du module : un libellé traduit
  // une seule fois à l'import resterait figé dans la langue du chargement.
  const OPTIONS: { value: Theme; label: string; icon: ReactNode }[] = [
    { value: "system", label: t("s2_theme_system"), icon: <Svg><rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21l4-4 4 4M12 17v4" /></Svg> },
    { value: "light", label: t("s2_theme_light"), icon: <IconeSoleil /> },
    { value: "blanc", label: t("s2_theme_blanc"), icon: <Svg><rect x="4" y="3" width="16" height="18" rx="2" /></Svg> },
    { value: "dark", label: t("s2_theme_dark"), icon: <IconeLune /> },
    { value: "nuit", label: t("s2_theme_nuit"), icon: <Svg><path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z" /><path d="M17 3v3M15.5 4.5h3" /></Svg> },
    { value: "noir", label: t("s2_theme_noir"), icon: <Svg><circle cx="12" cy="12" r="8" fill="currentColor" /></Svg> },
  ]

  return (
    <div className="ts-grille" role="radiogroup" aria-label={t("theme")}>
      {OPTIONS.map((opt) => {
        const actif = theme === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={actif}
            className={`ts-option${actif ? " actif" : ""}`}
            onClick={() => setTheme(opt.value)}
          >
            {actif && (
              <span className="ts-coche" aria-hidden="true">
                <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round">
                  <path d="M20 6L9 17l-5-5" />
                </svg>
              </span>
            )}
            {opt.value === "system" ? <ApercuSysteme /> : <Apercu m={MINIATURES[opt.value]} />}
            <span className="ts-icone">{opt.icon}</span>
            <span className="ts-libelle">{opt.label}</span>
          </button>
        )
      })}
    </div>
  )
}
