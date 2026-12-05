import { useState, type FormEvent } from "react"
import { useTranslation } from "../i18n"
import { confirmerAjoutEmail, demanderAjoutEmail } from "../services/auth-api"
import "./fenetre-email.css"

/**
 * AJOUTER OU CHANGER SON ADRESSE E-MAIL (05/12/2026, demande du user), le
 * parcours du mobile en deux étapes :
 *   1. le mot de passe actuel et la nouvelle adresse — le serveur envoie un
 *      code à six chiffres à cette adresse ;
 *   2. le code reçu, qui écrit l'adresse sur le compte.
 * L'adresse n'est jamais écrite sans ce code : une faute de frappe ne peut
 * pas rendre le compte irrécupérable.
 */
export function FenetreEmail({
  emailActuel,
  onFermer,
  onTermine,
}: {
  emailActuel: string | null
  onFermer: () => void
  onTermine: (email: string) => void
}) {
  const { t } = useTranslation()
  const [etape, setEtape] = useState<"adresse" | "code">("adresse")
  const [motDePasse, setMotDePasse] = useState("")
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const changement = Boolean(emailActuel)

  const message = (e: unknown) => (e instanceof Error && e.message ? e.message : t("server_unreachable"))

  async function envoyer(e: FormEvent) {
    e.preventDefault()
    const adresse = email.trim()
    if (!motDePasse || !adresse || enCours) return
    setEnCours(true)
    setErreur(null)
    try {
      await demanderAjoutEmail(adresse, motDePasse)
      setEmail(adresse)
      setEtape("code")
    } catch (err) {
      setErreur(message(err))
    } finally {
      setEnCours(false)
    }
  }

  async function confirmer(e: FormEvent) {
    e.preventDefault()
    if (code.trim().length < 6 || enCours) return
    setEnCours(true)
    setErreur(null)
    try {
      await confirmerAjoutEmail(email, code.trim())
      onTermine(email)
    } catch (err) {
      setErreur(message(err))
    } finally {
      setEnCours(false)
    }
  }

  return (
    <div className="fe-voile" onClick={onFermer}>
      <div
        className="fe-carte"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fe-titre"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="fe-titre" className="fe-titre">
          {changement ? t("change_email_title") : t("add_email_title")}
        </h2>

        {etape === "adresse" ? (
          <form onSubmit={envoyer}>
            <p className="fe-texte">{changement ? t("change_email_body") : t("add_email_body")}</p>
            {changement && <p className="fe-actuelle">{emailActuel}</p>}
            <label className="fe-champ">
              <span>{t("current_password")}</span>
              <input
                type="password"
                autoComplete="current-password"
                value={motDePasse}
                onChange={(e) => setMotDePasse(e.target.value)}
                autoFocus
              />
              <small>{t("email_password_prompt")}</small>
            </label>
            <label className="fe-champ">
              <span>{t("set_email_address")}</span>
              <input
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            {erreur && <p className="fe-erreur" role="alert">{erreur}</p>}
            <div className="fe-boutons">
              <button type="button" className="fe-secondaire" onClick={onFermer}>
                {t("cancel")}
              </button>
              <button type="submit" className="fe-principal" disabled={!motDePasse || !email.trim() || enCours}>
                {t("pf_envoyer_code")}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={confirmer}>
            <p className="fe-texte">{t("code_sent_to", { email })}</p>
            <label className="fe-champ">
              <span>{t("enter_code")}</span>
              <input
                className="fe-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                autoFocus
              />
            </label>
            {erreur && <p className="fe-erreur" role="alert">{erreur}</p>}
            <div className="fe-boutons">
              <button type="button" className="fe-secondaire" onClick={onFermer}>
                {t("cancel")}
              </button>
              <button type="submit" className="fe-principal" disabled={code.trim().length < 6 || enCours}>
                {t("pf_confirmer")}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
