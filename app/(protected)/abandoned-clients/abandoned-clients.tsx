import { useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { fetchAbandonedClients, type QueueHistoryEntry } from "../../../src/services/queue-service"
import { startCallbackCall } from "../../../src/services/call-manager"
import { ouvrirConversationDirecte } from "../../../src/services/chats-service"
import { AvatarCircle } from "../../../src/components/avatar-circle"
import { toInitials } from "../../../src/data/session-user"
import { ApiError } from "../../../src/lib/api-client"
import { useToast } from "../../../src/components/toast"
import "../calls/calls-page.css"
import "../section-split.css"
import "./abandoned-clients.css"

/**
 * « Clients abandonnés » — menu de gauche, juste au-dessus de Réglages
 * (demande user 15/08/2026).
 *
 * Même cadre que les Appels et les Collègues : la liste à gauche (recherche,
 * filtres, avatars en couleur), la fiche du client choisi à droite avec
 * « Rappeler » et « Message ». Sur une colonne étroite, la liste seule, avec
 * « Rappeler » sur chaque ligne.
 *
 * Réservé aux agents/centres : GET /api/queue/history répond 403 à tout
 * autre compte, affiché ici comme un message clair plutôt qu'une liste
 * vide — pas besoin de savoir « suis-je agent » avant d'ouvrir la page.
 */

type Filtre = "tous" | "abandon" | "expire"

const AVATAR = { background: "var(--av-personne-bg)", color: "var(--av-personne-fg)" }

const IconeTelephone = ({ taille = 15 }: { taille?: number }) => (
  <svg width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
  </svg>
)

const IconeMessage = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
  </svg>
)

const IconeRappel = () => (
  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
    <path d="M16 8l4-4m0 0h-3m3 0v3" />
  </svg>
)

function duree(s: number | null) {
  const total = s ?? 0
  const m = Math.floor(total / 60)
  const sec = total % 60
  if (m === 0) return `${sec} s`
  return sec === 0 ? `${m} min` : `${m} min ${sec} s`
}

/** « 14:32 » aujourd'hui, « Hier », sinon la date courte. */
function quand(iso: string) {
  const d = new Date(iso)
  const jour = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const ecart = Math.round((jour(new Date()) - jour(d)) / 86_400_000)
  if (ecart === 0) return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
  if (ecart === 1) return "Hier"
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })
}

/** Date et heure complètes, pour la fiche. */
function quandComplet(iso: string) {
  return new Date(iso).toLocaleString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  })
}

const expire = (c: QueueHistoryEntry) => c.statut === "TIMEOUT"
const etat = (c: QueueHistoryEntry) => (expire(c) ? "Expiré" : "Abandonné")

