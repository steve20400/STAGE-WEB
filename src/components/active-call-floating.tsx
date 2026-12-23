import { useRef, useState } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { useCallState } from "../hooks/use-call"
import { useTranslation } from "../i18n"
import { ParticipantGrid } from "./participant-grid"

import { useHasLiveVideo } from "../hooks/use-remote-video"
import { CallOptionsMenu } from "./call-options-menu"
import { hangUp, restoreActiveCall, toggleMicrophone } from "../services/call-manager"
import { leaveMeeting } from "../services/meetings-service"
import { getRealtimeState } from "../services/websocket-service"
import { OUTPUT_VOLUME, appliquerSortie } from "../services/audio-output"
import { toInitials } from "../data/session-user"
import { avatarDisplaySrc } from "../lib/avatar"

/**
 * Nombre de participants DISTANTS a partir duquel l'ecran se divise.
 *
 * A deux personnes en communication — un seul flux distant — l'ecran reste entier,
 * avec le correspondant en grand : diviser n'aurait aucun sens. La division ne
 * commence donc qu'a partir de trois personnes en communication, soit deux flux
 * distants, en comptant l'utilisateur courant.
 */
const PARTICIPANTS_POUR_DIVISER = 2

/**
 * Fenetre d'appel reduite — lecteur persistant qui conserve les sorties
 * audio/video WebRTC quand l'ecran d'appel est demonte (clic sur « Chat »).
 *
 * Une seule presentation, identique sur grand et petit ecran : une carte
 * flottante deplacable. En audio, elle reprend le fond motif des discussions
 * avec la photo et le pseudo de l'interlocuteur ; en video, le flux distant.
 *
 * Reduite, la fenetre n'affiche QUE la camera du correspondant plus les trois
 * commandes. L'apercu de sa propre camera (PIP) est volontairement absent : il
 * se superposait au flux distant et apparaissait comme un rectangle noir.
 * L'apercu local reste disponible sur l'ecran d'appel plein format.
 */
