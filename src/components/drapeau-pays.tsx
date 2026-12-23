import "flag-icons/css/flag-icons.min.css"

/**
 * LE DRAPEAU D'UN PAYS, EN IMAGE (23/12/2026, demande du user).
 *
 * 🔴 PAS D'ÉMOJI. `drapeau()` (pays-service) compose deux « indicateurs
 * régionaux » Unicode : Windows n'a pas de police pour eux et affiche « CM »
 * en deux lettres, et un émoji ne sert pas de pictogramme d'interface. Ici,
 * c'est l'image SVG de `flag-icons` — la même collection que le paquet
 * `country_flags` du mobile : les mêmes drapeaux des deux côtés.
 *
 * Chaque drapeau est un fichier à part, chargé seulement s'il est affiché.
 *
 * Purement décoratif (`aria-hidden`) : le nom du pays est toujours écrit à
 * côté. Sans code connu, un globe neutre garde l'alignement.
 */
export function DrapeauPays({ iso2, taille = 20 }: { iso2?: string | null; taille?: number }) {
  const code = (iso2 ?? "").trim().toLowerCase()
  const hauteur = Math.round((taille * 3) / 4)
  if (!/^[a-z]{2}$/.test(code)) {
    return (
      <svg
        width={taille}
        height={hauteur}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        aria-hidden="true"
        style={{ flexShrink: 0, opacity: 0.7 }}
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
      </svg>
    )
  }
  return (
    <span
      className={`fi fi-${code}`}
      aria-hidden="true"
      style={{
        width: taille,
        height: hauteur,
        lineHeight: `${hauteur}px`,
        flexShrink: 0,
        borderRadius: 3,
        backgroundSize: "cover",
        boxShadow: "0 0 0 1px rgb(0 0 0 / 0.08)",
      }}
    />
  )
}
