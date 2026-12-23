import { useEffect, useMemo, useRef, useState } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { useAuth } from "../../../src/components/auth-provider"
import { prendreCodeRecuperationInscription, requestRegistrationOtp } from "../../../src/services/auth-api"
import { formatAlanyaNumber } from "../../../src/lib/alanya-number"
import {
  commencerFinInscription,
  terminerFinInscription,
} from "../../../src/services/fin-inscription"
import { restaurationEnAttente } from "../../../src/services/restauration-en-attente"
import { retenirCodePourSauvegarde } from "../../../src/services/e2ee-sauvegarde"
import { drapeau, listerPays, type Pays } from "../../../src/services/pays-service"
import { formaterPendantSaisie, saisieTelephone } from "../../../src/services/saisie-telephone"
import { useTranslation } from "../../../src/i18n"
import "./signup-page.css"
import { EnTetePublic, PiedPublic } from "../../../src/components/cadre-public"
import { nomPersonneValide } from "../../../src/lib/nom-personne"

// Etape 4 : le CODE DE RECUPERATION, pour une inscription sans adresse. Elle
// n'existe pas dans le parcours avec adresse, ou l'etape 3 (le code recu par
// courriel) mene directement a l'application.
type Step = 1 | 2 | 3 | 4

interface FormData {
  name: string
  phone: string
  /**
   * Identifiant de la table `pays`. `null` tant que rien n'est choisi.
   *
   * ⚠️ Il vient de `GET /api/pays`, JAMAIS d'une liste locale. Le web en portait
   * une, codée en dur et fausse (`src/data/countries.ts` : « 1 = Cameroun »
   * quand la table dit « 1 = Afrique du Sud »).
   */
  idPays: number | null
  email: string
  password: string
  confirm: string
}

const OTP_LEN = 6

function validEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

function passwordStrength(pwd: string) {
  let score = 0
  if (pwd.length >= 8) score += 1
  if (/[A-Z]/.test(pwd)) score += 1
  if (/[0-9]/.test(pwd)) score += 1
  if (/[^A-Za-z0-9]/.test(pwd)) score += 1
  if (pwd.length >= 12) score += 1

  // La cle de traduction, pas le libelle : la force du mot de passe se dit dans
  // la langue de l'utilisateur comme le reste de l'ecran.
  const levels = [
    { cle: "strength_very_weak", color: "var(--danger)" },
    { cle: "strength_weak", color: "#f97316" },
    { cle: "strength_medium", color: "#eab308" },
    { cle: "strength_good", color: "#84cc16" },
    { cle: "strength_strong", color: "var(--success)" },
    { cle: "strength_very_strong", color: "var(--accent)" },
  ] as const

  return { score, ...levels[Math.min(5, score)] }
}

function StepHeader({
  step,
  title,
  subtitle,
}: {
  step: Step
  title: React.ReactNode
  subtitle: React.ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className="step-head">
      <div className="step-pre">{t("signup_step", { n: step })}</div>
      <h1 className="step-title">{title}</h1>
      <p className="step-sub">{subtitle}</p>
    </div>
  )
}

