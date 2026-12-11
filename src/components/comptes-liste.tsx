/**
 * LA LISTE DES COMPTES GARDÉS DANS CE NAVIGATEUR (11/12/2026) — sur la page de
 * connexion et dans les Paramètres. Jumelle de `comptes_telephone_screen.dart`.
 *
 * 🔴 « DISSOCIER » DEVANT CHAQUE COMPTE, et une phrase qui le distingue de la
 * déconnexion : après la déconnexion, le compte reste ici ; dissocier le retire.
 */
import { useEffect, useState } from "react"
import { useTranslation } from "../i18n"
import { formatAlanyaNumber } from "../lib/alanya-number"
import { listeComptes, surChangementComptes, type CompteGarde } from "../services/comptes-navigateur"
import { AvatarCircle } from "./avatar-circle"
import "./comptes-liste.css"

/** La liste, tenue à jour quand elle change (ici ou dans un autre onglet). */
export function useComptes(): CompteGarde[] {
  const [comptes, setComptes] = useState(listeComptes)
  useEffect(() => {
    const relire = () => setComptes(listeComptes())
    const arreter = surChangementComptes(relire)
    window.addEventListener("storage", relire)
    return () => {
      arreter()
      window.removeEventListener("storage", relire)
    }
  }, [])
  return comptes
}

export function initiales(nom: string) {
  return (
    nom
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((m) => m[0]!.toUpperCase())
      .join("") || "?"
  )
}

export function ListeComptes({
  comptes,
  ouvert,
  onChoisir,
  onDissocier,
}: {
  comptes: CompteGarde[]
  /** La clé du compte ouvert, marqué et non cliquable. */
  ouvert?: string | null
  onChoisir: (c: CompteGarde) => void
  onDissocier: (c: CompteGarde) => void
}) {
  const { t } = useTranslation()
  return (
    <ul className="comptes-liste">
      {comptes.map((c) => {
        const estOuvert = c.cle === ouvert
        return (
          <li key={c.cle} className={`comptes-ligne${estOuvert ? " ouvert" : ""}`}>
            <button
              type="button"
              className="comptes-choix"
              disabled={estOuvert}
              onClick={() => onChoisir(c)}
            >
              <AvatarCircle avatar={c.avatar} initials={initiales(c.nom)} className="comptes-avatar" />
              <span className="comptes-texte">
                <span className="comptes-nom">{c.nom}</span>
                <span className="comptes-sous">
                  {estOuvert ? t("cn_ouvert") : formatAlanyaNumber(c.numero).replace(/-/g, " ")}
                </span>
              </span>
            </button>
            <button type="button" className="comptes-dissocier" onClick={() => onDissocier(c)}>
              {t("cn_dissocier")}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** La phrase qui distingue la déconnexion de « Dissocier ». */
export function ExplicationComptes() {
  const { t } = useTranslation()
  return (
    <p className="comptes-explication">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="16" x2="12" y2="12" />
        <line x1="12" y1="8" x2="12.01" y2="8" />
      </svg>
      <span>{t("cn_explication")}</span>
    </p>
  )
}
