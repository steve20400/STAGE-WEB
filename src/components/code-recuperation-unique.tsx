import { useEffect, useState } from "react"
import { useLocation } from "react-router-dom"
import { useAuth } from "./auth-provider"
import { useTranslation } from "../i18n"
import { ApiError } from "../lib/api-client"
import { revelerCodeRecuperationAvecMotDePasse } from "../services/auth-api"
import {
  poserSerrureCode,
  relierCodeSiPossible,
  retenirCodePourSauvegarde,
} from "../services/e2ee-sauvegarde"
import { getCallState } from "../services/call-manager"
import "./confirmation.css"

/**
 * LE CODE DE RÉCUPÉRATION, POUR LES COMPTES D'AVANT (28/11/2026).
 *
 * 🔴 JUMELLE DE `alanya/lib/features/parametres/code_recuperation_unique.dart`.
 * Remplace l'invitation « Gardez vos anciens messages » (12 mots) : un seul
 * code pour tout, décision du user.
 *
 *  ① un code d'avant, encore en clair : relié à la sauvegarde EN FOND, sans
 *    rien montrer, puis haché par le serveur ;
 *  ② pas de code, ou un code qu'on ne peut plus relier : cette fenêtre, une
 *    fois — mot de passe, code neuf affiché, case « je l'ai noté » ;
 *  ③ les 12 mots : ils ouvrent toujours ; le code s'ajoute par ① ou ②.
 *
 * « Plus tard » la remet à sept jours. Ne se superpose à aucune autre fenêtre,
 * n'interrompt jamais un appel.
 */
const ATTENTE_MS = 8_000
const ATTENTE_APPEL_MS = 60_000
/** Sauvegarde pas encore ouverte ici : on repasse, une vingtaine de fois au plus. */
const REPRISE_MS = 60_000
const REPRISES_MAX = 20
const REPORT_MS = 7 * 24 * 60 * 60 * 1000

function appelEnCours(): boolean {
  const etat = getCallState()
  return Boolean(etat.activeCallId || etat.incoming)
}

function autreFenetreOuverte(): boolean {
  return document.querySelector(".pseudo-gate-overlay, .confirmation-voile") !== null
}

const cleReport = (moi: string) => `alanya-code-unique-reporte-${moi}`

function reporte(moi: string): boolean {
  try {
    const quand = Number(localStorage.getItem(cleReport(moi)) ?? "")
    return Number.isFinite(quand) && quand > 0 && Date.now() - quand < REPORT_MS
  } catch {
    return false
  }
}

function reporter(moi: string): void {
  try {
    localStorage.setItem(cleReport(moi), String(Date.now()))
  } catch {
    // stockage indisponible : la fenêtre reviendra, sans gravité.
  }
}

