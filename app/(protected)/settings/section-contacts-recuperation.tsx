import { useEffect, useState } from "react"
import { useTranslation } from "../../../src/i18n"
import { lireCoffre } from "../../../src/services/e2ee-sauvegarde"
import { ContactsRecuperation } from "./contacts-recuperation"

/**
 * L'ÉCRAN « CONTACTS DE RÉCUPÉRATION » DES PARAMÈTRES (05/12/2026).
 *
 * Il réutilise tel quel `ContactsRecuperation`, qui vivait au fond de la
 * sauvegarde chiffrée : rien du chiffrement ne change, seule la porte d'entrée
 * est nouvelle. Les parts confiées aux contacts sont tirées du secret de la
 * sauvegarde : sans sauvegarde active, l'écran le dit et renvoie l'activer,
 * plutôt que de proposer un choix qui échouerait.
 */
export function SectionContactsRecuperation({ onActiverSauvegarde }: { onActiverSauvegarde: () => void }) {
  const { t } = useTranslation()
  const [active, setActive] = useState<boolean | null>(null)

  useEffect(() => {
    let annule = false
    void lireCoffre()
      .then(({ serrures }) => {
        if (!annule) setActive(serrures.length > 0)
      })
      .catch(() => {
        if (!annule) setActive(false)
      })
    return () => {
      annule = true
    }
  }, [])

  if (active === null) return null
  if (active) {
    return (
      <div className="s-card">
        <ContactsRecuperation />
      </div>
    )
  }
  return (
    <div className="s-card">
      <p className="s-hint" style={{ marginBottom: 14 }}>
        {t("recup_sauvegarde_requise")}
      </p>
      <button type="button" className="btn-save" onClick={onActiverSauvegarde}>
        {t("e2ee_sauv_titre")}
      </button>
    </div>
  )
}
