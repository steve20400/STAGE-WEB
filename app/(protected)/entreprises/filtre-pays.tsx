import { useEffect, useRef, useState } from "react"
import { DrapeauPays } from "../../../src/components/drapeau-pays"
import type { PaysAnnuaire } from "../../../src/services/entreprises-service"

/**
 * LE FILTRE PAR PAYS DE L'ANNUAIRE DES ENTREPRISES, AVEC LES DRAPEAUX
 * (23/12/2026, demande du user : « le filtrage par pays n'a pas de drapeau
 * devant le nom des pays »).
 *
 * 🔴 POURQUOI PLUS DE `<select>` NATIF. Il était posé, invisible, sur la
 * pastille : une liste native ne peut afficher que du texte, donc aucun
 * drapeau. Celle-ci est une liste « maison » qui en reprend le comportement :
 *  - bouton `aria-haspopup="listbox"` / `aria-expanded`, liste `role="listbox"`
 *    et options `role="option"` + `aria-selected` pour le lecteur d'écran ;
 *  - clavier : Entrée, Espace ou flèche bas ouvrent ; flèches haut/bas, Début
 *    et Fin déplacent ; Entrée choisit ; Échap ferme et rend le focus ;
 *  - un clic hors de la liste la ferme.
 *
 * Toujours PAS d'option « tous les pays » : le serveur n'a que « le mien »
 * (`null`) ou « celui-ci ».
 */
export function FiltrePays({
  pays,
  choisi,
  libelleMien,
  libelle,
  onChoisir,
}: {
  pays: PaysAnnuaire[]
  choisi: number | null
  libelleMien: string
  libelle: string
  onChoisir: (idPays: number | null) => void
}) {
  const [ouvert, setOuvert] = useState(false)
  const [actif, setActif] = useState(0)
  const racine = useRef<HTMLDivElement | null>(null)
  const bouton = useRef<HTMLButtonElement | null>(null)
  const liste = useRef<HTMLUListElement | null>(null)

  // L'option 0 est « mon pays » ; les suivantes, les pays de la liste.
  const options: { idPays: number | null; nom: string; iso2: string | null }[] = [
    { idPays: null, nom: libelleMien, iso2: null },
    ...pays.map((p) => ({ idPays: p.idPays, nom: p.libelle, iso2: p.iso2 ?? null })),
  ]
  const indexChoisi = Math.max(0, options.findIndex((o) => o.idPays === choisi))
  const paysChoisi = pays.find((p) => p.idPays === choisi)

  useEffect(() => {
    if (!ouvert) return
    const dehors = (e: MouseEvent) => {
      if (racine.current && !racine.current.contains(e.target as Node)) setOuvert(false)
    }
    document.addEventListener("mousedown", dehors)
    return () => document.removeEventListener("mousedown", dehors)
  }, [ouvert])

  // L'option active reste visible quand on la déplace au clavier.
  useEffect(() => {
    if (!ouvert) return
    const el = liste.current?.querySelector<HTMLElement>(`[data-index="${actif}"]`)
    el?.scrollIntoView({ block: "nearest" })
  }, [ouvert, actif])

  const ouvrir = () => {
    setActif(indexChoisi)
    setOuvert(true)
    requestAnimationFrame(() => liste.current?.focus())
  }
  const fermer = (rendreFocus = true) => {
    setOuvert(false)
    if (rendreFocus) bouton.current?.focus()
  }
  const choisir = (i: number) => {
    const o = options[i]
    if (o) onChoisir(o.idPays)
    fermer()
  }

  const clavierListe = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault()
        setActif((i) => Math.min(options.length - 1, i + 1))
        break
      case "ArrowUp":
        e.preventDefault()
        setActif((i) => Math.max(0, i - 1))
        break
      case "Home":
        e.preventDefault()
        setActif(0)
        break
      case "End":
        e.preventDefault()
        setActif(options.length - 1)
        break
      case "Enter":
      case " ":
        e.preventDefault()
        choisir(actif)
        break
      case "Escape":
        e.preventDefault()
        fermer()
        break
      case "Tab":
        fermer(false)
        break
    }
  }

  return (
    <div className="ent-pays-filtre" ref={racine}>
      <button
        ref={bouton}
        type="button"
        className={`ent-pays${choisi !== null ? " actif" : ""}`}
        title={libelle}
        aria-label={`${libelle} : ${paysChoisi?.libelle ?? libelleMien}`}
        aria-haspopup="listbox"
        aria-expanded={ouvert}
        onClick={() => (ouvert ? fermer() : ouvrir())}
        onKeyDown={(e) => {
          if (!ouvert && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault()
            ouvrir()
          }
        }}
      >
        {/* Le drapeau du pays retenu ; le globe pour « mon pays ». */}
        <DrapeauPays iso2={paysChoisi?.iso2 ?? null} taille={18} />
        <span className="ent-pays-nom">{paysChoisi?.libelle ?? libelleMien}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {ouvert ? (
        <ul
          ref={liste}
          className="ent-pays-liste"
          role="listbox"
          tabIndex={-1}
          aria-label={libelle}
          aria-activedescendant={`ent-pays-opt-${actif}`}
          onKeyDown={clavierListe}
        >
          {options.map((o, i) => (
            <li
              key={o.idPays ?? "mien"}
              id={`ent-pays-opt-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === indexChoisi}
              className={`${i === actif ? "actif" : ""}${i === indexChoisi ? " choisi" : ""}`}
              onMouseEnter={() => setActif(i)}
              onClick={() => choisir(i)}
            >
              <DrapeauPays iso2={o.iso2} taille={22} />
              <span className="ent-pays-option-nom">{o.nom}</span>
              {/* La coche dit le choix courant ; la couleur seule ne suffit pas. */}
              {i === indexChoisi ? (
                <svg className="ent-pays-coche" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
