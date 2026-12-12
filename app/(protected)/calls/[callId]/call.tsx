import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useNavigate, useParams, useSearchParams } from "react-router-dom"
import { useCallState } from "../../../../src/hooks/use-call"
import { RepondeurAppel } from "../../../../src/components/repondeur-appel"
import { useHasLiveVideo } from "../../../../src/hooks/use-remote-video"
import { ParticipantGrid } from "../../../../src/components/participant-grid"
import { ID_APPEL_EN_PREPARATION } from "../../../../src/services/lancer-appel"
import { CallOptionsMenu } from "../../../../src/components/call-options-menu"
import { IvrPanel } from "../../../../src/components/ivr-panel"
import { QueueStatusPanel } from "../../../../src/components/queue-status-panel"
import {
  acknowledgeCallEnded,
  quitterRepondeur,
  hangUp as hangUpCall,
  choisirSortieAudio,
  ignorerPassageVideo,
  passerEnVideo,
  peutPasserEnVideo,
  toggleCamera,
  toggleMicrophone,
  switchCamera,
  setCallDisplayMode,
  setCallAudioOutput,
} from "../../../../src/services/call-manager"
import { toInitials } from "../../../../src/data/session-user"
import { useTranslation, type Cle } from "../../../../src/i18n"
import {
  OUTPUT_VOLUME,
  appliquerSortie,
  type AudioOutputMode,
} from "../../../../src/services/audio-output"
import { useSortiesAudio } from "../../../../src/hooks/use-sorties-audio"
import { avatarDisplaySrc } from "../../../../src/lib/avatar"
import "./call-room-page.css"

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
 * Cles, pas libelles : la sortie audio se traduit AU RENDU. Un libelle resolu
 * ici resterait fige dans la langue du chargement du module.
 */
const CLE_SORTIE: Record<AudioOutputMode, Cle> = {
  earpiece: "a2_output_earpiece",
  speaker: "a2_output_speaker",
}

/** Libelles courts pour la barre de commandes, ou la place manque. */
const CLE_SORTIE_COURTE: Record<AudioOutputMode, Cle> = {
  earpiece: "a2_output_earpiece_short",
  speaker: "a2_output_speaker_short",
}

type CallScreenState = "ringing" | "active" | "ended"

function formatElapsed(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
}