export function ActiveCallFloating() {
  const { t } = useTranslation()
  const call = useCallState()
  const navigate = useNavigate()
  const location = useLocation()

  const [pos, setPos] = useState({ x: 0, y: 0 })
  const [menuOuvert, setMenuOuvert] = useState(false)
  const drag = useRef({ x: 0, y: 0, ox: 0, oy: 0, on: false })

  const remoteEntries = Object.entries(call.remoteStreams)
  // L'ordre d'insertion des flux est l'ordre d'arrivee : la premiere tuile du
  // petit ecran est donc bien celle du premier participant arrive apres nous.
  const participants = remoteEntries.map(([id, stream]) => ({
    id,
    stream,
    name: call.participantNames[id] ?? call.peerName ?? t("participant"),
  }))
  const remote = remoteEntries[0]?.[1]
  // Hook appele avant tout retour anticipe : l'ordre des hooks doit rester stable.
  const remoteHasVideo = useHasLiveVideo(remote)

  // La fenetre flottante sert les deux tailles reduites ; « full » est rendu par
  // l'ecran d'appel entier.
  if (!call.activeCallId || call.displayMode === "full") return null
  const reduite = call.displayMode === "small"

  // Video affichee seulement si une image arrive vraiment. Sinon (audio seul,
  // piste video pas encore recue, camera du correspondant coupee) on montre sa
  // photo : c'est ce qui remplace l'ancien rectangle noir.
  const showRemoteVideo = call.callType === "video" && remoteHasVideo
  const peerName = call.peerName || t("call")
  const peerAvatar = avatarDisplaySrc(call.peerAvatarUrl)

  /*
   * UNE REUNION REPLIEE (23/12/2026) : on navigue dans l'application sans la
   * quitter. La fenetre ramene a SA page, et la quitter ferme aussi la
   * presence en base quand la socket n'a pas pu le dire.
   */
  const reunionId = call.activeCallId?.startsWith("meeting_")
    ? Number(call.activeCallId.slice("meeting_".length))
    : null

  const quitter = async () => {
    if (reunionId === null) return void hangUp()
    const socketOuverte = getRealtimeState().connected
    await hangUp()
    if (!socketOuverte) await leaveMeeting(reunionId).catch(() => undefined)
  }

  const restore = () => {
    const id = call.activeCallId
    if (reunionId !== null) {
      // La page de la reunion se remet elle-meme en plein ecran a son montage.
      navigate(`/meetings/${reunionId}`)
      return
    }
    restoreActiveCall()
    // On emporte l'endroit d'ou l'on part : a la fin de l'appel, l'ecran y
    // ramene au lieu de deposer tout le monde sur la liste des appels.
    //
    // `useLocation` et non `window.location` : sous /webapp/, l'adresse du
    // navigateur porte le basename, que le routeur ajouterait une seconde fois.
    const depart = `${location.pathname}${location.search}`
    requestAnimationFrame(() =>
      navigate(`/calls/${id}?type=${call.callType}&returnTo=${encodeURIComponent(depart)}`, {
        replace: true,
      })
    )
  }

  return (
    <div
      className={`active-call-floating ${reduite ? "taille-petite" : "taille-moyenne"}`}
      style={{ transform: `translate(${pos.x}px, ${pos.y}px)` }}
      role="dialog"
      aria-label={t("call_with", { name: peerName })}
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, y: e.clientY, ox: pos.x, oy: pos.y, on: true }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (d.on) setPos({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y })
      }}
      onPointerUp={() => {
        drag.current.on = false
      }}
    >
      {/* Sorties audio des participants : conservees meme sans video affichee.
          Le mode de sortie (haut-parleur vs ecoute a l'oreille) vit dans l'etat
          global du call-manager et survit a la reduction/restauration de l'appel. */}
      {remoteEntries.map(([id, stream]) => (
        <audio
          key={id}
          autoPlay
          ref={(el) => {
            if (el && el.srcObject !== stream) {
              el.srcObject = stream
              void el.play().catch(() => undefined)
            }
            if (el) {
              el.muted = false
              const volume =
                call.callType === "video" ? OUTPUT_VOLUME.speaker : OUTPUT_VOLUME[call.audioOutput]
              el.volume = volume
              appliquerSortie(el, call.sortieAudioId)
            }
          }}
        />
      ))}

      {call.appelEnregistre && (
        <div className="mention-enregistrement" role="status">
          <span className="point" aria-hidden="true" />
          {t("call_recorded_notice")}
        </div>
      )}

      <div className="active-call-content">
        {/* Au-dela du seuil, la grille prend la place : le rendu a un seul flux
            n'affichait que le premier et perdait tous les autres. */}
        {participants.length >= PARTICIPANTS_POUR_DIVISER ? (
          <ParticipantGrid
            participants={participants}
            isVideo={call.callType === "video"}
            size={reduite ? "small" : "medium"}
          />
        ) : showRemoteVideo ? (
          <video
            ref={(el) => {
              if (el && remote && el.srcObject !== remote) {
                el.srcObject = remote
                void el.play().catch(() => undefined)
              }
            }}
            autoPlay
            playsInline
            muted
          />
        ) : (
          <div className="active-call-audio">
            <div className="active-call-avatar">
              {peerAvatar ? <img src={peerAvatar} alt="" /> : toInitials(peerName)}
            </div>
            <b>{peerName}</b>
            <span>
              {call.callType !== "video"
                ? t("call_in_progress")
                : remote
                  ? t("camera_off")
                  : t("connecting")}
            </span>
          </div>
        )}
      </div>

      {/* Commandes toujours visibles : elles n'apparaissaient qu'apres un clic
          sur la fenetre, ce qui les rendait introuvables.

          Le bouton trois points ferme la marche, tout a droite : c'est la porte
          vers les autres actions, pas une commande d'appel — il ne se melange
          donc pas aux boutons micro / raccrocher, qui restent a sa gauche. */}
      <div className="active-call-controls" onPointerDown={(e) => e.stopPropagation()}>
        <button
          onClick={restore}
          title={reunionId !== null ? t("meet_back_room") : t("back_to_call_screen")}
        >
          {reunionId !== null ? t("meet_back_room") : t("back_to_call")}
        </button>
        <button
          onClick={() => toggleMicrophone()}
          aria-pressed={!call.micOn}
          title={call.micOn ? t("mute_mic") : t("unmute_mic")}
        >
          {call.micOn ? t("muted_short") : t("mic_short")}
        </button>
        <button
          className="end"
          onClick={() => void quitter()}
          title={reunionId !== null ? t("meet_leave_room") : t("hang_up")}
        >
          {reunionId !== null ? t("meet_leave_room") : t("hang_up")}
        </button>
        {/* Inviter, transferer, changer de taille : des gestes d'appel. Une
            reunion a les siens dans sa page. */}
        {reunionId === null && (
          <div className="call-opt-anchor">
            <button
              className="more"
              onClick={() => setMenuOuvert((ouvert) => !ouvert)}
              aria-expanded={menuOuvert}
              aria-haspopup="menu"
              aria-label={t("more_actions")}
              title={t("more_actions")}
            >
              ⋮
            </button>
            <CallOptionsMenu open={menuOuvert} onClose={() => setMenuOuvert(false)} />
          </div>
        )}
      </div>
    </div>
  )
}