export default function AbandonedClientsPage() {
  const navigate = useNavigate()
  const { error: toastError } = useToast()
  const [loading, setLoading] = useState(true)
  const [forbidden, setForbidden] = useState(false)
  const [clients, setClients] = useState<QueueHistoryEntry[]>([])
  const [callbackInFlight, setCallbackInFlight] = useState<string | null>(null)
  const [messageEnCours, setMessageEnCours] = useState(false)
  const [recherche, setRecherche] = useState("")
  const [filtre, setFiltre] = useState<Filtre>("tous")
  const [choisi, setChoisi] = useState<string | null>(null)

  const charger = () => {
    setLoading(true)
    setForbidden(false)
    fetchAbandonedClients()
      .then((liste) => {
        setClients(liste)
        setLoading(false)
      })
      .catch((e) => {
        setForbidden(e instanceof ApiError && e.status === 403)
        setLoading(false)
      })
  }

  useEffect(charger, [])

  const visibles = useMemo(() => {
    const q = recherche.trim().toLowerCase()
    return clients.filter((c) => {
      if (filtre === "expire" && !expire(c)) return false
      if (filtre === "abandon" && expire(c)) return false
      if (!q) return true
      return [c.customerName, c.serviceName, c.companyName].some((v) => v?.toLowerCase().includes(q))
    })
  }, [clients, recherche, filtre])

  const fiche = clients.find((c) => c.idHist === choisi) ?? null

  const rappeler = async (c: QueueHistoryEntry) => {
    setCallbackInFlight(c.customerId)
    try {
      const nom = c.customerName ?? "Client"
      const callId = await startCallbackCall(c.centerId, c.customerId, nom)
      navigate(`/calls/${callId}`)
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Impossible de rappeler ce client")
    } finally {
      setCallbackInFlight(null)
    }
  }

  const ecrire = async (c: QueueHistoryEntry) => {
    setMessageEnCours(true)
    try {
      const convId = await ouvrirConversationDirecte(c.customerId)
      navigate(`/chats/${convId}`)
    } catch {
      toastError("Impossible d'ouvrir la conversation avec ce client")
    } finally {
      setMessageEnCours(false)
    }
  }

  const vide = (texte: string) => (
    <div className="empty-state">
      <div className="empty-icon">
        <IconeTelephone taille={20} />
      </div>
      <div className="empty-txt">{texte}</div>
    </div>
  )

  const liste = () => {
    if (loading) return vide("Chargement…")
    if (forbidden) return vide("Réservé aux agents d'un centre d'appels.")
    if (clients.length === 0) return vide("Aucun client abandonné pour l'instant.")
    if (visibles.length === 0) return vide("Aucun client ne correspond à la recherche.")
    return visibles.map((c) => {
      const nom = c.customerName ?? "Client"
      const enCours = callbackInFlight === c.customerId
      return (
        <div
          className={`call-item ac-item${choisi === c.idHist ? " actif" : ""}`}
          key={c.idHist}
          role="button"
          tabIndex={0}
          onClick={() => setChoisi(c.idHist)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault()
              setChoisi(c.idHist)
            }
          }}
        >
          <AvatarCircle avatar={c.customerAvatarUrl} initials={toInitials(nom)} className="call-av" style={AVATAR} />
          <div className="call-info">
            <div className="call-name">{nom}</div>
            <div className="call-detail ac-detail">
              <span className={`ac-etat${expire(c) ? " expire" : ""}`}>{etat(c)}</span>
              <span className="ac-texte">
                après {duree(c.attenteDureeSec)}
                {c.serviceName ? ` · ${c.serviceName}` : ""}
              </span>
            </div>
          </div>
          <div className="call-right">
            <span className="call-ts">{quand(c.leftAt ?? c.joinedAt)}</span>
            <div className="call-actions">
              <button
                type="button"
                className="call-action-btn chat"
                disabled={messageEnCours}
                onClick={(e) => {
                  e.stopPropagation()
                  void ecrire(c)
                }}
                title={`Écrire à ${nom}`}
                aria-label={`Écrire à ${nom}`}
              >
                <IconeMessage />
              </button>
              <button
                type="button"
                className="call-action-btn audio"
                disabled={callbackInFlight !== null}
                onClick={(e) => {
                  e.stopPropagation()
                  void rappeler(c)
                }}
                title={`Rappeler ${nom}`}
                aria-label={`Rappeler ${nom}`}
              >
                {enCours ? "…" : <IconeTelephone />}
              </button>
            </div>
          </div>
        </div>
      )
    })
  }

  const panneau = () => {
    if (!fiche) {
      return (
        <div className="section-split-panel">
          <div className="section-split-badge">
            <IconeRappel />
          </div>
          <div className="section-split-title">Clients abandonnés</div>
          <div className="section-split-sub">
            Les clients qui ont quitté la file d'attente avant d'être servis. Choisissez-en un pour le rappeler ou
            lui écrire.
          </div>
        </div>
      )
    }
    const nom = fiche.customerName ?? "Client"
    const enCours = callbackInFlight === fiche.customerId
    return (
      <div className="section-split-panel">
        <div className="ac-fiche">
          <AvatarCircle
            avatar={fiche.customerAvatarUrl}
            initials={toInitials(nom)}
            className="call-av ac-fiche-av"
            style={AVATAR}
          />
          <div className="ac-fiche-nom">{nom}</div>
          <span className={`ac-etat${expire(fiche) ? " expire" : ""}`}>{etat(fiche)}</span>

          <dl className="ac-fiche-lignes">
            <div>
              <dt>Attente</dt>
              <dd>{duree(fiche.attenteDureeSec)}</dd>
            </div>
            {fiche.serviceName && (
              <div>
                <dt>Service</dt>
                <dd>{fiche.serviceName}</dd>
              </div>
            )}
            {fiche.companyName && (
              <div>
                <dt>Entreprise</dt>
                <dd>{fiche.companyName}</dd>
              </div>
            )}
            <div>
              <dt>Quand</dt>
              <dd>{quandComplet(fiche.leftAt ?? fiche.joinedAt)}</dd>
            </div>
          </dl>

          <div className="ac-fiche-actions">
            <button
              type="button"
              className="ac-btn plein"
              disabled={callbackInFlight !== null}
              onClick={() => void rappeler(fiche)}
            >
              <IconeTelephone />
              {enCours ? "Appel…" : "Rappeler"}
            </button>
            <button type="button" className="ac-btn" disabled={messageEnCours} onClick={() => void ecrire(fiche)}>
              <IconeMessage />
              Message
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="section-split">
      <div className="section-split-list">
        <div className="calls-root">
          <div className="calls-head">
            <div className="calls-title-row page-title-row">
              <div className="ac-titre">
                {/* Petit écran : hors des onglets, la bande du haut et son menu
                    disparaissent (layout.css) — la page porte sa flèche. */}
                <button
                  type="button"
                  className="ac-retour"
                  onClick={() => navigate("/chats")}
                  aria-label="Retour"
                  title="Retour"
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                    <polyline points="15 18 9 12 15 6" />
                  </svg>
                </button>
                <h1 className="calls-title">Clients abandonnés</h1>
              </div>
            </div>
            {!loading && !forbidden && clients.length > 0 && (
              <div className="calls-controls">
                <div className="search-wrap">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <circle cx="11" cy="11" r="8" />
                    <path d="M21 21l-4.35-4.35" />
                  </svg>
                  <input
                    placeholder="Rechercher un client…"
                    value={recherche}
                    onChange={(e) => setRecherche(e.target.value)}
                    autoComplete="off"
                  />
                </div>
                <div className="filter-group">
                  {(
                    [
                      ["tous", "Tous"],
                      ["abandon", "Abandonnés"],
                      ["expire", "Expirés"],
                    ] as [Filtre, string][]
                  ).map(([cle, libelle]) => (
                    <button
                      key={cle}
                      type="button"
                      className={`filter-btn ${filtre === cle ? "on" : ""}`}
                      onClick={() => setFiltre(cle)}
                    >
                      {libelle}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="calls-body">{liste()}</div>
        </div>
      </div>
      {panneau()}
    </div>
  )
}
