import type { ReactionMessage } from "../mocks/chat-data"
import { getMyUserId } from "../data/session-user"
import { useTranslation } from "../i18n"
import "./reactions-message.css"

/**
 * Les réactions à un message (29/12/2026) : les SIX émojis du mobile
 * (`_reactionEmojis`, `chat_screen.dart`), dans le même ordre. Une personne
 * n'en pose qu'une par message : la suivante remplace la précédente.
 */
export const REACTIONS_MESSAGE = ["👍", "❤️", "😂", "😮", "😢", "🙏"]

/** Mon émoji sur ce message, ou `undefined`. */
export function maReaction(reactions: ReactionMessage[] | undefined): string | undefined {
  const moi = getMyUserId()
  return moi ? reactions?.find((r) => r.userId === moi)?.emoji : undefined
}

/** La rangée d'émojis en tête du menu d'un message. */
export function ChoixReactionMessage({
  reactions,
  onChoisir,
}: {
  reactions?: ReactionMessage[]
  onChoisir: (emoji: string) => void
}) {
  const { t } = useTranslation()
  const mienne = maReaction(reactions)
  return (
    <div className="reactions-msg-choix" role="group" aria-label={t("meet_react")}>
      {REACTIONS_MESSAGE.map((emoji) => (
        <button
          key={emoji}
          type="button"
          aria-pressed={emoji === mienne}
          onClick={() => onChoisir(emoji)}
        >
          {emoji}
        </button>
      ))}
    </div>
  )
}

/**
 * Les pastilles sous la bulle : un émoji, et leur nombre à partir de deux.
 * La mienne est encadrée ; la toucher la retire, toucher une autre la prend.
 */
export function PastillesReactions({
  reactions,
  aDroite,
  nomDe,
  onChoisir,
}: {
  reactions?: ReactionMessage[]
  aDroite: boolean
  /** Nom affiché d'un membre ; « me » pour moi. */
  nomDe?: (userId: string) => string
  onChoisir?: (emoji: string) => void
}) {
  if (!reactions?.length) return null
  const moi = getMyUserId()
  const parEmoji = new Map<string, string[]>()
  for (const r of reactions) parEmoji.set(r.emoji, [...(parEmoji.get(r.emoji) ?? []), r.userId])
  return (
    <div className="reactions-msg-pastilles" style={{ justifyContent: aDroite ? "flex-end" : "flex-start" }}>
      {[...parEmoji].map(([emoji, auteurs]) => {
        const noms = nomDe ? auteurs.map((id) => nomDe(id === moi ? "me" : id)).join(", ") : ""
        return (
          <button
            key={emoji}
            type="button"
            disabled={!onChoisir}
            aria-pressed={auteurs.some((id) => id === moi)}
            aria-label={noms ? `${emoji} ${noms}` : `${emoji} ${auteurs.length}`}
            title={noms || undefined}
            onClick={(event) => {
              event.stopPropagation()
              onChoisir?.(emoji)
            }}
          >
            <span aria-hidden="true">{emoji}</span>
            {auteurs.length > 1 && <span className="reactions-msg-nombre">{auteurs.length}</span>}
          </button>
        )
      })}
    </div>
  )
}
