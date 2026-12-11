import { useMemo, useState } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { useAuth } from "../../../src/components/auth-provider"
import { DeuxEtapesRequises } from "../../../src/services/auth-api"
import { useTranslation } from "../../../src/i18n"
import {
  ALANYA_NUMBER_FORMATTED_MAX_LENGTH,
  formatAlanyaNumber,
  isValidAlanyaNumber,
  normalizeAlanyaNumber,
} from "../../../src/lib/alanya-number"
import { consommeMessageDeconnexion } from "../../../src/data/session-message"
import "./login-page.css"
import { EnTetePublic, PiedPublic } from "../../../src/components/cadre-public"
import { ExplicationComptes, initiales, ListeComptes, useComptes } from "../../../src/components/comptes-liste"
import { AvatarCircle } from "../../../src/components/avatar-circle"
import { comptesPlein, MAXIMUM_COMPTES, retirerCompte, type CompteGarde } from "../../../src/services/comptes-navigateur"

function isNumberLikeIdentifier(value: string) {
  const compact = value.trim().replace(/\s+/g, "")
  return compact.length > 0 && /^[\d-]+$/.test(compact)
}

function normalizeIdentifier(value: string) {
  const compact = value.trim().replace(/\s+/g, "")
  return isNumberLikeIdentifier(compact) ? normalizeAlanyaNumber(compact) : compact
}

function formatIdentifierInput(value: string) {
  if (value.trim() === "") return ""
  return /^[\d\s-]+$/.test(value) ? formatAlanyaNumber(value).replace(/-/g, " ") : value
}

// Le backend accepte un email ou l'Alanya ID, sans longueur imposee.
function isValidIdentifier(value: string) {
  const normalized = normalizeIdentifier(value)
  return isValidAlanyaNumber(normalized) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
}