export default function CallRoomPage() {
  const navigate = useNavigate()
  const { callId } = useParams<{ callId?: string }>()
  const [searchParams] = useSearchParams()
  const returnTo = searchParams.get("returnTo") || "/calls"

  const call = useCallState()
  // Declare AVANT les memos : le nom de repli d'un participant passe par `t`,
  // et une constante lue avant sa declaration leve une erreur a l'execution.
  const { t } = useTranslation()

  // Pendant la preparation, l'ecran vit a l'adresse `/calls/nouveau` : l'appel
  // n'a pas encore d'identifiant (voir `lancerAppel`).
  const isOurCall =
    (call.activeCallId !== null && call.activeCallId === callId) ||
    (call.preparation && callId === ID_APPEL_EN_PREPARATION)
  const remoteStreamEntries = useMemo(
    () => Object.entries(call.remoteStreams),
    [call.remoteStreams]
  )
  const hasRemote = remoteStreamEntries.length > 0
  // Ordre d'insertion = ordre d'arrivee des participants.
  const participantsDistants = useMemo(
    () =>
      remoteStreamEntries.map(([id, stream]) => ({
        id,
        stream,
        name: call.participantNames[id] ?? call.peerName ?? t("participant"),
        parle: call.parlent.includes(id),
      })),
    [remoteStreamEntries, call.participantNames, call.peerName, call.parlent, t]
  )
  // Vrai uniquement si le flux distant transporte une image (voir le hook).
  const remoteHasVideo = useHasLiveVideo(remoteStreamEntries[0]?.[1])

  const callState: CallScreenState = !isOurCall
    ? "ended"
    : call.role === "outgoing" && !hasRemote
      ? "ringing"
      : "active"

  const isVideo = call.callType === "video"
  // Sans image distante on retombe sur le fond motif + photo du correspondant,
  // au lieu d'un grand rectangle noir. Declare ici (et non plus bas) pour servir
  // de dependance aux effets qui branchent les flux.
  // Camera coupee chez le correspondant (31/10/2026) : son avatar, plutot qu'une
  // image figee ou noire.
  const cameraDistanteCoupee = call.camerasCoupees.includes(remoteStreamEntries[0]?.[0] ?? "")
  const showRemoteVideo =
    isVideo && callState === "active" && hasRemote && remoteHasVideo && !cameraDistanteCoupee
  /**
   * Ecran divise : chaque participant a sa tuile, avec sa photo et son nom.
   * Le grand avatar central n'a alors plus lieu d'etre — il flottait par-dessus
   * la grille, au milieu, en doublon d'une des tuiles.
   */
  const ecranDivise = participantsDistants.length >= PARTICIPANTS_POUR_DIVISER
  const peerName = call.peerName || t("a2_contact")
  const peerInitials = toInitials(peerName)
  // Photo du correspondant : le destinataire appele quand on appelle, l'appelant
  // quand on recoit. Le call-manager remplit peerAvatarUrl dans les deux sens.
  const peerAvatar = avatarDisplaySrc(call.peerAvatarUrl)

  const [elapsed, setElapsed] = useState(0)
  // Lecture refusee par le navigateur : sans cet etat, l'appel est muet et
  // l'utilisateur n'a aucune explication ni aucun moyen de reessayer.
  const [audioBlocked, setAudioBlocked] = useState(false)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [showEndConfirm, setShowEndConfirm] = useState(false)
  const [showMoreMenu, setShowMoreMenu] = useState(false)
  const [showQueueStatus, setShowQueueStatus] = useState(false)
  const [menuSortie, setMenuSortie] = useState(false)
  const sortiesAudio = useSortiesAudio(callState !== "ended")
  // Un choix n'a de sens qu'a partir de deux sorties : sinon, la bascule.
  const choixDeSortie = sortiesAudio.length > 1
  const sortieCourante =
    sortiesAudio.find((s) => s.deviceId === call.sortieAudioId) ??
    sortiesAudio.find((s) => s.deviceId === "default") ??
    sortiesAudio[0]
  const fenetreDispo =
    typeof document !== "undefined" &&
    document.pictureInPictureEnabled === true &&
    "requestPictureInPicture" in HTMLVideoElement.prototype
  const [pipPos, setPipPos] = useState({ x: 0, y: 0 })
  const pipDrag = useRef<{ x: number; y: number; ox: number; oy: number; active: boolean }>({
    x: 0,
    y: 0,
    ox: 0,
    oy: 0,
    active: false,
  })

  const liveTimerRef = useRef<number | null>(null)
  const showControlsTimerRef = useRef<number | null>(null)
  const leaveTimerRef = useRef<number | null>(null)
  const localVideoRef = useRef<HTMLVideoElement | null>(null)
  const localFullVideoRef = useRef<HTMLVideoElement | null>(null)
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null)
  const remoteAudioRefs = useRef<Map<string, HTMLAudioElement>>(new Map())

  // Chronometre pendant l'appel actif
  useEffect(() => {
    if (callState !== "active") {
      if (liveTimerRef.current !== null) {
        window.clearInterval(liveTimerRef.current)
        liveTimerRef.current = null
      }
      return
    }
    liveTimerRef.current = window.setInterval(() => setElapsed((value) => value + 1), 1000)
    return () => {
      if (liveTimerRef.current !== null) {
        window.clearInterval(liveTimerRef.current)
        liveTimerRef.current = null
      }
    }
  }, [callState])

  /*
   * Appel termine (par nous ou a distance) : petit ecran de fin puis retour.
   *
   * 🔴 SAUF QUAND LE REPONDEUR A LA MAIN. L'appel est fini — il devait l'etre,
   * sans quoi le telephone d'en face sonnerait pendant qu'on dicte — mais
   * l'ECRAN, lui, doit rester : c'est la-dedans qu'on ecoute l'accueil et qu'on
   * enregistre. Sans cette garde, il se fermait au bout d'une seconde et demie,
   * avant meme qu'on ait vu ce qu'on nous proposait.
   */
  useEffect(() => {
    if (callState !== "ended" || call.repondeur) return
    leaveTimerRef.current = window.setTimeout(() => {
      acknowledgeCallEnded()
      // `replace` : l'ecran d'appel disparait de l'historique. Sans cela, le
      // bouton « retour » du navigateur ou du telephone y ramenait apres la fin
      // de l'appel — sur un ecran qui ne correspond plus a rien.
      navigate(returnTo, { replace: true })
    }, 1600)
    return () => {
      if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current)
    }
  }, [callState, call.repondeur, navigate, returnTo])

  /**
   * Changer de camera echange la piste DANS le meme MediaStream : ni la
   * reference du flux, ni `camOn` ne bougent. Sans l'identifiant de la piste en
   * dependance, l'apercu resterait branche sur l'ancienne image.
   */
  const idPisteLocale = call.localStream?.getVideoTracks()[0]?.id ?? null

  // Branche le flux local sur l'apercu video (PiP)
  useEffect(() => {
    if (localVideoRef.current && call.localStream)
      localVideoRef.current.srcObject = call.localStream
    if (localFullVideoRef.current && call.localStream)
      localFullVideoRef.current.srcObject = call.localStream
  }, [call.localStream, callState, call.camOn, idPisteLocale])

  // Branche le premier flux distant sur la grande video. `showRemoteVideo` est
  // dans les dependances : l'element <video> n'est monte que lorsqu'il passe a
  // vrai, il faut donc rebrancher le flux a ce moment-la.
  useEffect(() => {
    if (remoteVideoRef.current && remoteStreamEntries.length > 0) {
      remoteVideoRef.current.srcObject = remoteStreamEntries[0][1]
    }
  }, [remoteStreamEntries, callState, showRemoteVideo])

  /*
   * 🔴 FENETRE FLOTTANTE DU NAVIGATEUR (06/11/2026), comme WhatsApp : l'image
   * du correspondant reste a l'ecran quand on passe a un autre onglet ou une
   * autre application. Chrome l'ouvre de lui-meme pour un appel video si la
   * page le lui propose (`enterpictureinpicture` de Media Session) ; partout
   * ailleurs, le bouton « Fenetre » le fait a la demande.
   */
  useEffect(() => {
    if (!fenetreDispo || !showRemoteVideo || !("mediaSession" in navigator)) return
    const ouvrir = () => {
      void remoteVideoRef.current?.requestPictureInPicture().catch(() => undefined)
    }
    try {
      navigator.mediaSession.setActionHandler(
        "enterpictureinpicture" as MediaSessionAction,
        ouvrir
      )
    } catch {
      // Navigateur qui ne connait pas cette action : le bouton reste.
      return
    }
    return () => {
      try {
        navigator.mediaSession.setActionHandler("enterpictureinpicture" as MediaSessionAction, null)
      } catch {
        // idem
      }
    }
  }, [fenetreDispo, showRemoteVideo])

  // La fenetre se ferme avec l'appel.
  useEffect(() => {
    if (callState === "ended" && document.pictureInPictureElement) {
      void document.exitPictureInPicture().catch(() => undefined)
    }
  }, [callState])

  // Volume des sorties audio distantes (haut-parleur on/off). Le son passe
  // uniquement par les <audio> : la grande <video> reste muette en permanence,
  // sinon le meme flux serait joue deux fois (effet d'echo).
  useEffect(() => {
    const volume = isVideo ? OUTPUT_VOLUME.speaker : OUTPUT_VOLUME[call.audioOutput]
    for (const audio of remoteAudioRefs.current.values()) {
      // On regle le NIVEAU et non la coupure : couper le son distant faisait
      // passer la bascule pour un second bouton « muet », alors qu'elle sert a
      // choisir entre ecoute a l'oreille et haut-parleur.
      audio.muted = false
      audio.volume = volume
      appliquerSortie(audio, call.sortieAudioId)
    }
  }, [call.audioOutput, call.sortieAudioId, isVideo, remoteStreamEntries])

  /**
   * Quitter l'ecran d'appel sans raccrocher : l'appel passe en fenetre moyenne.
   *
   * Le menu lateral reste accessible pendant un appel, et un clic dedans
   * demontait cet ecran alors que `displayMode` valait toujours « full » — la
   * fenetre flottante ne s'affiche pas dans ce mode, et l'appel disparaissait
   * donc completement de l'ecran tout en continuant. La bascule est faite ici,
   * au demontage, pour couvrir d'un coup tous les departs : menu lateral,
   * bouton « Chat », retour du navigateur.
   *
   * L'etat est lu dans une ref : le nettoyage d'un effet sans dependances
   * capture les valeurs du premier rendu, qui seraient perimees.
   */
  const etatCourant = useRef(call)
  etatCourant.current = call
  useEffect(() => {
    return () => {
      const actuel = etatCourant.current
      // Appel raccroche (plus d'id), ou taille deja choisie par l'utilisateur
      // dans le menu : on ne repasse pas par-dessus.
      if (!actuel.activeCallId || actuel.displayMode !== "full") return
      // Le mode strict de React rejoue le nettoyage juste apres le montage.
      // L'adresse, elle, ne ment pas : si on est toujours sur l'ecran d'appel,
      // c'est un faux demontage. `endsWith` couvre le basename /webapp/.
      if (window.location.pathname.endsWith(`/calls/${actuel.activeCallId}`)) return
      setCallDisplayMode("medium")
    }
  }, [])

  /**
   * Deblocage manuel du son. Certains navigateurs mobiles refusent la lecture
   * malgre le decroche et n'acceptent qu'un geste dedie sur un element visible.
   */
  const unblockAudio = useCallback(() => {
    for (const audio of remoteAudioRefs.current.values()) {
      audio.muted = false
      audio.volume = isVideo ? OUTPUT_VOLUME.speaker : OUTPUT_VOLUME[call.audioOutput]
      void audio
        .play()
        .then(() => setAudioBlocked(false))
        .catch(() => undefined)
    }
  }, [isVideo, call.audioOutput])

  const resetHideTimer = useCallback(() => {
    setControlsVisible(true)
    if (showControlsTimerRef.current !== null) {
      window.clearTimeout(showControlsTimerRef.current)
      showControlsTimerRef.current = null
    }
    // Menu ouvert : pas d'effacement automatique. La barre emporterait le menu
    // avec elle au bout de quatre secondes, en pleine lecture.
    if (isVideo && callState === "active" && !showMoreMenu) {
      showControlsTimerRef.current = window.setTimeout(() => setControlsVisible(false), 4000)
    }
  }, [isVideo, callState, showMoreMenu])

  useEffect(() => {
    resetHideTimer()
    return () => {
      if (showControlsTimerRef.current !== null) {
        window.clearTimeout(showControlsTimerRef.current)
        showControlsTimerRef.current = null
      }
    }
  }, [resetHideTimer])

  const doHangUp = useCallback(() => {
    setShowEndConfirm(false)
    void hangUpCall()
  }, [])

  const stateLabel: Record<CallScreenState, string> = {
    // Les trois états demandés sont fondés sur les évènements réels de signalisation.
    // Standard : personne ne sonne tant que l'appelant n'a pas choisi. Laisser
    // « Sonnerie… » dirait exactement le contraire de ce qui se passe.
    ringing: call.ivr
      ? call.ivr.step === "menu"
        ? t("ivr_title")
        : t("ivr_connecting_to", { service: call.ivr.serviceChoisi ?? t("ivr_your_service") })
      : call.preparation
        ? t("call_calling")
        : call.progress === "ringing"
          ? t("call_ringing")
          : t("call_connecting"),
    active:
      // « Reconnexion… » passe devant le chronometre, et le chronometre n'est
      // pas remis a zero pour autant : l'appel n'a pas recommence, il traverse
      // un trou. C'est aussi ce qui le distingue de « Connexion… », qui decrit
      // un appel qui n'a jamais abouti.
      call.reconnexion
        ? t("call_reconnecting")
        : (call.progress === "ongoing"
            ? `${t("call_ongoing")} — ${formatElapsed(elapsed)}`
            : formatElapsed(elapsed)) +
          // « Connexion faible », comme WhatsApp (31/10/2026).
          (call.connexionFaible ? ` · ${t("call_weak_connection")}` : ""),
    ended: t("call_ended"),
  }

  const statusColor =
    callState === "active"
      ? "var(--success)"
      : callState === "ended"
        ? "var(--danger)"
        : "var(--accent)"

  return (
    <>
      <div className="call-room-root" onMouseMove={resetHideTimer} onClick={resetHideTimer}>
        {/* Sorties audio des participants distants (aussi utilisees en appel video coupe) */}
        {remoteStreamEntries.map(([peerId, stream]) => (
          <audio
            key={peerId}
            autoPlay
            ref={(el) => {
              if (el) {
                if (el.srcObject !== stream) {
                  el.srcObject = stream
                  // Un element neuf sort deja a plein volume, mais un navigateur
                  // mobile peut recycler l'element : on ne laisse pas le niveau
                  // de sortie au hasard.
                  el.volume = 1
                  // autoPlay seul peut etre refuse par le navigateur : on force
                  // la lecture, le clic d'appel/decroche fait office de geste.
                  // L'echec est retenu, pas avale : c'est la seule facon de
                  // proposer un deblocage au lieu d'un appel muet inexplique.
                  void el
                    .play()
                    .then(() => setAudioBlocked(false))
                    .catch(() => setAudioBlocked(true))
                }
                el.muted = false
                el.volume = isVideo ? OUTPUT_VOLUME.speaker : OUTPUT_VOLUME[call.audioOutput]
                appliquerSortie(el, call.sortieAudioId)
                remoteAudioRefs.current.set(peerId, el)
              } else {
                remoteAudioRefs.current.delete(peerId)
              }
            }}
          />
        ))}

        <div className="bg-layer">
          {/* Appel de groupe : tous les participants, en grille defilante. Le
              rendu precedent ne branchait que remoteStreamEntries[0] et perdait
              donc tous les autres flux, deja recus.

              Le motif reste dessous : un appel de groupe audio doit avoir le
              meme fond qu'un appel audio a deux, la division de l'ecran ne
              change pas la nature de l'appel. */}
          {ecranDivise ? (
            <div className={isVideo ? "grid-layer" : "grid-layer sur-motif"}>
              <ParticipantGrid participants={participantsDistants} isVideo={isVideo} size="full" />
            </div>
          ) : showRemoteVideo ? (
            <video ref={remoteVideoRef} className="bg-video" autoPlay playsInline muted />
          ) : isVideo && callState === "ringing" && call.localStream ? (
            <video
              ref={localFullVideoRef}
              className="bg-video"
              autoPlay
              playsInline
              muted
              style={{ transform: "scaleX(-1)" }}
            />
          ) : (
            <div className="bg-audio-pattern" />
          )}
        </div>

        {/* L'enregistrement se dit pendant tout l'appel, commandes visibles ou
            non (12/12/2026). */}
        {call.appelEnregistre && callState === "active" && (
          <div className="mention-enregistrement" role="status">
            <span className="point" aria-hidden="true" />
            {t("call_recorded_notice")}
          </div>
        )}

        <div className="room-content">
          <div className="room-top">
            <div className="room-top-left">
              <button
                className="back-btn"
                onClick={() => {
                  if (callState === "active") {
                    setShowEndConfirm(true)
                  } else if (callState === "ringing") {
                    setShowEndConfirm(true)
                  } else {
                    navigate(returnTo, { replace: true })
                  }
                }}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <path d="M19 12H5M12 5l-7 7 7 7" />
                </svg>
                {t("back")}
              </button>

              <div className="call-type-pill">
                {callState === "active" && <div className="status-dot-live" />}
                {isVideo ? (
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  >
                    <polygon points="23 7 16 12 23 17 23 7" />
                    <rect x="1" y="5" width="15" height="14" rx="2" />
                  </svg>
                ) : (
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  >
                    <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
                  </svg>
                )}
                {isVideo ? t("filter_video") : t("filter_audio")}
                {call.isGroup ? ` (${t("a2_group")})` : ""}
              </div>
            </div>

            {/* Uniquement pour un agent EN TRAIN de prendre un appel routé par
                un centre (demande user 15/08/2026) — nul pour un appel ordinaire. */}
            {call.activeIvrFromId && (
              <button
                className="queue-status-btn"
                onClick={() => setShowQueueStatus(true)}
                title="Liste d'attente"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
                </svg>
                Liste d'attente
              </button>
            )}
          </div>

          {showQueueStatus && call.activeIvrFromId && (
            <QueueStatusPanel
              centerAlanyaID={call.activeIvrFromId}
              onClose={() => setShowQueueStatus(false)}
            />
          )}

          {audioBlocked && (
            <button className="audio-unblock" onClick={unblockAudio}>
              {t("audio_blocked")}
            </button>
          )}

          {/* Avatar + nom + statut : masques quand la video distante s'affiche
              (sinon le nom en gros recouvre l'image de l'interlocuteur), et
              quand l'ecran est divise (chaque tuile porte deja sa photo et son
              nom — le grand cercle central faisait doublon par-dessus). */}
          {!showRemoteVideo && !ecranDivise && (
            <div className="room-center">
              <div className="contact-avatar-wrap">
                <div
                  className="contact-avatar"
                  style={{ background: "var(--accent-dim)", color: "var(--accent)" }}
                >
                  {callState === "active" && (
                    <>
                      <div className="pulse-ring" style={{ color: "var(--accent)" }} />
                      <div className="pulse-ring" style={{ color: "var(--accent)" }} />
                      <div className="pulse-ring" style={{ color: "var(--accent)" }} />
                    </>
                  )}
                  {peerAvatar ? (
                    <img className="contact-avatar-photo" src={peerAvatar} alt="" />
                  ) : (
                    peerInitials
                  )}
                </div>
              </div>

              <div className="contact-name">{peerName}</div>
              <div className="call-status" style={{ color: statusColor }}>
                {callState === "active" && <div className="status-dot-live" />}
                {stateLabel[callState]}
                {callState === "active" && call.isGroup
                  ? ` — ${t("a2_participants_count", { n: remoteStreamEntries.length + 1 })}`
                  : ""}
              </div>
              {/* Transfert supervise : entre l'invitation et le depart, rien ne
                  bougerait a l'ecran sans ce rappel. */}
              {call.transferPending && (
                <div className="call-status" style={{ color: "var(--accent)", marginTop: 8 }}>
                  {t("transfer_waiting")}
                </div>
              )}
              {call.error && (
                <div className="call-status" style={{ color: "var(--danger)", marginTop: 8 }}>
                  {call.error}
                </div>
              )}
              {/* SERVEUR VOCAL — affiche DANS l'ecran d'appel, et non sur un
                  ecran a part. Le contrat est le meme que sur mobile : rien a
                  ouvrir, rien a preparer, et quand l'agent decroche le panneau
                  disparait sous un ecran d'appel qui etait deja la. */}
              {call.ivr && <IvrPanel session={call.ivr} />}
            </div>
          )}

          {/* Video connectee ou ecran divise : un bandeau discret rappelle la
              duree et le nombre de participants, sans rien recouvrir. C'est ce
              qui remplace le bloc central quand celui-ci n'a plus lieu d'etre. */}
          {(showRemoteVideo || ecranDivise) && (
            <div className="video-name-chip">
              <span className="video-name-chip-name">
                {ecranDivise
                  ? t("a2_participants_count", { n: remoteStreamEntries.length + 1 })
                  : peerName}
              </span>
              <span className="video-name-chip-time">
                <span className="status-dot-live" />
                {formatElapsed(elapsed)}
                {!ecranDivise && call.isGroup
                  ? ` — ${t("a2_participants_count", { n: remoteStreamEntries.length + 1 })}`
                  : ""}
              </span>
              {/* Le bloc central portait ces deux messages : sans lui, ils
                  n'auraient plus nulle part ou s'afficher. */}
              {call.transferPending && (
                <span className="video-name-chip-time" style={{ color: "var(--accent)" }}>
                  {t("a2_transfer_ongoing")}
                </span>
              )}
              {call.error && (
                <span className="video-name-chip-time" style={{ color: "var(--danger)" }}>
                  {call.error}
                </span>
              )}
            </div>
          )}

          {/* Apercu de sa propre camera : visible aussi pendant la sonnerie */}
          {isVideo && callState === "active" && call.localStream && (
            <div
              className="local-video-pip"
              style={{
                transform: `translate(${pipPos.x}px, ${pipPos.y}px)`,
                touchAction: "none",
                cursor: "grab",
              }}
              onPointerDown={(e) => {
                pipDrag.current = {
                  x: e.clientX,
                  y: e.clientY,
                  ox: pipPos.x,
                  oy: pipPos.y,
                  active: true,
                }
                e.currentTarget.setPointerCapture(e.pointerId)
              }}
              onPointerMove={(e) => {
                const d = pipDrag.current
                if (d.active) setPipPos({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y })
              }}
              onPointerUp={() => {
                pipDrag.current.active = false
              }}
            >
              {call.camOn ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    transform: "scaleX(-1)",
                  }}
                />
              ) : (
                <div className="pip-no-cam">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  >
                    <line x1="1" y1="1" x2="23" y2="23" />
                    <path d="M21 21H3a2 2 0 01-2-2V8a2 2 0 012-2h3m3-3h6l2 3h4a2 2 0 012 2v9.34" />
                  </svg>
                </div>
              )}
            </div>
          )}

          {/* 🔴 LES COMMANDES CEDENT LA PLACE AU REPONDEUR, elles ne se cachent
              pas DERRIERE lui. Une premiere version posait un panneau par-dessus
              cette rangee, sur un voile a 45 % : Micro, Haut-parleur et
              Raccrocher transparaissaient au travers, juste derriere les boutons
              du repondeur. Un appel termine n'a de toute facon plus aucune
              commande a offrir — il n'y a rien a couper ni a raccrocher. */}
          {/* Camera avant / arriere, en haut a droite (24/11/2026, demande
              du user) : elle n'encombre plus la rangee des commandes. Elle
              se cache avec elles. */}
          {isVideo && !call.repondeur && (
            <button
              type="button"
              className={`basculer-camera ${!controlsVisible && callState === "active" ? "hidden" : ""}`}
              onClick={() => void switchCamera()}
              aria-label={t("switch_camera")}
              title={t("a2_flip_camera_short")}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 16v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2l2-3h4l2 3h2a2 2 0 0 1 2 2v1" />
                <path d="M15 12h6l-3-3" />
                <path d="M9 14a3 3 0 0 0 5.2 2" />
              </svg>
            </button>
          )}
          {!call.repondeur && (
          <div
            className={`controls-bar ${!controlsVisible && isVideo && callState === "active" ? "hidden" : ""}`}
          >
            {/* Le correspondant est passe en video : on le voit, il ne nous
                voit pas encore. Comme WhatsApp, on propose la camera. */}
            {call.passageVideoPar && (
              // Deux lignes (24/11/2026, demande du user) : la phrase et
              // l'icone, puis les deux boutons — comme sur le mobile.
              <div className="passage-video">
                <div className="passage-video-texte">
                  <span>{t("call_peer_switched_video", { name: call.passageVideoPar })}</span>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M23 7l-7 5 7 5V7z" /><rect x="1" y="5" width="15" height="14" rx="2" ry="2" /></svg>
                </div>
                <div className="passage-video-actions">
                  <button type="button" className="passage-video-plus-tard" onClick={() => ignorerPassageVideo()}>
                    {t("call_not_now")}
                  </button>
                  <button type="button" className="passage-video-oui" onClick={() => void passerEnVideo()}>
                    {t("call_turn_on_camera")}
                  </button>
                </div>
              </div>
            )}
            <div className="controls-inner">
              <button
                className="ctrl-btn"
                onClick={() => toggleMicrophone()}
                aria-label={call.micOn ? t("mute_mic") : t("unmute_mic")}
              >
                <div className={`ctrl-btn-icon ${call.micOn ? "ctrl-on" : "ctrl-off"}`}>
                  {call.micOn ? (
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    >
                      <path d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z" />
                      <path d="M19 10v2a7 7 0 01-14 0v-2M12 19v4M8 23h8" />
                    </svg>
                  ) : (
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    >
                      <line x1="1" y1="1" x2="23" y2="23" />
                      <path d="M9 9v3a3 3 0 005.12 2.12M15 9.34V4a3 3 0 00-5.94-.6" />
                      <path d="M17 16.95A7 7 0 015 12v-2m14 0v2a7 7 0 01-.11 1.23M12 19v4M8 23h8" />
                    </svg>
                  )}
                </div>
                <span className="ctrl-btn-label">
                  {call.micOn ? t("mic_short") : t("muted_short")}
                </span>
              </button>

              {isVideo && (
                <button
                  className="ctrl-btn"
                  onClick={() => toggleCamera()}
                  aria-label={call.camOn ? t("turn_off_camera") : t("turn_on_camera")}
                >
                  <div className={`ctrl-btn-icon ${call.camOn ? "ctrl-on" : "ctrl-off"}`}>
                    {call.camOn ? (
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      >
                        <polygon points="23 7 16 12 23 17 23 7" />
                        <rect x="1" y="5" width="15" height="14" rx="2" />
                      </svg>
                    ) : (
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      >
                        <line x1="1" y1="1" x2="23" y2="23" />
                        <path d="M21 21H3a2 2 0 01-2-2V8a2 2 0 012-2h3m3-3h6l2 3h4a2 2 0 012 2v9.34M23 7l-7 5 7 5V7z" />
                      </svg>
                    )}
                  </div>
                  <span className="ctrl-btn-label">
                    {call.camOn ? t("a2_cam_short") : t("a2_cam_off_short")}
                  </span>
                </button>
              )}

              {/* La fenetre flottante, a la demande (06/11/2026). */}
              {fenetreDispo && showRemoteVideo && (
                <button
                  className="ctrl-btn"
                  onClick={() => {
                    const video = remoteVideoRef.current
                    if (!video) return
                    if (document.pictureInPictureElement) {
                      void document.exitPictureInPicture().catch(() => undefined)
                    } else {
                      void video.requestPictureInPicture().catch(() => undefined)
                    }
                  }}
                  aria-label={t("call_pip")}
                  title={t("call_pip")}
                >
                  <div className="ctrl-btn-icon ctrl-on">
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    >
                      <rect x="2" y="4" width="20" height="16" rx="2" />
                      <rect x="12" y="12" width="8" height="6" rx="1" fill="currentColor" />
                    </svg>
                  </div>
                  <span className="ctrl-btn-label">{t("call_pip_short")}</span>
                </button>
              )}

              {/* Sortie audio au choix : casque, Bluetooth... (06/11/2026). */}
              {choixDeSortie && (
                <div className="sortie-audio">
                  <button
                    className="ctrl-btn"
                    onClick={() => setMenuSortie((v) => !v)}
                    aria-haspopup="menu"
                    aria-expanded={menuSortie}
                    aria-label={t("audio_out_title")}
                    title={sortieCourante?.label}
                  >
                    <div className="ctrl-btn-icon ctrl-on">
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      >
                        <path d="M3 18v-6a9 9 0 0118 0v6" />
                        <path d="M21 19a2 2 0 01-2 2h-1v-6h3zM3 19a2 2 0 002 2h1v-6H3z" />
                      </svg>
                    </div>
                    <span className="ctrl-btn-label">{t("audio_out_short")}</span>
                  </button>
                  {menuSortie && (
                    <div className="sortie-audio-menu" role="menu">
                      {sortiesAudio.map((s) => (
                        <button
                          key={s.deviceId}
                          type="button"
                          role="menuitemradio"
                          aria-checked={s.deviceId === sortieCourante?.deviceId}
                          className={s.deviceId === sortieCourante?.deviceId ? "choisie" : ""}
                          onClick={() => {
                            choisirSortieAudio(s.deviceId === "default" ? null : s.deviceId)
                            setMenuSortie(false)
                          }}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Appel audio a deux : passer en video (06/11/2026). */}
              {!isVideo && callState === "active" && peutPasserEnVideo() && (
                <button
                  className="ctrl-btn"
                  onClick={() => void passerEnVideo()}
                  aria-label={t("video_call")}
                >
                  <div className="ctrl-btn-icon ctrl-off">
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    >
                      <polygon points="23 7 16 12 23 17 23 7" />
                      <rect x="1" y="5" width="15" height="14" rx="2" />
                    </svg>
                  </div>
                  <span className="ctrl-btn-label">{t("a2_cam_short")}</span>
                </button>
              )}

              {/* Uniquement sur les appels audio : un appel video reste au
                  haut-parleur, sans bascule possible. */}
              {!isVideo && !choixDeSortie && (
                <button
                  className="ctrl-btn"
                  onClick={() =>
                    setCallAudioOutput(call.audioOutput === "speaker" ? "earpiece" : "speaker")
                  }
                  aria-label={t(CLE_SORTIE[call.audioOutput])}
                  aria-pressed={call.audioOutput === "speaker"}
                  title={
                    call.audioOutput === "speaker"
                      ? t("a2_switch_to_earpiece")
                      : t("a2_switch_to_speaker")
                  }
                >
                  <div
                    className={`ctrl-btn-icon ${call.audioOutput === "speaker" ? "ctrl-on" : "ctrl-off"}`}
                  >
                    {call.audioOutput === "speaker" ? (
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      >
                        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                        <path d="M19.07 4.93a10 10 0 010 14.14M15.54 8.46a5 5 0 010 7.07" />
                      </svg>
                    ) : (
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      >
                        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                        <line x1="23" y1="9" x2="17" y2="15" />
                        <line x1="17" y1="9" x2="23" y2="15" />
                      </svg>
                    )}
                  </div>
                  <span className="ctrl-btn-label">{t(CLE_SORTIE_COURTE[call.audioOutput])}</span>
                </button>
              )}

              {call.activeConvId && (
                <button
                  className="ctrl-btn"
                  // La reduction est faite au demontage de l'ecran, pour tous
                  // les departs a la fois : bouton, menu lateral, retour
                  // navigateur.
                  onClick={() => navigate(`/chats/${call.activeConvId}`)}
                  aria-label={t("open_chat")}
                >
                  <div className="ctrl-btn-icon ctrl-on">
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    >
                      <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
                    </svg>
                  </div>
                  <span className="ctrl-btn-label">{t("call_chat")}</span>
                </button>
              )}

              <button
                className="ctrl-btn"
                onClick={() => {
                  if (callState === "active") setShowEndConfirm(true)
                  else doHangUp()
                }}
                aria-label={t("hang_up")}
              >
                <div className="ctrl-btn-icon ctrl-end" style={{ width: 60, height: 60 }}>
                  <svg
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  >
                    <path
                      d="M10.68 13.31a16 16 0 003.41 2.6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 002.81.7 2 2 0 012 2V21a2 2 0 01-2 2A17 17 0 013 5a2 2 0 012-2h3.5a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L9.49 10a16 16 0 001.19 3.31z"
                      style={{ transform: "rotate(135deg)", transformOrigin: "center" }}
                    />
                  </svg>
                </div>
                <span className="ctrl-btn-label" style={{ color: "#fca5a5" }}>
                  {t("hang_up")}
                </span>
              </button>

              {/* Dernier de la barre, tout a droite : le menu n'est pas une
                  commande d'appel, il ouvre les autres actions. Toutes les
                  commandes — micro, camera, chat, raccrocher — restent a sa
                  gauche, comme dans les fenetres reduites. */}
              <div className="call-opt-anchor">
                <button
                  className="ctrl-btn"
                  onClick={() => setShowMoreMenu((ouvert) => !ouvert)}
                  aria-expanded={showMoreMenu}
                  aria-haspopup="menu"
                  aria-label={t("more_actions")}
                  title={t("more_actions")}
                >
                  <div className="ctrl-btn-icon ctrl-on">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                      <circle cx="12" cy="5" r="2" />
                      <circle cx="12" cy="12" r="2" />
                      <circle cx="12" cy="19" r="2" />
                    </svg>
                  </div>
                  <span className="ctrl-btn-label">{t("more")}</span>
                </button>
                <CallOptionsMenu
                  open={showMoreMenu}
                  onClose={() => setShowMoreMenu(false)}
                  returnTo={returnTo}
                />
              </div>
            </div>
          </div>
          )}

          {/* La feuille du repondeur : opaque, collee au bas, exactement la ou
              etaient les commandes. Rien ne flotte et rien ne transparait. */}
          {call.repondeur && (
            <RepondeurAppel
              callId={call.repondeur.callId}
              accueilUrl={call.repondeur.accueilUrl}
              nom={call.repondeur.nom}
              // ⚠️ LE TYPE VIENT DU REPONDEUR, PAS DE L'ECRAN. L'appel est deja
              // termine quand cette feuille parait : `isVideo` se lit sur un
              // etat que `clearCall` a remis a neuf, et retomberait sur
              // « audio » pour un appel video.
              video={call.repondeur.type === "video"}
              absence={call.repondeur.absence}
              onFermer={quitterRepondeur}
            />
          )}
        </div>

        {callState === "ended" && !call.repondeur && (
          <div className="ended-overlay">
            <div className="ended-icon">
              <svg
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#4B5563"
                strokeWidth="1.5"
                strokeLinecap="round"
              >
                <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
              </svg>
            </div>
            <div className="ended-title">{t("call_ended_title")}</div>
            {elapsed > 0 && (
              <div className="ended-duration">{`${t("call_duration")}: ${formatElapsed(elapsed)}`}</div>
            )}
          </div>
        )}

        {showEndConfirm && (
          <div className="confirm-overlay">
            <div className="confirm-card">
              <div className="confirm-title">{t("hang_up_confirm")}</div>
              <div className="confirm-sub">
                {t("call_will_end").replace("{name}", peerName)}
                {elapsed > 0 && (
                  <>
                    <br />
                    {`${t("current_duration")}: ${formatElapsed(elapsed)}`}
                  </>
                )}
              </div>
              <div className="confirm-btns">
                <button className="confirm-cancel" onClick={() => setShowEndConfirm(false)}>
                  {t("cancel")}
                </button>
                <button className="confirm-end" onClick={doHangUp}>
                  {t("hang_up")}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
