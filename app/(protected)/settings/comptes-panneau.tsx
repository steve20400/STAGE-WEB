/**
 * PARAMÈTRES → COMPTES SUR CE NAVIGATEUR (11/12/2026).
 *
 * Changer de compte : la session se ferme (le compte reste gardé), puis la page
 * de connexion s'ouvre avec l'autre compte déjà choisi — seul son mot de passe
 * est demandé (et le code, si ce compte exige la double vérification sur le
 * web : une règle du serveur, qu'on ne contourne pas).
 *
 * ⚠️ PAR UN RECHARGEMENT COMPLET (`location.assign`) et non une navigation :
 * l'état en mémoire du chiffrement (coffre, fils, clés de groupe) repart de
 * zéro. Rien du compte quitté ne peut se mêler au suivant.
 */
import { useAuth } from "../../../src/components/auth-provider"
import { ExplicationComptes, ListeComptes, useComptes } from "../../../src/components/comptes-liste"
import { useTranslation } from "../../../src/i18n"
import {
  comptesPlein,
  MAXIMUM_COMPTES,
  retirerCompte,
  type CompteGarde,
} from "../../../src/services/comptes-navigateur"

function allerA(chemin: string) {
  window.location.assign(`${import.meta.env.BASE_URL}${chemin}`)
}

export function PanneauComptes() {
  const { t } = useTranslation()
  const { user, logout, quitterCeNavigateur } = useAuth()
  const comptes = useComptes()
  const ouvert =
    comptes.find((c) => (user?.id && c.id === user.id) || c.numero === user?.phone)?.cle ?? null

  const choisir = async (c: CompteGarde) => {
    await logout()
    allerA(`login?compte=${encodeURIComponent(c.cle)}`)
  }

  const ajouter = async () => {
    if (comptesPlein()) {
      window.alert(t("cn_plein", { n: String(MAXIMUM_COMPTES) }))
      return
    }
    await logout()
    allerA("login?autre=1")
  }

  const dissocier = async (c: CompteGarde) => {
    const estOuvert = c.cle === ouvert
    const corps = estOuvert ? t("cn_dissoc_ouvert_corps") : t("cn_dissoc_corps")
    if (!window.confirm(`${t("cn_dissoc_q", { nom: c.nom })}\n\n${corps}`)) return
    if (estOuvert) {
      await quitterCeNavigateur()
      allerA("login")
    } else {
      await retirerCompte(c.cle)
    }
  }

  return (
    <>
      <div className="s-page-title">{t("cn_titre")}</div>
      <p className="s-page-sub">{t("cn_sous_titre")}</p>
      <div className="s-card">
        <ListeComptes comptes={comptes} ouvert={ouvert} onChoisir={choisir} onDissocier={dissocier} />
        <button type="button" className="btn-save" onClick={ajouter}>
          {t("cn_ajouter")}
        </button>
        <ExplicationComptes />
      </div>
    </>
  )
}
