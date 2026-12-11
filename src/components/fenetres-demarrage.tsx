import { useEffect, useState } from "react"
import { useAuth } from "./auth-provider"
import { useTranslation } from "../i18n"
import { getCallState } from "../services/call-manager"
import { fetchDemarrage, marquerFenetreVue, type BoutonFenetre, type FenetreServie } from "../services/demarrage-service"
import "./confirmation.css"

/**
 * LES FENÊTRES DE LA CONSOLE, ET LA VERSION MINIMALE DU SITE (09/12/2026).
 *
 * Une fois par chargement du site, après la connexion : `GET /api/app/demarrage`.
 *  - Version du site sous le minimum de la console : on recharge la page, une
 *    seule fois pour ce minimum (un rechargement qui ne suffirait pas, par un
 *    cache tenace, ne doit pas tourner en boucle).
 *  - Les fenêtres : l'une après l'autre. Une fenêtre fermée est notée vue ;
 *    « une seule fois » ne revient alors sur aucun appareil du compte.
 *
 * ⚠️ JAMAIS PENDANT UN APPEL, ni par-dessus une autre fenêtre : on attend.
 */
const CLE_RECHARGEMENT = "alanya-rechargement-version"
const ATTENTE_MS = 10_000

function appelEnCours(): boolean {
  const etat = getCallState()
  return Boolean(etat.activeCallId || etat.incoming)
}

function autreFenetreOuverte(): boolean {
  return document.querySelector(".pseudo-gate-overlay, .confirmation-voile") !== null
}

export function FenetresDemarrage() {
  const { user } = useAuth()
  const { t } = useTranslation()
  const [file, setFile] = useState<FenetreServie[]>([])
  const [visible, setVisible] = useState(false)
  const moi = user?.id ?? null

  useEffect(() => {
    if (!moi) return
    let annule = false
    fetchDemarrage()
      .then((d) => {
        if (annule) return
        if (d.miseAJour.etat === "obligatoire") {
          const deja = sessionStorage.getItem(CLE_RECHARGEMENT)
          const marque = String(d.miseAJour.buildMin ?? "")
          if (deja !== marque) {
            sessionStorage.setItem(CLE_RECHARGEMENT, marque)
            window.location.reload()
            return
          }
        }
        setFile(d.fenetres)
      })
      .catch(() => undefined)
    return () => {
      annule = true
    }
  }, [moi])

  // Attendre un moment calme pour ouvrir la première fenêtre.
  useEffect(() => {
    if (file.length === 0 || visible) return
    const essayer = () => {
      if (appelEnCours() || autreFenetreOuverte()) return false
      setVisible(true)
      return true
    }
    if (essayer()) return
    const minuterie = window.setInterval(() => {
      if (essayer()) window.clearInterval(minuterie)
    }, ATTENTE_MS)
    return () => window.clearInterval(minuterie)
  }, [file, visible])

  const courante = visible ? file[0] : undefined
  if (!courante) return null

  const fermer = () => {
    void marquerFenetreVue(courante.id).catch(() => undefined)
    setVisible(false)
    setFile((f) => f.slice(1))
  }

  /*
   * UN OU DEUX BOUTONS (11/12/2026), jumeau du téléphone : le premier en plein
   * à droite, le second à sa gauche. Un seul bouton qui n'est pas « fermer » :
   * « Fermer » est ajouté d'office, comme avant.
   */
  const boutons = courante.boutons?.length ? courante.boutons : [courante.bouton]
  const [premier, second] = boutons

  const agir = (b: BoutonFenetre) => {
    if (b.action === "lien" && b.lien) {
      window.open(b.lien, "_blank", "noopener,noreferrer")
      fermer()
      return
    }
    if (b.action === "mise_a_jour") {
      // Sur le site, « mettre à jour », c'est charger la dernière version.
      void marquerFenetreVue(courante.id)
        .catch(() => undefined)
        .finally(() => window.location.reload())
      return
    }
    fermer()
  }

  const libelleDe = (b: BoutonFenetre, secondaire = false) =>
    b.libelle ||
    (b.action === "lien"
      ? t("app_fenetre_ouvrir")
      : b.action === "mise_a_jour"
        ? t("app_fenetre_mettre_a_jour")
        : secondaire
          ? t("arch_plus_tard")
          : t("app_fenetre_ok"))

  return (
    <div className="confirmation-voile">
      <div
        className="confirmation-boite"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fenetre-demarrage-titre"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="fenetre-demarrage-titre">{courante.titre}</h2>
        {courante.texte
          .split(/\n+/)
          .filter((p) => p.trim())
          .map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        <div className="confirmation-actions">
          {second ? (
            <button type="button" onClick={() => agir(second)}>
              {libelleDe(second, true)}
            </button>
          ) : premier.action !== "fermer" ? (
            <button type="button" onClick={fermer}>
              {t("app_fenetre_fermer")}
            </button>
          ) : null}
          <button type="button" className="principal" autoFocus onClick={() => agir(premier)}>
            {libelleDe(premier)}
          </button>
        </div>
      </div>
    </div>
  )
}