function OtpInput({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) {
  const refs = useRef<Array<HTMLInputElement | null>>([])

  return (
    <div className="otp-inputs">
      {Array.from({ length: OTP_LEN }, (_, index) => (
        <input
          key={index}
          ref={(el) => {
            refs.current[index] = el
          }}
          className="otp-digit"
          type="text"
          inputMode="numeric"
          maxLength={1}
          value={value[index]}
          onChange={(event) => {
            const digit = event.target.value.replace(/\D/g, "").slice(-1)
            const next = [...value]
            next[index] = digit
            onChange(next)
            if (digit && index < OTP_LEN - 1) refs.current[index + 1]?.focus()
          }}
          onKeyDown={(event) => {
            if (event.key === "Backspace" && !value[index] && index > 0) {
              refs.current[index - 1]?.focus()
            }
          }}
        />
      ))}
    </div>
  )
}

export default function SignUpPage() {
  const navigate = useNavigate()
  const location = useLocation()
  /*
   * Où aller une fois le compte créé. Par défaut les discussions ; l'espace
   * développeur passe ici sa console (07/11/2026) : « Créer un compte
   * développeur » suit EXACTEMENT cette inscription, puis y revient pour créer
   * l'enseigne. Même convention que la page de connexion (`state.from`).
   */
  const destination =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? "/chats"
  const { t } = useTranslation()
  const { register, registerWithoutEmail } = useAuth()

  const [step, setStep] = useState<Step>(1)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  const [form, setForm] = useState<FormData>({
    name: "",
    phone: "",
    idPays: null,
    email: "",
    password: "",
    confirm: "",
  })

  const [showPwd, setShowPwd] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const [otpDigits, setOtpDigits] = useState<string[]>(Array(OTP_LEN).fill(""))
  const [demoOtp, setDemoOtp] = useState("")
  /** Le code de recuperation, une fois emis. Vide dans le parcours avec adresse. */
  const [codeRecuperation, setCodeRecuperation] = useState("")
  /**
   * Inscription AVEC adresse (28/11/2026) : l'adresse reprend le compte, le
   * code sert surtout aux messages — l'écran de fin le dit autrement.
   */
  const [avecAdresse, setAvecAdresse] = useState(false)
  /**
   * L'Alanya ID attribue au compte, rappele avec le code de recuperation.
   *
   * 🔴 IL EST INDISPENSABLE A LA REPRISE, et il manquait ici : la
   * reinitialisation par code exige le code ET l'Alanya ID depuis le durcissement
   * du 25/08/2026. Sans ce rappel, le web remettait un code de recuperation a
   * quelqu'un qui n'apprenait nulle part le second element qu'on lui redemandera
   * — le mobile, lui, l'affichait deja.
   */
  const [alanyaId, setAlanyaId] = useState("")
  const [codeNote, setCodeNote] = useState(false)
  // Ce qu'on vient de copier, pour le dire sur le bouton (comme le mobile).
  const [copie, setCopie] = useState<"numero" | "code" | null>(null)
  const copier = (valeur: string, quoi: "numero" | "code") => {
    void navigator.clipboard?.writeText(valeur)
    setCopie(quoi)
  }
  /**
   * Parcours SANS adresse, choisi a l'etape 1.
   *
   * ⚠️ Un etat, et non une simple navigation : l'etape 2 doit savoir QUEL
   * bouton presenter. Sans lui, elle afficherait « creer le compte » (qui
   * exige une adresse) a quelqu'un qui vient justement d'y renoncer.
   */
  const [sansEmail, setSansEmail] = useState(false)
  const [pays, setPays] = useState<Pays[]>([])

  /**
   * La case « J'accepte les conditions… » (23/12/2026), décochée au départ :
   * l'accord est un geste. Elle vaut pour les deux chemins d'inscription,
   * avec et sans adresse.
   */
  const [conditionsAcceptees, setConditionsAcceptees] = useState(false)
  const [erreurConditions, setErreurConditions] = useState(false)
  const champTelephone = useRef<HTMLInputElement | null>(null)
  const [countdown, setCountdown] = useState(0)

  const strength = useMemo(() => passwordStrength(form.password), [form.password])
  const match = form.password.length > 0 && form.password === form.confirm

  useEffect(() => {
    if (countdown <= 0) return
    const id = window.setTimeout(() => setCountdown((value) => value - 1), 1000)
    return () => window.clearTimeout(id)
  }, [countdown])

  // La table de reference des pays. Un echec ne bloque PAS l'inscription : le
  // menu reste vide et le compte se cree sans pays, plutot qu'un parcours
  // interrompu des le premier ecran par une table de reference indisponible.
  useEffect(() => {
    let vivant = true
    void listerPays()
      .then((liste) => {
        if (vivant) setPays(liste)
      })
      .catch(() => {})
    return () => {
      vivant = false
    }
  }, [])

  const submitStep1 = (event: React.FormEvent) => {
    event.preventDefault()
    setError("")
    // Le backend impose un nom d'au moins 2 VRAIES lettres (setupSchema,
    // 13/11/2026) : ni « .. », ni des caracteres invisibles.
    if (!nomPersonneValide(form.name)) return setError(t("auth_name_min_2"))
    if (!form.email.trim()) return setError(t("auth_email_required"))
    if (!validEmail(form.email)) return setError(t("auth_email_invalid"))
    if (!conditionsAcceptees) return setErreurConditions(true)

    setForm((prev) => ({
      ...prev,
      name: prev.name.trim(),
      email: prev.email.trim().toLowerCase(),
    }))
    setStep(2)
  }

  const submitStep2 = async (event: React.FormEvent) => {
    event.preventDefault()
    setError("")

    // Le backend (POST /api/auth/setup) refuse tout mot de passe de moins de
    // 8 caracteres : autant le dire ici plutot qu'apres la saisie du code OTP.
    if (form.password.length < 8) return setError(t("password_min_8"))
    if (strength.score < 2) return setError(t("auth_password_weak"))
    if (!match) return setError(t("passwords_differ"))

    // Parcours sans adresse : pas de code a envoyer ni a attendre, le compte se
    // cree tout de suite et l'etape 4 presente le code de recuperation.
    if (sansEmail) return void submitSansEmail()

    setLoading(true)

    try {
      const response = await requestRegistrationOtp({
        name: form.name.trim(),
        phone: "",
        email: form.email.trim().toLowerCase(),
        password: form.password,
      })

      setDemoOtp(response.debugOtp ?? "")
      setOtpDigits(Array(OTP_LEN).fill(""))
      setCountdown(60)
      setStep(3)
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : t("auth_otp_send_failed"))
    } finally {
      setLoading(false)
    }
  }

  /**
   * Inscription SANS adresse.
   *
   * ⚠️ Le mot de passe est controle ICI aussi, comme dans `submitStep2` : ce
   * chemin ne passe pas par l'etape du code, et sans ce controle un mot de
   * passe trop court n'echouerait qu'au serveur, apres la creation du compte.
   */
  const submitSansEmail = async () => {
    setError("")
    if (form.password.length < 8) return setError(t("password_min_8"))
    if (strength.score < 2) return setError(t("auth_password_weak"))
    if (!match) return setError(t("passwords_differ"))

    setLoading(true)
    try {
      // Le compte créé connecte : le garde doit laisser l'écran de fin.
      commencerFinInscription()
      const { user, idRecuperation } = await registerWithoutEmail({
        name: form.name.trim(),
        phone: form.phone.trim(),
        idPays: form.idPays,
        password: form.password,
      })
      setCodeRecuperation(idRecuperation)
      setAvecAdresse(false)
      // Le même code ouvrira la sauvegarde (28/11/2026) : elle naît avec.
      retenirCodePourSauvegarde(idRecuperation)
      // `phone` d'une session PORTE l'Alanya ID, pas le numero de telephone —
      // c'est la convention du client web (voir `accountKey` dans
      // `auth-provider.tsx`), et `registerSansEmail` y pose bien `publicNumber`.
      setAlanyaId(user.phone)
      setStep(4)
    } catch (e) {
      terminerFinInscription()
      setError(e instanceof Error ? e.message : t("auth_otp_send_failed"))
    } finally {
      setLoading(false)
    }
  }

  const submitStep3 = async () => {
    const entered = otpDigits.join("")
    if (entered.length !== OTP_LEN) return

    setLoading(true)

    if (demoOtp && entered !== demoOtp) {
      setLoading(false)
      setError(t("x2_otp_incorrect"))
      setOtpDigits(Array(OTP_LEN).fill(""))
      return
    }

    try {
      commencerFinInscription()
      const nouveau = await register(
        {
          name: form.name.trim(),
          // Le téléphone et le pays voyagent enfin : ils étaient laissés vides
          // ici alors que le mobile les envoie et que le serveur les accepte
          // depuis toujours. Deux portes d'entrée, deux comptes de complétude
          // différente pour le même produit.
          phone: form.phone.trim(),
          idPays: form.idPays,
          email: form.email.trim().toLowerCase(),
          password: form.password,
        },
        entered
      )
      /*
       * 🔴 L'ÉCRAN DE FIN, AVEC ADRESSE AUSSI (27/11/2026), comme sur le
       * mobile : on n'entre plus sans avoir vu son Alanya ID — ni son code de
       * récupération, que tout compte reçoit désormais.
       */
      const codeNeuf = prendreCodeRecuperationInscription() ?? ""
      setCodeRecuperation(codeNeuf)
      setAvecAdresse(true)
      // Le même code ouvrira la sauvegarde (28/11/2026) : elle naît avec.
      if (codeNeuf) retenirCodePourSauvegarde(codeNeuf)
      setAlanyaId(nouveau.phone)
      setStep(4)
    } catch (submitError) {
      terminerFinInscription()
      setError(submitError instanceof Error ? submitError.message : t("x2_verify_failed"))
      setOtpDigits(Array(OTP_LEN).fill(""))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (step === 3 && otpDigits.every((digit) => digit !== "")) {
      void submitStep3()
    }
  }, [otpDigits, step])

  return (
    <div className="cp-page">
    {/* Marque, langue et thème dans la barre du haut (20/11/2026). */}
    <EnTetePublic action="connexion" />
    <div className="si-root cp-corps">
      <aside className="si-left">

        <div className="stepper">
          {(
            [
              t("signup_step_info"),
              t("signup_step_password"),
              t("signup_step_verification"),
            ] as const
          ).map((label, index) => {
            const num = (index + 1) as Step
            const state = step > num ? "done" : step === num ? "active" : "todo"
            return (
              <div className="step-item" key={label}>
                <div className="step-track">
                  <div className={`step-circle ${state}`}>{step > num ? (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                    ) : (
                      num
                    )}</div>
                  {index < 2 && <div className={`step-line ${step > num ? "done" : ""}`} />}
                </div>
                <div className="step-info">
                  <div className={`step-label ${state}`}>{label}</div>
                </div>
              </div>
            )
          })}
        </div>

      </aside>

      <main className="si-right">
        <div className="form-wrap">
          {error && (
            <div className="error-banner">
              <span>{error}</span>
            </div>
          )}

          {step === 1 && (
            <form onSubmit={submitStep1} noValidate>
              <StepHeader
                step={1}
                title={t("signup_title_account")}
                subtitle={t("signup_sub_account")}
              />

              <div className="field">
                {/*
                  * 100 : la longueur de la colonne `nom`. Le champ n'avait
                  * AUCUNE borne, et un nom plus long partait tel quel : le
                  * serveur le refusait a la toute derniere etape, apres la
                  * verification du courriel, avec un message parlant d'un
                  * « Pseudo » jamais demande. Le telephone, lui, borne.
                  */}
                <input
                  id="name"
                  type="text"
                  placeholder=" "
                  maxLength={100}
                  value={form.name}
                  onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                  required
                />
                <label htmlFor="name">{t("full_name")}</label>
              </div>

              <div className="field">
                <input
                  id="email"
                  type="email"
                  placeholder=" "
                  value={form.email}
                  onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))}
                  autoComplete="email"
                  required
                />
                <label htmlFor="email">{t("email")}</label>
              </div>

              {/*
                TÉLÉPHONE + PAYS — les mêmes informations que le mobile.
                Le web ne demandait que nom + adresse ; le mobile demande aussi
                le pays et le numéro, et le serveur les accepte depuis toujours.
                Les deux clients créaient donc des comptes de complétude
                différente selon la porte d'entrée.
              */}
              <div className="fp-field" style={{ marginTop: 12 }}>
                <select
                  id="pays"
                  className="si-pays"
                  aria-label={t("set_country")}
                  value={form.idPays ?? ""}
                  onChange={(e) => {
                    const id = e.target.value ? Number(e.target.value) : null
                    setForm((prev) => ({ ...prev, idPays: id }))
                    // Le numéro déjà saisi est redécoupé selon le nouveau pays :
                    // changer de pays après avoir tapé son numéro laisserait
                    // sinon un découpage qui n'est pas celui du pays affiché.
                    if (form.phone.trim()) {
                      const p = pays.find((x) => x.idPays === id)
                      setForm((prev) => ({
                        ...prev,
                        phone: formaterPendantSaisie(prev.phone, p?.iso2),
                      }))
                    }
                  }}
                >
                  <option value="">
                    {pays.length === 0 ? t("loading") : t("set_country")}
                  </option>
                  {pays.map((p) => (
                    <option key={p.idPays} value={p.idPays}>
                      {drapeau(p.iso2)} {p.libelle} ({p.prefix})
                    </option>
                  ))}
                </select>
              </div>

              <div className="fp-field">
                <input
                  id="phone"
                  ref={champTelephone}
                  type="tel"
                  inputMode="tel"
                  placeholder=" "
                  value={form.phone}
                  /*
                   * Mise en forme PENDANT LA SAISIE, comme WhatsApp (23/12/2026,
                   * demande du user ; elle se faisait jusque-là à la sortie du
                   * champ). Le curseur est replacé après le même nombre de
                   * chiffres, ce qui permet de corriger au milieu du numéro.
                   * Hors des règles du pays, le découpage s'annule : rien n'est
                   * bloqué. Pas de `maxLength` : il compterait les espaces.
                   */
                  onChange={(e) => {
                    const p = pays.find((x) => x.idPays === form.idPays)
                    const r = saisieTelephone(form.phone, e.target.value, e.target.selectionStart, p?.iso2)
                    if (!r) return
                    setForm((prev) => ({ ...prev, phone: r.texte }))
                    requestAnimationFrame(() => {
                      const champ = champTelephone.current
                      if (champ && document.activeElement === champ) champ.setSelectionRange(r.curseur, r.curseur)
                    })
                  }}
                  autoComplete="tel"
                />
                <label htmlFor="phone">{t("set_phone")}</label>
              </div>

              {/* Les conditions et la confidentialité, avant de créer le compte :
                  une CASE À COCHER, obligatoire pour les deux chemins
                  (23/12/2026 ; une simple mention depuis le 18/11/2026,
                  exigence du Play Store). Les deux titres ouvrent la page en
                  vigueur dans un nouvel onglet. */}
              <label className={`si-accord${erreurConditions && !conditionsAcceptees ? " erreur" : ""}`}>
                <input
                  type="checkbox"
                  checked={conditionsAcceptees}
                  aria-invalid={erreurConditions && !conditionsAcceptees}
                  aria-describedby={erreurConditions && !conditionsAcceptees ? "si-accord-erreur" : undefined}
                  onChange={(e) => {
                    setConditionsAcceptees(e.target.checked)
                    if (e.target.checked) setErreurConditions(false)
                  }}
                />
                <span>
                  {t("legal_jaccepte")}{" "}
                  <a href={`${import.meta.env.BASE_URL}conditions`} target="_blank" rel="noreferrer">{t("legal_conditions")}</a>{" "}
                  {t("legal_et")}{" "}
                  <a href={`${import.meta.env.BASE_URL}confidentialite`} target="_blank" rel="noreferrer">{t("legal_confidentialite")}</a>.
                </span>
              </label>
              {erreurConditions && !conditionsAcceptees ? (
                <p id="si-accord-erreur" className="si-accord-message" role="alert">
                  {t("legal_requis")}
                </p>
              ) : null}
              <button
                type="submit"
                className="btn-submit"
                disabled={!form.name.trim() || !form.email.trim() || !validEmail(form.email)}
              >
                {t("continue_action")} -&gt;
              </button>

              {/*
                🔴 LE CHEMIN SANS ADRESSE EST ICI, ET C'EST TOUT LE CORRECTIF.
                Il avait été posé à l'étape 2 — inatteignable, puisque l'étape 1
                EXIGE une adresse valide pour laisser continuer. L'inscription
                sans adresse était donc annoncée et impossible.
                Il reste volontairement secondaire : une adresse se retrouve, un
                code noté sur un papier se perd.
              */}
              <button
                type="button"
                onClick={() => {
                  setError("")
                  // Les conditions valent aussi pour ce chemin.
                  if (!conditionsAcceptees) return setErreurConditions(true)
                  setSansEmail(true)
                  setStep(2)
                }}
                disabled={!nomPersonneValide(form.name)}
                style={{
                  marginTop: 10, background: "none", border: "none",
                  textDecoration: "underline", cursor: "pointer",
                  fontSize: "0.8125rem", width: "100%",
                }}
              >
                {t("auth_no_email_link")}
              </button>
              <div className="login-link">
                {t("have_account")} <Link to="/login">{t("login")}</Link>
              </div>
            </form>
          )}

          {step === 2 && (
            <form onSubmit={submitStep2} noValidate>
              <StepHeader
                step={2}
                title={t("signup_title_secure")}
                subtitle={sansEmail ? t("auth_no_email_warning") : t("signup_sub_secure", { email: form.email.trim().toLowerCase() })}
              />

              <div className="field">
                <input
                  id="pwd"
                  type={showPwd ? "text" : "password"}
                  placeholder=" "
                  value={form.password}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, password: event.target.value }))
                  }
                  className="input-with-toggle"
                  required
                />
                <label htmlFor="pwd">{t("password")}</label>
                <div className="field-icon">
                  <button className="tog" type="button" onClick={() => setShowPwd((v) => !v)}>
                    {showPwd ? t("hide") : t("show")}
                  </button>
                </div>
              </div>

              {form.password && (
                <div className="strength-wrap">
                  <div className="strength-bar-track">
                    <div
                      className="strength-bar-fill"
                      style={{
                        width: `${(strength.score / 5) * 100}%`,
                        background: strength.color,
                      }}
                    />
                  </div>
                  <div className="strength-meta">
                    <span className="strength-label" style={{ color: strength.color }}>
                      {t(strength.cle)}
                    </span>
                  </div>
                </div>
              )}

              <div className="field">
                <input
                  id="confirm"
                  type={showConfirm ? "text" : "password"}
                  placeholder=" "
                  value={form.confirm}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, confirm: event.target.value }))
                  }
                  className="input-with-toggle"
                  required
                />
                <label htmlFor="confirm">{t("confirm_password")}</label>
                <div className="field-icon">
                  <button className="tog" type="button" onClick={() => setShowConfirm((v) => !v)}>
                    {showConfirm ? t("hide") : t("show")}
                  </button>
                </div>
              </div>

              <div className="btn-row">
                <button
                  type="button"
                  className="btn-submit btn-back"
                  aria-label={t("back")}
                  onClick={() => setStep(1)}
                >
                  ?
                </button>
                <button
                  type="submit"
                  className="btn-submit"
                  disabled={loading || strength.score < 2 || !match}
                >
                  {loading ? t("auth_creating") : t("auth_create_account_cta")}
                </button>
              </div>

              {/*
                Le choix se fait desormais a l'ETAPE 1, ou l'adresse est saisie.
                Ce lien y a ete deplace : ici, il etait inatteignable — l'etape 1
                EXIGE une adresse valide pour laisser continuer, et l'inscription
                sans adresse etait donc annoncee et impossible.

                Ce qui reste ici est le RAPPEL de la consequence, affiche
                seulement a qui a fait ce choix.
              */}
              {sansEmail && (
                <p style={{ fontSize: "0.75rem", opacity: 0.7, marginTop: 10 }}>
                  {t("auth_no_email_warning")}
                </p>
              )}
            </form>
          )}

          {/*
            ETAPE 4 — LE CODE DE RECUPERATION. Il N'AFFICHE PAS, IL FAIT NOTER.
            Sans adresse, c'est le seul moyen de reprendre le compte, et il ne
            sera plus montre ici : la case a cocher est ce qui distingue un
            geste conscient d'un appui reflexe sur « Continuer ».
          */}
          {/*
            ETAPE 4 — LA FIN DE L'INSCRIPTION, POUR TOUT LE MONDE (27/11/2026),
            jumelle de `fin_inscription_screen.dart` : l'Alanya ID, puis le code
            de récupération que tout compte reçoit désormais, avec ou sans
            adresse. Le code ne sera plus montré ici : la case à cocher
            distingue un geste conscient d'un appui réflexe sur « Continuer ».
          */}
          {step === 4 && (
            <div>
              <div style={{ textAlign: "center", color: "var(--accent)", marginTop: 8 }} aria-hidden="true">
                <svg
                  width="48"
                  height="48"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M8 12.5l2.8 2.8L16.5 9.5" />
                </svg>
              </div>
              <h1 className="step-title" style={{ textAlign: "center", marginTop: 12 }}>
                {t("signup_done_title")}
              </h1>

              <div
                style={{
                  marginTop: 20,
                  padding: "18px 16px 10px",
                  borderRadius: 16,
                  textAlign: "center",
                  background: "var(--accent-dim)",
                  border: "1px solid var(--accent-border, var(--accent-dim))",
                }}
              >
                <div style={{ fontSize: "0.8125rem", opacity: 0.8 }}>{t("alanya_number")}</div>
                <div
                  style={{
                    fontSize: "1.75rem",
                    fontWeight: 700,
                    letterSpacing: 2,
                    color: "var(--accent)",
                    margin: "6px 0",
                  }}
                >
                  {formatAlanyaNumber(alanyaId)}
                </div>
                <div style={{ fontSize: "0.78rem", opacity: 0.75, lineHeight: 1.4 }}>
                  {t("signup_done_number_help")}
                </div>
                <button
                  type="button"
                  onClick={() => copier(alanyaId, "numero")}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--accent)",
                    cursor: "pointer",
                    font: "inherit",
                    fontSize: "0.875rem",
                    fontWeight: 600,
                    padding: "10px 8px",
                  }}
                >
                  {copie === "numero" ? t("alanya_number_copied") : t("recovery_id_copy")}
                </button>
              </div>

              {codeRecuperation && (
                <>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 26 }}>
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="var(--accent)"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="7.5" cy="15.5" r="4.5" />
                      <path d="M10.7 12.3L21 2M17 6l3 3M14.5 8.5l2 2" />
                    </svg>
                    <strong style={{ fontSize: "1rem" }}>{t("recovery_id_title")}</strong>
                  </div>
                  <p style={{ fontSize: "0.85rem", opacity: 0.8, lineHeight: 1.45, margin: "8px 0 12px" }}>
                    {t(avecAdresse ? "recovery_id_body_adresse" : "recovery_id_body")}
                  </p>
                  <div
                    style={{
                      fontFamily: "monospace",
                      fontSize: "1.625rem",
                      fontWeight: 700,
                      letterSpacing: 3,
                      textAlign: "center",
                      padding: "18px 0",
                      borderRadius: 12,
                      background: "var(--accent-dim)",
                    }}
                  >
                    {codeRecuperation.slice(0, 5)} {codeRecuperation.slice(5)}
                  </div>
                  <button
                    type="button"
                    // La valeur BRUTE, sans l'espace de présentation : ce qui est
                    // collé doit pouvoir être renvoyé tel quel.
                    onClick={() => copier(codeRecuperation, "code")}
                    style={{
                      background: "none",
                      border: "none",
                      color: "var(--accent)",
                      cursor: "pointer",
                      font: "inherit",
                      fontSize: "0.875rem",
                      fontWeight: 600,
                      padding: "10px 0",
                    }}
                  >
                    {copie === "code" ? t("recovery_id_copied") : t("recovery_id_copy")}
                  </button>
                  <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "4px 0 8px", fontSize: "0.875rem" }}>
                    <input type="checkbox" checked={codeNote} onChange={(e) => setCodeNote(e.target.checked)} />
                    {t("recovery_id_confirm")}
                  </label>
                </>
              )}

              <button
                type="button"
                className="btn-submit"
                style={{ marginTop: 12 }}
                disabled={!!codeRecuperation && !codeNote}
                onClick={() => {
                  // On entre : par la restauration si elle attend (comme le
                  // garde le faisait), sinon là où l'on allait.
                  terminerFinInscription()
                  navigate(restaurationEnAttente() ? "/restauration" : destination, { replace: true })
                }}
              >
                {t("auth_continue")}
              </button>
            </div>
          )}

          {step === 3 && (
            <div>
              <StepHeader
                step={3}
                title={t("auth_verification")}
                subtitle={t("auth_code_sent_to", { email: form.email.trim().toLowerCase() })}
              />

              <div className="otp-wrap">
                <OtpInput value={otpDigits} onChange={setOtpDigits} />
                <div className="resend-row">
                  {demoOtp ? (
                    <>
                      {t("auth_demo_code")} <strong className="countdown-accent">{demoOtp}</strong>
                    </>
                  ) : (
                    <>{t("auth_check_mailbox")}</>
                  )}
                </div>
                <div className="resend-row">
                  {countdown > 0 ? (
                    <span>
                      {t("auth_resend_in")}{" "}
                      <strong className="countdown-accent">
                        {t("x2_seconds_short", { n: countdown })}
                      </strong>
                    </span>
                  ) : (
                    <button
                      className="resend-btn"
                      onClick={async () => {
                        try {
                          const response = await requestRegistrationOtp({
                            name: form.name.trim(),
                            phone: "",
                            email: form.email.trim().toLowerCase(),
                            password: form.password,
                          })
                          setDemoOtp(response.debugOtp ?? "")
                          setOtpDigits(Array(OTP_LEN).fill(""))
                          setCountdown(60)
                        } catch (submitError) {
                          setError(
                            submitError instanceof Error
                              ? submitError.message
                              : t("auth_otp_regen_failed")
                          )
                        }
                      }}
                    >
                      {t("auth_new_code")}
                    </button>
                  )}
                </div>
              </div>

              {loading && (
                <div className="spinner-center">
                  <div className="spinner spinner--gold" />
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
    <PiedPublic />
    </div>
  )
}
