import { useEffect, useRef, useState } from "react"
import type { CallDisplayMode } from "../services/call-manager"
import { toInitials } from "../data/session-user"
import { AvatarCircle } from "./avatar-circle"
import { useTranslation } from "../i18n"
import "./participant-grid.css"

/**
 * Grille des participants d'un appel de groupe — et d'une reunion, qui EST un
 * appel a plusieurs, avec un ordre du jour en plus. Le media est le meme, la
 * grille aussi : la salle de reunion n'a pas sa copie.
 *
 * Jusqu'ici l'ecran d'appel ne branchait que `remoteStreams[0]` : les flux des
 * autres participants etaient recus mais jamais affiches. Cette grille les rend
 * tous, avec une disposition qui suit la taille de la fenetre :
 *
 * - grand ecran : autant de colonnes que la largeur en permet, defilement
 *   vertical au-dela ;
 * - ecran moyen : la meme grille, avec des tuiles de la taille du petit ecran ;
 * - petit ecran : une seule tuile visible, celle du premier participant arrive
 *   apres nous, et un defilement vertical par tuile pour parcourir les autres un
 *   par un ;
 * - salle de reunion (« room ») : des cadres larges sur plusieurs colonnes,
 *   regles pour le grand ecran, qui restent FRANCHEMENT GRANDS sur telephone —
 *   une ou deux tuiles par ligne, et on defile pour voir les autres. Passe un
 *   seuil, retrecir ne montre plus des visages mais des timbres-poste.
 *
 * Le son ne passe PAS par ces tuiles : les elements `<video>` restent muets, et
 * l'ecran d'appel garde un `<audio>` par participant. C'est ce qui permet a
 * plusieurs voix de se superposer sans qu'aucune ne coupe les autres, et cela
 * evite qu'un meme flux soit joue deux fois.
 */
export interface Participant {
  id: string
  stream: MediaStream
  name: string
  /**
   * Photo de profil, quand on la connait.
   *
   * Sans elle, la tuile d'un participant dont la camera est coupee montrait ses
   * INITIALES alors que sa photo existait ailleurs dans l'application. Le
   * commentaire de ce fichier promettait pourtant de « retomber sur la photo » :
   * il decrivait une intention que le type rendait impossible.
   */
  avatarUrl?: string | null
  /**
   * Ce pair a-t-il coupe son micro ? Vient de l'annonce `meeting_state`, jamais
   * de la piste — voir la note au-dessus de `TuileParticipant`.
   *
   * ABSENT = jamais annonce = suppose ouvert. Les appels ordinaires n'ont aucun
   * canal `meeting_state` : ils laissent le champ vide et gardent la pastille
   * « ouvert », exactement comme avant.
   */
  muted?: boolean
  /** Il parle en ce moment : sa tuile s'encadre (06/11/2026). */
  parle?: boolean
  /**
   * Sa camera est fermee d'apres le serveur (reunion, quatre cameras au plus,
   * 23/12/2026) : la photo plutot qu'une image noire. Absent : on se fie a la
   * piste, comme avant.
   */
  cameraCoupee?: boolean
  /** Ma propre camera : retournee, c'est ainsi qu'on se voit. */
  miroir?: boolean
}

/**
 * Taille de la grille. Les trois premieres suivent la fenetre d'appel
 * (`CallDisplayMode`) ; « room » est propre a la salle de reunion, ou la grille
 * occupe la page entiere et n'a pas a se plier au format d'une vignette.
 */
export type TailleGrille = CallDisplayMode | "room"

/**
 * Un flux distant peut etre `live` sans transporter d'image — camera coupee, ou
 * premiere frame pas encore arrivee. On surveille donc l'etat reel de la piste
 * pour retomber sur la photo plutot que d'afficher un rectangle noir.
 */
function usePisteVideoVivante(stream: MediaStream): boolean {
  const [vivante, setVivante] = useState(false)

  useEffect(() => {
    const evaluer = () =>
      setVivante(
        stream.getVideoTracks().some((piste) => piste.readyState === "live" && !piste.muted)
      )
    evaluer()

    const pistes = stream.getVideoTracks()
    for (const piste of pistes) {
      piste.addEventListener("mute", evaluer)
      piste.addEventListener("unmute", evaluer)
      piste.addEventListener("ended", evaluer)
    }
    stream.addEventListener("addtrack", evaluer)
    stream.addEventListener("removetrack", evaluer)
    return () => {
      for (const piste of pistes) {
        piste.removeEventListener("mute", evaluer)
        piste.removeEventListener("unmute", evaluer)
        piste.removeEventListener("ended", evaluer)
      }
      stream.removeEventListener("addtrack", evaluer)
      stream.removeEventListener("removetrack", evaluer)
    }
  }, [stream])

  return vivante
}

