import { useTranslation } from "../i18n"
import "./bandeau-mains.css"

/**
 * QUI DEMANDE LA PAROLE, EN UNE LIGNE (28/12/2026), comme sur le mobile.
 *
 * La pastille posee sur la vignette, tout en bas de la salle, passait
 * inapercue. Cette ligne est toujours au meme endroit, en haut, et disparait
 * des qu'aucune main n'est levee.
 *
 * `noms` : les autres, dans l'ordre de la salle. `moi` : ma main est levee.
 * `flottant` : posee sur l'image, quand le cadre est en plein ecran.
 */
export function BandeauMains({
  noms,
  moi,
  flottant = false,
}: {
  noms: string[]
  moi: boolean
  flottant?: boolean
}) {
  const { t } = useTranslation()
  const nombre = noms.length + (moi ? 1 : 0)
  if (nombre === 0) return null

  // Moi en dernier : la ligne sert a voir qui attend, pas a se relire.
  const texte =
    nombre > 1
      ? t("meet_hands_raised", {
          n: nombre,
          noms: [...noms, ...(moi ? [t("l2_me")] : [])].join(", "),
        })
      : moi
        ? t("meet_hand_you")
        : t("meet_hand_other", { nom: noms[0] })

  return (
    <div className={`bandeau-mains${flottant ? " flottant" : ""}`} role="status" title={texte}>
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M7 11V5a1.5 1.5 0 0 1 3 0v5V3a1.5 1.5 0 0 1 3 0v7V5a1.5 1.5 0 0 1 3 0v7V8a1.5 1.5 0 0 1 3 0v6a7 7 0 0 1-14 0v-3Z" />
      </svg>
      <span>{texte}</span>
    </div>
  )
}
