import { useEffect, useRef, useState } from "react"
import { useTranslation } from "../i18n"
import { getMyUserId } from "../data/session-user"
import { sendMeetingReaction, subscribeToMeetingEvents } from "../services/websocket-service"
import "./reactions-salle.css"

/**
 * Les réactions de la salle de réunion.
 *
 * LA LISTE EST CELLE DU SERVEUR (`src/lib/reactions-reunion.mjs`), qui refuse
 * tout le reste : un émoji ajouté ici seul partirait dans le vide.
 */
export const REACTIONS_REUNION = ["👍", "❤️", "👏", "🎉", "😂", "😮", "😢", "🤔"]

/** Le temps de la montée ; la feuille de style porte la même durée. */
const DUREE_MS = 4000
/** Au-delà, les plus anciennes s'effacent : la salle doit rester visible. */
const MAX_A_LECRAN = 24

/** Les huit émojis. Le choix ne referme rien : on réagit souvent deux fois. */
export function ChoixReaction({ meetingId }: { meetingId: number }) {
  const { t } = useTranslation()
  return (
    <div className="reactions-choix" role="group" aria-label={t("meet_react")}>
      {REACTIONS_REUNION.map((emoji) => (
        <button key={emoji} type="button" onClick={() => sendMeetingReaction(meetingId, emoji)}>
          {emoji}
        </button>
      ))}
    </div>
  )
}

interface Envol {
  cle: number
  emoji: string
  auteurId: string
  /** Position horizontale, en pourcentage du cadre. */
  gauche: number
}

/**
 * Les émojis qui montent par-dessus l'image, avec le nom de leur auteur.
 *
 * Rien n'est affiché avant la réponse du serveur, comme pour la main levée :
 * chacun voit la même chose, l'auteur compris. Le calque laisse passer les
 * clics, il ne gêne donc aucune commande.
 */
export function ReactionsFlottantes({
  meetingId,
  noms,
}: {
  meetingId: number
  noms: Record<string, string>
}) {
  const { t } = useTranslation()
  const [envols, setEnvols] = useState<Envol[]>([])
  const suivante = useRef(0)

  useEffect(() => {
    const minuteries = new Set<number>()
    const arreter = subscribeToMeetingEvents((event) => {
      if (event.type !== "meeting_reaction") return
      if (Number(event.meetingId) !== meetingId) return
      const emoji = String(event.emoji ?? "")
      if (!REACTIONS_REUNION.includes(emoji)) return
      const cle = suivante.current++
      const envol = {
        cle,
        emoji,
        auteurId: String(event.fromUserId ?? ""),
        // Des couloirs, et non le hasard : deux réactions qui se suivent ne se
        // couvrent jamais.
        gauche: 8 + ((cle * 3) % 8) * 11,
      }
      setEnvols((avant) => [...avant, envol].slice(-MAX_A_LECRAN))
      const minuterie = window.setTimeout(() => {
        minuteries.delete(minuterie)
        setEnvols((avant) => avant.filter((e) => e.cle !== cle))
      }, DUREE_MS)
      minuteries.add(minuterie)
    })
    return () => {
      arreter()
      minuteries.forEach((m) => window.clearTimeout(m))
    }
  }, [meetingId])

  const moi = getMyUserId()
  return (
    <div className="reactions-calque" aria-live="polite">
      {envols.map((e) => {
        const nom = e.auteurId === moi ? t("l2_me") : noms[e.auteurId]
        return (
          <div key={e.cle} className="reactions-envol" style={{ left: `${e.gauche}%` }}>
            <span className="reactions-emoji">{e.emoji}</span>
            {nom && <span className="reactions-nom">{nom}</span>}
          </div>
        )
      })}
    </div>
  )
}