/*
 * ⚠️ IL N'Y A PAS D'EQUIVALENT AUDIO A `usePisteVideoVivante`, ET C'EST VOULU.
 *
 * Un crochet lisait ici `piste.muted` pour deduire qu'un pair s'etait coupe.
 * Il ne pouvait pas marcher : `muted` decrit une piste qui N'ARRIVE PAS —
 * reseau, source disparue — et non une piste volontairement fermee. Couper son
 * micro met `enabled` a faux chez l'EMETTEUR, ce qui laisse partir des trames
 * de silence : rien ne change chez le recepteur, et l'evenement `mute` ne se
 * declenche jamais. La pastille affichait donc « micro ouvert » en permanence.
 *
 * L'information ne peut que se DIRE : elle arrive par `meeting_state`, portee
 * jusqu'ici par la propriete `muted` du participant.
 */

function TuileParticipant({
  participant,
  isVideo,
}: {
  participant: Participant
  isVideo: boolean
}) {
  const { t } = useTranslation()
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const imageVivante = usePisteVideoVivante(participant.stream)
  // Non annonce = suppose ouvert. Afficher « coupe » sur un simple silence
  // reseau ferait taire quelqu'un qui parle.
  const microVivant = participant.muted !== true
  const montrerVideo = isVideo && imageVivante && participant.cameraCoupee !== true

  useEffect(() => {
    const element = videoRef.current
    if (element && element.srcObject !== participant.stream) {
      element.srcObject = participant.stream
      // La lecture peut etre refusee : sans image on retombe sur la photo, ce qui
      // vaut mieux qu'une tuile noire.
      void element.play().catch(() => undefined)
    }
  }, [participant.stream, montrerVideo])

  return (
    <div className={participant.parle ? "pg-tile parle" : "pg-tile"}>
      {montrerVideo ? (
        // Muet volontairement : le son passe par les <audio> de l'ecran d'appel.
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={participant.miroir ? "pg-video miroir" : "pg-video"}
        />
      ) : (
        // `AvatarCircle` teste la photo, resout son URL — les avatars sont
        // stockes en URL relative et exigent le jeton de session — et retombe
        // sur les initiales. Recopier ces trois etapes ici serait la quatorzieme
        // copie du meme bloc, et c'est en le recopiant qu'on l'oublie.
        <div className="pg-avatar" aria-hidden>
          <AvatarCircle
            avatar={participant.avatarUrl}
            initials={toInitials(participant.name)}
            className="pg-avatar-photo"
          />
        </div>
      )}

      <div className="pg-footer">
        <span className="pg-name">{participant.name}</span>
        <span
          className={microVivant ? "pg-mic on" : "pg-mic off"}
          title={microVivant ? t("a2_mic_on") : t("a2_mic_muted")}
          aria-label={
            microVivant
              ? t("a2_participant_mic_on", { name: participant.name })
              : t("a2_participant_mic_muted", { name: participant.name })
          }
        >
          {microVivant ? (
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <path d="M12 1a3 3 0 00-3 3v7a3 3 0 006 0V4a3 3 0 00-3-3z" />
              <path d="M19 10v1a7 7 0 01-14 0v-1M12 19v4" />
            </svg>
          ) : (
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <line x1="3" y1="3" x2="21" y2="21" />
              <path d="M9 5a3 3 0 016 0v6M12 19v4M5 10v1a7 7 0 0011 5.7" />
            </svg>
          )}
        </span>
      </div>
    </div>
  )
}

export function ParticipantGrid({
  participants,
  isVideo,
  size,
  onChoisir,
  libelleChoix,
}: {
  participants: Participant[]
  isVideo: boolean
  size: TailleGrille
  /** Toucher une tuile (salle de reunion : la mettre en grand). Absent : inerte. */
  onChoisir?: (id: string) => void
  /** Ce que ce geste fera, pour le lecteur d'ecran et l'infobulle. */
  libelleChoix?: (nom: string) => string
}) {
  if (participants.length === 0) return null

  return (
    <div className={`pgrid pgrid-${size} ${isVideo ? "pgrid-video" : "pgrid-audio"}`} role="list">
      {participants.map((participant) => (
        <div role="listitem" key={participant.id} className="pg-cell">
          {onChoisir ? (
            <div
              className="pg-choix"
              role="button"
              tabIndex={0}
              title={libelleChoix?.(participant.name)}
              aria-label={libelleChoix?.(participant.name)}
              onClick={() => onChoisir(participant.id)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return
                e.preventDefault()
                onChoisir(participant.id)
              }}
            >
              <TuileParticipant participant={participant} isVideo={isVideo} />
            </div>
          ) : (
            <TuileParticipant participant={participant} isVideo={isVideo} />
          )}
        </div>
      ))}
    </div>
  )
}