export default function LoginPage() {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const location = useLocation()
  const { login, loginAvecCode } = useAuth()
  const [showPwd, setShowPwd] = useState(false)
  const [phone, setPhone] = useState("")
  const [pwd, setPwd] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  /*
   * CONNEXION EN DEUX ÉTAPES (18/10/2026) : le mot de passe était bon, le
   * compte demande en plus un code envoyé dans l'application Alanya. Le
   * formulaire passe alors à cette seconde étape, sans recharger la page.
   */
  const [defiId, setDefiId] = useState<string | null>(null)
  const [code, setCode] = useState("")

  /**
   * Pourquoi la session precedente s'est fermee, quand ce n'est pas
   * l'utilisateur qui l'a voulu. Lu UNE FOIS au montage — la lecture l'efface —
   * pour qu'il ne reapparaisse pas a chaque retour sur cet ecran.
   *
   * `useState` avec initialiseur paresseux plutot qu'un `useEffect` : en mode
   * strict de React, un effet est joue deux fois au montage, et la seconde
   * lecture ne trouverait plus rien.
   */
  const [messageDeconnexion] = useState(() => consommeMessageDeconnexion())

  /*
   * LES COMPTES GARDÉS DANS CE NAVIGATEUR (11/12/2026). S'il y en a, la page
   * les propose d'abord ; en choisir un ne demande que son mot de passe.
   * `?compte=<clé>` arrive des Paramètres (« changer de compte ») avec le compte
   * déjà choisi ; `?autre=1`, avec le formulaire vide (« ajouter un compte »).
   */
  const comptes = useComptes()
  const [choisi, setChoisi] = useState<CompteGarde | null>(() => {
    const cle = new URLSearchParams(location.search).get("compte")
    return comptes.find((c) => c.cle === cle) ?? null
  })
  const [autre, setAutre] = useState(() => new URLSearchParams(location.search).get("autre") === "1")
  const montrerListe = !defiId && !choisi && !autre && comptes.length > 0

  const choisir = (c: CompteGarde) => {
    setChoisi(c)
    setPwd("")
    setError("")
  }

  const revenirALaListe = () => {
    setChoisi(null)
    setAutre(false)
    setPwd("")
    setError("")
  }

  const utiliserUnAutre = () => {
    if (comptesPlein()) {
      setError(t("cn_plein", { n: String(MAXIMUM_COMPTES) }))
      return
    }
    setAutre(true)
    setError("")
  }

  const dissocier = async (c: CompteGarde) => {
    if (!window.confirm(`${t("cn_dissoc_q", { nom: c.nom })}\n\n${t("cn_dissoc_corps")}`)) return
    await retirerCompte(c.cle)
  }

  const canSubmit = useMemo(() => {
    return (choisi ? true : isValidIdentifier(phone)) && pwd.length >= 4
  }, [choisi, phone, pwd])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (defiId ? !codeValide : !canSubmit) return

    const redirectTo =
      (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? "/chats"

    setError("")
    setLoading(true)

    try {
      if (defiId) {
        await loginAvecCode(defiId, code, pwd)
      } else {
        await login({ phone: choisi ? choisi.numero : normalizeIdentifier(phone), password: pwd })
      }
      // L'historique chiffré revient d'abord, sur sa propre page, avec sa
      // progression ; elle mène ensuite là où l'on voulait aller.
      navigate("/restauration", { replace: true, state: { suite: redirectTo } })
    } catch (submitError) {
      if (submitError instanceof DeuxEtapesRequises) {
        setDefiId(submitError.defiId)
        setCode("")
        return
      }
      setError(submitError instanceof Error ? submitError.message : t("x2_login_failed"))
    } finally {
      setLoading(false)
    }
  }

  const codeValide = /^\d{6}$/.test(code.replace(/\s+/g, ""))

  const revenirALaConnexion = () => {
    setDefiId(null)
    setCode("")
    setError("")
  }

  return (
    <div className="login-root">
      {/* La barre du haut porte la marque, la langue et le thème (20/11/2026). */}
      <EnTetePublic action="inscription" />
      <div className="login-corps">
      <div className="left-panel">
        <div className="left-body">
          <h1 className="left-heading">{t("login_heading")}</h1>
          <p className="left-sub">{t("login_left_sub")}</p>
        </div>

        <div className="stat-row">
          <div>
            <div className="stat-num">{t("login_stat_messages")}</div>
            <div className="stat-lbl">{t("login_stat_messages_sub")}</div>
          </div>
          <div>
            <div className="stat-num">{t("login_stat_calls")}</div>
            <div className="stat-lbl">{t("login_stat_calls_sub")}</div>
          </div>
          <div>
            <div className="stat-num">{t("login_stat_status")}</div>
            <div className="stat-lbl">{t("login_stat_status_sub")}</div>
          </div>
        </div>
      </div>

      <div className="right-panel">
        <form className="form-card" onSubmit={handleSubmit}>
          <div className="form-pretitle">{t("login_pretitle")}</div>
          <h2 className="form-title">{montrerListe ? t("cn_titre") : t("login_back")}</h2>
          <p className="form-subtitle">{montrerListe ? t("cn_deconnecte") : t("login_subtitle")}</p>

          {/* Sans ce bandeau, quelqu'un ejecte parce que son compte vient
              d'etre ouvert ailleurs retrouve l'ecran de connexion sans la
              moindre explication — et le prend pour une panne. Ton neutre, et
              non « danger » : ce n'est pas une erreur de sa part. */}
          {messageDeconnexion ? (
            <div
              style={{
                marginBottom: 16,
                border: "1px solid color-mix(in srgb, var(--accent) 30%, transparent)",
                background: "color-mix(in srgb, var(--accent) 12%, transparent)",
                borderRadius: 10,
                padding: "10px 12px",
                fontSize: "0.75rem",
              }}
            >
              {messageDeconnexion}
            </div>
          ) : null}

          {error ? (
            <div
              style={{
                marginBottom: 16,
                border: "1px solid var(--danger-border, #ef444430)",
                background: "var(--danger-dim, #ef444415)",
                color: "var(--danger, #ef4444)",
                borderRadius: 10,
                padding: "10px 12px",
                fontSize: "0.75rem",
              }}
            >
              {error}
            </div>
          ) : null}

          {defiId ? (
            <>
              <h3 className="form-title" style={{ fontSize: "1.125rem", marginTop: 4 }}>
                {t("dx_titre")}
              </h3>
              <p className="form-subtitle">{t("dx_corps")}</p>
              <div className="field">
                <input
                  id="code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder=" "
                  autoFocus
                  maxLength={7}
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/[^\d\s]/g, ""))}
                  style={{ letterSpacing: 6, fontSize: "1.25rem", fontWeight: 600 }}
                />
                <label htmlFor="code">{t("dx_code")}</label>
              </div>
              <p className="form-subtitle" style={{ fontSize: "0.75rem" }}>
                {t("dx_validite")}
              </p>
              <button type="submit" className="btn-submit" disabled={loading || !codeValide}>
                {loading ? (
                  <>
                    <div className="spinner" /> {t("signing_in")}
                  </>
                ) : (
                  <>{t("dx_valider")}</>
                )}
              </button>
              <p className="signup-txt">
                <button type="button" className="forgot-link" onClick={revenirALaConnexion}
                  style={{ background: "none", border: 0, cursor: "pointer" }}>
                  {t("dx_retour")}
                </button>
              </p>
            </>
          ) : montrerListe ? (
            <>
              <ListeComptes comptes={comptes} onChoisir={choisir} onDissocier={dissocier} />
              <button type="button" className="btn-submit" onClick={utiliserUnAutre}>
                {t("cn_autre")}
              </button>
              <p className="signup-txt">
                {t("no_account")}{" "}
                <Link to="/signup" className="signup-link">
                  {t("create_account")}
                </Link>
              </p>
              <ExplicationComptes />
            </>
          ) : (
          <>
          {choisi ? (
            <div className="comptes-entete">
              <AvatarCircle
                avatar={choisi.avatar}
                initials={initiales(choisi.nom)}
                className="comptes-avatar"
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{choisi.nom}</div>
                <div style={{ fontSize: "0.75rem", color: "var(--text-faint)" }}>
                  {t("cn_mdp_de", { nom: choisi.nom })}
                </div>
              </div>
            </div>
          ) : (
          <div className="field">
            <input
              id="phone"
              type="text"
              placeholder=" "
              value={phone}
              onChange={(event) => setPhone(formatIdentifierInput(event.target.value))}
              required
              autoComplete="username"
              maxLength={
                isNumberLikeIdentifier(phone) ? ALANYA_NUMBER_FORMATTED_MAX_LENGTH : undefined
              }
            />
            <label htmlFor="phone">{t("email_or_id")}</label>
          </div>
          )}

          <div className="field">
            <input
              id="password"
              autoFocus={Boolean(choisi)}
              type={showPwd ? "text" : "password"}
              placeholder=" "
              value={pwd}
              onChange={(event) => setPwd(event.target.value)}
              required
              autoComplete="current-password"
              style={{ paddingRight: 52 }}
            />
            <label htmlFor="password">{t("password")}</label>
            <button
              type="button"
              className="pwd-toggle"
              onClick={() => setShowPwd((value) => !value)}
              aria-label={showPwd ? t("hide") : t("show")}
            >
              {showPwd ? t("hide") : t("show")}
            </button>
          </div>

          <div className="forgot-row">
            <Link to="/forgot-password" className="forgot-link">
              {t("forgot_password")}
            </Link>
          </div>

          <button type="submit" className="btn-submit" disabled={loading || !canSubmit}>
            {loading ? (
              <>
                <div className="spinner" /> {t("signing_in")}
              </>
            ) : (
              <>{t("login_pretitle")}</>
            )}
          </button>

          {comptes.length > 0 ? (
            <p className="signup-txt">
              <button type="button" className="forgot-link" onClick={revenirALaListe}
                style={{ background: "none", border: 0, cursor: "pointer" }}>
                {choisi ? t("cn_choisir") : t("cn_titre")}
              </button>
            </p>
          ) : (
          <p className="signup-txt">
            {t("no_account")}{" "}
            <Link to="/signup" className="signup-link">
              {t("create_account")}
            </Link>
          </p>
          )}
          </>
          )}
        </form>
      </div>
      </div>
      <PiedPublic />
    </div>
  )
}