export function CodeRecuperationUnique() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const { t } = useTranslation()
  const moi = user?.id ?? null
  const horsPropos = pathname.startsWith("/restauration") || pathname.startsWith("/calls")

  const [ouverte, setOuverte] = useState(false)
  const [mdp, setMdp] = useState("")
  // L'œil du champ : voir le mot de passe tapé avant de valider (10/12/2026).
  const [voirMdp, setVoirMdp] = useState(false)
  const [code, setCode] = useState<string | null>(null)
  const [envoye, setEnvoye] = useState(false)
  const [note, setNote] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    if (!moi || horsPropos) return
    let annule = false
    let minuterie = 0
    let reprises = 0
    /** La fenêtre est décidée ; reste à trouver le moment de la montrer. */
    let aMontrer = false
    const plusTard = (ms: number) => {
      minuterie = window.setTimeout(() => void essayer(), ms)
    }
    const essayer = async () => {
      if (annule) return
      /*
       * 🐛 LA LIAISON EN FOND ATTENDAIT LES AUTRES FENÊTRES (vu au test filmé du
       * 28/11/2026) : tant que « Nommez cet appareil » restait ouverte, un code
       * d'avant n'était ni relié ni haché. Elle ne montre rien : elle passe
       * d'abord. Seul l'AFFICHAGE de la fenêtre attend son tour.
       */
      if (!aMontrer) {
        const r = await relierCodeSiPossible()
        if (annule) return
        if (r === "attendre" && ++reprises <= REPRISES_MAX) return plusTard(REPRISE_MS)
        if (r !== "aGenerer" || reporte(moi)) return
        aMontrer = true
      }
      if (appelEnCours()) return plusTard(ATTENTE_APPEL_MS)
      if (autreFenetreOuverte()) return plusTard(5_000)
      setOuverte(true)
    }
    plusTard(ATTENTE_MS)
    return () => {
      annule = true
      window.clearTimeout(minuterie)
    }
  }, [moi, horsPropos])

  if (!ouverte || !moi) return null

  const creer = async () => {
    if (!mdp || occupe) return
    setOccupe(true)
    setErreur(null)
    try {
      const res = await revelerCodeRecuperationAvecMotDePasse(mdp)
      setMdp("")
      if (!res.idRecuperation) throw new Error(t("error"))
      setCode(res.idRecuperation)
      setEnvoye(res.aAdresse === true)
      // Relié tout de suite si la sauvegarde est ouverte ici ; sinon, gardé en
      // mémoire pour la veille, le temps qu'elle s'ouvre.
      if (!(await poserSerrureCode(res.idRecuperation, mdp))) retenirCodePourSauvegarde(res.idRecuperation)
    } catch (e) {
      setErreur(
        e instanceof ApiError && e.status === 403
          ? t("arch_mdp_incorrect")
          : e instanceof Error
            ? e.message
            : t("error"),
      )
    } finally {
      setOccupe(false)
    }
  }

  const fermer = () => {
    setOuverte(false)
    setCode(null)
    setNote(false)
    setMdp("")
  }

  return (
    <div className="confirmation-voile">
      <div
        className="confirmation-boite"
        role="dialog"
        aria-modal="true"
        aria-labelledby="code-unique-titre"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="code-unique-titre">{t("code_unique_titre")}</h2>
        {code === null ? (
          <>
            <p>{t("code_unique_texte")}</p>
            <div className="confirmation-champ-mdp">
              <input
                type={voirMdp ? "text" : "password"}
                autoFocus
                autoComplete="current-password"
                aria-label={t("current_password")}
                placeholder={t("current_password")}
                value={mdp}
                onChange={(e) => setMdp(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void creer()
                }}
                className="confirmation-champ"
              />
              <button
                type="button"
                className="confirmation-oeil"
                aria-label={voirMdp ? t("hide") : t("show")}
                title={voirMdp ? t("hide") : t("show")}
                onClick={() => setVoirMdp((v) => !v)}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                  {!voirMdp && <line x1="3" y1="3" x2="21" y2="21" />}
                </svg>
              </button>
            </div>
            {erreur && (
              <p role="alert" style={{ color: "var(--danger)", margin: "0 0 10px" }}>
                {erreur}
              </p>
            )}
            <div className="confirmation-actions">
              <button
                type="button"
                disabled={occupe}
                onClick={() => {
                  reporter(moi)
                  fermer()
                }}
              >
                {t("arch_plus_tard")}
              </button>
              <button
                type="button"
                className="principal"
                disabled={occupe || !mdp}
                onClick={() => void creer()}
              >
                {occupe ? `${t("code_unique_creer")}…` : t("code_unique_creer")}
              </button>
            </div>
          </>
        ) : (
          <>
            <p>
              {t("code_unique_note")}
              {envoye ? ` ${t("set_recovery_code_envoye")}` : ""}
            </p>
            <div
              style={{
                fontFamily: "monospace",
                fontSize: "1.375rem",
                fontWeight: 700,
                letterSpacing: 4,
                textAlign: "center",
                padding: "16px 0",
                margin: "0 0 10px",
                border: "1px dashed var(--border-subtle)",
                borderRadius: 10,
              }}
            >
              {code.slice(0, 5)} {code.slice(5)}
            </div>
            <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "0 0 12px", fontSize: "0.875rem" }}>
              <input type="checkbox" checked={note} onChange={(e) => setNote(e.target.checked)} />
              {t("recovery_id_confirm")}
            </label>
            <div className="confirmation-actions">
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(code)}
              >
                {t("recovery_id_copy")}
              </button>
              <button type="button" className="principal" disabled={!note} onClick={fermer}>
                {t("auth_continue")}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
