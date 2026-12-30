import { Icone } from "../../../../src/components/icone"
import { EditeurStatut } from "../../../../src/components/editeur-statut"
import {
  Component,
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
  type ErrorInfo,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react"
import { formeOnde, ondeDeRepli } from "../../../../src/lib/forme-onde"
import type { PDFDocumentLoadingTask } from "pdfjs-dist"
import { BoutonsMessage } from "./boutons-message"
import { useNavigate, useParams, useSearchParams } from "react-router-dom"
import {
  CHAT_COLORS, CHAT_COLOR_GROUPE,
  type ChatMessageMock,
  type ConversationMock,
  type MessageStatus,
} from "../../../../src/mocks/chat-data"
import { loadContacts } from "../../../../src/data/contacts"
import {
  ensureDirectConversation,
  ensureGroupConversation,
  syncConversationFromMessages,
} from "../../../../src/data/local-conversations"
import { findLocalGroup, toChatInfoMock } from "../../../../src/data/local-groups"
import { useToast } from "../../../../src/components/toast"
import { estCopieSignee } from "../../../../src/services/detecteur-copie-signee"
import {
  formatBytes,
  applyMessageEditToCache,
  applyReactionToCache,
  avecReaction,
  modifierMessage,
  deleteChatMessage,
  fetchMessages,
  fetchMessagesCacheFirst,
  type DepartGroupe,
  fetchOlderMessages,
  forwardChatMessage,
  markChatAsRead,
  persistIncomingWsMessage,
  removeMessageFromDB,
  sendChatMessage,
  toFrontMessage,
  fetchPinnedMessages,
  definirMessageEpingle,
  estPanneReseau,
  mettreMediaEnFile,
  apercusMediasEnAttente,
  type SendOptions,
  INITIAL_PAGE_SIZE,
} from "../../../../src/services/messages-service"
import { removeMessageFromCache } from "../../../../src/services/indexeddb-cache"
import { confirmer } from "../../../../src/components/confirmation"
import {
  activerE2ee,
  chargePour,
  cleAChange,
  estChiffree,
  etatConnu,
  lireEtatE2ee,
  type EtatE2ee,
} from "../../../../src/services/e2ee-fil"
import { releverEtRanger } from "../../../../src/services/e2ee-releve"
import { demanderRenvoisBientot } from "../../../../src/services/e2ee-renvois"
import { ApiError } from "../../../../src/lib/api-client"
import {
  DELAI_MODIFICATION_DEPASSE,
  DELAI_SUPPRESSION_DEPASSE,
  peutEncoreModifier,
  peutEncoreSupprimerPourTous,
} from "../../../../src/lib/delais-message"
import { FenetrePartage } from "./partage"
import { FenetreInfosMessage } from "./infos-message"
import { FenetreSignalement } from "../../../../src/components/signalement"
import { lirePartageRecu, oublierPartageRecu } from "../../../../src/services/partage-recu"
import {
  EVENEMENT_REGLAGES_TRADUCTION,
  langueSourceDe,
  traduireCetteConversation,
  traductionGlobaleActive,
} from "../../../../src/services/traduction-conversation"
import { RowActionsMenu } from "../../../../src/components/row-actions-menu"
import { decrireMessage } from "../../../../src/lib/apercu-message"
import { statutFusionne } from "../../../../src/lib/statut-envoi"
import {
  PanneauMembre,
  type MembreDuGroupe,
} from "../../../../src/components/panneau-membre"
import {
  compresserImage,
  type NiveauQualite,
  type ResultatCompression,
} from "../../../../src/lib/image-compression"
import {
  compresserVideo,
  VIDEO_BORD_COURT_HAUTE,
  videoCompressible,
  type ResultatCompressionVideo,
} from "../../../../src/lib/video-compression"
import {
  contactsDepuisContenu,
  nomAffichable,
  positionDepuisContenu,
  LONGUEUR_MAX_CONTENU,
} from "../../../../src/services/message-payload"
// La fiche de contact a quitte ce fichier : elle n'est plus une vignette de
// rendu mais un objet qui agit (repertoire, appel, conversation).
import { FicheContact } from "../../../../src/components/fiche-contact"
import { BandeauInconnu } from "../../../../src/components/enregistrer-inconnu"
import {
  ApercuATelecharger,
  MediaATelecharger,
  PastilleATelecharger,
} from "../../../../src/components/media-a-telecharger"
import { useTelechargementAuto } from "../../../../src/hooks/use-telechargement-auto"
import { familleDuMedia } from "../../../../src/services/telechargement-auto"
import { BadgeCompteImage } from "../../../../src/components/badge-compte"
import {
  fetchChatConversations,
  fetchConversationById,
  createPrivateChat,
  removeGroupMember,
  setGroupMemberRole,
  leaveGroup,
} from "../../../../src/services/chats-service"
import {
  formatAudioDuration,
  TAILLE_MEDIA_MAX_MO,
  TAILLE_MEDIA_MAX_OCTETS,
  resolveMediaUrl,
} from "../../../../src/services/media-service"
import { loadPreviewBlob } from "../../../../src/services/media-preview-cache"
import {
  filChiffre,
  transfererDepuisLAppareil,
  transfertParLAppareil,
} from "../../../../src/services/transfert-appareil"
import { loadPdfThumbnail, videoPosterUrl } from "../../../../src/services/media-thumbnail"
import { langueInitiale, traduire, useTranslation } from "../../../../src/i18n"
import { appareilCourantId } from "../../../../src/services/appareils-service"
import { composerMessageSysteme } from "../../../../src/i18n/messages-systeme"
import { TexteForme } from "../../../../src/components/texte-forme"
import {
  clavierTactile,
  decouperLignes,
  gererFrappeListe,
  puceApresEspace,
} from "../../../../src/lib/lignes-message"
import { MediaChiffre, MediaChiffreIndisponible, TuileChiffree } from "./media-chiffre"
import { ouvrirMediaChiffre } from "../../../../src/services/e2ee-media-ouverture"
import { envoyerMediaChiffre } from "../../../../src/services/e2ee-media-envoi"
import {
  lireGroupe,
  reglagesConnus,
  resterDansGroupe,
  type ReglagesGroupe,
} from "../../../../src/services/groupe-service"
import { televerser, SEUIL_MORCEAUX, type Reprise } from "../../../../src/services/envoi-morceaux"
import { ControleTransfert } from "../../../../src/services/controle-envoi"
import { urlApercu, type ProtectionPdf } from "../../../../src/services/e2ee-media"
import { copieSignee, sortieInterdite, telechargerFichier } from "../../../../src/services/sortie-document-sensible"
import { useAuth } from "../../../../src/components/auth-provider"
import { DialogueProtectionPdf, type ChoixProtectionPdf } from "../../../../src/components/protection-pdf"
import { SelecteurEmojis } from "../../../../src/components/selecteur-emojis"
import {
  ChoixReactionMessage,
  maReaction,
  PastillesReactions,
} from "../../../../src/components/reactions-message"
import { BulleSticker } from "../../../../src/components/stickers/bulle-sticker"
import {
  chargeSticker,
  lireChargeSticker,
  noterRecent as noterStickerRecent,
  type Sticker,
} from "../../../../src/services/stickers-service"
import { appliquerMarqueur, MARQUEURS, sansMarqueurs } from "../../../../src/lib/mise-en-forme"
import { lireVerrou, useVerrou } from "../../../../src/hooks/use-verrou"
import { ensurePdfWorker } from "../../../../src/services/pdf-worker"
import {
  publishTyping,
  subscribeToConversation,
  subscribeToDistribue,
  subscribeToE2eeArrivee,
  subscribeToTrousseau,
  subscribeToGroupeRetire,
  subscribeToMessageDeleted,
  subscribeToVueUnique,
  subscribeToMessageEdited,
  subscribeToReaction,
  sendReaction,
  subscribeToRefusMessage,
  subscribeToPresence,
  subscribeToStatus,
  subscribeToMessagePinned,
  subscribeToTyping,
  subscribeToWsConnected,
} from "../../../../src/services/websocket-service"
import { getMyUserId } from "../../../../src/data/session-user"
import { activerGroupe } from "../../../../src/services/e2ee-groupe-admin"
import { startOutgoingCall } from "../../../../src/services/call-manager"
import { lancerAppel } from "../../../../src/services/lancer-appel"
import { fetchCallsForConversation, type CallRecord } from "../../../../src/services/calls-service"
import { avatarDisplaySrc } from "../../../../src/lib/avatar"
import {
  EVENEMENT_TRADUCTION_AUTO,
  detecterLangueMessage,
  libererMoteurLocal,
  moteurLocalPresent,
  retenirEchecTraduction,
  oublierTraductionsDuTexte,
} from "../../../../src/services/traduction-service"
import ChatInfoPage from "./chat-info"
import { CLE_ERREUR, EVENEMENT_ECHEC_AUTO, MessageTranslation } from "./message-translation"
import { E2eeVerification } from "./e2ee-verification"
import { estVerifie } from "../../../../src/services/e2ee-empreinte"
import { oublierAvertissement } from "../../../../src/services/e2ee-store"
import { PartagerContact } from "./partager-contact"
import "./chat-room-page.css"
import { MEDIA_GRAND_ECRAN, MEDIA_LARGE } from "../../../../src/styles/points-de-rupture"

type Message = ChatMessageMock

/*
 * LE PANNEAU D'INFORMATIONS SUR GRAND ÉCRAN (20/11/2026). Au-delà de 1600 px,
 * la place ne manque pas : il s'ouvre d'office en troisième colonne, à côté de
 * la conversation. Si l'utilisateur le ferme, ce choix est retenu (sur cet
 * appareil) et il ne se rouvre plus tout seul.
 */
const CLE_PANNEAU_INFOS = "alanya-panneau-infos"
function panneauInfosParDefaut(): boolean {
  if (typeof window === "undefined" || !window.matchMedia(MEDIA_GRAND_ECRAN).matches) return false
  try {
    return localStorage.getItem(CLE_PANNEAU_INFOS) !== "ferme"
  } catch {
    return true
  }
}
function retenirPanneauInfos(ouvert: boolean) {
  try {
    localStorage.setItem(CLE_PANNEAU_INFOS, ouvert ? "ouvert" : "ferme")
  } catch {
    /* stockage indisponible (navigation privée) : le choix vaut pour la session */
  }
}

/** Une carte média défectueuse ne doit jamais faire tomber toute la discussion. */
class MessageErrorBoundary extends Component<
  { children: ReactNode; name?: string; size?: string },
  { failed: boolean }
> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    try {
      localStorage.setItem(
        "alanya_last_preview_error",
        `${new Date().toISOString()} | ${error.message} | ${info.componentStack?.slice(0, 500) ?? ""}`
      )
    } catch {
      /* stockage facultatif */
    }
    console.error("[Alanya preview] erreur isolée", error)
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div
        style={{
          margin: "6px 0",
          padding: "10px 12px",
          borderRadius: 9,
          border: "1px solid var(--border-subtle)",
          background: "var(--bg-elevated)",
          fontSize: "0.6875rem",
          color: "var(--text-secondary)",
        }}
      >
        <div style={{ fontWeight: 700 }}>
          {this.props.name ?? traduire(langueInitiale(), "file")}
        </div>
        {this.props.size && <div style={{ marginTop: 2 }}>{this.props.size}</div>}
        <div style={{ marginTop: 5 }}>{traduire(langueInitiale(), "preview_unavailable")}</div>
      </div>
    )
  }
}

// Realtime : WebSocket natif du backend Alanya (evenements { type: "message" | "typing" | "read" })

function formatTime(d: Date) {
  return d.toLocaleTimeString(langueInitiale(), { hour: "2-digit", minute: "2-digit" })
}

function formatDateSeparator(d: Date) {
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return traduire(langueInitiale(), "f2_today")
  if (d.toDateString() === yesterday.toDateString())
    return traduire(langueInitiale(), "f2_yesterday")
  // Le jour et le mois s'ecrivent en toutes lettres : ils suivent la langue choisie.
  return d.toLocaleDateString(langueInitiale(), {
    weekday: "long",
    day: "numeric",
    month: "long",
  })
}

/**
 * Bascule « plein ecran » d'un visionneur. On demande le plein ecran natif quand
 * le navigateur l'accorde — la barre du navigateur disparait, c'est la plus
 * grande surface possible — et on retombe sinon sur un agrandissement a tout le
 * viewport, qui donne l'essentiel du gain. Le retour redonne la taille d'origine.
 */
function useViewerFullscreen(host: RefObject<HTMLElement | null>) {
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    const node = host.current
    // F11 et Echap sortent du plein ecran sans passer par notre bouton : on suit
    // l'etat reel du document plutot que de le supposer.
    const sync = () => {
      if (!document.fullscreenElement) setExpanded(false)
    }
    document.addEventListener("fullscreenchange", sync)
    return () => {
      document.removeEventListener("fullscreenchange", sync)
      // Fermeture du visionneur alors qu'il est en plein ecran : sans ca, la page
      // resterait en plein ecran une fois le visionneur disparu.
      if (document.fullscreenElement === node)
        void document.exitFullscreen().catch(() => {
          /* deja sorti */
        })
    }
  }, [host])

  const toggle = useCallback(() => {
    if (expanded) {
      setExpanded(false)
      if (document.fullscreenElement)
        void document.exitFullscreen().catch(() => {
          /* deja sorti */
        })
      return
    }
    setExpanded(true)
    const node = host.current
    if (node?.requestFullscreen)
      void node.requestFullscreen().catch(() => {
        /* agrandissement CSS seul */
      })
  }, [expanded, host])

  return { expanded, toggle }
}

/** Le bouton qui va avec, a poser dans la barre de titre d'un visionneur. */
function ViewerFullscreenButton({
  expanded,
  onToggle,
  color,
  style,
}: {
  expanded: boolean
  onToggle: () => void
  color: string
  style?: React.CSSProperties
}) {
  const { t } = useTranslation()


  return (
    <button
      onClick={(event) => {
        event.stopPropagation()
        onToggle()
      }}
      aria-label={expanded ? t("reset_zoom") : t("f2_show_fullscreen")}
      aria-pressed={expanded}
      title={expanded ? t("f2_original_size") : t("f2_fullscreen")}
      style={{
        background: "none",
        border: "none",
        color,
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        padding: 0,
        ...style,
      }}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {expanded ? (
          <>
            <polyline points="4 14 10 14 10 20" />
            <polyline points="20 10 14 10 14 4" />
            <line x1="14" y1="10" x2="21" y2="3" />
            <line x1="3" y1="21" x2="10" y2="14" />
          </>
        ) : (
          <>
            <polyline points="15 3 21 3 21 9" />
            <polyline points="9 21 3 21 3 15" />
            <line x1="21" y1="3" x2="14" y2="10" />
            <line x1="3" y1="21" x2="10" y2="14" />
          </>
        )}
      </svg>
    </button>
  )
}

/**
 * L'adresse qui fait ENREGISTRER le fichier sur l'appareil, au lieu de l'ouvrir.
 *
 * ⚠️ UNE ADRESSE `blob:` (un média DÉCHIFFRÉ) NE PREND PAS DE PARAMÈTRE : y
 * coller `?download=1`, comme on le fait pour le serveur, rendait une adresse
 * qui ne mène nulle part. C'est l'attribut `download` du lien qui l'enregistre,
 * sous son vrai nom. Le serveur, lui, répond `Content-Disposition: attachment`
 * à `download=1`.
 */
function adresseTelechargement(url: string): string {
  if (/^(blob:|data:)/.test(url)) return url
  return url.includes("?") ? `${url}&download=1` : `${url}?download=1`
}

/**
 * 🐛 « LE TÉLÉCHARGEMENT D'UNE VIDÉO DIT QU'IL EST EN COURS, PUIS DISPARAÎT »
 * (signalé par le user le 27/12/2026). La vidéo se JOUAIT pourtant : le fichier
 * déchiffré était bon, seul l'enregistrement échouait.
 *
 * 🔴 UN BLOB RELU DEPUIS INDEXEDDB N'EST PAS UN BLOB EN MÉMOIRE. Le clair est
 * rangé là (`e2ee-media-ouverture.ts`) et, au-delà de quelques mébioctets, le
 * navigateur le garde sur le DISQUE : l'objet rendu n'est qu'une poignée vers
 * ce fichier. Quand la poignée ne vaut plus rien — base refermée, entrée
 * réécrite —, `createObjectURL` rend quand même une adresse, et c'est la
 * LECTURE qui échoue. Une vidéo déjà lancée continue (ses octets sont dans le
 * tampon du lecteur), mais le téléchargement, lui, repart lire le fichier :
 * le navigateur montre la ligne, échoue, et la retire. D'où « en cours » puis
 * plus rien. Une photo y échappe le plus souvent : assez petite pour rester
 * en mémoire.
 *
 * ⚠️ ET L'ÉCHEC ÉTAIT MUET. Rien ne levait : le clic sur un lien mort ne
 * renvoie aucune erreur à la page. Lire les octets ICI change les deux choses
 * à la fois — le blob rendu est en mémoire, donc enregistrable, et une poignée
 * morte LÈVE, donc l'appelant peut enfin le dire.
 */
async function blobEnregistrable(blob: Blob): Promise<Blob> {
  return new Blob([await blob.arrayBuffer()], { type: blob.type })
}

/**
 * Le nom sous lequel le fichier est enregistré, extension comprise.
 *
 * Sans extension, le système d'exploitation ne sait pas quoi ouvrir : le
 * fichier atterrit bien dans les téléchargements, mais un double-clic ne donne
 * rien — ce qui ressemble, là encore, à un téléchargement qui a échoué.
 */
function nomDeSauvegarde(nom: string | undefined, mime: string): string {
  if (nom && /\.[a-z0-9]{2,5}$/i.test(nom)) return nom
  const ext = mime.split("/")[1]?.split(";")[0]?.replace("quicktime", "mov").replace("mpeg", "mp3")
  const base = nom && nom.trim() !== "" ? nom : `alanya-${Date.now()}`
  return ext ? `${base}.${ext}` : base
}

/**
 * Le bouton « Télécharger » d'un visionneur : il enregistre le fichier sur
 * l'appareil, sous son nom. Même place et même dessin dans tous les lecteurs.
 */
function ViewerDownloadButton({
  url,
  name,
  color,
  style,
}: {
  url: string
  name?: string
  color: string
  style?: React.CSSProperties
}) {
  const { t } = useTranslation()
  return (
    <a
      href={adresseTelechargement(url)}
      download={name ?? ""}
      // ⚠️ PAS DE NOUVEL ONGLET POUR UN `blob:` — même règle que
      // `enregistrerFichier`, qui l'évitait déjà sciemment : `target` et
      // `download` se disputent le même clic, et selon le navigateur
      // l'enregistrement est abandonné au profit d'un onglet qui se referme
      // aussitôt. Une adresse du serveur, elle, s'ouvre bien à part : si elle
      // répondait une erreur, la conversation ne serait pas remplacée.
      target={/^(blob:|data:)/.test(url) ? undefined : "_blank"}
      rel="noreferrer"
      onClick={(event) => event.stopPropagation()}
      aria-label={t("download")}
      title={t("download")}
      style={{ color, display: "flex", alignItems: "center", ...style }}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
      </svg>
    </a>
  )
}

/** Visionneuse intégrée pour documents (texte, code, PDF, image, vidéo, DOC, XLS, PPT). */
/** Exportée pour la page Infos (onglet Fichiers) : la MÊME visionneuse partout. */
export function DocumentViewer({
  url,
  name,
  mime,
  isMe,
  onClose,
}: {
  url: string
  name?: string
  mime?: string
  isMe: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const ext = (name ?? "").split(".").pop()?.toLowerCase() ?? ""
  const isImage =
    mime?.startsWith("image/") ||
    ["jpg", "jpeg", "png", "gif", "webp", "bmp"].map((e) => e.toLowerCase()).includes(ext)
  const isVideo =
    mime?.startsWith("video/") ||
    ["mp4", "mov", "avi", "mkv", "webm"].map((e) => e.toLowerCase()).includes(ext)
  const isAudio =
    mime?.startsWith("audio/") ||
    ["mp3", "aac", "acc", "wav", "ogg", "m4a", "flac", "webm"].includes(ext)
  const isText = mime?.startsWith("text/") || TEXT_PREVIEW_EXTENSIONS.includes(ext)
  const isPdf = mime === "application/pdf" || ext === "pdf"
  const isDoc = ["doc", "docx"].includes(ext) || (mime ?? "").includes("word")
  const isSpreadsheet =
    ["xls", "xlsx", "ods", "numbers"].includes(ext) ||
    (mime ?? "").includes("spreadsheet") ||
    (mime ?? "").includes("excel")
  const isPresentation = ["ppt", "pptx"].includes(ext) || (mime ?? "").includes("presentation")

  // Pour le texte/code : on lit le contenu via fetch et on affiche dans un textarea
  const [textContent, setTextContent] = useState<string | null>(null)
  const [loadingText, setLoadingText] = useState(false)

  const host = useRef<HTMLDivElement>(null)
  const { expanded, toggle } = useViewerFullscreen(host)
  // En plein ecran, le corps prend tout ce que la barre de titre laisse.
  const bodyHeight = expanded ? "calc(100vh - 84px)" : "70vh"
  const textHeight = expanded ? "calc(100vh - 84px)" : "65vh"

  useEffect(() => {
    if (isText && url) {
      setLoadingText(true)
      loadPreviewBlob(url)
        .then((blob) => blob.text())
        .then((t) => {
          setTextContent(t.slice(0, 50000))
          setLoadingText(false)
        })
        .catch(() => {
          setTextContent(t("file_load_failed"))
          setLoadingText(false)
        })
    }
  }, [isText, url])

  const isPublicUrl = !(url ?? "").startsWith("blob:")
  // Meme regle que dans le fil : rien ne part chez Microsoft sans accord.
  const isOffice = isPublicUrl && (isDoc || isSpreadsheet || isPresentation)
  const officeLabel = isDoc ? "Word" : isSpreadsheet ? "Excel" : "PowerPoint"

  return (
    <div
      ref={host}
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9500,
        background: "#000000d9",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: expanded ? 0 : 24,
        flexDirection: "column",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: expanded ? "100vw" : "min(92vw, 960px)",
          height: expanded ? "100vh" : undefined,
          maxHeight: expanded ? "100vh" : "88vh",
          background: isMe ? "#2a1f14" : "#0a0d12",
          borderRadius: expanded ? 0 : 16,
          border: `1px solid ${isMe ? "#ffffff18" : "#1a1f24"}`,
          boxShadow: "0 32px 80px #000000b0",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Barre de titre */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "calc(14px + env(safe-area-inset-top, 0px)) 18px 14px",
            borderBottom: `1px solid ${isMe ? "#ffffff15" : "#1a1f24"}`,
            fontFamily: "'Bricolage Grotesque', sans-serif",
            fontWeight: 700,
            fontSize: "0.9375rem",
            color: isMe ? "#fff" : "var(--text-primary)",
          }}
        >
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {name ?? t("file")}
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 14, flexShrink: 0 }}>
            {/* 🐛 IL N'Y AVAIT PAS DE BOUTON POUR TÉLÉCHARGER (signalé par le
                user le 06/10/2026) : seulement le plein écran et la croix. */}
            <ViewerDownloadButton
              url={url}
              name={name}
              color={isMe ? "rgba(255,255,255,0.8)" : "var(--text-secondary)"}
            />
            <ViewerFullscreenButton
              expanded={expanded}
              onToggle={toggle}
              color={isMe ? "rgba(255,255,255,0.8)" : "var(--text-secondary)"}
            />
            <button
              onClick={onClose}
              aria-label={t("close")}
              style={{
                background: "none",
                border: "none",
                color: isMe ? "rgba(255,255,255,0.8)" : "var(--text-secondary)",
                cursor: "pointer",
                fontSize: "1.25rem",
                lineHeight: 1,
              }}
            >
              ✕
            </button>
          </span>
        </div>

        {/* Corps */}
        <div style={{ flex: 1, overflow: "auto", padding: 16 }}>
          {isOffice && (
            <OfficePreview
              url={url}
              name={name}
              label={officeLabel}
              isMe={isMe}
              height={bodyHeight}
            />
          )}
          {!isOffice && isImage && (
            <img
              src={url}
              alt={name ?? t("f2_image")}
              style={{
                maxWidth: "100%",
                maxHeight: bodyHeight,
                borderRadius: 10,
                display: "block",
                margin: "0 auto",
              }}
            />
          )}
          {!isOffice && isVideo && (
            <video
              src={url}
              controls
              preload="metadata"
              style={{
                width: "100%",
                maxHeight: bodyHeight,
                borderRadius: 10,
                display: "block",
                margin: "0 auto",
              }}
            />
          )}
          {!isOffice && isAudio && (
            <audio src={url} controls preload="metadata" style={{ width: "100%", marginTop: 12 }} />
          )}
          {!isOffice && isPdf && <PdfViewer url={url} isMe={isMe} full fullHeight={bodyHeight} />}
          {!isOffice && isText && (
            <>
              {loadingText ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    height: textHeight,
                    color: isMe ? "rgba(255,255,255,0.5)" : "var(--text-muted)",
                  }}
                >
                  <span
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: "50%",
                      border: `3px solid ${isMe ? "rgba(255,255,255,0.2)" : "var(--border-subtle)"}`,
                      borderTopColor: isMe ? "#fff" : "var(--accent)",
                      animation: "spin 0.8s linear infinite",
                      marginRight: 10,
                    }}
                  />
                  <span>{t("loading_document")}</span>
                </div>
              ) : textContent !== null ? (
                <textarea
                  readOnly
                  value={textContent}
                  style={{
                    width: "100%",
                    height: textHeight,
                    background: "#0d1117",
                    color: isMe ? "#f0f6fc" : "#c9d1d9",
                    border: "1px solid #30363d",
                    borderRadius: 8,
                    padding: 12,
                    fontFamily: "'Fira Code', monospace",
                    fontSize: "0.8125rem",
                    lineHeight: 1.5,
                    resize: "none",
                  }}
                />
              ) : (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    height: bodyHeight,
                    color: isMe ? "rgba(255,255,255,0.5)" : "var(--text-muted)",
                    flexDirection: "column",
                    gap: 12,
                  }}
                >
                  <span>{t("doc_load_failed")}</span>
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      color: isMe ? "#fff" : "var(--accent)",
                      fontWeight: 600,
                      textDecoration: "underline",
                    }}
                  >
                    {t("open_new_tab")}
                  </a>
                </div>
              )}
            </>
          )}
          {!isOffice && !isImage && !isVideo && !isAudio && !isPdf && !isText && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                height: bodyHeight,
                color: isMe ? "rgba(255,255,255,0.5)" : "var(--text-muted)",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <svg
                width="48"
                height="48"
                viewBox="0 0 24 24"
                fill="none"
                stroke={isMe ? "rgba(255,255,255,0.4)" : "var(--text-muted)"}
                strokeWidth="1.5"
                strokeLinecap="round"
              >
                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
              <div style={{ fontSize: "0.8125rem", opacity: 0.8 }}>{name ?? t("file")}</div>
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                style={{
                  color: isMe ? "#fff" : "var(--accent)",
                  fontWeight: 600,
                  textDecoration: "underline",
                }}
              >
                {t("download_open")}
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/** Lecteur PDF rendu par PDF.js : ne dépend pas du lecteur PDF du téléphone. */
function PdfViewer({
  url,
  isMe,
  full = false,
  fullHeight = "70vh",
}: {
  url: string
  isMe: boolean
  full?: boolean
  fullHeight?: string
}) {
  const { t } = useTranslation()
  const host = useRef<HTMLDivElement>(null)
  const [state, setState] = useState(t("loading_pdf"))
  const [errorMessage, setErrorMessage] = useState("")
  // PDF.js a besoin des octets. Quand ils sont illisibles — le backend redirige
  // vers Backblaze B2, qui n'envoie pas les en-tetes CORS, et le proxy
  // same-origin n'est pas deploye sur cet hebergement — le lecteur PDF natif du
  // navigateur, lui, suit la redirection sans restriction. On lui passe la main
  // plutot que de n'afficher qu'une erreur.
  const [nativeFallback, setNativeFallback] = useState(false)
  useEffect(() => {
    let cancelled = false
    let task: PDFDocumentLoadingTask | undefined
    const render = async () => {
      setState(t("loading_pdf"))
      setErrorMessage("")
      setNativeFallback(false)
      let blob: Blob
      try {
        blob = await loadPreviewBlob(url)
      } catch {
        if (!cancelled) {
          setState("")
          setNativeFallback(true)
        }
        return
      }
      let pdfjs: typeof import("pdfjs-dist/legacy/build/pdf.mjs")
      try {
        const sample = await blob.slice(0, 1000).text()
        if (/AccessDenied|cap exceeded|Caps & Alerts/i.test(sample))
          throw new Error(t("storage_quota"))
        pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs")
        // Le worker indisponible ne dit rien du document : il est peut-etre
        // parfaitement lisible. On passe la main au lecteur natif au lieu
        // d'afficher une erreur sur un PDF valide.
        await ensurePdfWorker(pdfjs)
      } catch (err: unknown) {
        if (cancelled) return
        setState("")
        if (err instanceof Error && /quota de téléchargement/.test(err.message))
          setErrorMessage(err.message)
        else setNativeFallback(true)
        return
      }
      try {
        task = pdfjs.getDocument({ data: await blob.arrayBuffer() })
        const pdf = await task.promise
        if (cancelled || !host.current) return
        host.current.replaceChildren()
        // Premier rendu léger : les pages suivantes sont construites sans relancer le téléchargement.
        for (let pageNo = 1; pageNo <= Math.min(pdf.numPages, full ? 30 : 1); pageNo++) {
          const page = await pdf.getPage(pageNo)
          const viewport = page.getViewport({ scale: 1.25 })
          const canvas = document.createElement("canvas")
          canvas.width = viewport.width
          canvas.height = viewport.height
          canvas.style.cssText =
            "display:block;width:100%;height:auto;margin:0 auto 12px;background:white;border-radius:6px"
          const ctx = canvas.getContext("2d")
          if (ctx) await page.render({ canvasContext: ctx, viewport }).promise
          if (!cancelled) host.current?.append(canvas)
        }
        if (!cancelled) setState("")
      } catch (err: unknown) {
        if (!cancelled) {
          setState("")
          setErrorMessage(err instanceof Error ? err.message : t("pdf_load_failed"))
        }
      }
    }
    void render()
    return () => {
      cancelled = true
      task?.destroy?.()
    }
  }, [url, full])

  // Repli natif : le document reste consultable et defilable, sans PDF.js.
  if (nativeFallback) {
    return (
      <div style={{ position: "relative" }}>
        <iframe
          src={url}
          title={t("thr_pdf_preview")}
          style={{
            width: "100%",
            height: full ? fullHeight : 220,
            border: "none",
            borderRadius: 8,
            background: "#fff",
            display: "block",
          }}
        />
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          style={{
            display: "block",
            padding: "6px 2px 0",
            fontSize: "0.625rem",
            color: isMe ? "rgba(255,255,255,0.85)" : "var(--text-secondary)",
          }}
        >
          {t("open_new_tab")}
        </a>
      </div>
    )
  }

  // Le host canvas est volontairement distinct du texte React : PDF.js manipule
  // ses enfants avec replaceChildren(), React ne doit donc jamais les gérer.
  return (
    <div
      style={{
        minHeight: 120,
        color: isMe ? "#fff" : "var(--text-secondary)",
        textAlign: "center",
        padding: 10,
      }}
    >
      {state && <div style={{ padding: 10 }}>{state}</div>}
      {errorMessage && (
        <div style={{ padding: 10, color: isMe ? "#ffe0d1" : "var(--danger)" }}>{errorMessage}</div>
      )}
      <div ref={host} />
    </div>
  )
}

/** Coche simple (envoye) / double blanche (recu) / double bleue (lu), comme sur WhatsApp.
    Affichee uniquement sur la bulle terracotta de l'expediteur -> teintes claires. */
function StatusIcon({ status }: { status: MessageStatus }) {
  const { t } = useTranslation()
  /*
   * ⚠️ L'ÉCHEC SE VOIT. Une bulle dont l'envoi avait échoué restait affichée
   * « en cours » pour toujours, et seul un avis passager disait le contraire.
   * « Réessayer » est dans le menu de la bulle.
   */
  if (status === "failed") {
    return (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ffb4a8" strokeWidth="2.2" strokeLinecap="round">
        <title>{t("f2_message_not_sent")}</title>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7.5v5.5" />
        <path d="M12 16.5h.01" />
      </svg>
    )
  }
  if (status === "sending") {
    return (
      <svg
        width="12"
        height="12"
        viewBox="0 0 24 24"
        fill="none"
        stroke="rgba(255, 255, 255, 0.6)"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 3" />
      </svg>
    )
  }

  // Bleu vif quand lu, blanc translucide sinon (lisible sur le terracotta).
  const color = status === "read" ? "#6fd0f5" : "rgba(255, 255, 255, 0.8)"
  const doubleCheck = status === "delivered" || status === "read"

  return (
    <svg
      width="16"
      height="12"
      viewBox="0 0 28 16"
      fill="none"
      stroke={color}
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2 8.5l4 4L14 4" />
      {doubleCheck && <path d="M10 8.5l4 4L22 4" />}
    </svg>
  )
}

/** Extrait les URLs d'un texte. */
const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi

/**
 * Détecte des coordonnées GPS DANS UN TEXTE — annonce d'un vendeur, message
 * d'une autre plateforme. Un partage de position est désormais un vrai message
 * de type `location` et ne passe pas par ici.
 *
 * 🔴 **UN COUPLE DE DÉCIMAUX NU N'EST PLUS RECONNU, et c'est une correction.**
 * L'ancienne règle acceptait deux décimaux n'importe où : « j'ai payé 12.50,
 * 30.75 » affichait une carte au Soudan — et, plus grave, `removeGpsCoordinates`
 * RETIRE du texte affiché ce qui a été reconnu, donc les montants
 * disparaissaient du message. Les bornes seules ne suffisaient pas : ces deux
 * nombres SONT des coordonnées valides.
 *
 * Il faut maintenant une marque explicite : parenthèses, lien de carte, ou URI
 * `geo:`. Même correction que côté mobile (`gps_preview.dart`) — cette règle
 * est partagée, elle ne doit pas diverger d'un client à l'autre.
 */
const GPS_PARENTHESES_REGEX = /\(\s*(-?\d+\.\d{2,})\s*,\s*(-?\d+\.\d{2,})\s*\)/
const GEO_URI_REGEX = /geo:\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/
const GMAPS_REGEX =
  /(?:google\.\w+\/maps|maps\.google\.\w+|goo\.gl\/maps).*?[/@](-?\d+\.\d+),(-?\d+\.\d+)/

function coordonneesValides(a: string, b: string): { lat: number; lng: number } | null {
  const lat = parseFloat(a)
  const lng = parseFloat(b)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null
  return { lat, lng }
}

function extractGpsCoords(text: string): { lat: number; lng: number } | null {
  const gm = text.match(GMAPS_REGEX)
  if (gm) {
    const r = coordonneesValides(gm[1], gm[2])
    if (r) return r
  }
  const geo = text.match(GEO_URI_REGEX)
  if (geo) {
    const r = coordonneesValides(geo[1], geo[2])
    if (r) return r
  }
  const par = text.match(GPS_PARENTHESES_REGEX)
  if (par) {
    const r = coordonneesValides(par[1], par[2])
    if (r) return r
  }
  return null
}

/**
 * Les coordonnées sont affichées sous la carte : on évite de les répéter.
 *
 * ⚠️ Les motifs retirés sont EXACTEMENT ceux que `extractGpsCoords` reconnaît.
 * Le couple de décimaux nu n'en fait plus partie : le garder ici effacerait un
 * montant cité dans le message.
 */
function removeGpsCoordinates(text: string): string {
  return text
    .replace(new RegExp(GPS_PARENTHESES_REGEX, "g"), "")
    .replace(new RegExp(GEO_URI_REGEX, "g"), "")
    .replace(new RegExp(GMAPS_REGEX, "g"), "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim()
}

/** Couleurs distinctes pour les noms d'envoyeurs en groupe, prises dans le
 *  thème (05/12/2026) : les pastels fixes d'avant étaient illisibles sur les
 *  bulles claires (2:1). */
const SENDER_NAME_COLORS = [
  "var(--nom-0)",
  "var(--nom-1)",
  "var(--nom-2)",
  "var(--nom-3)",
  "var(--nom-4)",
  "var(--nom-5)",
]
function senderNameColor(id: string): string {
  let h = 0
  for (let i = 0; i < id.length; i++) h = ((h << 5) - h + id.charCodeAt(i)) | 0
  return SENDER_NAME_COLORS[Math.abs(h) % SENDER_NAME_COLORS.length]
}

/** Extensions lues comme du texte source par le visionneur integre.
 *  Un .html n'est jamais execute : il est affiche tel quel. */
const TEXT_PREVIEW_EXTENSIONS = [
  "txt",
  "csv",
  "log",
  "md",
  "tex",
  "latex",
  "bib",
  "sty",
  "tsx",
  "ts",
  "jsx",
  "js",
  "mjs",
  "cjs",
  "html",
  "htm",
  "xhtml",
  "vue",
  "svelte",
  "astro",
  "css",
  "scss",
  "sass",
  "less",
  "styl",
  "postcss",
  "json",
  "yaml",
  "yml",
  "xml",
  "toml",
  "ini",
  "cfg",
  "env",
  "properties",
  "dockerfile",
  "makefile",
  "gradle",
  "maven",
  "sh",
  "bash",
  "zsh",
  "fish",
  "powershell",
  "bat",
  "cmd",
  "py",
  "java",
  "cpp",
  "c",
  "h",
  "hpp",
  "cs",
  "go",
  "rust",
  "rs",
  "swift",
  "kt",
  "kts",
  "scala",
  "r",
  "rb",
  "pl",
  "pm",
  "lua",
  "perl",
  "php",
  "sql",
  "graphql",
  "prisma",
  "mdx",
  "rst",
  "asciidoc",
  "org",
  "wiki",
]

/** Icone + couleur par extension de fichier. */
function fileTypeInfo(filename?: string, mime?: string): { color: string; label: string } {
  const ext = (filename ?? "").split(".").pop()?.toLowerCase() ?? ""
  const m = (mime ?? "").toLowerCase()
  if (ext === "pdf" || m === "application/pdf") return { color: "#ef4444", label: "PDF" }
  if (["doc", "docx"].includes(ext) || m.includes("word")) return { color: "#3b82f6", label: "DOC" }
  if (["xls", "xlsx"].includes(ext) || m.includes("spreadsheet") || m.includes("excel"))
    return { color: "#22c55e", label: "XLS" }
  if (["ppt", "pptx"].includes(ext) || m.includes("presentation"))
    return { color: "#f97316", label: "PPT" }
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return { color: "#a855f7", label: "ZIP" }
  if (ext === "apk" || m === "application/vnd.android.package-archive")
    return { color: "#16a34a", label: "APK" }
  if (["txt", "csv", "log", "md", "tex", "latex", "bib", "sty"].includes(ext))
    return { color: "#6b7280", label: "TXT" }
  if (
    [
      "tsx",
      "ts",
      "jsx",
      "js",
      "mjs",
      "cjs",
      "html",
      "htm",
      "xhtml",
      "vue",
      "svelte",
      "astro",
    ].includes(ext)
  )
    return { color: "#f59e0b", label: "CODE" }
  if (["css", "scss", "sass", "less", "styl", "postcss"].includes(ext))
    return { color: "#6366f1", label: "CSS" }
  if (
    [
      "json",
      "yaml",
      "yml",
      "xml",
      "toml",
      "ini",
      "cfg",
      "env",
      "properties",
      "dockerfile",
      "makefile",
      "gradle",
      "maven",
      "sh",
      "bash",
      "zsh",
      "fish",
      "powershell",
      "bat",
      "cmd",
      "py",
      "java",
      "cpp",
      "c",
      "h",
      "hpp",
      "cs",
      "go",
      "rust",
      "rs",
      "swift",
      "kt",
      "kts",
      "scala",
      "r",
      "rb",
      "pl",
      "pm",
      "lua",
      "perl",
      "php",
      "sql",
      "graphql",
      "prisma",
      "mdx",
      "rst",
      "asciidoc",
      "org",
      "wiki",
    ].includes(ext)
  )
    return { color: "#10b981", label: "CODE" }
  if (m.startsWith("audio/")) return { color: "#22c55e", label: "AUDIO" }
  if (m.startsWith("video/")) return { color: "#8b5cf6", label: "VIDEO" }
  if (m.startsWith("image/")) return { color: "#ec4899", label: "IMG" }
  if (ext === "apk") return { color: "#34d399", label: "APK" }
  return { color: "var(--text-secondary)", label: ext.toUpperCase() || "FILE" }
}

/** Estime le nombre de pages approximatif d'un document selon sa taille et son type. */
function estimatePages(fileName?: string, fileSize?: string): number {
  const ext = (fileName ?? "").split(".").pop()?.toLowerCase() ?? ""
  // On lit le NOMBRE et son ordre de grandeur, jamais le mot qui suit : l'unite
  // est traduite a l'affichage — « Mo », « MB », « МБ » — et la relire figeait
  // l'estimation a une page dans huit langues sur neuf.
  const taille = (fileSize ?? "").match(/([0-9]+(?:[.,][0-9]+)?)\s*([kKmMgG])?/)
  const nombre = taille ? parseFloat(taille[1].replace(",", ".")) : 0
  const facteur =
    { k: 1024, m: 1024 * 1024, g: 1024 * 1024 * 1024 }[(taille?.[2] ?? "").toLowerCase()] ?? 1
  const bytes = Number.isFinite(nombre) ? nombre * facteur : 0
  if (["pdf"].includes(ext)) return Math.max(1, Math.ceil(bytes / 5000))
  if (["doc", "docx", "ppt", "pptx", "txt", "csv", "md", "tex", "latex", "bib"].includes(ext))
    return Math.max(1, Math.ceil(bytes / 3000))
  if (["xls", "xlsx", "ods", "numbers"].includes(ext)) return Math.max(1, Math.ceil(bytes / 2000))
  if (
    [
      "tsx",
      "ts",
      "jsx",
      "js",
      "mjs",
      "cjs",
      "html",
      "htm",
      "css",
      "scss",
      "json",
      "yaml",
      "yml",
      "xml",
      "py",
      "java",
      "cpp",
      "c",
      "h",
      "cpp",
      "go",
      "rust",
      "php",
      "sql",
      "sh",
      "bash",
      "zsh",
      "vue",
      "svelte",
      "astro",
      "mdx",
      "rst",
      "lua",
      "perl",
      "pl",
      "rb",
      "swift",
      "kt",
      "scala",
      "r",
      "cs",
      "gradle",
      "maven",
      "ini",
      "cfg",
      "env",
      "dockerfile",
      "makefile",
    ].includes(ext)
  )
    return Math.max(1, Math.ceil(bytes / 2500))
  return 0
}

/** Rend le texte avec les URLs cliquables et un preview du premier lien. */
/**
 * Le texte d'un message, avec ses `@mentions` mises en evidence.
 *
 * 🔴 ON DECOUPE SUR LES LIBELLES PORTES PAR LE MESSAGE, jamais sur une
 * expression du genre `@\w+`. Deux raisons :
 *   - un `@` ecrit a la main, qui ne designe personne, ne doit pas se colorer
 *     comme une vraie mention ;
 *   - un libelle peut contenir une espace (« @Jean Dupont ») : aucune
 *     expression sur les mots ne le retrouverait en entier.
 *
 * ⚠️ Les libelles les plus LONGS sont cherches d'abord : avec « @Jean » et
 * « @Jean Dupont » dans le meme groupe, commencer par le court couperait le
 * long en deux.
 *
 * Miroir de `_spansAvecMentions` cote mobile.
 */
/**
 * Le libelle collectif present dans le texte, quand le SERVEUR ne le marque pas.
 *
 * Purement defensif : un serveur a jour renvoie `mentionTousLibelle` et cette
 * fonction n'est jamais consultee. Elle evite qu'un « @tous » redevienne du
 * texte mort entre le deploiement du web et celui du backend.
 *
 * On cherche le mot des NEUF langues, plus « all » qui sert de forme commune :
 * l'auteur a pu ecrire dans la sienne, qui n'est pas celle du lecteur.
 */
const MOTS_COLLECTIFS = ["tous", "all", "todos", "alle", "все", "所有人", "alla"]

function libelleCollectifDansTexte(msg: Message): string | null {
  const texte = msg.content ?? ""
  if (texte === "") return null
  for (const mot of MOTS_COLLECTIFS) {
    // La frontiere apres le mot evite de prendre « @allan » pour « @all ».
    const found = new RegExp(`@${mot}(?![\\p{L}\\p{N}])`, "iu").exec(texte)
    if (found) return found[0].slice(1)
  }
  return null
}

function TexteAvecMentions(props: Parameters<typeof LigneAvecMentions>[0]) {
  /*
   * 🐛 LES RETOURS A LA LIGNE DISPARAISSAIENT (signale le 14/12/2026) : ils
   * etaient bien envoyes et gardes, mais une bulle HTML les affiche comme une
   * simple espace. `.msg-lignes` les rend, et les listes ont leurs puces.
   */
  const blocs = decouperLignes(props.text)
  if (blocs.length === 1 && blocs[0].genre === "texte") {
    return (
      <span className="msg-lignes">
        <LigneAvecMentions {...props} />
      </span>
    )
  }
  // La carte du lien ne se montre qu'une fois, pour la premiere adresse.
  const avecLien = blocs.findIndex((b) => b.texte.search(URL_REGEX) >= 0)
  return (
    <span className="msg-lignes">
      {blocs.map((b, i) => {
        // Une ligne vide en fin de bloc ne s'affiche que suivie d'une autre.
        const texte = b.genre === "texte" && /(^|\n)$/.test(b.texte) ? `${b.texte}\n` : b.texte
        return (
          <span key={i} className={`msg-ligne msg-ligne-${b.genre}`}>
            {b.genre === "puce" && <span className="msg-marque">•</span>}
            {b.genre === "numero" && <span className="msg-marque">{b.numero}</span>}
            <LigneAvecMentions {...props} text={texte} sansCarte={i !== avecLien} />
          </span>
        )
      })}
    </span>
  )
}

function LigneAvecMentions({
  text,
  mentions,
  isMe,
  onOuvrirMention,
  libelleTous,
  sansCarte,
}: {
  text: string
  mentions: Array<{ userId: string; libelle: string }>
  isMe: boolean
  /** Clic sur une mention. Absent = la mention reste un simple surlignage. */
  onOuvrirMention?: (userId: string, libelle: string) => void
  /**
   * Le libelle de la mention COLLECTIVE, si le message en porte une.
   *
   * `userId` vaut alors la chaine vide : c'est ce qui distingue « tout le
   * groupe » d'une personne, sans ajouter un second mecanisme de decoupage.
   */
  libelleTous?: string | null
  /** Ne pas montrer la carte du lien : un autre bloc du message la porte. */
  sansCarte?: boolean
}) {
  // La mention collective entre dans le MEME decoupage que les nominatives :
  // un second mecanisme finirait par diverger — l'un couperait ce que l'autre
  // ne couperait pas, sur un texte portant les deux.
  const toutes = libelleTous
    ? [...mentions, { userId: "", libelle: libelleTous }]
    : mentions
  const libelles = [...new Set(toutes.map((m) => m.libelle))]
    .filter((l) => l !== "")
    .sort((a, b) => b.length - a.length)

  const parts: React.ReactNode[] = []
  let reste = text
  let cle = 0

  while (reste.length > 0) {
    let index = -1
    let libelle = ""
    for (const l of libelles) {
      const i = reste.indexOf(`@${l}`)
      if (i < 0) continue
      if (index < 0 || i < index) {
        index = i
        libelle = l
      }
    }
    if (index < 0) {
      parts.push(<RichText key={cle++} text={reste} isMe={isMe} sansCarte={sansCarte} />)
      break
    }
    if (index > 0) {
      parts.push(<RichText key={cle++} text={reste.slice(0, index)} isMe={isMe} sansCarte={sansCarte} />)
    }
    /*
     * UNE MENTION EST UN RACCOURCI, pas une decoration.
     *
     * Elle designe quelqu'un : y toucher doit mener a lui. Sans cela,
     * l'utilisateur lit le nom, veut ecrire a la personne, et doit ressortir
     * chercher son nom dans l'annuaire.
     *
     * `<button>` et non `<span onClick>` : le clavier l'atteint, le lecteur
     * d'ecran l'annonce comme actionnable, et Entree fonctionne — un `span`
     * cliquable n'offre rien de tout cela.
     */
    const vise = toutes.find((m) => m.libelle === libelle)?.userId ?? ""
    // Chaine vide = la mention collective. Elle est cliquable elle aussi : elle
    // ouvre la liste des membres.
    const collectif = libelleTous !== null && libelleTous !== undefined && libelle === libelleTous
    parts.push(
      onOuvrirMention && (vise || collectif) ? (
        <button
          key={cle++}
          type="button"
          className="msg-mention actionnable"
          onClick={(e) => {
            // La bulle entiere porte ses propres gestes — ouvrir un media,
            // repondre par glissement : la mention ne doit pas les declencher.
            e.stopPropagation()
            onOuvrirMention(vise, libelle)
          }}
          title={libelle}
        >
          @{libelle}
        </button>
      ) : (
        <span key={cle++} className="msg-mention">
          @{libelle}
        </span>
      )
    )
    reste = reste.slice(index + libelle.length + 1)
  }
  return <>{parts}</>
}

function RichText({
  text,
  isMe,
  sansCarte,
}: {
  text: string
  isMe: boolean
  sansCarte?: boolean
}) {
  const urls = text.match(URL_REGEX) || []
  // La mise en forme s'applique aux morceaux de TEXTE, jamais aux liens : un
  // `_` dans une adresse ne doit pas la couper en italique.
  if (urls.length === 0) return <TexteForme texte={text} />

  const parts: React.ReactNode[] = []
  let remaining = text
  let key = 0
  for (const url of urls) {
    const idx = remaining.indexOf(url)
    if (idx > 0) parts.push(<TexteForme key={key++} texte={remaining.slice(0, idx)} />)
    parts.push(
      <a
        key={key++}
        href={url}
        target="_blank"
        rel="noreferrer"
        style={{
          color: isMe ? "#93c5fd" : "var(--accent)",
          textDecoration: "underline",
          wordBreak: "break-all",
        }}
      >
        {url}
      </a>
    )
    remaining = remaining.slice(idx + url.length)
  }
  if (remaining) parts.push(<TexteForme key={key++} texte={remaining} />)

  let domain = ""
  try {
    if (urls[0]) domain = new URL(urls[0]).hostname.replace("www.", "")
  } catch {
    /* ignore */
  }

  return (
    <>
      {parts}
      {domain && !sansCarte && (
        <a
          href={urls[0]}
          target="_blank"
          rel="noreferrer"
          // En Noir, texte blanc sur ce bloc sombre dans une bulle reçue blanche
          // (globals.css, `.bulle-bloc-sombre`).
          className="bulle-bloc-sombre"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            marginTop: 6,
            padding: "8px 10px",
            background: isMe ? "#ffffff12" : "var(--bg-elevated)",
            border: `1px solid ${isMe ? "#ffffff18" : "var(--border-subtle)"}`,
            borderRadius: 8,
            textDecoration: "none",
            color: "inherit",
          }}
        >
          <img
            src={`https://www.google.com/s2/favicons?sz=32&domain=${domain}`}
            alt=""
            width={20}
            height={20}
            style={{ borderRadius: 4, flexShrink: 0 }}
            onError={(e) => {
              ;(e.target as HTMLImageElement).style.display = "none"
            }}
          />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontSize: "0.6875rem",
                fontWeight: 600,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {domain}
            </div>
            <div
              style={{
                fontSize: "0.625rem",
                opacity: 0.6,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {urls[0]}
            </div>
          </div>
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3" />
          </svg>
        </a>
      )}
    </>
  )
}

/**
 * LA PASTILLE D'UN MESSAGE A VUE UNIQUE — jamais le media lui-meme.
 *
 * Decision du user (02/10/2026) : le web ne l'ouvre pas. Le visionneur du
 * telephone bloque la capture d'ecran ; un navigateur ne sait pas le faire,
 * et une vue unique ouverte ici serait capturable sans obstacle. La pastille
 * dit donc ce que c'est, ou on en est, et ou l'ouvrir.
 */
function PastilleVueUnique({ msg, isMe }: { msg: Message; isMe: boolean }) {
  const { t } = useTranslation()
  const mime = msg.mediaMime ?? ""
  const quoi = mime.startsWith("video/") || msg.type === "video"
    ? t("vu_video")
    : mime.startsWith("audio/") || msg.type === "audio"
      ? t("vu_vocal")
      : t("vu_photo")
  const consommee = msg.vueUniqueOuverte || msg.vueUniqueEffacee
  const etat = isMe
    ? t(consommee ? "vu_ouverte" : "vu_envoyee")
    : consommee
      ? t("vu_ouverte")
      : t("vu_telephone")
  return (
    <span className={`vue-unique${consommee ? " consommee" : ""}`} title={t("vu_titre")}>
      <svg viewBox="0 0 24 24" aria-hidden="true" className="vue-unique-icone">
        <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="1.8"
          strokeDasharray="3.2 2.4" strokeLinecap="round" />
        <text x="12" y="16.2" textAnchor="middle" fontSize="11" fontWeight="700" fill="currentColor">1</text>
      </svg>
      <span className="vue-unique-texte">
        <span className="vue-unique-quoi">{quoi}</span>
        <span className="vue-unique-etat">{etat}</span>
      </span>
    </span>
  )
}

/** Preview de coordonnees GPS avec mini-carte OpenStreetMap. */
function GpsPreview({ lat, lng, isMe }: { lat: number; lng: number; isMe: boolean }) {
  const { t } = useTranslation()
  return (
    <div style={{ marginTop: 6 }}>
      <a
        href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=15/${lat}/${lng}`}
        target="_blank"
        rel="noreferrer"
        style={{ textDecoration: "none", color: "inherit" }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: 260,
            height: 140,
            borderRadius: 8,
            overflow: "hidden",
            border: `1px solid ${isMe ? "#ffffff18" : "var(--border-subtle)"}`,
            background: isMe ? "#ffffff08" : "var(--bg-elevated)",
            position: "relative",
          }}
        >
          <iframe
            title={t("thr_gps_position")}
            loading="lazy"
            src={`https://www.openstreetmap.org/export/embed.html?bbox=${lng - 0.01},${lat - 0.01},${lng + 0.01},${lat + 0.01}&layer=mapnik&marker=${lat},${lng}`}
            style={{
              width: "100%",
              height: "130%",
              border: "none",
              pointerEvents: "none",
              display: "block",
            }}
          />
          {/* Masque tout message d'erreur ou texte intégré en bas du preview */}
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              height: 55,
              background: `linear-gradient(to top, ${isMe ? "rgba(255,255,255,0.25)" : "var(--bg-elevated)"}, transparent 10%)`,
              pointerEvents: "none",
            }}
          />
          {/* Overlay supplémentaire au centre-bas pour cacher tout texte résiduel */}
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              height: 35,
              background: isMe ? "rgba(255,255,255,0.15)" : "var(--bg-elevated)",
              opacity: 0.9,
              pointerEvents: "none",
            }}
          />
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            marginTop: 4,
            fontSize: "0.625rem",
            opacity: 0.75,
          }}
        >
          <svg
            width="10"
            height="10"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          >
            <path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0118 0z" />
            <circle cx="12" cy="10" r="3" />
          </svg>
          {lat.toFixed(6)}, {lng.toFixed(6)}
        </div>
      </a>
    </div>
  )
}

/** Position reçue (message de type `location`). Réutilise la mini-carte. */
function LocationCard({ content, isMe }: { content: string | null; isMe: boolean }) {
  const position = positionDepuisContenu(content)
  if (!position) {
    return <div style={{ opacity: 0.8, fontSize: "0.8125rem" }}><Icone nom="repere" taille={14} /> Position</div>
  }
  return (
    <div style={{ minWidth: 200 }}>
      {position.label && (
        <div style={{ fontWeight: 600, fontSize: "0.8438rem", marginBottom: 2 }}>
          <Icone nom="repere" taille={14} /> {position.label}
        </div>
      )}
      <GpsPreview lat={position.lat} lng={position.lng} isMe={isMe} />
      {position.accuracy !== null && (
        // La précision change le sens de ce qu'on reçoit : une position à
        // 1 200 m près désigne un quartier, pas un lieu.
        <div style={{ fontSize: "0.6562rem", opacity: 0.7, marginTop: 2 }}>
          Précision {Math.round(position.accuracy)} m
        </div>
      )}
    </div>
  )
}

/**
 * Evenement d'appel affiche dans le fil de discussion :
 * aligne a gauche (entrant) ou a droite (sortant), avec couleurs directionnelles.
 */
/**
 * L'AVIS D'APPEL DANS LE FIL — et, le cas echeant, ce que l'appel a laisse.
 *
 * `enfant` est rendu DANS la pastille, sous la ligne d'appel. C'est ainsi que la
 * messagerie vocale tient dans le meme cadre que l'appel manque auquel elle
 * repond, au lieu de flotter en bulle separee juste en dessous.
 */
function CallEventChip({ call, enfant }: { call: CallRecord; enfant?: ReactNode }) {
  const { t } = useTranslation()
  const isOutgoing = call.direction === "out"
  const outcome =
    call.status === "missed" || call.status === "no_answer"
      ? t("call_missed")
      : call.status === "declined"
        ? t("call_declined")
        : call.status === "busy"
          ? t("call_busy")
          : ""
  const failed = Boolean(outcome)

  const label = `${call.type === "video" ? t("video_call") : t("audio_call")}${outcome ? ` — ${outcome}` : ""}`

  // Couleurs : rouge si manque/refuse, vert si sortant reussi, bleu si entrant reussi
  const tint = failed ? "var(--danger)" : isOutgoing ? "#22c55e" : "#3b82f6"
  const bgTint = failed ? "#ef444412" : isOutgoing ? "#22c55e12" : "#3b82f612"

  return (
    <div
      style={{
        display: "flex",
        justifyContent: isOutgoing ? "flex-end" : "flex-start",
        margin: "4px 0",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          background: bgTint,
          border: `1px solid ${tint}22`,
          borderRadius: isOutgoing ? "12px 12px 3px 12px" : "12px 12px 12px 3px",
          padding: "8px 14px",
          fontSize: "0.75rem",
          color: tint,
          maxWidth: "min(78%, 360px)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span
          style={{
            width: 28,
            height: 28,
            borderRadius: "50%",
            background: bgTint,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {call.type === "video" ? (
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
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
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
            </svg>
          )}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{ fontWeight: 600, fontSize: "0.75rem", display: "flex", alignItems: "center", gap: 4 }}
          >
            {/* Fleche de direction */}
            <svg
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
            >
              {isOutgoing ? (
                <>
                  <line x1="7" y1="17" x2="17" y2="7" />
                  <polyline points="7 7 17 7 17 17" />
                </>
              ) : (
                <>
                  <line x1="17" y1="7" x2="7" y2="17" />
                  <polyline points="17 17 7 17 7 7" />
                </>
              )}
            </svg>
            {label}
          </div>
          <div style={{ fontSize: "0.625rem", opacity: 0.75, marginTop: 1 }}>
            {formatTime(call.ts)}
            {call.duration ? ` — ${call.duration}` : ""}
          </div>
        </div>
        </div>
        {/* Un filet separe sans detacher : ce qui suit appartient a cet appel. */}
        {enfant && (
          <div style={{ borderTop: `1px solid ${tint}22`, paddingTop: 8 }}>{enfant}</div>
        )}
      </div>
    </div>
  )
}

/** Lecteur audio compact style WhatsApp (vocaux et fichiers audio). */
function AudioPlayer({
  src,
  durationMs,
  isMe,
  differe = false,
}: {
  src: string
  durationMs?: number
  isMe: boolean
  /**
   * Téléchargement automatique des vocaux éteint : RIEN ne part avant la
   * première lecture — ni la forme d'onde, qui lit le fichier entier, ni les
   * métadonnées. L'onde dessinée tient la place d'ici là.
   */
  differe?: boolean
}) {
  const { t } = useTranslation()
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0)
  const [elapsedSec, setElapsedSec] = useState(0)

  /*
   * ══════════ LA FORME D'ONDE, ET LA VITESSE ══════════
   *
   * 🔴 LE MOBILE LES A DEPUIS LE 18/10/2026 : la bulle montre la vraie voix,
   * on s'y déplace au doigt et on accélère la lecture. Ici il n'y avait qu'une
   * barre de progression de quatre pixels.
   *
   * ⚠️ L'ONDE DESSINÉE PARAÎT TOUT DE SUITE, la vraie la remplace quand elle
   * est prête : décoder demande d'aller chercher les octets. Une bulle qui
   * attendrait le réseau pour s'afficher serait pire que l'ancienne barre.
   */
  const [onde, setOnde] = useState<number[]>(() =>
    ondeDeRepli(src, Math.round((durationMs ?? 0) / 1000))
  )
  const [vitesse, setVitesse] = useState(1)
  /** Le fichier a-t-il le droit de venir ? Toujours, sauf vocal retenu pas encore lu. */
  const [lance, setLance] = useState(!differe)
  useEffect(() => {
    // Réglage rallumé pendant que la bulle est à l'écran.
    if (!differe) setLance(true)
  }, [differe])

  useEffect(() => {
    let vivant = true
    setOnde(ondeDeRepli(src, Math.round((durationMs ?? 0) / 1000)))
    if (!lance) return
    void formeOnde(src, src, Math.round((durationMs ?? 0) / 1000)).then((o) => {
      if (vivant) setOnde(o)
    })
    return () => {
      vivant = false
    }
  }, [src, durationMs, lance])

  /** Se déplacer dans le son d'après l'abscisse du doigt ou du curseur. */
  const allerA = (clientX: number, element: HTMLElement) => {
    const audio = audioRef.current
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return
    const rect = element.getBoundingClientRect()
    const part = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    audio.currentTime = part * audio.duration
    setProgress(part)
  }

  /*
   * ⚠️ LA VITESSE SE REPOSE À CHAQUE LECTURE. `playbackRate` est remis à 1 par
   * le navigateur quand la source change ; sans cet effet, le bouton dirait
   * « 2× » pendant une lecture redevenue normale.
   */
  useEffect(() => {
    const audio = audioRef.current
    if (audio) audio.playbackRate = vitesse
  }, [vitesse, playing])

  const toggle = () => {
    const audio = audioRef.current
    if (!audio) return
    setLance(true)
    if (playing) {
      audio.pause()
    } else {
      void audio.play()
    }
  }

  const fg = isMe ? "var(--bubble-me-text)" : "var(--text-primary)"

  return (
    <div
      style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 190, padding: "2px 0" }}
    >
      <audio
        ref={audioRef}
        src={src}
        preload={lance ? "metadata" : "none"}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false)
          setProgress(0)
          setElapsedSec(0)
        }}
        onTimeUpdate={(e) => {
          const audio = e.currentTarget
          const total =
            Number.isFinite(audio.duration) && audio.duration > 0
              ? audio.duration
              : (durationMs ?? 0) / 1000
          setElapsedSec(audio.currentTime)
          setProgress(total > 0 ? audio.currentTime / total : 0)
        }}
      />
      <button
        onClick={toggle}
        aria-label={playing ? t("f2_pause") : t("f2_play")}
        style={{
          width: 34,
          height: 34,
          borderRadius: "50%",
          border: "none",
          background: isMe ? "#ffffff30" : "var(--accent-dim)",
          color: isMe ? fg : "var(--accent)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          flexShrink: 0,
        }}
      >
        {playing ? (
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
            <rect x="6" y="4" width="4" height="16" rx="1" />
            <rect x="14" y="4" width="4" height="16" rx="1" />
          </svg>
        ) : (
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
            <polygon points="6 3 21 12 6 21 6 3" />
          </svg>
        )}
      </button>
      <div style={{ flex: 1, minWidth: 110 }}>
        {/*
          ⚠️ LE GLISSEMENT SE CAPTURE SUR LA BARRE ELLE-MÊME (`setPointerCapture`) :
          sans cela, le doigt qui sort de la bulle en se déplaçant emporte le
          geste ailleurs — et sur téléphone, il fait défiler la conversation.
        */}
        <div
          role="slider"
          aria-label={t("vu_vocal")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          tabIndex={0}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 2,
            height: 26,
            cursor: "pointer",
            touchAction: "none",
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            allerA(e.clientX, e.currentTarget)
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              allerA(e.clientX, e.currentTarget)
            }
          }}
          onKeyDown={(e) => {
            const audio = audioRef.current
            if (!audio || !Number.isFinite(audio.duration)) return
            if (e.key === "ArrowRight") audio.currentTime = Math.min(audio.duration, audio.currentTime + 5)
            if (e.key === "ArrowLeft") audio.currentTime = Math.max(0, audio.currentTime - 5)
          }}
        >
          {onde.map((hauteur, i) => {
            const lue = i / onde.length < progress
            return (
              <div
                key={i}
                style={{
                  flex: 1,
                  height: `${Math.round(hauteur * 100)}%`,
                  minHeight: 2,
                  borderRadius: 1,
                  background: lue
                    ? isMe
                      ? fg
                      : "var(--accent)"
                    : isMe
                      ? "#ffffff45"
                      : "var(--border-default)",
                }}
              />
            )
          })}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            marginTop: 2,
          }}
        >
          <span style={{ fontSize: "0.625rem", opacity: 0.75 }}>
            {playing || elapsedSec > 0
              ? formatAudioDuration(elapsedSec * 1000)
              : formatAudioDuration(durationMs)}
          </span>
          {/*
            ⚠️ LA VITESSE NE PARAÎT QU'UNE FOIS LA LECTURE COMMENCÉE. Un bouton
            « 1× » sur une bulle qu'on n'a pas encore écoutée n'apprend rien et
            encombre une ligne déjà courte.
          */}
          {(playing || elapsedSec > 0) && (
            <button
              type="button"
              onClick={() => setVitesse((v) => (v === 1 ? 1.5 : v === 1.5 ? 2 : 1))}
              style={{
                border: 0,
                borderRadius: 9,
                padding: "1px 6px",
                fontSize: "0.625rem",
                fontWeight: 600,
                fontFamily: "inherit",
                cursor: "pointer",
                color: fg,
                background: isMe ? "#ffffff2a" : "var(--border-subtle, #ffffff14)",
              }}
            >
              {vitesse === 1 ? "1×" : vitesse === 1.5 ? "1,5×" : "2×"}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

const SWIPE_REPLY_THRESHOLD = 56

/** Survol prolonge avant de reveler les actions d'un message (pas de saut au passage de souris). */
const ACTIONS_HOVER_DELAY_MS = 800

/** Sursis avant de masquer les actions quand la souris quitte le message. */
const ACTIONS_HIDE_GRACE_MS = 320

/** Largeur reservee a droite/gauche de la bulle pour accueillir le bouton d'actions. */
const ACTIONS_GUTTER = 34

/** Duree du flash du message d'origine quand on clique une citation (cf. .msg-highlight). */
const MSG_FLASH_MS = 2000

/** Composant de preview natif pour fichiers texte/code. */
function TextFilePreview({ url, isMe, name }: { url: string; isMe: boolean; name?: string }) {
  const { t } = useTranslation()
  const [text, setText] = useState<string>("")
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState("")
  const [query, setQuery] = useState("")
  const ext = name?.split(".").pop()?.toLowerCase() ?? "txt"
  const isCsv = ext === "csv"
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setErrorMessage("")
    setText("")
    void loadPreviewBlob(url)
      .then((blob) => blob.text())
      .then((content) => {
        if (/AccessDenied|cap exceeded|Caps & Alerts/i.test(content.slice(0, 1000)))
          throw new Error(t("storage_quota"))
        if (!cancelled) {
          setText(content.slice(0, 50000))
          setLoading(false)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : t("doc_load_failed"))
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [url])

  const copy = () => {
    void navigator.clipboard?.writeText(text)
  }
  const rows = useMemo(
    () =>
      isCsv
        ? text
            .split(/\r?\n/)
            .filter(Boolean)
            .slice(0, 30)
            .map((row) =>
              row
                .split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
                .map((cell) => cell.replace(/^"|"$/g, "").trim())
            )
        : [],
    [isCsv, text]
  )
  const visibleLines = useMemo(
    () =>
      text
        .split(/\r?\n/)
        .filter((line) => !query || line.toLowerCase().includes(query.toLowerCase()))
        .slice(0, 80),
    [text, query]
  )
  const tone = isMe ? "#ffffff" : "var(--text-primary)"

  return (
    <div
      style={{
        width: "100%",
        borderRadius: 8,
        border: `1px solid ${isMe ? "#ffffff25" : "var(--border-subtle)"}`,
        background: isMe ? "#00000018" : "#10151d",
        marginBottom: 6,
        overflow: "hidden",
        color: tone,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "7px 8px",
          background: isMe ? "#00000018" : "#171d27",
        }}
      >
        <span style={{ fontFamily: "monospace", fontSize: "0.625rem", opacity: 0.75, fontWeight: 700 }}>
          {ext.toUpperCase()}
        </span>
        <input
          aria-label={t("search_in_document")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("cinfo_search")}
          style={{
            minWidth: 0,
            flex: 1,
            border: "none",
            borderRadius: 4,
            padding: "4px 6px",
            background: "#ffffff14",
            color: tone,
            fontSize: "0.625rem",
            outline: "none",
          }}
        />
        <button
          onClick={copy}
          title={t("copy_content")}
          style={{
            border: "none",
            borderRadius: 4,
            cursor: "pointer",
            padding: "4px 6px",
            background: "#ffffff18",
            color: tone,
            fontSize: "0.625rem",
          }}
        >
          {t("copy")}
        </button>
      </div>
      {loading ? (
        <div style={{ padding: 12, fontFamily: "monospace", fontSize: "0.6875rem" }}>
          {t("loading_preview")}
        </div>
      ) : errorMessage ? (
        // Le visionneur a besoin du texte : sans les octets il n'a rien a rendre.
        // On laisse au moins une porte de sortie vers le fichier lui-meme.
        <div style={{ padding: 12, fontFamily: "monospace", fontSize: "0.6875rem", color: "#ffb4a2" }}>
          {errorMessage}
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            style={{ display: "block", marginTop: 6, color: "inherit", opacity: 0.85 }}
          >
            {t("open_new_tab")}
          </a>
        </div>
      ) : isCsv ? (
        <div style={{ overflow: "auto", maxHeight: 180 }}>
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: "0.625rem" }}>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td
                      key={j}
                      style={{
                        border: "1px solid #ffffff18",
                        padding: "4px 6px",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {text.split(/\r?\n/).filter(Boolean).length > 30 && (
            <div style={{ padding: 6, fontSize: "0.625rem", opacity: 0.65 }}>{t("first_lines_shown")}</div>
          )}
        </div>
      ) : (
        <div
          style={{
            maxHeight: 180,
            overflow: "auto",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            fontSize: "0.6875rem",
            lineHeight: 1.48,
            padding: "6px 0",
          }}
        >
          {visibleLines.map((line, index) => (
            <div
              key={index}
              style={{
                display: "flex",
                paddingRight: 8,
                background:
                  query && line.toLowerCase().includes(query.toLowerCase())
                    ? "#fbbf241f"
                    : undefined,
              }}
            >
              <span
                style={{
                  width: 32,
                  flexShrink: 0,
                  textAlign: "right",
                  paddingRight: 8,
                  userSelect: "none",
                  opacity: 0.42,
                }}
              >
                {index + 1}
              </span>
              <code
                style={{
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                  color: line.trimStart().startsWith("#")
                    ? "#8be9fd"
                    : line.includes(":")
                      ? "#f8c878"
                      : tone,
                }}
              >
                {line}
              </code>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * Un apercu couteux ne se monte qu'a l'approche de l'ecran. Sans ce garde-fou,
 * ouvrir une conversation instancie d'un coup les apercus des cent derniers
 * messages : autant de telechargements complets, de documents PDF.js et de
 * canvas, y compris pour des fichiers que personne ne regardera. La marge de
 * 600 px fait charger l'apercu avant qu'il n'entre dans le champ, pour que la
 * lecture reste continue au defilement.
 */
function LazyPreview({ minHeight, children }: { minHeight: number; children: ReactNode }) {
  const [visible, setVisible] = useState(false)
  const holder = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = holder.current
    if (!node) return
    // Navigateur sans IntersectionObserver : on affiche tout, comme avant.
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: "600px 0px" }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  // La hauteur reservee evite que le fil ne sursaute quand l'apercu se monte.
  return (
    <div ref={holder} style={visible ? undefined : { minHeight }}>
      {visible ? children : null}
    </div>
  )
}

/**
 * Word, Excel et PowerPoint sont des formats binaires qu'aucun rendu local ne
 * couvre ici : leur apercu passe par Office Online, donc par Microsoft. Or
 * l'URL transmise porte le jeton de session Alanya (resolveMediaUrl en a besoin
 * pour que le service puisse lire le document). L'apercu n'est donc plus
 * automatique : il demande un accord explicite, pour qu'aucun jeton ne parte a
 * l'insu de l'utilisateur a la simple ouverture d'une conversation.
 */
function OfficePreview({
  url,
  name,
  label,
  isMe,
  height,
  compact = false,
}: {
  url: string
  name?: string
  label: string
  isMe: boolean
  height: number | string
  compact?: boolean
}) {
  const { t } = useTranslation()
  const [accepted, setAccepted] = useState(false)

  if (accepted) {
    return (
      <iframe
        src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`}
        title={name ?? label}
        style={{
          width: "100%",
          height,
          borderRadius: 8,
          border: "none",
          display: "block",
          marginBottom: 6,
        }}
        loading="lazy"
      />
    )
  }

  return (
    <div
      style={{
        marginBottom: 6,
        padding: "9px 11px",
        borderRadius: 9,
        background: isMe ? "#ffffff18" : "#f5f6fa",
        border: `1px solid ${isMe ? "#ffffff2e" : "#dde1e7"}`,
        color: isMe ? "#fff" : "var(--text-primary)",
        display: "flex",
        alignItems: "center",
        gap: 10,
      }}
    >
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: "0.6875rem", fontWeight: 600 }}>{t("f2_preview_of", { format: label })}</div>
        <div style={{ fontSize: "0.5938rem", opacity: 0.78, marginTop: 2, lineHeight: 1.4 }}>
          {t("office_warning")}
        </div>
      </div>
      <button
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setAccepted(true)
        }}
        style={{
          flexShrink: 0,
          padding: "5px 10px",
          borderRadius: 6,
          border: "none",
          background: isMe ? "#ffffff28" : "var(--accent)",
          color: isMe ? "#fff" : "var(--accent-text)",
          fontSize: "0.625rem",
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        {t("show")}
      </button>
      {/* Dans le fil, la ligne de fichier sous l'apercu porte deja le
        telechargement : le repeter ici alourdissait la bulle pour rien. */}
      {!compact && (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          style={{
            flexShrink: 0,
            padding: "5px 10px",
            borderRadius: 6,
            border: `1px solid ${isMe ? "#ffffff30" : "var(--border-default)"}`,
            color: isMe ? "rgba(255,255,255,0.8)" : "var(--text-secondary)",
            fontSize: "0.625rem",
            fontWeight: 500,
            textDecoration: "none",
          }}
        >
          {t("download")}
        </a>
      )}
    </div>
  )
}

function VideoPreview({
  src,
  name,
  size,
  durationMs,
  autoPlay,
}: {
  src: string
  name?: string
  size?: string
  durationMs?: number
  autoPlay?: boolean
}) {
  const { t } = useTranslation()
  const [failed, setFailed] = useState(false)
  if (failed)
    return (
      <div
        style={{
          marginBottom: 6,
          padding: "10px 12px",
          borderRadius: 9,
          background: "#00000012",
          fontSize: "0.6875rem",
        }}
      >
        <div style={{ fontWeight: 600 }}>{name ?? t("video_label")}</div>
        <div style={{ opacity: 0.72, marginTop: 3 }}>
          {size ?? t("f2_unknown_size")} · {formatAudioDuration(durationMs)}
        </div>
        <div style={{ opacity: 0.72, marginTop: 4 }}>{t("preview_downloadable")}</div>
      </div>
    )
  return (
    <video
      src={src}
      controls
      preload="metadata"
      autoPlay={autoPlay}
      onError={() => setFailed(true)}
      style={{
        maxWidth: "100%",
        maxHeight: 260,
        borderRadius: 10,
        display: "block",
        marginBottom: 6,
      }}
    />
  )
}

/** Fichier choisi par l'utilisateur, en attente de confirmation d'envoi. */
interface PendingMedia {
  file: File
  /** URL blob: locale, uniquement pour l'apercu avant envoi. */
  url: string
  kind: "image" | "audio" | "video" | "file"
  mime: string
  durationMs?: number
  caption: string
  /**
   * Compression en cours, lancee des la SELECTION.
   *
   * Elle tourne pendant que l'utilisateur regarde son apercu et tape sa
   * legende : au moment d'envoyer, elle est le plus souvent deja finie. La
   * lancer a l'envoi ferait attendre devant un bouton qui ne repond pas.
   *
   * `null` pour ce qui ne se compresse pas : vocal, document — et vidéo
   * quand le navigateur ne sait pas transcoder.
   */
  compression: Promise<ResultatCompression | ResultatCompressionVideo> | null
  /** Avancement d'une compression VIDÉO, affiché à l'écran d'envoi. */
  suivi?: SuiviCompression
  /**
   * Le niveau de qualité demandé POUR CE FICHIER.
   *
   * Par fichier et non par conversation : dans un même lot, on envoie souvent
   * trois photos ordinaires et un contrat photographié.
   *
   * 🔴 IL A REMPLACÉ « GARDER L'ORIGINAL » (décision du user, 12/10/2026).
   * L'original partait tel quel — 5 Mo pour une photo, 30 à 200 Mo pour une
   * vidéo — et sur une connexion lente, cet envoi n'aboutissait pas. Le niveau
   * haut borne ce qui part (1080p, 2560 px) en restant bien plus près de
   * l'original que le normal.
   */
  niveau?: NiveauQualite
  /**
   * Document SENSIBLE (24/10/2026) : il part tel quel, sans compression, et le
   * destinataire l'ouvre dans la visionneuse protégée. Fils chiffrés seulement.
   */
  sensible?: boolean
  /** La protection d'un PDF sensible, réglée à l'envoi (26/10/2026). */
  protection?: ProtectionPdf
}

/**
 * L'avancement d'une compression vidéo, de 0 à 1.
 *
 * Une vidéo se transcode en plusieurs secondes, parfois une minute : sans
 * chiffre à l'écran, on croirait l'envoi bloqué.
 */
interface SuiviCompression {
  publier: (valeur: number) => void
  ecouter: (abonne: (valeur: number) => void) => () => void
}

function creerSuivi(): SuiviCompression {
  let derniere = 0
  const abonnes = new Set<(valeur: number) => void>()
  return {
    publier: (valeur) => {
      derniere = valeur
      abonnes.forEach((abonne) => abonne(valeur))
    },
    ecouter: (abonne) => {
      abonnes.add(abonne)
      abonne(derniere)
      return () => {
        abonnes.delete(abonne)
      }
    },
  }
}

/**
 * Jusqu'où une vidéo trop lourde pour le serveur est acceptée, parce qu'elle
 * sera compressée avant de partir. Une vidéo de 30 s en 1080p (65 à 75 Mo)
 * en ressort sous les 10 Mo.
 */
const TAILLE_VIDEO_A_COMPRESSER_MAX = 1024 * 1024 * 1024

/** Ce dont un apercu plein contenu a besoin, qu'il vienne du disque ou du serveur. */
interface PreviewSubject {
  url: string
  name?: string
  mime: string
  kind: "image" | "audio" | "video" | "file"
  /** Ligne d'information sous les formats sans rendu possible (taille, duree...). */
  note?: string
}

/**
 * Apercu plein contenu, partage par l'ecran de confirmation d'envoi et par la
 * galerie d'un lot recu. Les deux montrent la meme chose : seule la provenance
 * de l'URL change (blob: local avant envoi, media backend apres).
 */
function FullMediaPreview({
  subject,
  maxHeight = "58vh",
}: {
  subject: PreviewSubject
  maxHeight?: string
}) {
  const { t } = useTranslation()
  const name = subject.name ?? t("file")
  const ext = name.split(".").pop()?.toLowerCase() ?? ""
  const isPdf = subject.mime === "application/pdf" || ext === "pdf"
  const isText = subject.mime.startsWith("text/") || TEXT_PREVIEW_EXTENSIONS.includes(ext)
  const frame = {
    maxWidth: "100%",
    maxHeight,
    borderRadius: 12,
    display: "block",
    margin: "0 auto",
  } as const

  if (subject.kind === "image")
    return <img src={subject.url} alt={name} style={{ ...frame, objectFit: "contain" }} />
  if (subject.kind === "video")
    return <video src={subject.url} controls preload="metadata" style={frame} />
  if (subject.kind === "audio")
    return <audio src={subject.url} controls preload="metadata" style={{ width: "100%" }} />
  if (isPdf)
    return (
      <div style={{ maxHeight, overflow: "auto", borderRadius: 12 }}>
        <PdfViewer url={subject.url} isMe={false} full fullHeight={maxHeight} />
      </div>
    )
  if (isText) return <TextFilePreview url={subject.url} isMe={false} name={name} />

  // Formats binaires sans rendu local : on identifie au moins le fichier.
  const fti = fileTypeInfo(name, subject.mime)
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: 18,
        borderRadius: 12,
        background: "#ffffff10",
        border: "1px solid #ffffff1f",
      }}
    >
      <div
        style={{
          width: 54,
          height: 54,
          borderRadius: 12,
          background: `${fti.color}22`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <span style={{ fontSize: "0.6875rem", fontWeight: 800, color: fti.color }}>{fti.label}</span>
      </div>
      <div style={{ minWidth: 0 }}>
        <div
          style={{
            fontSize: "0.875rem",
            fontWeight: 600,
            color: "#fff",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {name}
        </div>
        <div style={{ fontSize: "0.6875rem", color: "rgba(255,255,255,0.65)", marginTop: 3 }}>
          {subject.note ? `${subject.note} — ` : ""}
          {t("f2_no_browser_preview")}
        </div>
      </div>
    </div>
  )
}

/** Un message porteur de media, vu comme sujet d'apercu. */
function messageSubject(msg: Message): PreviewSubject {
  return {
    url: msg.mediaUrl ? resolveMediaUrl(msg.mediaUrl) : "",
    name: msg.fileName,
    mime: msg.mediaMime ?? "",
    kind: msg.type === "image" || msg.type === "video" || msg.type === "audio" ? msg.type : "file",
    note: msg.fileSize,
  }
}

/**
 * Galerie d'un lot de medias : on passe de l'un a l'autre par defilement
 * horizontal. L'accrochage CSS (scroll-snap) fait le travail nativement, donc
 * le geste tactile reste celui du navigateur, sans gestionnaire maison.
 */
function MediaGallery({
  msgs,
  index,
  onClose,
}: {
  msgs: Message[]
  index: number
  onClose: () => void
}) {
  const { t } = useTranslation()
  const track = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const [current, setCurrent] = useState(index)
  const { expanded, toggle } = useViewerFullscreen(host)
  // En plein ecran, le media prend tout ce que l'en-tete et les pastilles laissent.
  const mediaHeight = expanded ? "calc(100vh - 92px)" : "58vh"

  // Ouverture sur la tuile cliquee : positionnement direct, sans animation.
  useEffect(() => {
    const node = track.current
    if (node) node.scrollTo({ left: node.clientWidth * index, behavior: "auto" })
  }, [index])

  /** Avance ou recule d'une vue entiere : l'accrochage CSS fait le reste. */
  const step = useCallback((delta: number) => {
    const node = track.current
    if (node) node.scrollBy({ left: node.clientWidth * delta, behavior: "smooth" })
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // En plein ecran natif, Echap rend d'abord la main au navigateur : la
      // galerie ne se ferme qu'a la seconde pression.
      if (event.key === "Escape" && !document.fullscreenElement) onClose()
      if (event.key === "ArrowRight") step(1)
      if (event.key === "ArrowLeft") step(-1)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [onClose, step])

  const onScroll = () => {
    const node = track.current
    if (node && node.clientWidth > 0) setCurrent(Math.round(node.scrollLeft / node.clientWidth))
  }

  const position = Math.min(current, msgs.length - 1)
  const shown = msgs[position]

  return (
    <div
      ref={host}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9550,
        background: "#000000ee",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "calc(14px + env(safe-area-inset-top, 0px)) 18px 14px",
          color: "#fff",
          flexShrink: 0,
        }}
      >
        <span
          style={{
            fontSize: "0.8125rem",
            fontWeight: 600,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {shown?.fileName ?? t("f2_media")}
          <span style={{ opacity: 0.6, fontWeight: 400 }}>
            {" "}
            — {position + 1}/{msgs.length}
          </span>
        </span>
        <span style={{ display: "flex", gap: 14, alignItems: "center", flexShrink: 0 }}>
          {shown?.mediaUrl && (
            <a
              href={resolveMediaUrl(shown.mediaUrl, { download: true })}
              // Pour un média déchiffré (`blob:`), c'est cet attribut qui
              // l'enregistre sous son nom : sans lui, le lien ouvrait un onglet.
              download={shown.fileName ?? ""}
              // Et pas de nouvel onglet pour un `blob:` : voir
              // `ViewerDownloadButton`.
              target={/^(blob:|data:)/.test(shown.mediaUrl) ? undefined : "_blank"}
              rel="noreferrer"
              style={{ color: "rgba(255,255,255,0.85)", fontSize: "0.75rem" }}
            >
              {t("download")}
            </a>
          )}
          <ViewerFullscreenButton
            expanded={expanded}
            onToggle={toggle}
            color="rgba(255,255,255,0.85)"
          />
          <button
            onClick={onClose}
            aria-label={t("close")}
            style={{
              background: "none",
              border: "none",
              color: "rgba(255,255,255,0.85)",
              cursor: "pointer",
              fontSize: "1.375rem",
              lineHeight: 1,
            }}
          >
            ✕
          </button>
        </span>
      </div>

      <div style={{ flex: 1, position: "relative", display: "flex", minHeight: 0 }}>
        <div
          ref={track}
          onScroll={onScroll}
          style={{
            flex: 1,
            display: "flex",
            overflowX: "auto",
            overflowY: "hidden",
            scrollSnapType: "x mandatory",
            scrollbarWidth: "none",
          }}
        >
          {msgs.map((item) => (
            <div
              key={item.id}
              style={{
                flex: "0 0 100%",
                scrollSnapAlign: "center",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: expanded ? "0 8px" : "0 18px",
              }}
            >
              <div style={{ width: expanded ? "100%" : "min(100%, 820px)" }}>
                <FullMediaPreview subject={messageSubject(item)} maxHeight={mediaHeight} />
              </div>
            </div>
          ))}
        </div>

        {/* Sur mobile le lot se parcourt au doigt ; sur grand ecran il n'y a pas
            de geste de balayage, d'ou ces deux fleches (masquees par la CSS
            sous 901 px, ou elles recouvriraient le media). */}
        {position > 0 && (
          <button
            className="gallery-nav gallery-nav-prev"
            onClick={() => step(-1)}
            aria-label={t("thr_previous_media")}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
        )}
        {position < msgs.length - 1 && (
          <button
            className="gallery-nav gallery-nav-next"
            onClick={() => step(1)}
            aria-label={t("thr_next_media")}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        )}
      </div>

      <div
        style={{
          display: "flex",
          gap: 7,
          justifyContent: "center",
          padding: "12px 18px calc(20px + env(safe-area-inset-bottom, 0px))",
          flexShrink: 0,
        }}
      >
        {msgs.map((item, i) => (
          <span
            key={item.id}
            aria-hidden
            style={{
              width: 6,
              height: 6,
              borderRadius: "50%",
              background: i === position ? "#fff" : "#ffffff45",
            }}
          />
        ))}
      </div>
    </div>
  )
}

/**
 * Visionneuse d'une image seule, ouverte au clic sur une photo du fil. Elle porte
 * la meme bascule plein ecran que les autres visionneurs.
 */
function ImageLightbox({
  url,
  name,
  onClose,
}: {
  url: string
  name?: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const host = useRef<HTMLDivElement>(null)
  const { expanded, toggle } = useViewerFullscreen(host)
  const chip = { background: "#ffffff20", borderRadius: 8, padding: "8px 10px" } as const

  useEffect(() => {
    // Comme dans la galerie : en plein ecran natif, Echap rend d'abord la main
    // au navigateur, la seconde pression ferme la visionneuse.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.fullscreenElement) onClose()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [onClose])

  return (
    <div
      ref={host}
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9000,
        background: "#000000d9",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: expanded ? 0 : 24,
        cursor: "zoom-out",
      }}
    >
      <img
        src={url}
        alt={name ?? t("f2_image")}
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: expanded ? "100vw" : "92vw",
          maxHeight: expanded ? "100vh" : "88vh",
          borderRadius: expanded ? 0 : 8,
          boxShadow: expanded ? "none" : "0 24px 80px #000000a0",
          cursor: "default",
        }}
      />
      <div style={{ position: "absolute", top: 16, right: 16, display: "flex", gap: 10 }}>
        <ViewerFullscreenButton expanded={expanded} onToggle={toggle} color="#fff" style={chip} />
        <a
          href={adresseTelechargement(url)}
          download={name ?? ""}
          target={/^(blob:|data:)/.test(url) ? undefined : "_blank"}
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          aria-label={t("thr_download_image")}
          style={{ ...chip, border: "none", color: "#fff", display: "flex", alignItems: "center" }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
          </svg>
        </a>
        <button
          onClick={onClose}
          aria-label={t("close")}
          style={{ ...chip, border: "none", color: "#fff", cursor: "pointer" }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
    </div>
  )
}

/**
 * Confirmation avant envoi, facon WhatsApp : le fichier s'ouvre en grand, on
 * peut lui joindre une legende, et rien ne part tant qu'on n'a pas valide.
 * Plusieurs fichiers se parcourent dans la bande de vignettes du bas ; chacun
 * garde sa propre legende.
 */
function MediaComposer({
  items,
  index,
  onIndexChange,
  onCaptionChange,
  onRemove,
  onCancel,
  onSend,
  onBasculerNiveau,
  onModifier,
}: {
  /** Ouvre l'éditeur des statuts sur cette photo (14/11/2026). */
  onModifier: (index: number) => void
  items: PendingMedia[]
  index: number
  onIndexChange: (index: number) => void
  onCaptionChange: (index: number, caption: string) => void
  onRemove: (index: number) => void
  onCancel: () => void
  onSend: () => void
  onBasculerNiveau: (index: number) => void
}) {
  const { t } = useTranslation()
  const current = items[index]
  /*
   * CE QUE L'ENVOI VA COUTER, DIT AVANT DE L'ENVOYER.
   *
   * Les messageries grand public compressent en silence : l'utilisateur ne
   * sait pas que sa photo a ete reduite, et decouvre le probleme quand son
   * correspondant n'arrive pas a lire le document photographie. Ici on
   * ANNONCE le gain, et on laisse revenir en arriere d'un appui.
   *
   * C'est un choix d'application PROFESSIONNELLE : on y photographie des
   * factures, des contrats, des releves. Le cas « ce cliche doit rester
   * lisible » n'est pas marginal, il est quotidien.
   */
  const [gain, setGain] = useState<ResultatCompression | ResultatCompressionVideo | null>(null)
  useEffect(() => {
    let vivant = true
    setGain(null)
    current?.compression
      ?.then((r) => {
        if (vivant) setGain(r)
      })
      .catch(() => undefined)
    return () => {
      vivant = false
    }
  }, [current])
  /*
   * LA DÉFINITION QUE L'AUTRE NIVEAU DONNERAIT, pour que le bouton dise ce
   * qu'il va faire. Seule la vidéo la renseigne : l'étiquette des photos reste
   * générique, « Meilleure qualité » ne promettant aucun nombre.
   */
  const definitionAutre =
    gain && "definitionAutreNiveau" in gain ? gain.definitionAutreNiveau : undefined

  // Avancement de la compression vidéo en cours, en pour cent.
  const [avancement, setAvancement] = useState<number | null>(null)
  useEffect(() => {
    setAvancement(null)
    if (!current?.suivi) return undefined
    return current.suivi.ecouter((v) => setAvancement(Math.round(v * 100)))
  }, [current])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel()
      if (event.key === "ArrowRight") onIndexChange(Math.min(index + 1, items.length - 1))
      if (event.key === "ArrowLeft") onIndexChange(Math.max(index - 1, 0))
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [index, items.length, onCancel, onIndexChange])

  if (!current) return null

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9600,
        background: "#000000ee",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "calc(14px + env(safe-area-inset-top, 0px)) 18px 14px",
          color: "#fff",
          flexShrink: 0,
        }}
      >
        <span
          style={{
            fontSize: "0.8125rem",
            fontWeight: 600,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {current.file.name}
          {items.length > 1 && (
            <span style={{ opacity: 0.6, fontWeight: 400 }}>
              {" "}
              — {index + 1}/{items.length}
            </span>
          )}
        </span>
        {/* Les outils des statuts sur une photo à envoyer : rogner, pivoter,
            texte, dessin (14/11/2026, comme le mobile). */}
        {current.kind === "image" && !current.sensible && current.mime !== "image/gif" && (
          <button
            onClick={() => onModifier(index)}
            aria-label={t("edit_photo")}
            title={t("edit_photo")}
            style={{
              marginLeft: "auto",
              marginRight: 12,
              background: "none",
              border: "none",
              color: "rgba(255,255,255,0.85)",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: "0.8125rem",
            }}
          >
            <Icone nom="crayon" taille={18} /> {t("edit_photo")}
          </button>
        )}
        <button
          onClick={onCancel}
          aria-label={t("thr_cancel_send")}
          style={{
            background: "none",
            border: "none",
            color: "rgba(255,255,255,0.85)",
            cursor: "pointer",
            fontSize: "1.375rem",
            lineHeight: 1,
          }}
        >
          ✕
        </button>
      </div>

      <div
        style={{
          flex: 1,
          overflow: "auto",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 18px",
        }}
      >
        <div style={{ width: "min(100%, 820px)" }}>
          <FullMediaPreview
            subject={{
              url: current.url,
              name: current.file.name,
              mime: current.mime,
              kind: current.kind,
              // Meme fonction que le message confirme par le serveur : sans
              // elle, la meme piece jointe s'ecrivait « 8.0 Mo » a l'envoi puis
              // « 8.0 MB » apres confirmation, dans le meme fil.
              note: formatBytes(current.file.size),
            }}
          />
        </div>
      </div>

      {items.length > 1 && (
        <div
          style={{
            display: "flex",
            gap: 8,
            padding: "10px 18px",
            overflowX: "auto",
            flexShrink: 0,
          }}
        >
          {items.map((item, i) => (
            <div key={item.url} style={{ position: "relative", flexShrink: 0 }}>
              <button
                onClick={() => onIndexChange(i)}
                aria-label={t("f2_view_named", { nom: item.file.name })}
                aria-current={i === index}
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 8,
                  cursor: "pointer",
                  padding: 0,
                  overflow: "hidden",
                  border: i === index ? "2px solid var(--accent)" : "2px solid transparent",
                  background: "#ffffff14",
                }}
              >
                {item.kind === "image" ? (
                  <img
                    src={item.url}
                    alt=""
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                  />
                ) : item.kind === "video" ? (
                  <video
                    src={`${item.url}#t=0.1`}
                    preload="metadata"
                    muted
                    playsInline
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                  />
                ) : (
                  <span
                    style={{
                      fontSize: "0.5rem",
                      fontWeight: 800,
                      color: fileTypeInfo(item.file.name, item.mime).color,
                    }}
                  >
                    {fileTypeInfo(item.file.name, item.mime).label}
                  </span>
                )}
              </button>
              <button
                onClick={() => onRemove(i)}
                aria-label={t("set_remove_named", { nom: item.file.name })}
                style={{
                  position: "absolute",
                  top: -5,
                  right: -5,
                  width: 18,
                  height: 18,
                  borderRadius: "50%",
                  border: "none",
                  background: "#000000cc",
                  color: "#fff",
                  fontSize: "0.6875rem",
                  lineHeight: 1,
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      <div
        style={{
          display: "flex",
          // 🐛 Sur téléphone, la ligne du gain partageait la rangée du champ de
          // légende et l'écrasait (« Ajouter une… »). Elle prend désormais
          // une rangée entière, au-dessus.
          flexWrap: "wrap",
          alignItems: "flex-end",
          gap: 10,
          /* La rangée « légende + Envoyer » reste au-dessus de la barre de gestes
             et de la barre du navigateur du téléphone : sans cette marge, elle
             passait dessous et le bouton Envoyer était caché (20/11/2026). */
          padding: "12px 18px calc(18px + env(safe-area-inset-bottom, 0px))",
          flexShrink: 0,
        }}
      >
        {/*
          LE GAIN, ANNONCE — et un appui pour y renoncer.
          Ne parait que si la compression a REELLEMENT reduit quelque chose :
          une ligne « 280 Ko → 280 Ko » serait du bruit.
        */}
        {current.kind === "video" && current.compression && !gain && (
          <div style={{ flexBasis: "100%", fontSize: "0.75rem", color: "rgba(255,255,255,0.72)" }} role="status">
            {t("media_compression_video", { pct: avancement ?? 0 })}
          </div>
        )}
        {/*
          🐛 LA LIGNE DISPARAISSAIT AVEC LE CHEMIN DU RETOUR. Au niveau haut,
          une vidéo déjà en 1080p et déjà légère n'est PAS recompressée :
          `compresse` est faux, la ligne s'effaçait — et le bouton « Envoyer en
          720p » avec elle. L'utilisateur se retrouvait enfermé dans le niveau
          qu'il venait de choisir, sans moyen d'en sortir.

          On garde donc la ligne dès qu'un niveau a été demandé, même sans gain
          à annoncer : elle dit alors le poids, sans flèche, puisque rien n'a
          changé.
        */}
        {gain && (gain.compresse || current.niveau === "haute") && (
          <div
            style={{
              display: "flex",
              flexBasis: "100%",
              alignItems: "center",
              gap: 10,
              fontSize: "0.75rem",
              color: "rgba(255,255,255,0.72)",
            }}
          >
            <span>
              {gain.compresse
                ? `${formatBytes(gain.tailleAvant)} → ${formatBytes(gain.tailleApres)}`
                : formatBytes(gain.tailleAvant)}
            </span>
            {/*
              LE BOUTON N'APPARAÎT QUE S'IL CHANGE QUELQUE CHOSE (demande du
              user : « quand les deux boutons donneraient la même chose,
              n'affiche qu'une ligne »). On n'agrandit jamais : pour une photo
              de 1200 px ou une vidéo filmée en 720p, le niveau haut rendrait
              EXACTEMENT le même fichier, et le proposer serait un mensonge.
            */}
            {(gain.niveauSuperieurPossible || current.niveau === "haute") && (
              <button
                type="button"
                onClick={() => onBasculerNiveau(index)}
                style={{
                  border: 0,
                  borderRadius: 7,
                  padding: "3px 9px",
                  fontFamily: "inherit",
                  fontSize: "0.7188rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  background: current.niveau === "haute" ? "var(--accent)" : "rgba(255,255,255,0.16)",
                  color: current.niveau === "haute" ? "var(--accent-text)" : "#fff",
                }}
              >
                {/*
                  🐛 L'ÉTIQUETTE ANNONÇAIT « Envoyer en 1080p » QUOI QU'IL
                  ARRIVE. C'était faux dès que la source faisait moins : une
                  vidéo filmée en 720p ne peut pas rendre du 1080p, on
                  n'agrandit jamais. Le bouton dit maintenant la définition
                  qu'il va réellement produire.
                */}
                {current.kind === "video"
                  ? t(
                      current.niveau === "haute"
                        ? "media_revenir_definition"
                        : "media_envoyer_definition",
                      { def: String(definitionAutre ?? VIDEO_BORD_COURT_HAUTE) }
                    )
                  : t(
                      current.niveau === "haute"
                        ? "media_qualite_normale"
                        : "media_meilleure_qualite"
                    )}
              </button>
            )}
          </div>
        )}
        <textarea
          value={current.caption}
          onChange={(e) => onCaptionChange(index, e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            const aLaLigne = e.shiftKey || clavierTactile()
            if (gererFrappeListe(e.currentTarget, e.key, aLaLigne)) {
              e.preventDefault()
              return
            }
            if (e.key === "Enter" && !aLaLigne) {
              e.preventDefault()
              onSend()
            }
          }}
          placeholder={t("add_caption")}
          rows={1}
          style={{
            flex: 1,
            minWidth: 0,
            resize: "none",
            maxHeight: 96,
            padding: "11px 14px",
            borderRadius: 20,
            border: "1px solid #ffffff25",
            background: "#ffffff12",
            color: "#fff",
            fontSize: "0.875rem",
            fontFamily: "inherit",
            outline: "none",
          }}
        />
        <button
          onClick={onSend}
          aria-label={t("send")}
          style={{
            width: 44,
            height: 44,
            borderRadius: "50%",
            border: "none",
            background: "var(--accent)",
            color: "var(--accent-text)",
            cursor: "pointer",
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <svg
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="22" y1="2" x2="11" y2="13" />
            <polygon points="22 2 15 22 11 13 2 9 22 2" />
          </svg>
        </button>
      </div>
    </div>
  )
}

/**
 * Un vocal enregistre dans l'application, par opposition a un fichier audio
 * importe depuis le telephone.
 *
 * L'enregistreur nomme ses envois `vocal-<horodatage>.<extension>` ; c'est le
 * seul marqueur qui survive a l'aller-retour serveur, le backend ne transportant
 * que le nom de fichier et le type MIME. Un vocal venu du mobile, ou un media
 * sans nom, tombe aussi dans ce cas — c'est le comportement voulu : il n'y a rien
 * d'utile a afficher.
 */
function isVoiceNote(msg: Message): boolean {
  if (msg.type !== "audio") return false
  /*
   * 🐛 UNE MESSAGERIE VOCALE S'AFFICHAIT COMME UNE PIECE JOINTE : son nom de
   * fichier — « repondeur-1757… .webm » — et sa taille s'etalaient sous la
   * bulle, alors que c'est un message vocal comme un autre. Le test ne
   * reconnaissait que les noms en « vocal-… », ceux de l'enregistreur du fil.
   *
   * `callId` suffit et vaut mieux qu'un motif de nom : c'est la PROPRIETE qui
   * fait d'un audio une messagerie vocale, la ou un nom de fichier n'est qu'une
   * convention qu'un autre client peut ne pas suivre.
   */
  if (msg.callId) return true
  return !msg.fileName || /^vocal-\d+\./i.test(msg.fileName)
}

/**
 * AU-DELÀ, UN MESSAGE SE REPLIE — et c'est un nombre de caractères, pas de
 * lignes, parce qu'il se décide avant le rendu et ne dépend ni de la largeur de
 * la fenêtre ni de la taille du texte choisie par le lecteur.
 */
const SEUIL_TEXTE_LONG = 420
/** Et au-dela de ce nombre de lignes : peu de texte peut faire une bulle immense. */
const SEUIL_LIGNES_LONG = 14

/**
 * UN LONG MESSAGE SE REPLIE, AVEC « LIRE LA SUITE ».
 *
 * 🐛 SIGNALÉ PAR LES TESTEURS (20/11/2026) : « cette barre qui affiche les noms
 * de tous les membres du groupe m'empêche de lire les messages de façon
 * confortable ». Ce n'était pas une barre : c'était un MESSAGE contenant la
 * liste des membres, plus de cent noms, qui occupait la moitié de l'écran et
 * repoussait toute la conversation. Un message long reste long — on ne peut pas
 * l'interdire — mais il n'a pas à confisquer la vue.
 *
 * ⚠️ SON PROPRE ÉTAT, ET NON CELUI DE LA LISTE. Chaque message décide seul
 * s'il est déplié : garder l'ensemble dans l'écran de discussion obligerait à
 * redessiner toute la liste au moindre « lire la suite », et à retenir des
 * identifiants de messages qui ne sont plus à l'écran.
 */
function TexteRepliable({
  long,
  style,
  children,
}: {
  long: boolean
  style?: CSSProperties
  children: ReactNode
}) {
  const { t } = useTranslation()
  const [deplie, setDeplie] = useState(false)
  return (
    <>
      <span className={long && !deplie ? "texte-replie" : undefined} style={style}>
        {children}
      </span>
      {long && (
        <button
          type="button"
          className="texte-voir-plus"
          onClick={() => setDeplie((v) => !v)}
        >
          {t(deplie ? "msg_reduire" : "msg_lire_suite")}
        </button>
      )}
    </>
  )
}

/** Un message cite merite une vignette des lors qu'il porte un fichier. */
function hasQuotedMedia(msg: Message): boolean {
  return (
    Boolean(msg.mediaUrl) ||
    msg.type === "image" ||
    msg.type === "video" ||
    msg.type === "audio" ||
    msg.type === "file" ||
    // Contact et position passent par le même chemin, non pour leur vignette
    // mais pour leur LIBELLÉ : sans cela, la branche `quote.content` afficherait
    // leur charge JSON telle quelle.
    msg.type === "contact" ||
    msg.type === "location" ||
    msg.type === "sticker"
  )
}

/**
 * Libellé d'un message cité, sur une ligne.
 *
 * ⚠️ Le libellé structuré passe AVANT le contenu : une fiche de contact ou une
 * position porte du JSON dans `content`, et une citation qui tient sur une
 * ligne afficherait `{"v":1,…}`.
 */
/**
 * Apercu TRADUIT d'un message structure : fiche de contact, position.
 *
 * `apercuStructure` rend les memes libelles en francais EN DUR. On ne peut pas
 * l'y traduire : `message-payload.ts` est le miroir exact de sa version backend
 * et de sa version Flutter, et n'a donc pas le droit d'importer l'i18n du web.
 * Le decodage reste la-bas — partage par les trois clients — et seule la MISE
 * EN MOTS revient ici.
 *
 * Rend `null` quand le message n'est pas structure : l'appelant continue alors
 * son enchainement habituel.
 */
function apercuStructureTraduit(msg: Message): string | null {
  const langue = langueInitiale()
  const type = msg.type
  const contenu = msg.content ?? null

  if (type === "contact") {
    const contacts = contactsDepuisContenu(contenu)
    // Charge illisible : on nomme au moins la NATURE du message, plutot que de
    // laisser passer le JSON brut.
    if (contacts === null) return `👤 ${traduire(langue, "a2_contact")}`
    const premier = nomAffichable(contacts[0])
    if (contacts.length === 1) return `👤 ${premier}`
    const autres = contacts.length - 1
    // Deux cles et non un pluriel calcule : « 1 autre » et « 2 autres » ne se
    // forment pas de la meme facon d'une langue a l'autre.
    return `👤 ${traduire(
      langue,
      autres === 1 ? "mp_contact_plus_one" : "mp_contact_plus_many",
      { name: premier, count: autres }
    )}`
  }

  if (type === "location") {
    const position = positionDepuisContenu(contenu)
    if (position === null) return `📍 ${traduire(langue, "mp_position")}`
    return position.label
      ? `📍 ${position.label}`
      : `📍 ${traduire(langue, "mp_position_shared")}`
  }

  // Un sticker (24/10/2026) : « 👋 Sticker », jamais sa charge JSON.
  if (type === "sticker") {
    const s = lireChargeSticker(contenu)
    return `${s?.emoji ? `${s.emoji} ` : ""}${traduire(langue, "sticker")}`
  }

  return null
}

/**
 * Libelle d'un message cite.
 *
 * ⚠️ CETTE FONCTION NE DECIDE PLUS RIEN — elle delegue a `decrireMessage`, le
 * point de verite unique. Elle decidait auparavant, et se trompait : le repli
 * sur `msg.fileName` passait AVANT le test du type, si bien qu'un VOCAL cite
 * affichait « vocal-1756492013.webm ». Le nom avait pourtant deja ete retire de
 * la bulle ; la citation suivait un autre chemin, et personne ne l'avait suivi
 * jusqu'au bout.
 *
 * Un nom de fichier n'est garde que pour un DOCUMENT, ou il est ce qu'on
 * cherche. Pour un vocal, une photo ou une video, il est fabrique par l'appareil
 * et ne decrit rien.
 */
function quotedMediaLabel(msg: Message): string {
  /*
   * Le vrai nom d'un média chiffré : voir `decrireMessageEnLigneSansIcone`.
   */
  return decrireMessageEnLigneSansIcone(msg)
}

/** Meme description, sans pictogramme : les citations posent deja une vignette. */
function decrireMessageEnLigneSansIcone(msg: {
  type: Message["type"]
  // `string | null` et non `string` : l'instantane d'une citation vient du
  // serveur, ou un message sans texte porte `null`.
  content: string | null
  fileName?: string
  durationMs?: number
  isDeleted?: boolean
  mediaChiffre?: { nom?: string; mime: string }
}): string {
  /*
   * 🐛 « LE REPLY DES FICHIERS AFFICHE chiffre.bin » (user, 07/10/2026). Pour
   * le serveur, un média chiffré n'a qu'un nom neutre ; le VRAI nom et le
   * vrai type sont dans le descripteur. On décrit donc ceux-là — comme
   * WhatsApp : le nom du document, ou « Photo ».
   */
  const d = msg.mediaChiffre
  const source = d ? { ...msg, fileName: d.nom, mediaMime: d.mime } : msg
  return decrireMessage(
    { ...source, content: source.content ?? "" },
    (cle: string, params?: Record<string, string | number>) =>
      traduire(langueInitiale(), cle as never, params),
    (m: unknown) => apercuStructureTraduit(m as Message)
  ).texte
}

/**
 * Vignette d'un media cite, facon WhatsApp : une vraie image des que le format
 * le permet, l'icone typee du fichier sinon.
 *
 * La vidéo s'appuie sur le fragment `#t=` plutot que sur un canvas : la
 * redirection vers Backblaze B2 est cross-origin, elle contaminerait le canvas
 * et interdirait d'en extraire l'image. Le PDF, lui, doit etre rendu ; quand
 * ses octets sont hors de portee, l'icone reste affichee.
 */
function QuoteThumbnail({ msg, size = 32 }: { msg: Message; size?: number }) {
  const { t } = useTranslation()
  // Une vue unique citee ne montre pas de vignette : l'icone de son type suffit.
  // Média chiffré : la vignette vient de l'aperçu reçu dans l'enveloppe, jamais
  // du fichier du serveur, illisible (chapitre 23).
  const src = msg.mediaChiffre?.apercu
    ? urlApercu(msg.mediaChiffre.apercu)
    : msg.mediaUrl && !msg.vueUnique && !msg.medias?.[0]?.chiffre
      ? resolveMediaUrl(msg.mediaUrl)
      : ""
  // Média chiffré : le vrai nom et le vrai type sont dans le descripteur — le
  // message, lui, ne porte que « chiffre.bin », et la pastille affichait « BIN ».
  const nomFichier = msg.mediaChiffre?.nom ?? msg.fileName
  const mime = msg.mediaChiffre?.mime ?? msg.mediaMime ?? ""
  const ext = (nomFichier ?? "").split(".").pop()?.toLowerCase() ?? ""
  const isImage = msg.type === "image" || mime.startsWith("image/")
  const isVideo = msg.type === "video" || mime.startsWith("video/")
  const isPdf = mime === "application/pdf" || ext === "pdf"
  /*
   * 🐛 LA CITATION D'UN DOCUMENT CHIFFRÉ RESTAIT SANS VIGNETTE (signalé par le
   * user le 10/10/2026 : « le petit preview ne s'affiche pas » pour un PDF,
   * alors que les photos l'avaient). L'aperçu d'un média chiffré est TOUJOURS
   * UNE IMAGE — photo floutée, première image d'une vidéo, première page d'un
   * document —, quel que soit le type du fichier. On le donnait pourtant à
   * pdf.js comme s'il était le PDF lui-même (échec, puis une pastille presque
   * invisible sur la bulle brune), et à un lecteur vidéo pour une vidéo
   * (carré noir). Il s'affiche désormais tel quel, comme sur le mobile.
   */
  const apercuChiffre = msg.mediaChiffre?.apercu && !msg.vueUnique ? src : ""
  const [pdfThumb, setPdfThumb] = useState<string | null>(null)

  useEffect(() => {
    if (!isPdf || !src || apercuChiffre) return
    let cancelled = false
    void loadPdfThumbnail(src).then((dataUrl) => {
      if (!cancelled) setPdfThumb(dataUrl)
    })
    return () => {
      cancelled = true
    }
  }, [isPdf, src, apercuChiffre])

  const box = {
    width: size,
    height: size,
    borderRadius: size > 48 ? 8 : 5,
    flexShrink: 0,
    display: "block",
  } as const

  if (apercuChiffre) {
    return (
      <img
        src={apercuChiffre}
        alt=""
        // Fond blanc : la première page d'un document est une feuille.
        style={{ ...box, objectFit: "cover", background: "#fff", objectPosition: "top" }}
      />
    )
  }

  if (isImage && src) return <img src={src} alt="" style={{ ...box, objectFit: "cover" }} />
  if (isVideo && src)
    return (
      <video
        src={videoPosterUrl(src)}
        preload="metadata"
        muted
        playsInline
        style={{ ...box, objectFit: "cover", background: "#000" }}
      />
    )
  if (isPdf && pdfThumb)
    return <img src={pdfThumb} alt="" style={{ ...box, objectFit: "cover", background: "#fff" }} />

  const fti = fileTypeInfo(nomFichier, mime)

  // En grand (tuile d'album), un aplat de couleur se lit mal a cote d'une vraie
  // miniature : la tuile prend l'aspect d'une feuille, avec son icone, son type
  // et son nom.
  if (size > 48) {
    return (
      <div
        style={{
          ...box,
          background: "#fbfbfd",
          border: `1px solid ${fti.color}40`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 5,
          overflow: "hidden",
          padding: 6,
          boxSizing: "border-box",
        }}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke={fti.color}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
          <polyline points="14 2 14 8 20 8" />
        </svg>
        <span style={{ fontSize: "0.5625rem", fontWeight: 800, color: fti.color, letterSpacing: 0.5 }}>
          {fti.label}
        </span>
        {nomFichier && (
          <span
            style={{
              fontSize: "0.5rem",
              lineHeight: 1.25,
              color: "#4a5058",
              maxWidth: "100%",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {nomFichier}
          </span>
        )}
      </div>
    )
  }

  return (
    <div
      style={{
        ...box,
        // Une feuille claire, lisible sur la bulle brune comme sur la blanche :
        // l'aplat teinté à 12 % disparaissait sur le brun de mes messages.
        background: "#fbfbfd",
        border: `1px solid ${fti.color}55`,
        boxSizing: "border-box",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <span style={{ fontSize: "0.5rem", fontWeight: 800, color: fti.color, letterSpacing: 0.4 }}>
        {fti.label}
      </span>
    </div>
  )
}

/** Fil unifie : messages, lots de medias et evenements d'appel, tries par date. */
type TimelineItem =
  | { kind: "msg"; ts: Date; msg: Message }
  | { kind: "album"; ts: Date; msgs: Message[] }
  | { kind: "call"; ts: Date; call: CallRecord }
  /** Un appel manqué ET la messagerie qu'il a laissée, dans un seul bloc. */
  | { kind: "repondeur"; ts: Date; call: CallRecord; msg: Message }

/** Fenetre pendant laquelle des medias successifs sont consideres comme un meme envoi. */
const ALBUM_WINDOW_MS = 60_000

/**
 * Un media regroupable. Le protocole ne transporte qu'un mediaId par message :
 * un envoi multiple arrive donc en N messages, ici comme depuis le mobile. Le
 * regroupement se fait a l'affichage, ce qui vaut aussi pour l'historique deja
 * recu.
 *
 * Une citation exclut le message du lot : elle ne survivrait pas a la mise en
 * grille. Une legende, si, a condition qu'il n'y en ait qu'une dans le lot :
 * c'est exactement ce que fait le mobile, ou un envoi multiple est un seul
 * message portant plusieurs medias et une legende unique. Depuis l'ecran de
 * confirmation avant envoi, chaque fichier peut porter sa legende, et exiger
 * qu'aucune ne soit remplie faisait perdre le groupement des envois recents.
 */
function isAlbumCandidate(msg: Message): boolean {
  return (
    !msg.isDeleted &&
    !msg.replyTo &&
    // Une vue unique n'entre jamais dans une grille : elle ne montre rien.
    !msg.vueUnique &&
    // Un média CHIFFRÉ entre dans la grille s'il est une photo ou une vidéo
    // dont on a la clé : ses tuiles le déchiffrent (chapitre 24).
    // 🔴 Un document SENSIBLE, jamais (29/12/2026) : deux photos sensibles
    // envoyées à la suite devenaient une grille ordinaire, affichées en clair
    // et enregistrables sans signature. Chacune garde sa carte.
    (msg.mediaChiffre
      ? !msg.mediaChiffre.sensible && /^(image|video)\//.test(msg.mediaChiffre.mime)
      : !msg.medias?.[0]?.chiffre &&
        Boolean(msg.mediaUrl) &&
        (msg.type === "image" || msg.type === "video" || msg.type === "file"))
  )
}

/**
 * Un message portant PLUSIEURS medias devient autant de tuiles pour la grille.
 *
 * Le mobile envoie un lot de fichiers comme UN message a N medias ; le web en
 * envoie N a un media chacun. Les deux doivent aboutir a la meme grille, sinon
 * un envoi paraitrait groupe ou eparpille selon l'appareil qui l'a emis.
 *
 * Les tuiles GARDENT l'id du message d'origine : c'est bien un seul message, et
 * supprimer ou transferer doit porter sur lui. Seule la premiere reprend la
 * legende, sans quoi elle se repeterait sous chaque tuile.
 */
function eclaterMedias(msg: Message): Message[] {
  const lot = msg.medias
  if (!lot || lot.length < 2) return [msg]
  return lot.map((media, i) => ({
    ...msg,
    content: i === 0 ? msg.content : "",
    type: media.mimeType?.startsWith("video/")
      ? "video"
      : media.mimeType?.startsWith("image/")
        ? "image"
        : media.mimeType?.startsWith("audio/")
          ? "audio"
          : "file",
    mediaUrl: media.url,
    mediaMime: media.mimeType,
    fileName: media.filename,
    fileSize: formatBytes(media.sizeBytes),
    durationMs: media.durationMs ?? undefined,
  }))
}

/** Fusionne les suites de medias d'un meme expediteur envoyes coup sur coup. */
function groupMediaRuns(items: TimelineItem[]): TimelineItem[] {
  const out: TimelineItem[] = []
  let run: Message[] = []

  const flush = () => {
    // Un media isole reste une bulle ordinaire : une grille d'un seul element
    // n'apporterait rien et retirerait son apercu au message.
    // Deux legendes differentes dans un meme lot ne tiennent pas sous une seule
    // grille : on prefere alors ne pas grouper plutot que d'en perdre une.
    const captions = run.map((m) => m.content?.trim()).filter(Boolean)
    if (run.length >= 2 && captions.length <= 1)
      out.push({ kind: "album", ts: run[0].timestamp, msgs: run })
    else run.forEach((m) => out.push({ kind: "msg", ts: m.timestamp, msg: m }))
    run = []
  }

  for (const item of items) {
    if (item.kind === "msg" && isAlbumCandidate(item.msg)) {
      const last = run[run.length - 1]
      const sameSender = !last || last.senderId === item.msg.senderId
      const closeEnough = !last || item.ts.getTime() - last.timestamp.getTime() <= ALBUM_WINDOW_MS
      if (sameSender && closeEnough) {
        run.push(item.msg)
        continue
      }
      flush()
      run.push(item.msg)
      continue
    }
    flush()
    out.push(item)
  }
  flush()
  return out
}

/** Au-dela, la grille montre « +N » sur la derniere tuile plutot que de s'etendre. */
const ALBUM_VISIBLE_TILES = 4

/** Grille d'un lot de medias, facon WhatsApp : un seul cadre pour tout l'envoi. */
function MediaAlbumGrid({
  msgs,
  onOpen,
  retenue,
  onTelecharger,
}: {
  msgs: Message[]
  onOpen: (index: number) => void
  /**
   * Tuile dont le téléchargement automatique est éteint : elle ne montre que
   * ce qui est déjà là (aperçu flouté d'un média chiffré), et un clic fait
   * venir la grille au lieu d'ouvrir la galerie.
   */
  retenue?: (m: Message) => boolean
  onTelecharger?: () => void
}) {
  const { t } = useTranslation()
  const visible = msgs.slice(0, ALBUM_VISIBLE_TILES)
  const hidden = msgs.length - visible.length
  // Deux tuiles tiennent cote a cote ; trois ou plus passent en carre.
  const columns = visible.length === 2 ? 2 : visible.length === 3 ? 3 : 2
  const tile = visible.length === 2 ? 108 : visible.length === 3 ? 88 : 108

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${columns}, ${tile}px)`,
        gap: 3,
        marginBottom: 6,
      }}
    >
      {visible.map((item, index) => {
        const retenu = retenue?.(item) ?? false
        return (
        <button
          key={item.id}
          onClick={(e) => {
            e.stopPropagation()
            if (retenu && onTelecharger) onTelecharger()
            else onOpen(index)
          }}
          aria-label={t("f2_open_media_position", {
            nom: item.fileName ?? t("the_media"),
            index: index + 1,
            total: msgs.length,
          })}
          style={{
            position: "relative",
            padding: 0,
            border: "none",
            background: "#00000018",
            borderRadius: 8,
            overflow: "hidden",
            cursor: "zoom-in",
            width: tile,
            height: tile,
          }}
        >
          {item.mediaChiffre ? (
            <TuileChiffree d={item.mediaChiffre} taille={tile} charger={!retenu} />
          ) : retenu ? (
            <span style={{ display: "block", width: tile, height: tile, background: "var(--bg-elevated)" }} />
          ) : (
            <QuoteThumbnail msg={item} size={tile} />
          )}
          {retenu && <PastilleATelecharger />}
          {!retenu && ((item.mediaChiffre?.mime ?? item.mediaMime) ?? "").startsWith("video/") && (
            <span
              aria-hidden
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                pointerEvents: "none",
              }}
            >
              <svg width="26" height="26" viewBox="0 0 24 24" fill="#ffffffe0" stroke="none">
                <polygon points="7 4 20 12 7 20 7 4" />
              </svg>
            </span>
          )}
          {index === visible.length - 1 && hidden > 0 && (
            <span
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "#000000a8",
                color: "#fff",
                fontSize: "1.25rem",
                fontWeight: 700,
                pointerEvents: "none",
              }}
            >
              +{hidden}
            </span>
          )}
        </button>
        )
      })}
    </div>
  )
}

/**
 * Faut-il proposer spontanement la traduction d'un message ?
 *
 * Quand le navigateur sait detecter une langue, on n'affiche le bouton que sur
 * une certitude — langue reconnue et differente de celle de lecture — sinon un
 * « ok » de trois lettres, indetectable, porterait un bouton inutile sous
 * chaque bulle.
 *
 * Quand il ne sait pas detecter (Firefox, Safari, mobile), le doute profite a
 * l'utilisateur : sans cela la fonction serait tout simplement introuvable chez
 * lui. L'entree du menu du message, elle, reste toujours disponible.
 */
async function traductionAProposer(texte: string, cible: string): Promise<boolean> {
  // Teste avant toute chose : sans moteur, la reponse est la meme pour tout le
  // monde, et calculer une empreinte puis interroger IndexedDB par bulle pour
  // l'apprendre reviendrait a payer un cout certain pour un resultat connu.
  if (!moteurLocalPresent()) return true
  const source = await detecterLangueMessage(texte)
  return source ? source !== cible : false
}

function MessageBubble({
  msg,
  isMe,
  replyMsg,
  onReply,
  onQuickReply,
  onOpenImage,
  onOpenGalerie,
  onDelete,
  onForward,
  onSignaler,
  onEdit,
  onShare,
  onReessayer,
  onBasculerPause,
  onCopy,
  isGroup,
  nbLectures,
  onOuvrirMention,
  onInfos,
  estEpingle,
  onTogglePin,
  onReagir,
  nomDe,
  senderName,
  senderAvatar,
  quoteAuthor,
  onJumpToMessage,
  albumMsgs,
  onOpenAlbum,
  autoTraduction,
  sansTraduction,
  langueSourceDeclaree,
  conversationId,
}: {
  msg: Message
  /**
   * ⚠️ DESCENDUE JUSQU'ICI POUR LA TRADUCTION, et ce n'est pas du confort :
   * sur un fil chiffre, le service impose le moteur de l'appareil. Sans cet
   * identifiant il ne peut pas le savoir, et le texte dechiffre partirait chez
   * un tiers pour peu que l'utilisateur ait choisi un moteur en ligne.
   */
  conversationId: string
  isMe: boolean
  replyMsg?: Message
  onReply: (m: Message) => void
  onQuickReply?: (text: string, replyToMsg?: Message) => void
  onOpenImage: (url: string, name?: string) => void
  onDelete: (m: Message, scope: "me" | "everyone") => void
  onForward: (m: Message) => void
  /** « Signaler » (18/11/2026) : seulement sur le message d'un autre. */
  onSignaler?: (m: Message) => void
  /**
   * « Modifier » — absent quand le message ne se modifie pas (pas à moi, pas
   * du texte, plus de 2 heures). Le parent décide : lui seul sait si le fil
   * est chiffré.
   */
  onEdit?: (m: Message) => void
  /** « Partager » : dans Alanya Work ou vers une autre application. */
  onShare?: (m: Message) => void
  /** « Réessayer » : seulement sur une bulle à moi en échec. */
  onReessayer?: (m: Message) => void
  /**
   * Met l'envoi en pause, ou le reprend (25/11/2026).
   *
   * Absent quand l'envoi ne s'interrompt pas — un fichier parti d'un seul
   * bloc. C'est `msg.envoiPausable` qui le dit, et le parent qui décide.
   */
  onBasculerPause?: (m: Message) => void
  onCopy: (m: Message) => void
  isGroup?: boolean
  senderName?: string
  /** Photo de l'expediteur, a cote de son nom en tete de serie (14/11/2026). */
  senderAvatar?: string | null
  /** Nom de l'auteur du message cite, affiche en tete du bloc de citation. */
  quoteAuthor?: string
  onJumpToMessage?: (messageId: string) => void
  /** Lot de medias envoyes ensemble : la bulle affiche une grille au lieu d'un media. */
  albumMsgs?: Message[]
  onOpenAlbum?: (index: number) => void
  /**
   * Ouvre des médias dans LA galerie de l'application — celle des albums, avec
   * son bouton « Télécharger ».
   *
   * 🐛 UNE PHOTO SEULE NE S'Y OUVRAIT PAS (signalé par le user le 06/10/2026) :
   * en clair, une visionneuse à part ; chiffrée, un voile noir sans aucun
   * bouton. Toute photo, seule ou en lot, passe désormais par ici.
   */
  onOpenGalerie?: (msgs: Message[], index: number) => void
  /** Traduction automatique active pour cette discussion (reglage par appareil). */
  autoTraduction: boolean
  /**
   * Pas de traduction du tout (21/11/2026, demande du user, comme sur le
   * mobile) : dans un GROUPE et dans la conversation du compte OFFICIEL, ni
   * bouton, ni proposition, ni traduction automatique.
   */
  sansTraduction?: boolean
  /**
   * Langue DECLAREE du correspondant pour cette conversation, ou `null`.
   *
   * Descend jusqu'ici parce que c'est la bulle qui declenche la traduction :
   * la remonter au service par un acces global aurait fait lire `localStorage`
   * a chaque bulle rendue, donc a chaque defilement.
   */
  langueSourceDeclaree: string | null
  /**
   * Combien de membres ont lu CE message. Groupe seulement, mes messages
   * seulement. `undefined` hors groupe : la bulle n'affiche alors rien de plus.
   */
  nbLectures?: number
  /** Clic sur une mention `@` : mene a la personne designee. */
  onOuvrirMention?: (userId: string, libelle: string) => void
  /** « Infos » d'un de mes messages de groupe : qui l'a lu, recu, pas recu. */
  onInfos?: (m: Message) => void
  /** Ce message est celui qui est epingle dans la conversation. */
  estEpingle?: boolean
  /** Epingle (id) ou detache (`null`). Absent = l'action n'est pas proposee. */
  onTogglePin?: (messageId: string | null) => void
  /** Pose, change ou retire ma réaction. Absent = on ne peut pas réagir ici. */
  onReagir?: (m: Message, emoji: string) => void
  /** Nom affiché d'un membre, pour dire qui a réagi. */
  nomDe?: (userId: string) => string
}) {
  // La citation d'un statut rouvre la page Statuts (01/11/2026).
  const navigate = useNavigate()
  // Les actions n'apparaissent pas au survol immediat : le bouton surgissait
  // dans la rangee et decalait la bulle a chaque passage de souris. Il est
  // desormais hors du flux (position absolue) et se revele soit au clic sur le
  // message — immediatement, sans transition — soit apres un survol prolonge,
  // en fondu.
  const [actionsReveal, setActionsReveal] = useState<"instant" | "fade" | null>(null)
  const actionsVisible = actionsReveal !== null
  const hoverRevealTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Les messages systeme se composent dans la langue du lecteur ; `language`
  // est aussi la langue CIBLE de la traduction d'un message.
  const { t, language } = useTranslation()
  const { error: erreurToast, info: infoToast } = useToast()
  // Mon Alanya ID, écrit dans la copie signée d'un document sensible.
  const { user: moi } = useAuth()
  const { chatId: convId } = useParams()
  /** Le menu deroulant s'ouvre vers le haut sauf s'il n'y a pas la place. */
  const [menuAbove, setMenuAbove] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const messageMenuRef = useRef<HTMLDivElement>(null)
  const [dragX, setDragX] = useState(0)
  const [viewingDoc, setViewingDoc] = useState<{
    url: string
    name?: string
    mime?: string
  } | null>(null)
  const [downloading, setDownloading] = useState(false)
  const lastPreviewTapRef = useRef(0)
  const dragStart = useRef<{ x: number; y: number; active: boolean }>({ x: 0, y: 0, active: false })

  // --- Traduction du message ---
  /**
   * Tout texte ECRIT PAR UN HUMAIN est traduisible, quel que soit le type de
   * message : le texte d'une bulle, mais aussi la legende d'une photo, d'une
   * video, d'un vocal ou d'un document. `content` porte les deux — c'est le
   * texte pour un message texte, la legende pour un media — et une legende en
   * russe sous une photo est exactement le cas ou l'on a besoin de traduire.
   *
   * Deux exclusions, et elles sont de nature differente :
   *
   *  - les messages SYSTEME, deja composes dans la langue du lecteur : les
   *    traduire ferait un aller-retour pour retomber sur le meme texte ;
   *  - les COORDONNEES d'un message de position, retirees du texte soumis.
   *    « 4.0511, 9.7679 » n'a pas de traduction, et le moteur facturerait un
   *    appel pour rendre les memes chiffres. Ce qui accompagne les coordonnees,
   *    lui, se traduit — d'ou un retrait plutot qu'un rejet du message entier.
   */
  // Un sticker (24/10/2026) : l'image seule, sans bulle. Charge illisible →
  // la bulle ordinaire, qui dira « Sticker ».
  const stickerRecu = !msg.isDeleted && msg.type === "sticker" ? lireChargeSticker(msg.content) : null

  const texteATraduire = useMemo(() => {
    // Rien à traduire : ni bouton, ni proposition, ni traduction automatique.
    if (sansTraduction) return ""
    if (msg.isDeleted || msg.type === "system") return ""
    /*
     * LE CONTENU D'UNE FICHE N'EST PAS DE LA PROSE, C'EST DU JSON.
     *
     * `content` porte du texte pour un message ordinaire et pour la legende
     * d'un media — mais pour un CONTACT ou une POSITION, il porte la charge
     * structuree. L'offrir a la traduction affichait le JSON en clair sous la
     * fiche, et le moteur traduisait consciencieusement les NOMS DE CHAMPS :
     * « name » devenait « nom », « phones » « telephones ». Une charge illisible
     * par le correspondant, montree a l'ecran par-dessus le marche.
     *
     * Le rendu de la legende ecarte deja ces deux types quelques lignes plus
     * bas ; la traduction, elle, ne le faisait pas — un garde posee a un seul
     * des deux endroits.
     */
    if (msg.type === "contact" || msg.type === "location" || msg.type === "sticker") return ""
    const brut = (msg.content ?? "").trim()
    if (!brut) return ""
    const prose = extractGpsCoords(brut) ? removeGpsCoordinates(brut) : brut
    return prose.trim()
  }, [msg.isDeleted, msg.type, msg.content, sansTraduction])
  const [traductionOuverte, setTraductionOuverte] = useState(false)
  const [traductionProposee, setTraductionProposee] = useState(false)
  /**
   * En mode automatique la bulle n'attend aucun geste : le bloc s'ouvre seul,
   * et les boutons disparaissent puisqu'ils n'ont plus rien a declencher. Ses
   * propres messages restent hors sujet — on ecrit dans sa langue.
   */
  const traductionAutomatique = autoTraduction && !isMe && texteATraduire !== ""
  const blocTraductionVisible = traductionAutomatique || traductionOuverte

  useEffect(() => {
    // Sonder la langue de ses propres messages n'apprendrait rien : on ecrit
    // dans la sienne. En automatique, le bouton n'existe pas : sonder la langue
    // pour decider de l'afficher serait une depense sans objet.
    if (!texteATraduire || isMe || autoTraduction) {
      setTraductionProposee(false)
      return
    }
    let vivant = true
    void traductionAProposer(texteATraduire, language)
      .then((utile) => {
        if (vivant) setTraductionProposee(utile)
      })
      .catch(() => undefined)
    return () => {
      vivant = false
    }
  }, [texteATraduire, isMe, language, autoTraduction])

  // Identifiant servant a colorer la citation (meme palette que les noms en groupe),
  // pour que la barre laterale rappelle l'auteur du message cite.
  const quotedAuthorKey = msg.replySnapshot?.senderId ?? replyMsg?.senderId ?? msg.senderId

  // Apercu du message cite : snapshot backend en priorite, sinon lookup local.
  /*
   * L'APERCU D'UNE CITATION PASSE PAR LE POINT DE VERITE UNIQUE.
   *
   * Il lisait `replySnapshot.content` TEL QUEL. Or une fiche de contact et une
   * position rangent du JSON dans ce champ : la citation affichait
   * `{"v":1,"contacts":[{"name":"Jean Dupont",...` en clair. Un vocal, lui,
   * n'avait droit qu'a « [media] » generique.
   *
   * Le fil ne garde que trente messages : des qu'on cite plus haut, `replyMsg`
   * est absent et c'est CE chemin qui sert. Il n'avait rien d'exceptionnel.
   *
   * ⚠️ `replyMsg` D'ABORD quand il est la : l'instantane ne porte ni duree ni
   * nom de fichier, s'en contenter ferait perdre « (0:42) » et le nom du
   * document que le chemin complet sait deja afficher.
   */
  const sourceCitation = replyMsg ?? msg.replySnapshot ?? undefined
  const quote = sourceCitation
    ? {
        // Le repli garde une bulle non vide : la branche par defaut de
        // `decrireMessage` rend une chaine vide pour un texte sans contenu.
        content: decrireMessageEnLigneSansIcone(sourceCitation) || t("f2_media_tag"),
      }
    : undefined

  // Pendant un glisser-pour-repondre, la fleche occupe la meme place que le
  // bouton d'actions : on masque ce dernier le temps du geste.
  const actionsShown = (actionsVisible || menuOpen) && dragX === 0

  // 🔴 UNE VUE UNIQUE N'A PAS D'ADRESSE ICI : sans source, aucune balise
  // <img>, <video> ou <audio> n'est rendue — ni vignette ni prechargement. Le
  // serveur la refuserait de toute facon (403) a qui ne l'a pas ouverte.
  const mediaSrc =
    msg.mediaUrl && !msg.vueUnique && !msg.medias?.[0]?.chiffre ? resolveMediaUrl(msg.mediaUrl) : ""
  const isVideoFile = (msg.mediaMime ?? "").startsWith("video/")
  const canExpandMedia = Boolean(mediaSrc) && !msg.isDeleted

  /*
   * TÉLÉCHARGEMENT AUTOMATIQUE (retour des testeurs, 14/11/2026 : « il n'y a
   * pas d'option pour le désactiver »). Sa famille éteinte dans les
   * paramètres, un média REÇU attend qu'on le touche : la bulle montre sa
   * place et son poids, rien ne part sur le réseau. Mes propres envois ne
   * sont jamais retenus. Voir `services/telechargement-auto.ts`.
   */
  const autoMedias = useTelechargementAuto()
  const [mediaDemande, setMediaDemande] = useState(false)
  const familleMedia = familleDuMedia(msg.mediaChiffre?.mime ?? msg.mediaMime, msg.type)
  const mediaRetenu =
    !isMe && !mediaDemande && familleMedia !== null && !autoMedias[familleMedia]
  /** Même règle, tuile par tuile, pour une grille de médias. */
  const tuileRetenue = (m: Message) => {
    if (isMe || mediaDemande) return false
    const f = familleDuMedia(m.mediaChiffre?.mime ?? m.mediaMime, m.type)
    return f !== null && !autoMedias[f]
  }
  // La legende d'un lot vit sur l'un de ses messages, pas forcement le premier.
  // Le regroupement garantit qu'il n'y en a qu'une : la premiere trouvee est
  // donc bien celle du lot.
  const albumCaption = albumMsgs?.map((item) => item.content?.trim()).find(Boolean) ?? ""

  // --- Swipe-to-reply (pointeur / tactile) ---
  const onPointerDown = (e: React.PointerEvent) => {
    if (msg.isDeleted) return
    dragStart.current = { x: e.clientX, y: e.clientY, active: true }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragStart.current.active) return
    const dx = e.clientX - dragStart.current.x
    const dy = Math.abs(e.clientY - dragStart.current.y)
    if (dy > 40) {
      dragStart.current.active = false
      setDragX(0)
      return
    }
    // On glisse vers la droite (messages recus) ou la gauche (mes messages).
    const directional = isMe ? Math.min(0, dx) : Math.max(0, dx)
    setDragX(Math.max(-90, Math.min(90, directional)))
  }
  const endDrag = () => {
    if (!dragStart.current.active) return
    dragStart.current.active = false
    if (Math.abs(dragX) >= SWIPE_REPLY_THRESHOLD) onReply(msg)
    setDragX(0)
  }

  const cancelHoverReveal = () => {
    if (hoverRevealTimer.current) {
      clearTimeout(hoverRevealTimer.current)
      hoverRevealTimer.current = null
    }
  }

  const cancelHide = () => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current)
      hideTimer.current = null
    }
  }

  /** Survol prolonge : on ne revele qu'au bout du delai, pour ne rien faire bouger au passage. */
  const scheduleHoverReveal = () => {
    cancelHide()
    if (msg.isDeleted || actionsVisible) return
    cancelHoverReveal()
    hoverRevealTimer.current = setTimeout(() => setActionsReveal("fade"), ACTIONS_HOVER_DELAY_MS)
  }

  /** Clic / clic droit : affichage immediat, sans fondu. */
  const revealActionsNow = () => {
    if (msg.isDeleted) return
    cancelHoverReveal()
    cancelHide()
    setActionsReveal("instant")
  }

  /**
   * Sortie du message : on laisse un court sursis avant de masquer, sinon le
   * bouton disparait pendant que la souris se deplace vers lui — impossible a
   * cliquer. Tant que le menu deroulant est ouvert, on ne masque jamais.
   */
  const scheduleHide = () => {
    cancelHoverReveal()
    if (menuOpen) return
    cancelHide()
    hideTimer.current = setTimeout(() => setActionsReveal(null), ACTIONS_HIDE_GRACE_MS)
  }

  useEffect(
    () => () => {
      cancelHoverReveal()
      cancelHide()
    },
    []
  )

  // Positionnement intelligent : le menu s'ouvre vers le bas quand il n'y a pas
  // la place au-dessus (message tout en haut du fil), pour ne jamais sortir de
  // la zone de lecture.
  useEffect(() => {
    if (!menuOpen) return
    const anchor = messageMenuRef.current
    if (!anchor) return
    const limit = anchor.closest(".room-body")?.getBoundingClientRect().top ?? 0
    // Sa hauteur REELLE : elle change avec le nombre d'actions proposees.
    const hauteur = anchor.lastElementChild?.getBoundingClientRect().height ?? 0
    setMenuAbove(anchor.getBoundingClientRect().top - hauteur - 12 > limit)
  }, [menuOpen])

  // Même comportement que Telegram : ferme le menu d'actions dès que l'on tape/click ailleurs.
  useEffect(() => {
    if (!menuOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (messageMenuRef.current && !messageMenuRef.current.contains(event.target as Node)) {
        setMenuOpen(false)
        // La souris est peut-etre deja loin du message : sans ca, le bouton
        // resterait affiche faute d'un futur mouseleave.
        hideTimer.current = setTimeout(() => setActionsReveal(null), ACTIONS_HIDE_GRACE_MS)
      }
    }
    document.addEventListener("pointerdown", closeOutside)
    return () => document.removeEventListener("pointerdown", closeOutside)
  }, [menuOpen])

  const openExpandedPreview = () => {
    if (mediaSrc) setViewingDoc({ url: mediaSrc, name: msg.fileName, mime: msg.mediaMime })
  }
  const downloadAudio = () => {
    if (!mediaSrc) return
    const link = document.createElement("a")
    link.href = msg.mediaUrl ? resolveMediaUrl(msg.mediaUrl, { download: true }) : mediaSrc
    link.download = msg.fileName ?? "audio"
    link.rel = "noreferrer"
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  /**
   * « TÉLÉCHARGER » DANS LE MENU À TROIS POINTS (demande du user, 06/10/2026),
   * en plus du bouton des lecteurs intégrés : enregistrer un média sans avoir à
   * l'ouvrir.
   *
   * Pour tout média — photo, vidéo, vocal, document —, en clair comme chiffré,
   * et pour CHAQUE fichier d'un album : le menu d'un lot porte sur le lot.
   *
   * ⚠️ UN MÉDIA CHIFFRÉ EST DÉCHIFFRÉ ICI, sur l'appareil, puis enregistré sous
   * son nom ; le serveur, lui, n'a que des octets illisibles. Une vue unique
   * n'est jamais proposée : elle ne doit rien laisser derrière elle.
   *
   * 🔴 NI UN DOCUMENT SENSIBLE (29/12/2026, trouvé en cherchant pourquoi un PDF
   * « impression interdite » s'imprimait). Ce menu rendait l'ORIGINAL BRUT :
   * pas de signature aux bords, pas d'empreinte, aucune consultation notée au
   * serveur, et la restriction d'impression jamais écrite — tout ce que la
   * visionneuse de `visionneuse-sensible.tsx` est là pour garantir, contourné
   * par une entrée de menu. Il propose donc la copie SIGNÉE, la même que la
   * visionneuse et que ce menu sur le mobile, et seulement si l'expéditeur a
   * laissé l'impression.
   */
  const mediasATelecharger = (albumMsgs ?? [msg]).filter(
    (m) => !m.isDeleted && !m.vueUnique && !(m.mediaChiffre?.sensible && sortieInterdite(m.mediaChiffre)) && Boolean(m.mediaChiffre || m.mediaUrl)
  )
  const enregistrerFichier = (href: string, nom: string) => {
    const lien = document.createElement("a")
    lien.href = href
    lien.download = nom
    lien.rel = "noreferrer"
    // Une adresse du serveur s'ouvre à part : si elle répondait une erreur au
    // lieu du fichier, la conversation ne serait pas remplacée par cette page.
    if (!href.startsWith("blob:")) lien.target = "_blank"
    document.body.appendChild(lien)
    lien.click()
    lien.remove()
  }
  const telechargerMedias = async () => {
    for (const m of mediasATelecharger) {
      try {
        if (m.mediaChiffre) {
          const d = m.mediaChiffre
          if (d.sensible) {
            const alanyaId = moi?.phone ?? ""
            const copie = await copieSignee({
              clair: await ouvrirMediaChiffre(d),
              d,
              geste: "TELECHARGEMENT",
              alanyaId,
              convId,
              expediteurId: isMe ? alanyaId : undefined,
            })
            telechargerFichier(copie.fichier)
            if (!copie.signee) infoToast(t("sens_titre"), t("sens_copie_non_signee"))
            continue
          }
          const url = URL.createObjectURL(await blobEnregistrable(await ouvrirMediaChiffre(d)))
          enregistrerFichier(url, nomDeSauvegarde(d.nom ?? m.fileName, d.mime))
          // Le temps que le navigateur ait copié le fichier.
          window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
        } else if (m.mediaUrl) {
          enregistrerFichier(resolveMediaUrl(m.mediaUrl, { download: true }), m.fileName ?? "")
        }
      } catch {
        erreurToast(t("e2ee_media_echec"))
      }
    }
  }

  const onPreviewPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "touch") return
    const now = Date.now()
    if (now - lastPreviewTapRef.current < 320) {
      event.preventDefault()
      openExpandedPreview()
      lastPreviewTapRef.current = 0
    } else {
      lastPreviewTapRef.current = now
    }
  }

  /*
   * LES RÉACTIONS D'UN LOT sont celles de tous ses messages : la grille est une
   * seule bulle. Les tuiles d'un même message partagent son identifiant, il ne
   * compte qu'une fois. Ma réaction se change là où je l'ai posée, sinon elle
   * va au premier message du lot.
   */
  const messagesDuLot = albumMsgs
    ? [...new Map(albumMsgs.map((m) => [m.id, m])).values()]
    : [msg]
  const reactionsAffichees = messagesDuLot.flatMap((m) => m.reactions ?? [])
  const reagir =
    onReagir && !msg.isDeleted && msg.status !== "sending" && msg.status !== "failed"
      ? (emoji: string) =>
          onReagir(messagesDuLot.find((m) => maReaction(m.reactions)) ?? msg, emoji)
      : undefined

  const menuItem = (label: string, onClick: () => void, danger = false) => (
    <button
      key={label}
      onClick={() => {
        setMenuOpen(false)
        onClick()
      }}
      style={{
        display: "block",
        width: "100%",
        textAlign: "left",
        padding: "8px 14px",
        background: "none",
        border: "none",
        color: danger ? "var(--danger)" : "var(--text-primary)",
        fontSize: "0.75rem",
        cursor: "pointer",
        fontFamily: "'DM Sans', sans-serif",
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </button>
  )

  if (msg.type === "system") {
    // Le serveur enregistre un code et ses parametres, pas une phrase : le
    // texte se compose ici, dans la langue du lecteur, et selon qu'il est
    // concerne ou non. Une charge vide ne merite pas de bulle.
    const texteSysteme = composerMessageSysteme(msg.content, getMyUserId(), t, msg.senderId)
    if (!texteSysteme) return null
    return (
      <div style={{ display: "flex", justifyContent: "center", margin: "10px 0" }}>
        <div
          style={{
            maxWidth: "82%",
            padding: "6px 12px",
            borderRadius: 14,
            background: "var(--bg-elevated)",
            border: "1px solid var(--border-subtle)",
            color: "var(--text-muted)",
            textAlign: "center",
            fontSize: "0.6875rem",
            lineHeight: 1.35,
          }}
        >
          {texteSysteme}
        </div>
      </div>
    )
  }

  return (
    <>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: isMe ? "flex-end" : "flex-start",
          // 8 px entre deux messages, l'ecart du mobile (marge de 4 px au-dessus
          // et au-dessous de chaque bulle) — 05/12/2026, demande du user.
          marginBottom: 8,
        }}
        onMouseEnter={scheduleHoverReveal}
        onMouseLeave={scheduleHide}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            gap: 6,
            flexDirection: isMe ? "row-reverse" : "row",
            // La limite de largeur vit ICI (le parent fait 100% de la colonne) :
            // un % sur un enfant d'une rangee auto-dimensionnee ecrase la bulle
            // a sa largeur minimale (une lettre par ligne).
            maxWidth: "min(78%, 560px)",
            transform: dragX ? `translateX(${dragX}px)` : undefined,
            // Le message s'ecarte du bord pour laisser la place au bouton d'actions :
            // celui-ci reste ainsi TOUJOURS dans le cadre, jamais hors de l'ecran.
            marginRight: isMe && actionsShown ? ACTIONS_GUTTER : 0,
            marginLeft: !isMe && actionsShown ? ACTIONS_GUTTER : 0,
            transition: dragStart.current.active
              ? "none"
              : "transform 0.18s ease, margin 0.2s cubic-bezier(0.22, 1, 0.36, 1)",
            touchAction: "pan-y",
            position: "relative",
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onClick={revealActionsNow}
          onContextMenu={(e) => {
            if (msg.isDeleted) return
            e.preventDefault()
            revealActionsNow()
            setMenuOpen((v) => !v)
          }}
        >
          {/* Indicateur de swipe */}
          {Math.abs(dragX) > 16 && (
            <div
              style={{
                position: "absolute",
                [isMe ? "right" : "left"]: -34,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--accent)",
                opacity: Math.min(1, Math.abs(dragX) / SWIPE_REPLY_THRESHOLD),
              }}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <polyline points="9 17 4 12 9 7" />
                <path d="M20 18v-2a4 4 0 00-4-4H4" />
              </svg>
            </div>
          )}

          {/* Menu actions — hors du flux : son apparition ne pousse jamais la bulle. */}
          {!msg.isDeleted && (
            <div
              ref={messageMenuRef}
              onMouseEnter={cancelHide}
              onMouseLeave={scheduleHide}
              style={{
                position: "absolute",
                // Cote exterieur de la bulle. La gouttiere ouverte par la marge du
                // message ci-dessus garantit qu'il reste dans le cadre.
                [isMe ? "right" : "left"]: -ACTIONS_GUTTER,
                top: "50%",
                opacity: actionsShown ? 1 : 0,
                transform: `translateY(-50%) scale(${actionsShown ? 1 : 0.85})`,
                pointerEvents: actionsShown ? "auto" : "none",
                // Clic : apparition instantanee. Survol prolonge : fondu doux.
                transition:
                  actionsReveal === "instant" ? "none" : "opacity .18s ease, transform .18s ease",
                zIndex: 20,
              }}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  setMenuOpen((v) => !v)
                }}
                aria-label={t("message_actions")}
                aria-hidden={!actionsShown}
                tabIndex={actionsShown ? 0 : -1}
                style={{
                  background: "var(--bg-elevated)",
                  border: "1px solid var(--border-default)",
                  borderRadius: 8,
                  padding: "4px 7px",
                  color: "var(--text-secondary)",
                  fontSize: "0.75rem",
                  cursor: "pointer",
                  lineHeight: 1,
                  boxShadow: "0 2px 8px #00000024",
                  transition: "background .15s ease, color .15s ease",
                }}
              >
                ⋮
              </button>
              {menuOpen && (
                <div
                  style={{
                    position: "absolute",
                    ...(menuAbove ? { bottom: "110%" } : { top: "110%" }),
                    [isMe ? "right" : "left"]: 0,
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: 10,
                    boxShadow: "0 12px 32px #00000060",
                    zIndex: 50,
                    padding: "4px 0",
                    minWidth: 170,
                  }}
                >
                  {reagir && (
                    <ChoixReactionMessage
                      reactions={reactionsAffichees}
                      onChoisir={(emoji) => {
                        setMenuOpen(false)
                        reagir(emoji)
                      }}
                    />
                  )}
                  {menuItem(t("reply"), () => onReply(msg))}
                  {msg.content ? menuItem(t("copy"), () => onCopy(msg)) : null}
                  {/* Infos (14/11/2026) : mes messages de groupe deja enregistres. */}
                  {onInfos && isMe && isGroup && !msg.isDeleted &&
                  msg.status !== "sending" && msg.status !== "failed"
                    ? menuItem(t("info_titre"), () => onInfos(msg))
                    : null}
                  {/* Deux heures pour modifier (décision du user, 07/10/2026). */}
                  {onEdit ? menuItem(t("msg_modifier"), () => onEdit(msg)) : null}
                  {/* Toujours proposee quand la traduction se fait a la demande,
                    meme si le bouton sous la bulle ne l'est pas : la detection
                    peut se tromper ou n'exister nulle part, l'action doit rester
                    joignable. En automatique elle disparait — la traduction est
                    deja sous les yeux, l'entree ne ferait que repeter l'etat. */}
                  {texteATraduire && !traductionAutomatique
                    ? menuItem(traductionOuverte ? t("thr_trad_hide") : t("thr_trad_action"), () =>
                        setTraductionOuverte((ouverte) => !ouverte)
                      )
                    : null}
                  {/* Sur un lot, « Agrandir » ouvre la galerie : le menu porte sur la
                    grille entiere, pas sur son premier fichier. */}
                  {albumMsgs && onOpenAlbum
                    ? menuItem(t("f2_enlarge"), () => onOpenAlbum(0))
                    : msg.type === "image" && mediaSrc && onOpenGalerie
                      ? // Une photo s'agrandit dans la galerie, comme au clic.
                        menuItem(t("f2_enlarge"), () => onOpenGalerie([msg], 0))
                      : canExpandMedia
                        ? menuItem(t("f2_enlarge"), openExpandedPreview)
                        : null}
                  {mediasATelecharger.length > 0
                    ? menuItem(t("download"), () => void telechargerMedias())
                    : null}
                  {/* EPINGLER : collectif, visible par toute la conversation.
                    L'API, la base et le mobile le font depuis toujours ; seul le
                    web l'ignorait. Le meme bouton detache, parce qu'il n'y a
                    qu'UN epingle par conversation — epingler ailleurs remplace. */}
                  {onTogglePin && !msg.isDeleted
                    ? menuItem(estEpingle ? t("chat_unpin") : t("chat_pin"), () =>
                        onTogglePin(estEpingle ? null : msg.id)
                      )
                    : null}
                  {/* ⚠️ PAS DE TRANSFERT D'UN MESSAGE CHIFFRÉ : le serveur recopie
                    `content`, qu'il n'a pas — il fabriquait une bulle vide chez
                    le destinataire, et le refuse désormais (`e2ee-clair.mjs`). */}
                  {isMe && msg.status === "failed" && onReessayer
                    ? menuItem(t("retry"), () => onReessayer(msg))
                    : null}
                  {/* Pas de transfert pour une vue unique : le serveur le refuse.
                      Un message CHIFFRÉ se transfère depuis ce navigateur
                      (07/10/2026, `transfert-appareil.ts`) ; seulement s'il
                      a de quoi être renvoyé — son texte ou son média. */}
                  {/* Ni « Transférer » ni « Partager » pour un document SENSIBLE
                      (29/12/2026, user) : absents, comme sur le mobile, au lieu
                      d'être proposés puis refusés. */}
                  {!msg.vueUnique && !msg.mediaChiffre?.sensible && (!msg.chiffre || Boolean(msg.content) || Boolean(msg.mediaChiffre))
                    ? menuItem(t("forward"), () => onForward(msg))
                    : null}
                  {/* PARTAGER (07/10/2026) : mêmes conditions que le transfert,
                      dont il propose la voie « Dans Alanya Work ». */}
                  {onShare &&
                  !msg.vueUnique &&
                  !msg.mediaChiffre?.sensible &&
                  (Boolean(msg.content) || Boolean(msg.mediaChiffre) || (!msg.chiffre && Boolean(msg.mediaUrl)))
                    ? menuItem(t("msg_partager"), () => onShare(msg))
                    : null}
                  {/* SIGNALER (18/11/2026, exigence du Play Store) : le message
                    d'un autre, jamais le sien. */}
                  {onSignaler && !isMe && !msg.isDeleted
                    ? menuItem(t("sig_signaler"), () => onSignaler(msg))
                    : null}
                  {menuItem(t("delete_for_me"), () => onDelete(msg, "me"), true)}
                  {/* Vingt-quatre heures pour supprimer pour tous (07/10/2026) ;
                      « pour moi » reste possible sans délai. */}
                  {isMe && peutEncoreSupprimerPourTous(msg.timestamp)
                    ? menuItem(t("delete_for_all"), () => onDelete(msg, "everyone"), true)
                    : null}
                </div>
              )}
            </div>
          )}

          <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
            {/* Pseudo de l'appareil emetteur.
                Le serveur ne le met dans la charge que pour les appareils du
                MEME compte : le recevoir suffit a avoir le droit de l'afficher,
                il n'y a rien a filtrer ici. En tete-a-tete c'est la seule ligne
                au-dessus de la bulle ; en groupe elle vient en complement du
                nom complet, deja affiche pour tout le monde. */}
            {/* Le pseudo ne s'affiche PAS sur cet appareil pour ses propres
                messages : il sait deja qui il est. Il sert aux AUTRES appareils
                du compte, pour savoir qui dans l'equipe a repondu. Les autres
                comptes ne recoivent meme pas le champ. */}
            {msg.nomAgent && msg.appareilId !== appareilCourantId() && !msg.isDeleted && (
              <div
                style={{
                  fontSize: "0.625rem",
                  fontWeight: 600,
                  letterSpacing: 0.2,
                  color: "var(--agent-name)",
                  padding: "2px 4px 0",
                  textAlign: isMe ? "right" : "left",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
                title={t("f2_sent_from", { nom: msg.nomAgent })}
              >
                {msg.nomAgent}
              </div>
            )}
            {/* Photo et nom de l'envoyeur en groupe (pas pour soi-meme), en
                tete de serie. Un clic ouvre sa fiche — le meme panneau que
                les @mentions (14/11/2026, comme l'application de reference). */}
            {isGroup && !isMe && senderName && !msg.isDeleted && (
              <div className="expediteur-groupe-ligne">
                <button
                  type="button"
                  className="expediteur-groupe"
                  onClick={onOuvrirMention ? () => onOuvrirMention(msg.senderId, senderName) : undefined}
                  title={senderName}
                >
                  <span className="expediteur-groupe-photo" aria-hidden="true">
                    {avatarDisplaySrc(senderAvatar ?? undefined) ? (
                      <img src={avatarDisplaySrc(senderAvatar ?? undefined)!} alt="" />
                    ) : (
                      senderName.trim().slice(0, 1).toUpperCase()
                    )}
                  </span>
                  <span className="expediteur-groupe-nom">{senderName}</span>
                </button>
              </div>
            )}
            {/* Bulle */}
            <div
              data-message-id={msg.id}
              // Repère des bulles reçues : en thème Noir, elles sont blanches et
              // leurs blocs intérieurs reprennent des couleurs claires (globals.css).
              data-bulle={isMe ? "moi" : "recue"}
              style={{
                background: stickerRecu ? "transparent" : isMe ? "var(--bubble-me-bg)" : "var(--bubble-them-bg)",
                color: isMe ? "var(--bubble-me-text)" : "var(--bubble-them-text)",
                border: isMe || stickerRecu ? "none" : "1px solid var(--bubble-them-border)",
                boxShadow: stickerRecu ? "none" : "0 1px 1px rgba(0, 0, 0, 0.06)",
                padding: stickerRecu ? 0 : msg.type === "image" && mediaSrc ? 4 : "6px 9px 5px",
                borderRadius: isMe ? "12px 12px 3px 12px" : "12px 12px 12px 3px",
                fontSize: "0.8438rem",
                lineHeight: 1.4,
                wordBreak: "break-word",
                // flow-root : contient l'heure flottante facon WhatsApp
                display: "flow-root",
              }}
            >
              {/* Citation — DANS la bulle, comme sur WhatsApp : le message cite et la
                reponse forment un seul bloc, relies par la barre laterale coloree. */}
              {quote && !msg.isDeleted && (
                <div
                  onClick={(event) => {
                    const originId = msg.replyTo
                    if (!originId || !onJumpToMessage) return
                    event.stopPropagation()
                    onJumpToMessage(originId)
                  }}
                  role={msg.replyTo && onJumpToMessage ? "button" : undefined}
                  title={msg.replyTo && onJumpToMessage ? t("go_to_original") : undefined}
                  className="bulle-bloc-sombre"
                  style={{
                    display: "flex",
                    borderRadius: 6,
                    overflow: "hidden",
                    background: isMe ? "rgba(0, 0, 0, 0.14)" : "var(--border-subtle)",
                    marginBottom: 5,
                    cursor: msg.replyTo && onJumpToMessage ? "pointer" : "default",
                    maxWidth: "100%",
                  }}
                >
                  <span
                    aria-hidden
                    style={{
                      width: 4,
                      flexShrink: 0,
                      background: isMe ? "var(--bubble-me-text)" : senderNameColor(quotedAuthorKey),
                      opacity: isMe ? 0.7 : 1,
                    }}
                  />
                  <div style={{ padding: "5px 9px", minWidth: 0, flex: 1 }}>
                    {quoteAuthor && (
                      <div
                        style={{
                          fontSize: "0.7188rem",
                          fontWeight: 700,
                          lineHeight: 1.3,
                          marginBottom: 1,
                          color: isMe ? "var(--bubble-me-text)" : senderNameColor(quotedAuthorKey),
                          opacity: isMe ? 0.92 : 1,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {quoteAuthor}
                      </div>
                    )}
                    <div
                      style={{
                        fontSize: "0.75rem",
                        lineHeight: 1.35,
                        color: "inherit",
                        opacity: 0.75,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {replyMsg && hasQuotedMedia(replyMsg) ? (
                        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                          <QuoteThumbnail msg={replyMsg} />
                          <span
                            style={{
                              fontWeight: 600,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {quotedMediaLabel(replyMsg)}
                          </span>
                        </div>
                      ) : (
                        <span>{sansMarqueurs(quote.content ?? "")}</span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/*
                LA CITATION DU STATUT AUQUEL CE MESSAGE REPOND.

                Au-dessus du texte, comme une citation de message : on lit
                d'abord CE A QUOI l'on repond, puis la reponse. Sans elle,
                l'auteur recevait « joli ! » sans savoir de quoi on parle — il a
                pu publier cinq statuts dans la journee.

                Le contenu est RECOPIE par le serveur : il reste lisible meme
                apres l'expiration du statut, 24 h plus tard.
              */}
              {/*
                CLIQUABLE DEPUIS LE 01/11/2026 (repris d'Alanya) : la
                citation rouvre le statut s'il est encore en ligne — la page
                Statuts dit sinon qu'il ne l'est plus.
              */}
              {msg.statutCite && !msg.isDeleted && (
                <div
                  className="statut-cite cliquable"
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    navigate(
                      `/status?statut=${encodeURIComponent(msg.statutCite!.statusId)}&auteur=${encodeURIComponent(msg.statutCite!.authorId)}`,
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      navigate(
                        `/status?statut=${encodeURIComponent(msg.statutCite!.statusId)}&auteur=${encodeURIComponent(msg.statutCite!.authorId)}`,
                      )
                    }
                  }}
                >
                  {/* Ni un audio ni une video n'ont de vignette : une icone dit
                      au moins la nature du statut. */}
                  {msg.statutCite.type === "AUDIO" || msg.statutCite.type === "VIDEO" ? (
                    <span className="statut-cite-vignette icone" aria-hidden="true">
                      <Icone nom={msg.statutCite.type === "AUDIO" ? "musique" : "film"} taille={18} />
                    </span>
                  ) : msg.statutCite.mediaUrl ? (
                    <img
                      className="statut-cite-vignette"
                      src={resolveMediaUrl(msg.statutCite.mediaUrl)}
                      alt=""
                      loading="lazy"
                    />
                  ) : (
                    <span
                      className="statut-cite-vignette texte"
                      style={{ background: msg.statutCite.bgColor ?? "var(--accent)" }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="statut-cite-textes">
                    <span className="statut-cite-titre">{t("statut_cite_titre")}</span>
                    <span className="statut-cite-apercu">
                      {msg.statutCite.text?.trim() ||
                        (msg.statutCite.type === "VIDEO"
                          ? t("video_label")
                          : msg.statutCite.type === "AUDIO"
                            ? t("status_audio_label")
                            : t("photo"))}
                    </span>
                  </span>
                </div>
              )}

              {/*
                LA TRADUCTION AU-DESSUS, L'ORIGINAL EN DESSOUS.
                Elle etait sous le texte d'origine : on lisait donc d'abord ce
                qu'on ne comprend pas, et la reponse arrivait apres. L'ordre
                inverse met en premier ce que le lecteur cherche, et laisse
                l'original a portee pour verifier.

                Le bloc n'existe que tant qu'il est ouvert — le refermer libere
                l'affichage sans rien garder en memoire, la traduction etant
                deja au cache.
              */}
              {blocTraductionVisible && texteATraduire && (
                <MessageTranslation
                  texte={texteATraduire}
                  conversationId={conversationId}
                  automatique={traductionAutomatique}
                  langueSource={langueSourceDeclaree}
                />
              )}

              {msg.isDeleted ? (
                <span style={{ fontStyle: "italic", opacity: 0.65, fontSize: "0.75rem" }}>
                  {t("message_deleted")}
                </span>
              ) : albumMsgs ? (
                // Lot envoye d'un bloc : une seule grille, comme sur WhatsApp. Le
                // reste de la bulle (menu, glisser-pour-repondre, heure, statut)
                // reste celui d'un message ordinaire.
                <>
                  <MediaAlbumGrid
                    msgs={albumMsgs}
                    onOpen={onOpenAlbum ?? (() => {})}
                    retenue={tuileRetenue}
                    onTelecharger={() => setMediaDemande(true)}
                  />
                  {albumCaption && (
                    <span style={{ display: "block", marginTop: 5 }}>{albumCaption}</span>
                  )}
                </>
              ) : (
                <>
                  {msg.vueUnique && <PastilleVueUnique msg={msg} isMe={isMe} />}
                  {/* MÉDIA CHIFFRÉ DE BOUT EN BOUT (chapitre 23) : son aperçu et sa
                      clé viennent de l'enveloppe. Sans eux — enveloppe jamais
                      reçue ici —, on le DIT, comme pour un texte. */}
                  {!msg.vueUnique && msg.mediaChiffre ? (
                    <MediaChiffre
                      d={msg.mediaChiffre}
                      isMe={isMe}
                      chargerSeul={!mediaRetenu}
                      typeFichier={fileTypeInfo(msg.mediaChiffre.nom, msg.mediaChiffre.mime)}
                      // La galerie ne lit que des adresses : on lui donne la
                      // copie DÉCHIFFRÉE (blob:), jamais le fichier du serveur.
                      onOuvrirImage={(url) => {
                        const copie = {
                          ...msg,
                          mediaUrl: url,
                          mediaMime: msg.mediaChiffre?.mime,
                          fileName: msg.mediaChiffre?.nom ?? msg.fileName,
                        }
                        if (onOpenGalerie) onOpenGalerie([copie], 0)
                        else onOpenImage(url, copie.fileName)
                      }}
                      onOuvrirDocument={(url) =>
                        setViewingDoc({
                          url,
                          name: msg.mediaChiffre?.nom ?? msg.fileName,
                          mime: msg.mediaChiffre?.mime,
                        })
                      }
                    />
                  ) : !msg.vueUnique && msg.medias?.[0]?.chiffre && !msg.isDeleted ? (
                    <MediaChiffreIndisponible />
                  ) : null}
                  {msg.type === "image" && mediaSrc && mediaRetenu && (
                    <MediaATelecharger
                      famille="photo"
                      taille={msg.fileSize}
                      onTelecharger={() => setMediaDemande(true)}
                    />
                  )}
                  {msg.type === "image" && mediaSrc && !mediaRetenu && (
                    <img
                      src={mediaSrc}
                      alt={msg.fileName ?? t("f2_image")}
                      onClick={() =>
                        onOpenGalerie ? onOpenGalerie([msg], 0) : onOpenImage(mediaSrc, msg.fileName)
                      }
                      style={{
                        width: "100%",
                        maxWidth: 280,
                        height: "auto",
                        maxHeight: 320,
                        objectFit: "contain",
                        boxSizing: "border-box",
                        borderRadius: 12,
                        display: "block",
                        cursor: "zoom-in",
                      }}
                    />
                  )}

                  {msg.type === "audio" && mediaSrc && (
                    <div>
                      {/* ══════ MESSAGERIE VOCALE ══════
                          🔴 CE BANDEAU EST TOUT CE QUI LA DISTINGUE d'un vocal
                          ordinaire, et c'est voulu : c'EST un vocal ordinaire,
                          avec sa lecture, sa duree et son etat lu/non-lu. Seule
                          son origine differe — il a ete laisse apres un appel
                          reste sans reponse, dont la trace est juste au-dessus
                          dans le fil.

                          ⚠️ Absent quand `callId` l'est : un client parlant a un
                          serveur anterieur affiche simplement le vocal, ce qui
                          reste juste. */}
                      {msg.callId && (
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 5,
                            marginBottom: 5,
                            fontSize: "0.6875rem",
                            fontWeight: 600,
                            letterSpacing: 0.2,
                            opacity: 0.75,
                          }}
                        >
                          <svg
                            width="12"
                            height="12"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            aria-hidden
                          >
                            <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
                          </svg>
                          {t("rep_messagerie")}
                        </div>
                      )}
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <AudioPlayer
                          src={mediaSrc}
                          durationMs={msg.durationMs}
                          isMe={isMe}
                          differe={mediaRetenu}
                        />
                        {/* Un vocal n'a plus de ligne d'informations sous lui : le
                          bouton de telechargement, jusqu'ici cache dans le menu
                          du message, devient donc visible. */}
                        {isVoiceNote(msg) && (
                          <button
                            onClick={downloadAudio}
                            aria-label={t("download_audio")}
                            title={t("download")}
                            style={{
                              width: 26,
                              height: 26,
                              flexShrink: 0,
                              borderRadius: "50%",
                              border: "none",
                              cursor: "pointer",
                              background: isMe ? "#ffffff24" : "var(--accent-dim)",
                              color: isMe ? "#fff" : "var(--accent)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <svg
                              width="13"
                              height="13"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                            >
                              <path d="M12 3v12M7 11l5 5 5-5M5 21h14" />
                            </svg>
                          </button>
                        )}
                      </div>
                      {/* Un fichier audio importe reste identifiable par son nom et
                        sa taille. Un vocal, non : sa duree est deja affichee par
                        le lecteur, et son nom est un horodatage sans interet. */}
                      {!isVoiceNote(msg) && msg.fileName && (
                        <div
                          style={{
                            marginTop: 5,
                            fontSize: "0.625rem",
                            opacity: 0.76,
                            display: "flex",
                            gap: 7,
                            flexWrap: "wrap",
                          }}
                        >
                          <span
                            style={{
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              maxWidth: 170,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {msg.fileName}
                          </span>
                          {msg.fileSize && <span>{msg.fileSize}</span>}
                          <span>{formatAudioDuration(msg.durationMs)}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {(msg.type === "video" || (msg.type === "file" && isVideoFile)) &&
                    mediaSrc &&
                    (mediaRetenu ? (
                      <MediaATelecharger
                        famille="video"
                        taille={msg.fileSize}
                        dureeMs={msg.durationMs}
                        onTelecharger={() => setMediaDemande(true)}
                      />
                    ) : (
                      <VideoPreview
                        src={mediaSrc}
                        name={msg.fileName}
                        size={msg.fileSize}
                        durationMs={msg.durationMs}
                        // Venue d'un clic sur « Télécharger » : on la lance.
                        autoPlay={mediaDemande}
                      />
                    ))}

                  {msg.type === "file" &&
                    // 🐛 Un document CHIFFRÉ a sa propre carte (MediaChiffre) : la
                    // carte ordinaire affichait en plus « chiffre.bin », avec un
                    // bouton qui aurait téléchargé le fichier illisible.
                    !msg.medias?.[0]?.chiffre &&
                    (!mediaSrc || !isVideoFile) &&
                    (() => {
                      const fti = fileTypeInfo(msg.fileName, msg.mediaMime)
                      const ext = (msg.fileName ?? "").split(".").pop()?.toLowerCase() ?? ""
                      const mime = msg.mediaMime ?? ""
                      // --- Preview du fichier ---
                      const filePreview = (() => {
                        // Même sans mediaSrc : afficher la carte d'aperçu (visible sur PC et mobile)
                        // Pour les images, PDF, CSV, DOC avec URL : on affiche le preview natif
                        const isImageFile =
                          mediaSrc &&
                          (mime.startsWith("image/") ||
                            ["jpg", "jpeg", "png", "gif", "webp", "bmp"].includes(ext))
                        const isPdfFile = mediaSrc && (ext === "pdf" || mime === "application/pdf")
                        const isTextOrCodeFile =
                          mediaSrc &&
                          (TEXT_PREVIEW_EXTENSIONS.includes(ext) || mime.startsWith("text/"))
                        const isDocFile =
                          mediaSrc &&
                          (["doc", "docx"].includes(ext) || mime.includes("word")) &&
                          !mediaSrc.startsWith("blob:")
                        const isSpreadsheetFile =
                          mediaSrc &&
                          (["xls", "xlsx", "ods", "numbers"].includes(ext) ||
                            mime.includes("spreadsheet") ||
                            mime.includes("excel")) &&
                          !mediaSrc.startsWith("blob:")
                        const isPresentationFile =
                          mediaSrc &&
                          (["ppt", "pptx"].includes(ext) || mime.includes("presentation")) &&
                          !mediaSrc.startsWith("blob:")
                        const isVideoFileLocal =
                          mediaSrc &&
                          (ext === "mp4" ||
                            ext === "mov" ||
                            ext === "avi" ||
                            ext === "mkv" ||
                            ext === "webm" ||
                            mime.startsWith("video/"))

                        // Téléchargement automatique éteint : l'aperçu attend un
                        // geste. Word, Excel et PowerPoint demandaient déjà un
                        // accord, et la carte de repli ne télécharge rien.
                        if (
                          mediaRetenu &&
                          (isImageFile || isVideoFileLocal || isPdfFile || isTextOrCodeFile)
                        ) {
                          return (
                            <ApercuATelecharger
                              taille={msg.fileSize}
                              onTelecharger={() => setMediaDemande(true)}
                            />
                          )
                        }
                        if (isImageFile) {
                          return (
                            <img
                              src={mediaSrc}
                              alt={msg.fileName ?? t("f2_image")}
                              style={{
                                maxWidth: "100%",
                                maxHeight: 220,
                                borderRadius: 10,
                                display: "block",
                                marginBottom: 6,
                                cursor: "zoom-in",
                              }}
                            />
                          )
                        }
                        if (isVideoFileLocal) {
                          return (
                            <video
                              src={mediaSrc}
                              controls
                              preload="metadata"
                              style={{
                                maxWidth: "100%",
                                maxHeight: 220,
                                borderRadius: 10,
                                display: "block",
                                marginBottom: 6,
                              }}
                            />
                          )
                        }
                        if (isPdfFile) {
                          return (
                            <LazyPreview minHeight={220}>
                              <div
                                style={{
                                  maxHeight: 220,
                                  overflow: "hidden",
                                  borderRadius: 10,
                                  marginBottom: 6,
                                }}
                              >
                                <PdfViewer url={mediaSrc} isMe={isMe} />
                              </div>
                            </LazyPreview>
                          )
                        }
                        if (isDocFile) {
                          return (
                            <OfficePreview
                              url={mediaSrc}
                              name={msg.fileName}
                              label="Word"
                              isMe={isMe}
                              height={200}
                              compact
                            />
                          )
                        }
                        if (isSpreadsheetFile) {
                          return (
                            <OfficePreview
                              url={mediaSrc}
                              name={msg.fileName}
                              label="Excel"
                              isMe={isMe}
                              height={200}
                              compact
                            />
                          )
                        }
                        if (isPresentationFile) {
                          return (
                            <OfficePreview
                              url={mediaSrc}
                              name={msg.fileName}
                              label="PowerPoint"
                              isMe={isMe}
                              height={200}
                              compact
                            />
                          )
                        }
                        if (isTextOrCodeFile) {
                          return (
                            <LazyPreview minHeight={180}>
                              <TextFilePreview url={mediaSrc} isMe={isMe} name={msg.fileName} />
                            </LazyPreview>
                          )
                        }

                        // Fallback : carte d'aperçu avec info, bouton Ouvrir/Télécharger, et cercle de chargement
                        return (
                          <a
                            href={mediaSrc ? mediaSrc : "#"}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() => {
                              setDownloading(true)
                              setTimeout(() => setDownloading(false), 2500)
                            }}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 12,
                              padding: "12px 14px",
                              borderRadius: 10,
                              marginBottom: 6,
                              background: isMe ? "#ffffff20" : "#f5f6fa",
                              border: `1px solid ${isMe ? "#ffffff35" : "#dde1e7"}`,
                              textDecoration: "none",
                              color: isMe ? "#fff" : "var(--text-primary)",
                              width: "100%",
                              boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
                              position: "relative",
                            }}
                          >
                            {downloading && (
                              <div
                                style={{
                                  position: "absolute",
                                  top: 4,
                                  right: 4,
                                  width: 12,
                                  height: 12,
                                  borderRadius: "50%",
                                  border: `2px solid ${isMe ? "rgba(255,255,255,0.3)" : "var(--border-subtle)"}`,
                                  borderTopColor: isMe ? "#fff" : "var(--accent)",
                                  animation: "spin 0.8s linear infinite",
                                }}
                              />
                            )}
                            <div
                              style={{
                                width: 48,
                                height: 48,
                                borderRadius: 10,
                                background: `${fti.color}18`,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                flexShrink: 0,
                              }}
                            >
                              <svg
                                width="22"
                                height="22"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke={fti.color}
                                strokeWidth="2"
                                strokeLinecap="round"
                              >
                                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                                <polyline points="14 2 14 8 20 8" />
                              </svg>
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: "0.8125rem",
                                  fontWeight: 600,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {msg.fileName ?? msg.content ?? t("file")}
                              </div>
                              {msg.fileSize && (
                                <div style={{ fontSize: "0.625rem", opacity: 0.7 }}>{msg.fileSize}</div>
                              )}
                              {msg.fileSize && msg.fileName ? (
                                <div style={{ fontSize: "0.5625rem", opacity: 0.7, marginTop: 1 }}>
                                  {t("f2_pages_approx", {
                                    n: estimatePages(msg.fileName, msg.fileSize),
                                  })}
                                </div>
                              ) : null}
                              <div
                                style={{
                                  fontSize: "0.5625rem",
                                  opacity: 0.85,
                                  marginTop: 2,
                                  color: isMe ? "rgba(255,255,255,0.9)" : "var(--text-secondary)",
                                }}
                              >
                                {mediaSrc ? t("preview_click_open") : t("preview_after_load")}
                              </div>
                              {msg.status === "sending" && (
                                <div
                                  style={{
                                    marginTop: 4,
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 6,
                                    fontSize: "0.625rem",
                                    opacity: 0.8,
                                  }}
                                >
                                  <span
                                    style={{
                                      width: 10,
                                      height: 10,
                                      borderRadius: "50%",
                                      border: `2px solid ${isMe ? "rgba(255,255,255,0.35)" : "var(--text-secondary)"}`,
                                      borderTopColor: isMe ? "#fff" : "var(--accent)",
                                      animation: "spin 0.8s linear infinite",
                                    }}
                                  />
                                  <span
                                    style={{
                                      color: isMe
                                        ? "rgba(255,255,255,0.9)"
                                        : "var(--text-secondary)",
                                    }}
                                  >
                                    {t("f2_sending_in_progress")}
                                  </span>
                                </div>
                              )}
                              <div style={{ marginTop: 6, display: "flex", gap: 8 }}>
                                <button
                                  onClick={(e) => {
                                    e.preventDefault()
                                    e.stopPropagation()
                                    setViewingDoc({
                                      url: mediaSrc || msg.mediaUrl || "#",
                                      name: msg.fileName,
                                      mime: msg.mediaMime,
                                    })
                                    setDownloading(true)
                                    setTimeout(() => setDownloading(false), 2500)
                                  }}
                                  style={{
                                    padding: "4px 10px",
                                    borderRadius: 6,
                                    border: "none",
                                    background: isMe ? "#ffffff25" : "var(--accent)",
                                    color: isMe ? "#fff" : "var(--accent-text)",
                                    fontSize: "0.625rem",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                  }}
                                >
                                  {t("f2_open")}
                                </button>
                                <a
                                  href={mediaSrc ? mediaSrc : "#"}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setDownloading(true)
                                    setTimeout(() => setDownloading(false), 2500)
                                  }}
                                  style={{
                                    padding: "4px 10px",
                                    borderRadius: 6,
                                    border: `1px solid ${isMe ? "#ffffff30" : "var(--border-default)"}`,
                                    background: "transparent",
                                    color: isMe ? "rgba(255,255,255,0.8)" : "var(--text-secondary)",
                                    fontSize: "0.625rem",
                                    fontWeight: 500,
                                    textDecoration: "none",
                                    display: "inline-block",
                                  }}
                                >
                                  {t("download")}
                                </a>
                              </div>
                            </div>
                          </a>
                        )
                      })()

                      return (
                        <>
                          <div
                            style={{
                              position: "relative",
                              cursor: canExpandMedia ? "zoom-in" : undefined,
                            }}
                            onDoubleClick={() => {
                              if (canExpandMedia) openExpandedPreview()
                            }}
                            onPointerUp={canExpandMedia ? onPreviewPointerUp : undefined}
                            title={canExpandMedia ? t("double_tap_zoom") : undefined}
                          >
                            {filePreview}
                          </div>
                          <a
                            href={
                              msg.mediaUrl ? resolveMediaUrl(msg.mediaUrl, { download: true }) : "#"
                            }
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              minWidth: 200,
                              color: "inherit",
                              textDecoration: "none",
                            }}
                          >
                            <div
                              style={{
                                width: 40,
                                height: 40,
                                borderRadius: 8,
                                background: `${fti.color}18`,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                flexShrink: 0,
                                flexDirection: "column",
                                gap: 1,
                              }}
                            >
                              <svg
                                width="14"
                                height="14"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke={fti.color}
                                strokeWidth="2"
                                strokeLinecap="round"
                              >
                                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                                <polyline points="14 2 14 8 20 8" />
                              </svg>
                              <span
                                style={{
                                  fontSize: "0.4375rem",
                                  fontWeight: 700,
                                  color: fti.color,
                                  letterSpacing: 0.5,
                                }}
                              >
                                {fti.label}
                              </span>
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: "0.75rem",
                                  fontWeight: 500,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {msg.fileName ?? msg.content ?? t("file")}
                              </div>
                              {msg.fileSize && (
                                <div style={{ fontSize: "0.625rem", opacity: 0.7 }}>{msg.fileSize}</div>
                              )}
                            </div>
                            <svg
                              width="14"
                              height="14"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                            >
                              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
                            </svg>
                          </a>
                        </>
                      )
                    })()}

                  {/* Fiche de contact et position : leur `content` est du JSON,
                    il ne doit JAMAIS passer par le rendu de texte ci-dessous. */}
                  {!msg.isDeleted && msg.type === "contact" && (
                    <FicheContact content={msg.content ?? null} isMe={isMe} />
                  )}
                  {!msg.isDeleted && msg.type === "location" && (
                    <LocationCard content={msg.content ?? null} isMe={isMe} />
                  )}
                  {stickerRecu && <BulleSticker charge={stickerRecu} />}
                  {/* Boutons d'un message officiel : ils remplacent le texte de repli. */}
                  {!msg.isDeleted && !!msg.boutons?.length && <BoutonsMessage boutons={msg.boutons} />}

                  {/*
                    🔴 UNE BULLE CHIFFREE SANS TEXTE DOIT DIRE POURQUOI.
                    Elle n'affichait RIEN : ni texte, ni explication. Une
                    conversation entiere se lisait comme une colonne d'heures
                    sans un mot, et rien ne distinguait « je n'ai pas la cle »
                    d'un defaut d'affichage.

                    ⚠️ C'EST UN ETAT LEGITIME, PAS UNE PANNE : le texte d'un
                    message chiffre ne vit que chez les appareils a qui une
                    enveloppe etait adressee, plus l'archive. Un navigateur
                    ouvert apres coup n'a ni l'une ni l'autre pour l'historique.

                    ⚠️ LE MOBILE LE DIT DEJA. Deux clients qui se taisent
                    differemment sur la meme situation, c'est deux produits.
                  */}
                  {!msg.isDeleted &&
                    !msg.content &&
                    (msg.type === "text" || msg.type === "sticker") &&
                    estChiffree(conversationId) && (
                      <span
                        style={{
                          display: "block",
                          fontStyle: "italic",
                          // Pleine opacité (05/12/2026) : estompé, il tombait sous
                          // le seuil de lecture sur la bulle envoyée ; l'italique
                          // et la taille suffisent à le distinguer.
                          fontSize: "0.86em",
                        }}
                      >
                        {/* Groupe : la clé arrive (lot 7) — ce n'est pas une perte. */}
                        {msg.attenteCle ? t("e2ee_attente_cle_groupe") : t("e2ee_indisponible")}
                      </span>
                    )}

                  {/* Legende du media : elle accompagne aussi les documents et les
                    audios, sinon le texte saisi au moment de l'envoi serait perdu
                    a l'affichage. */}
                  {msg.content && msg.type !== "contact" && msg.type !== "location" && msg.type !== "sticker" && !msg.boutons?.length && (
                    <TexteRepliable
                      long={
                        (msg.content?.length ?? 0) > SEUIL_TEXTE_LONG ||
                        (msg.content?.split("\n").length ?? 0) > SEUIL_LIGNES_LONG
                      }
                      style={
                        msg.type === "image"
                          ? { display: "block", padding: "6px 8px 4px" }
                          : msg.type === "file" || msg.type === "audio" || msg.type === "video"
                            ? { display: "block", marginTop: 5 }
                            : undefined
                      }
                    >
                      <TexteAvecMentions
                        onOuvrirMention={onOuvrirMention}
                        /*
                         * ⚠️ REPLI SUR LE TEXTE quand le serveur ne marque pas
                         * la mention collective.
                         *
                         * Le marqueur `mentionTousLibelle` vient d'une colonne
                         * ajoutee recemment : un serveur qui n'a pas encore ete
                         * deploye renvoie `null`, et « @tous » redevenait du
                         * texte ordinaire — ni surligne, ni cliquable.
                         *
                         * On reconnait alors le mot lui-meme. Le risque est
                         * qu'un membre s'appelle litteralement « tous » ; il est
                         * mince, et de toute facon la mention nominative est
                         * cherchee EN PREMIER dans la liste, donc elle gagne.
                         */
                        libelleTous={msg.mentionTousLibelle ?? libelleCollectifDansTexte(msg)}
                        mentions={msg.mentions ?? []}
                        text={(() => {
                          let cleanText = msg.content || ""
                          if (extractGpsCoords(cleanText)) cleanText = removeGpsCoordinates(cleanText)
                          if (!msg.isDeleted && /\[([^\]]+)\]/.test(cleanText)) {
                            cleanText = cleanText.replace(/\[([^\]]+)\]/g, "").trim()
                          }
                          return cleanText
                        })()}
                        isMe={isMe}
                      />
                      {(() => {
                        const gps = extractGpsCoords(msg.content)
                        return gps ? <GpsPreview lat={gps.lat} lng={gps.lng} isMe={isMe} /> : null
                      })()}
                      {(() => {
                        const buttonMatches = [...(msg.content || "").matchAll(/\[([^\]]+)\]/g)]
                        if (buttonMatches.length > 0 && !msg.isDeleted) {
                          return (
                            <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 6 }}>
                              {buttonMatches.map((m, idx) => (
                                <button
                                  key={idx}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    if (onQuickReply) onQuickReply(m[1], msg)
                                  }}
                                  style={{
                                    padding: "6px 12px",
                                    borderRadius: "16px",
                                    border: `1px solid ${isMe ? "rgba(255,255,255,0.4)" : "var(--accent)"}`,
                                    background: isMe ? "rgba(255,255,255,0.15)" : "rgba(181, 123, 99, 0.12)",
                                    color: isMe ? "#ffffff" : "var(--accent)",
                                    fontSize: "0.75rem",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                  }}
                                >
                                  {m[1]}
                                </button>
                              ))}
                            </div>
                          )
                        }
                        return null
                      })()}
                    </TexteRepliable>
                  )}
                </>
              )}

              {/* Heure + coches a l'interieur de la bulle, en bas a droite (WhatsApp).
                float: right -> le texte court reste sur la meme ligne, le texte
                long passe au-dessus ; le parent en flow-root contient le flottant. */}
              {!msg.isDeleted && (
                <span
                  // Sous un sticker, l'heure se pose dans une pastille sombre :
                  // sans bulle, le texte clair disparaîtrait sur un fond clair.
                  className={stickerRecu ? "stk-heure" : undefined}
                  style={
                    stickerRecu
                      ? undefined
                      : {
                          float: "right",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 3,
                          marginLeft: 8,
                          transform: "translateY(4px)",
                          fontSize: "0.625rem",
                          lineHeight: 1,
                          whiteSpace: "nowrap",
                          color: isMe ? "var(--bubble-me-meta, color-mix(in srgb, var(--bubble-me-text) 86%, transparent))" : "var(--text-faint)",
                        }
                  }
                >
                  {/* « modifie » AVANT l'heure, et en italique, comme le
                    mobile : les deux clients doivent se lire pareil. Le `gap`
                    du parent suffit a l'espacer, rien a ajouter ici. */}
                  {msg.editedAt && (
                    <span style={{ fontStyle: "italic" }}>{t("thr_message_modifie")}</span>
                  )}
                  {formatTime(msg.timestamp)}
                  {/*
                    LE COMPTEUR DE LECTURES, EN GROUPE SEULEMENT.
                    Deux coches ne disent rien d'utile a douze : « lu » par qui ?
                    Le nombre repond, et il ne se laisse pas bloquer par un membre
                    qui a coupe ses accuses — il n'est simplement pas compte.
                    Masque a zero : « 0 lu » sous chaque message fraichement
                    envoye serait un reproche permanent.
                  */}
                  {isMe && isGroup && nbLectures !== undefined && nbLectures > 0 && (
                    <span style={{ opacity: 0.9 }}>{t("chat_read_count", { n: nbLectures })}</span>
                  )}
                  {isMe && msg.status === "sending" && typeof msg.progressionEnvoi === "number" && (
                    // « 18 % », arrondi VERS LE BAS : jamais 100 % avant la fin.
                    // ⚠️ EN PAUSE, LE POURCENTAGE RESTE AFFICHÉ, en pâle : le
                    // remplacer par « en pause » ferait perdre de vue ce qui
                    // est déjà parti, qui est précisément ce que la pause
                    // préserve.
                    <span
                      style={{
                        opacity: msg.envoiEnPause ? 0.55 : 0.9,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 3,
                      }}
                    >
                      {Math.floor(msg.progressionEnvoi * 100)} %
                      {msg.envoiPausable && onBasculerPause && (
                        <button
                          type="button"
                          className="msg-pause-bouton"
                          title={msg.envoiEnPause ? t("envoi_reprendre") : t("envoi_pause")}
                          aria-label={msg.envoiEnPause ? t("envoi_reprendre") : t("envoi_pause")}
                          onClick={(event) => {
                            // Sans cela, le clic ouvrirait aussi le média.
                            event.stopPropagation()
                            onBasculerPause(msg)
                          }}
                        >
                          <Icone nom={msg.envoiEnPause ? "lecture" : "pause"} taille={11} />
                        </button>
                      )}
                    </span>
                  )}
                  {isMe && <StatusIcon status={msg.status} />}
                </span>
              )}
            </div>
            {!msg.isDeleted && (
              <PastillesReactions
                reactions={reactionsAffichees}
                aDroite={isMe}
                nomDe={nomDe}
                onChoisir={reagir}
              />
            )}
            {/* Bascule SOUS la bulle : elle ne prend pas de place dans le
              message et reste au meme endroit que la traduction soit affichee
              ou non. Elle survit a la fermeture du bloc pour qu'on puisse
              rouvrir sans repasser par le menu. */}
            {texteATraduire && !traductionAutomatique && (traductionProposee || traductionOuverte) && (
              <button
                type="button"
                className="msg-trad-bouton"
                style={{ alignSelf: isMe ? "flex-end" : "flex-start" }}
                onClick={(event) => {
                  event.stopPropagation()
                  setTraductionOuverte((ouverte) => !ouverte)
                }}
              >
                {traductionOuverte ? t("thr_trad_hide") : t("thr_trad_action")}
              </button>
            )}
          </div>
        </div>
      </div>
      {viewingDoc && (
        <DocumentViewer
          url={viewingDoc.url}
          name={viewingDoc.name}
          mime={viewingDoc.mime}
          isMe={isMe}
          onClose={() => setViewingDoc(null)}
        />
      )}
    </>
  )
}

/** Un PDF, à son type ou à son extension (certains navigateurs n'annoncent pas le type). */
const estPdf = (f: File) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")

export default function ChatRoomPage() {
  const params = useParams()
  const navigate = useNavigate()
  const chatId = params.chatId as string
  /*
   * 🔴 LA CONVERSATION AFFICHÉE À CET INSTANT — pour les réponses qui arrivent
   * EN RETARD.
   *
   * 🐛 DEUX CONVERSATIONS AFFICHAIENT LES MÊMES MESSAGES (Døms et Ibrahim
   * Traore, captures du user, 06/10/2026). L'écran ne se démonte pas d'une
   * conversation à l'autre : il vide la liste, puis charge. Un chargement
   * encore en route pour la conversation PRÉCÉDENTE — lecture du cache, page
   * du serveur, page plus ancienne — se terminait après ce vidage, et ses
   * messages étaient fusionnés dans la nouvelle. Les messages affichés ne
   * portent pas leur conversation : rien ne pouvait les écarter ensuite.
   *
   * Chaque chargement retient donc la conversation pour laquelle il est parti,
   * et son résultat est jeté si on n'y est plus.
   */
  const chatIdCourant = useRef(chatId)
  chatIdCourant.current = chatId
  const returnTo = `/chats/${chatId}`
  const { error, success, info } = useToast()

  const contacts = useMemo(() => loadContacts(), [])
  const fallbackContact = useMemo(
    () => contacts.find((contact) => contact.id === chatId),
    [contacts, chatId]
  )
  const fallbackGroup = useMemo(() => findLocalGroup(chatId), [chatId])

  // Conversation chargee depuis le backend (GET /api/chats trouve par id)
  const [backendChat, setBackendChat] = useState<ConversationMock | null>(null)
  /**
   * Conversation avec SOI-MEME — le « Moi » ou l'on se garde des notes.
   *
   * Le drapeau vient du serveur et n'est pas recalcule ici : lui seul sait qu'une
   * conversation non-groupe a UN seul participant est la sienne, et une seconde
   * regle finirait par diverger de la sienne.
   *
   * Il sert a retirer les boutons d'APPEL : s'appeler soi-meme n'aboutirait a
   * rien, et proposer une action qui echoue est pire que ne rien proposer.
   */
  const cestMoiMeme = backendChat?.isSelf === true
  /**
   * Fil avec le compte officiel « Alanya Work » : on n'y repond pas (decision
   * du user, 16/10/2026). La saisie cede la place a un bandeau, et l'appel
   * disparait — le serveur refuse de toute facon (`COMPTE_OFFICIEL`).
   */
  const compteOfficiel = backendChat?.officiel === true

  /*
   * LE GROUPE LUI-MEME (01/11/2026, repris d'Alanya2026) : le mode annonce et
   * la banniere « Rester / Quitter ». La liste des conversations dit deja si
   * je dois confirmer mon arrivee ; les reglages arrivent avec les membres.
   */
  const [reglagesGroupe, setReglagesGroupe] = useState<ReglagesGroupe | null>(null)
  useEffect(() => {
    if (!backendChat?.isGroup) return
    setReglagesGroupe(reglagesConnus(chatId))
    let actif = true
    lireGroupe(chatId)
      .then((r) => {
        if (actif) setReglagesGroupe(r)
      })
      .catch(() => {})
    return () => {
      actif = false
    }
  }, [chatId, backendChat?.isGroup])
  const arriveeAConfirmer =
    backendChat?.isGroup === true &&
    (reglagesGroupe ? reglagesGroupe.arriveeAConfirmer : backendChat?.arriveeAConfirmer === true)
  const [chatLoading, setChatLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setChatLoading(true)
    void fetchConversationById(chatId)
      .then((conv) => {
        if (!cancelled) {
          setBackendChat(conv)
          // Semence du compteur : ce que les membres avaient deja lu AVANT
          // qu'on ouvre. Les trames `read` ne racontent que la suite.
          const semence: Record<string, number> = {}
          for (const m of conv?.membersInfo ?? []) {
            const brut = (m as { lastReadAt?: string | null }).lastReadAt
            const quand = brut ? Date.parse(brut) : NaN
            if (Number.isFinite(quand)) semence[m.id] = quand
          }
          setLecturesParMembre(semence)
        }
      })
      .catch(() => {
        if (!cancelled) setBackendChat(null)
      })
      .finally(() => {
        if (!cancelled) setChatLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [chatId])

  const chat = useMemo(
    () =>
      // Priorite : backend d'abord, puis contact local, puis groupe local.
      backendChat ??
      (fallbackContact
        ? {
            id: fallbackContact.id,
            name: fallbackContact.name,
            initials: fallbackContact.initials,
            colorIdx: 0,
            online: fallbackContact.online,
            isGroup: false,
          }
        : undefined) ??
      (fallbackGroup ? toChatInfoMock(fallbackGroup) : undefined),
    [backendChat, fallbackContact, fallbackGroup]
  )

  const [messages, setMessages] = useState<Message[]>([])
  /*
   * JE NE FAIS PLUS PARTIE DE CE GROUPE (recette du 10/12/2026). Retiré ou
   * parti : les messages déjà lus restent, mais la zone de saisie laisse la
   * place à une phrase qui le dit. Appris par le serveur (`PLUS_MEMBRE`) à
   * l'ouverture du fil, ou en direct par `groupe_retire`.
   */
  const [depart, setDepart] = useState<DepartGroupe | null>(null)

  /*
   * 🐛 « MEMBRE INCONNU » (recette du 10/12/2026). La liste des membres est lue
   * à l'ouverture du fil : quelqu'un ajouté pendant qu'il est ouvert n'y est
   * pas, et ses messages s'affichaient signés « Membre inconnu » jusqu'au
   * rechargement. Un auteur absent de la liste fait relire la fiche du groupe,
   * UNE FOIS par personne (un ancien membre n'y reviendra jamais : pas de
   * boucle).
   */
  const auteursRelus = useRef<Set<string>>(new Set())
  useEffect(() => {
    auteursRelus.current = new Set()
  }, [chatId])
  useEffect(() => {
    if (!backendChat?.isGroup) return
    const connus = new Set((backendChat.membersInfo ?? []).map((m) => m.id))
    const inconnus = [
      ...new Set(
        messages
          .filter((m) => m.senderId !== "me" && m.type !== "system" && !connus.has(m.senderId))
          .map((m) => m.senderId),
      ),
    ].filter((id) => !auteursRelus.current.has(id))
    if (inconnus.length === 0) return
    for (const id of inconnus) auteursRelus.current.add(id)
    const pour = chatId
    void fetchConversationById(chatId)
      .then((conv) => {
        if (conv && chatIdCourant.current === pour) setBackendChat(conv)
      })
      .catch(() => undefined)
  }, [messages, backendChat, chatId])

  // Compteur des identifiants temporaires. Date.now() seul ne suffit pas :
  // plusieurs fichiers d'un meme envoi partiraient dans la meme milliseconde.
  const tempSeqRef = useRef(0)
  /*
   * LES ENVOIS QU'ON PEUT METTRE EN PAUSE, par identifiant temporaire
   * (25/11/2026). La bulle n'a besoin que de son `tempId` pour trouver le
   * contrôle de SON envoi.
   */
  const controlesEnvoi = useRef(new Map<string, ControleTransfert>())
  /*
   * ⚠️ QUITTER LA CONVERSATION RELÂCHE LES PAUSES. Le bouton disparaît avec la
   * bulle : un envoi laissé en pause n'aurait plus aucun moyen de repartir et
   * le fichier resterait en mémoire jusqu'à la fermeture de l'onglet. On le
   * laisse donc finir — c'est ce que l'utilisateur veut d'un fichier qu'il a
   * demandé à envoyer.
   */
  useEffect(
    () => () => {
      for (const c of controlesEnvoi.current.values()) c.reprendre()
      controlesEnvoi.current.clear()
    },
    []
  )
  // Appels passes dans cette conversation, affiches dans le fil (facon WhatsApp)
  const [callEvents, setCallEvents] = useState<CallRecord[]>([])
  const [input, setInput] = useState("")
  const [replyTo, setReplyTo] = useState<Message | null>(null)
  /*
   * QUI ECRIT, PAR PERSONNE (14/11/2026, jumeau du mobile). Dans un groupe,
   * plusieurs membres peuvent ecrire a la fois, et l'ecran doit dire QUI
   * (« Ana ecrit »). Le dernier a s'y etre mis est en fin de liste.
   */
  const [ecrivent, setEcrivent] = useState<string[]>([])
  const isTyping = ecrivent.length > 0
  // Presence : le serveur temps reel diffuse { type: "presence" } et
  // GET /api/conversations porte deja isOnline. On garde le repli deduit de
  // l'activite reelle (message recu, frappe, lecture) quand le pair masque sa
  // presence ou que l'evenement n'est pas encore arrive.
  const [peerPresence, setPeerPresence] = useState<boolean | null>(null)
  const [lastPeerActivity, setLastPeerActivity] = useState<number | null>(null)
  /**
   * DERNIERE ACTIVITE DU CORRESPONDANT, en millisecondes, ou `null`.
   *
   * Sert a ecrire « vu il y a 20 min » sous son nom quand il n'est pas la. Le
   * web laissait cette ligne VIDE, alors que le mobile l'affiche depuis
   * toujours (`_lastSeenLabel` de `chat_screen.dart`) et que l'API comme le
   * serveur temps reel envoient la date. Ajoutee le 13/12/2026.
   */
  const [peerLastSeen, setPeerLastSeen] = useState<number | null>(null)
  /**
   * JUSQU'OU CHAQUE MEMBRE A LU, en millisecondes.
   *
   * Sert au compteur « N lu » des groupes. Le choix du compteur plutot que des
   * deux coches bleues n'est pas cosmetique : la regle « tous ont lu » se laisse
   * BLOQUER PAR UN SEUL membre qui a desactive ses accuses de lecture — son
   * `lastReadAt` n'avance jamais, et les coches du groupe entier ne
   * passeraient plus, sans que personne comprenne pourquoi. Un compteur ne se
   * bloque pas : le discret n'est simplement pas compte.
   *
   * Semee par `membersInfo` a l'ouverture, puis avancee par les trames `read`.
   * Sans la semence, le compteur repartirait de zero a chaque rechargement.
   */
  const [lecturesParMembre, setLecturesParMembre] = useState<Record<string, number>>({})
  /**
   * LE MESSAGE EPINGLE de la conversation, ou `null`.
   *
   * ⚠️ UN SEUL par conversation : le serveur range `pinnedMessageId` sur la
   * conversation, epingler ailleurs REMPLACE. Ce n'est pas une limite du web.
   *
   * Toute la mecanique existait cote API, base et mobile ; le web ignorait
   * simplement le verbe `message_pinned` — il n'apparaissait dans aucun de ses
   * fichiers. La trame arrivait pourtant bien dans le navigateur.
   */
  const [messagesEpingles, setMessagesEpingles] = useState<string[]>([])
  /** Liste deroulee sous le bandeau. Fermee par defaut : elle ne doit rien couvrir. */
  const [listeEpinglesOuverte, setListeEpinglesOuverte] = useState(false)
  /**
   * La fiche ouverte depuis une mention, ou `null`.
   *
   * Une feuille sur telephone, un panneau a droite sur grand ecran — c'est le
   * composant qui choisit, pas cet ecran.
   */
  const [mentionOuverte, setMentionOuverte] = useState<MembreDuGroupe | null>(null)
  /** Clic sur la mention COLLECTIVE : le meme panneau, en mode liste. */
  const [listeMembresOuverte, setListeMembresOuverte] = useState(false)
  const [presenceTick, setPresenceTick] = useState(0)
  const [sending, setSending] = useState(false)
  const [showAttach, setShowAttach] = useState(false)
  /** Le sélecteur d'emojis, au-dessus du champ. */
  const [emojisOuverts, setEmojisOuverts] = useState(false)
  /** Le dialogue des permissions d'un PDF sensible, en attente de réponse (26/10/2026). */
  const [demandeProtection, setDemandeProtection] = useState<{
    nombre: number
    resoudre: (c: ChoixProtectionPdf | null) => void
  } | null>(null)
  /** La barre de mise en forme (B, I, S, U, manuscrit), comme le « A » du mobile. */
  const [barreFormatOuverte, setBarreFormatOuverte] = useState(false)
  /** Fenetre de choix du contact a envoyer (repertoire ou numero compose). */
  const [partageContact, setPartageContact] = useState(false)
  const [infoPanelOpen, setInfoPanelOpen] = useState(panneauInfosParDefaut)
  /** La fiche du contact ou du groupe : panneau sur grand écran, page sinon. */
  const ouvrirFiche = () => {
    if (window.matchMedia(MEDIA_LARGE).matches) {
      setInfoPanelOpen(true)
      retenirPanneauInfos(true)
    } else navigate(`/chats/${chatId}/info`)
  }

  /*
   * ⚠️ REMONTE ICI depuis une cinquantaine de lignes plus bas : la traduction
   * automatique a besoin de `language` — la langue de LECTURE est la cible de
   * la traduction, et elle entre dans la decision de traduire ou non. Un hook
   * inconditionnel se deplace sans risque tant qu'il reste inconditionnel.
   */
  const { t, language } = useTranslation()

  /** L'interrupteur GENERAL, celui que porte le bouton de la barre d'en-tete. */
  const [tradGlobale, setTradGlobale] = useState(() => traductionGlobaleActive())

  /*
   * L'ÉTAT DU CHIFFREMENT DE CETTE CONVERSATION.
   *
   * ⚠️ `null` TANT QU'ON NE SAIT PAS, et le bouton reste alors inerte : un
   * bouton qui promet d'activer avant d'avoir demandé au serveur promettrait
   * ce qu'il ne peut pas tenir — la route refuse les groupes, les comptes
   * professionnels et les correspondants sans clés.
   */
  const [e2ee, setE2ee] = useState<EtatE2ee | null>(null)

  /*
   * Le correspondant, pour l'avertissement de changement de clé.
   *
   * ⚠️ `null` EN GROUPE, et l'avertissement ne paraît alors jamais : le
   * chiffrement ne couvre pas les groupes, il n'y a donc aucune clé à
   * surveiller.
   */
  const peerIdPourCle = chat?.isGroup
    ? null
    : (chat?.membersInfo?.find((m) => m.id !== getMyUserId())?.id ?? null)

  /*
   * LE CORRESPONDANT, S'IL PEUT DEVENIR UN CONTACT — pour le bandeau
   * « cette personne ne fait pas partie de vos contacts » (retour des
   * testeurs, 14/11/2026 : il fallait recopier son ID dans « nouveau contact »).
   *
   * Ni en groupe, ni dans mes notes, ni avec le compte officiel : aucun des
   * trois n'a de sens dans un répertoire. C'est le bandeau qui vérifie, auprès
   * du serveur, que la personne n'y est pas déjà.
   */
  const correspondantAEnregistrer =
    chat && !chat.isGroup && !cestMoiMeme && !compteOfficiel
      ? (chat.membersInfo?.find((m) => m.id !== getMyUserId() && m.publicNumber) ?? null)
      : null

  /** L'ecran de comparaison des codes de securite est-il ouvert ? */
  const [verifOuverte, setVerifOuverte] = useState(false)
  /*
   * « Plus tard » sur l'alerte de clé : POUR QUEL correspondant. Un simple
   * booléen masquerait aussi l'alerte d'un autre fil si l'écran est réutilisé.
   */
  const [alerteCleEcartee, setAlerteCleEcartee] = useState<string | null>(null)

  /*
   * L'ETAT DU CHIFFREMENT, LU A L'OUVERTURE DE LA CONVERSATION.
   *
   * 🐛 CET EFFET A D'ABORD ETE POSE A L'INTERIEUR D'UN AUTRE, et la page
   * entiere plantait — l'ecran affichait « une partie de l'application a
   * rencontre un probleme ».
   *
   * ⚠️ UN HOOK NE S'APPELLE QU'AU PREMIER NIVEAU DU COMPOSANT. Imbrique, il
   * s'enregistre a chaque execution de l'effet parent : React compte alors
   * plus de hooks qu'au rendu precedent et leve. TypeScript ne voit rien — un
   * appel de fonction dans un corps de fonction est parfaitement valide.
   *
   * ⚠️ UNE SEULE LECTURE PAR CONVERSATION OUVERTE : l'etat ne change qu'a
   * l'activation, qui est a sens unique.
   */
  useEffect(() => {
    if (!chatId) return
    let vivant = true
    void lireEtatE2ee(chatId)
      .then(async (r) => {
        if (!vivant) return
        setE2ee(r)

        /*
         * ══════ L'ACTIVATION SILENCIEUSE ══════
         *
         * 🔴 PLUS PERSONNE N'ACTIVE À LA MAIN (décision du user, 12/10/2026).
         * Le bouclier de l'en-tête a disparu : c'est ici que le chiffrement
         * s'allume, tout seul, à l'ouverture de la conversation.
         *
         * ⚠️ TOUTES LES CONDITIONS DU SERVEUR SONT RESPECTÉES, et c'est lui
         * qui les donne : hors périmètre, émetteur API, clés manquantes, ou
         * groupe dont je ne suis pas administrateur. On ne force rien — une
         * conversation qui ne PEUT pas être chiffrée reste en clair, comme
         * avant.
         *
         * ⚠️ ET SANS UN MOT. Un échec ne dit rien : l'utilisateur n'a rien
         * demandé, il n'a donc rien à comprendre. C'est toute la différence
         * avec le bouton, qui devait expliquer pourquoi il était grisé.
         */
        if (
          r.e2eeActif ||
          r.chiffrementActif === false ||
          !r.activable ||
          (r.groupe === true && r.jePeuxActiver !== true)
        ) {
          return
        }
        try {
          if (r.groupe === true) await activerGroupe(chatId)
          else await activerE2ee(chatId)
          if (vivant) setE2ee({ ...r, e2eeActif: true })
        } catch {
          /* Pas chiffrée aujourd'hui : on réessaiera à la prochaine ouverture. */
        }
      })
      .catch(() => {
        // Serveur trop ancien, ou route indisponible : on se tait. Le fil
        // fonctionne exactement comme avant.
        if (vivant) setE2ee(null)
      })
    return () => {
      vivant = false
    }
  }, [chatId])

  /**
   * Traduction automatique de cette discussion.
   *
   * 🔴 TROIS REGLAGES SE COMBINENT ICI, et l'ordre compte :
   *   1. le reglage de CETTE discussion, s'il a ete pose — il prime toujours ;
   *   2. sinon l'interrupteur general de l'application ;
   *   3. et dans tous les cas, rien a traduire si la langue declaree du
   *      correspondant est deja celle qu'on lit.
   *
   * `traduireCetteConversation` tient la regle entiere : la repartir entre
   * l'ecran et le service les aurait fait diverger a la premiere evolution.
   *
   * L'initialisation reste paresseuse — la fonction touche `localStorage`, et
   * le faire a chaque rendu couterait une lecture synchrone par bulle.
   */
  const [autoTraduction, setAutoTraduction] = useState(() =>
    traduireCetteConversation(chatId, language)
  )
  /**
   * La langue DECLAREE du correspondant, passee telle quelle au moteur.
   *
   * `null` = detection automatique, soit le comportement d'avant ce reglage.
   */
  const [langueDeclaree, setLangueDeclaree] = useState<string | null>(() =>
    langueSourceDe(chatId)
  )

  // Changer de conversation sans remonter le composant doit relire les reglages
  // de la NOUVELLE, sinon on herite de ceux de la precedente. La langue de
  // lecture entre aussi dans le calcul : la changer peut relancer — ou arreter —
  // la traduction, selon qu'elle rejoint ou quitte celle du correspondant.
  useEffect(() => {
    const relire = () => {
      setAutoTraduction(traduireCetteConversation(chatId, language))
      setLangueDeclaree(langueSourceDe(chatId))
      // Le general se change aussi depuis les Parametres : le bouton de la
      // barre doit alors changer d'apparence sans qu'on revienne ici.
      setTradGlobale(traductionGlobaleActive())
    }
    relire()
    // Deux evenements, deux origines : l'ancien porte l'interrupteur des
    // informations de la conversation, le nouveau porte la langue et le reglage
    // general. On relit dans les deux cas plutot que de croire le detail
    // transporte, pour que le fil affiche ce qui est REELLEMENT enregistre.
    window.addEventListener(EVENEMENT_TRADUCTION_AUTO, relire)
    window.addEventListener(EVENEMENT_REGLAGES_TRADUCTION, relire)
    return () => {
      window.removeEventListener(EVENEMENT_TRADUCTION_AUTO, relire)
      window.removeEventListener(EVENEMENT_REGLAGES_TRADUCTION, relire)
    }
  }, [chatId, language])


  /**
   * Verrou de conversation, entre appareils d'un meme compte.
   *
   * L'etat initial vient de la conversation chargee : sans lui, l'ecran
   * s'ouvrirait deverrouille jusqu'au premier evenement temps reel et
   * laisserait croire une seconde qu'on peut ecrire.
   */
  const verrouInitial = useMemo(() => lireVerrou(chat?.lock), [chat?.lock])
  const { verrou, basculer: basculerVerrou } = useVerrou(chatId, verrouInitial)
  // Visionneuse d'image plein ecran
  const [lightbox, setLightbox] = useState<{ url: string; name?: string } | null>(null)
  /** Fichiers choisis mais pas encore envoyes : l'ecran de confirmation les porte. */
  const [pendingMedia, setPendingMedia] = useState<PendingMedia[]>([])
  const [pendingIndex, setPendingIndex] = useState(0)
  /** La photo à envoyer ouverte dans l'éditeur, ou `null`. */
  const [photoAModifier, setPhotoAModifier] = useState<number | null>(null)
  /** Lot de medias ouvert en galerie, avec la tuile par laquelle on y est entre. */
  const [gallery, setGallery] = useState<{ msgs: Message[]; index: number } | null>(null)
  // Message en cours de transfert (ouvre le selecteur de conversations)
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null)
  // Message en cours de PARTAGE (Alanya Work ou autre application).
  const [partageMsg, setPartageMsg] = useState<Message | null>(null)
  // Message dont on consulte les INFOS (14/11/2026) : lu, recu, pas recu.
  const [infosMsg, setInfosMsg] = useState<Message | null>(null)
  /*
   * Document SENSIBLE : ni transfert ni partage (18/10/2026). Permis du 22 au
   * 24/10, de nouveau bloqués depuis (user). Seul le téléchargement en sort
   * une copie, signée, depuis sa visionneuse.
   */
  const estSensible = (m: Message | null) => Boolean(m?.mediaChiffre?.sensible)
  /**
   * Le refus, dit JUSTE : « vous pouvez quand même le télécharger » est faux
   * quand l'expéditeur a interdit l'impression — plus rien ne sort alors
   * (29/12/2026).
   */
  const refusSensible = (m: Message | null) => {
    const p = m?.mediaChiffre?.protection
    error(t("sens_titre"), p && !p.imprimer ? t("sens_pas_sortie") : t("sens_pas_partage"))
  }
  /** Le message ouvert dans la fenêtre de signalement (18/11/2026). */
  const [aSignaler, setASignaler] = useState<Message | null>(null)
  const demanderSignalement = (m: Message) => setASignaler(m)

  const demanderTransfert = (m: Message | null) => {
    if (estSensible(m)) {
      refusSensible(m)
      return
    }
    setForwardMsg(m)
  }
  const demanderPartage = (m: Message | null) => {
    if (estSensible(m)) {
      refusSensible(m)
      return
    }
    setPartageMsg(m)
  }
  /*
   * Message en cours de MODIFICATION : le champ de saisie porte son texte, et
   * « Envoyer » le remplace au lieu d'écrire un nouveau message.
   */
  const [edition, setEdition] = useState<Message | null>(null)
  /*
   * Ce que l'écran a déjà affiché et que le serveur peut encore REFUSER — une
   * horloge d'ordinateur en avance, un délai franchi pendant la saisie. On
   * garde de quoi revenir en arrière jusqu'à sa confirmation.
   */
  const modifsEnAttente = useRef(new Map<string, { content: string; editedAt?: Date }>())
  const suppressionsEnAttente = useRef(new Map<string, Message>())
  // Enregistrement vocal en cours
  const [recording, setRecording] = useState(false)
  const [recordSec, setRecordSec] = useState(0)

  const bottomRef = useRef<HTMLDivElement>(null)

  /**
   * Un echec de traduction automatique se dit UNE FOIS, en passant.
   *
   * Chaque bulle qui n'a pas pu etre traduite emet le meme signal ; l'ecrire sous
   * chacune remplissait le fil d'une ligne grise repetee, pour une information
   * qui ne varie pas. La notification disparait d'elle-meme : c'est un
   * renseignement, pas une decision a prendre.
   *
   * « Meme langue » n'entre pas ici. Ce n'est pas un echec : le message etait
   * deja lisible, il n'y avait rien a traduire, et l'annoncer reviendrait a
   * signaler un probleme la ou tout va bien.
   */
  /*
   * ⚠️ PLUS AUCUN AVIS DANS LA CONVERSATION. Il en paraissait un a CHAQUE
   * ouverture de discussion — la memoire etait remise a zero au changement de
   * conversation, si bien que le meme moteur en panne se plaignait encore et
   * encore, dix fois par jour, pour une chose que l'utilisateur ne peut pas
   * corriger depuis la.
   *
   * Un avertissement qui revient sans cesse cesse d'etre lu, et couvre ceux qui
   * comptent. La panne est desormais RETENUE et dite UNE FOIS, dans les
   * parametres de traduction — la ou l'on peut changer de moteur.
   */
  useEffect(() => {
    const surEchec = (evenement: Event) => {
      const code = (evenement as CustomEvent<{ code: keyof typeof CLE_ERREUR }>).detail?.code
      if (!code || code === "meme-langue") return
      retenirEchecTraduction(code)
    }
    window.addEventListener(EVENEMENT_ECHEC_AUTO, surEchec)
    return () => window.removeEventListener(EVENEMENT_ECHEC_AUTO, surEchec)
  }, [])
  const messagesBodyRef = useRef<HTMLDivElement>(null)

  /**
   * Pagination de l'historique, en remontant.
   *
   * `olderExhausted` retient qu'on a atteint le debut de la conversation, pour ne
   * pas redemander indefiniment une page vide. Il n'est PAS leve par une erreur
   * reseau : dans ce cas on garde la possibilite de reessayer au prochain
   * defilement. `loadingOlderRef` protege du declenchement multiple, le
   * defilement emettant des dizaines d'evenements par seconde.
   */
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [olderExhausted, setOlderExhausted] = useState(false)
  const [olderError, setOlderError] = useState(false)
  const loadingOlderRef = useRef(false)
  // Evite que les refresh/previews renvoient l'utilisateur en bas pendant sa lecture.
  const isNearBottomRef = useRef(true)
  /**
   * Premier message arrive alors qu'on ne regardait PAS le bas du fil.
   *
   * C'est la frontiere du « non lu » : tout ce qui suit est arrive pendant
   * qu'on lisait ailleurs. On ne se fie pas au compteur de la liste des
   * conversations — il vaut pour la conversation entiere, pas pour la position
   * de lecture a l'instant present.
   */
  const [frontiereNonLus, setFrontiereNonLus] = useState<string | null>(null)
  /** Le bouton n'a de sens que si l'on s'est eloigne du bas. */
  const [loinDuBas, setLoinDuBas] = useState(false)
  const lastMessageIdRef = useRef<string | null>(null)
  /** La frontiere d'ouverture ne se pose qu'une fois par conversation. */
  const frontiereOuvertureFaiteRef = useRef(false)
  const initialScrollDoneRef = useRef(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  /** Le prochain choix de fichiers vient de « Sensible » (24/10/2026). */
  const envoiSensibleRef = useRef(false)
  const attachRef = useRef<HTMLDivElement>(null)
  const typingTimer = useRef<ReturnType<typeof setTimeout>>()
  const recorderRef = useRef<MediaRecorder | null>(null)
  const recordChunksRef = useRef<Blob[]>([])
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const recordCancelledRef = useRef(false)

  // Fermeture Telegram : clic/tap hors du bouton et du menu. Le survol est géré
  // séparément pour les appareils ayant une souris.
  useEffect(() => {
    if (!showAttach) return
    const closeOutside = (event: PointerEvent) => {
      if (attachRef.current && !attachRef.current.contains(event.target as Node))
        setShowAttach(false)
    }
    // Echap ferme aussi : c'est ce que font les autres menus du depot, et un
    // menu qu'on ne peut fermer qu'a la souris exclut qui navigue au clavier.
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowAttach(false)
    }
    document.addEventListener("pointerdown", closeOutside)
    document.addEventListener("keydown", closeEscape)
    return () => {
      document.removeEventListener("pointerdown", closeOutside)
      document.removeEventListener("keydown", closeEscape)
    }
  }, [showAttach])

  /**
   * Fusionne un lot recu avec ce qui est deja affiche, au lieu de remplacer.
   *
   * Le remplacement d'origine effacait tout l'historique remonte au defilement :
   * il suffisait d'un rafraichissement — evenement temps reel, retour de
   * visibilite, resynchronisation — pour que le fil se rabatte sur sa derniere
   * page. Les messages optimistes survivent, et l'ordre chronologique est
   * retabli, un lot ancien arrivant apres un lot recent.
   */
  const fusionnerMessages = useCallback((prev: Message[], entrants: Message[]): Message[] => {
    if (entrants.length === 0) return prev
    const parId = new Map(prev.map((m) => [m.id, m]))
    for (const entrant of entrants) {
      const existant = parId.get(entrant.id)
      // Un message deja connu est mis a jour (statut, suppression), pas duplique.
      if (!existant) {
        parId.set(entrant.id, entrant)
        continue
      }
      /*
       * 🐛 UN TEXTE CONNU NE DOIT JAMAIS ETRE REMPLACE PAR DU VIDE.
       *
       * Le serveur rend `content: null` pour tout message CHIFFRE — il ne
       * peut pas faire autrement, il ne le lit pas. La fusion recopiait ce
       * vide par-dessus le texte deja dechiffre, et le message disparaissait
       * de l'ecran a la premiere trame temps reel.
       *
       * C'est exactement ce que le user a decrit : « quand Bob envoie, le
       * message d'Alice devient vide chez Alice ». Le message de Bob arrivait
       * par le temps reel, la fusion s'executait, et emportait au passage le
       * contenu de tous les messages chiffres deja affiches.
       *
       * ⚠️ LA REGLE EST GENERALE, pas propre au chiffrement : une mise a jour
       * apporte des metadonnees plus fraiches — statut, suppression — mais
       * elle n'a aucune raison de faire OUBLIER un contenu.
       */
      const fusionne = { ...existant, ...entrant }
      if (!entrant.content && existant.content) fusionne.content = existant.content
      parId.set(entrant.id, fusionne)
    }
    return [...parId.values()].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())
  }, [])

  const refreshMessages = useCallback(async () => {
    const pour = chatId
    // Ce qui arrive en temps reel PENDANT la lecture n'est pas encore dans sa
    // reponse : on ne le retire pas (voir plus bas).
    const debut = Date.now() - 5_000
    await fetchMessagesCacheFirst(
      chatId,
      // onCached : affichage instantané depuis IndexedDB (~2ms)
      (cached) => {
        if (chatIdCourant.current === pour) setMessages((prev) => fusionnerMessages(prev, cached))
      },
      // onFresh : mise à jour silencieuse avec les données réseau
      (fresh) => {
        if (chatIdCourant.current !== pour) return
        /*
         * 🐛 « UN MESSAGE SUPPRIME POUR MOI REVIENT APRES RECONNEXION » (user,
         * 27/11/2026). A la reconnexion, l'archive chiffree remet TOUS les
         * messages archives dans le cache local, ceux qu'on avait supprimes
         * pour soi compris — l'archive ne connait pas ce masquage. Le serveur,
         * lui, ne les sert plus ; mais la fusion gardait la copie du cache.
         *
         * 🔴 LE SERVEUR FAIT FOI SUR CE QUI EXISTE POUR MOI. Dans la fenetre
         * qu'il vient de servir — depuis son plus ancien message, ou depuis
         * toujours s'il a tout servi —, ce qu'il ne renvoie pas est retire de
         * l'ecran et du cache : message supprime pour moi, conversation
         * supprimee pour moi. Restent les envois en cours (« tmp- »,
         * « sending », « failed ») et ce qui est arrive pendant la lecture.
         */
        const servis = new Set(fresh.map((m) => m.id))
        const depuis =
          fresh.length < INITIAL_PAGE_SIZE
            ? -Infinity
            : Math.min(...fresh.map((m) => m.timestamp.getTime()))
        const disparus = new Set<string>()
        setMessages((prev) =>
          fusionnerMessages(prev, fresh).filter((m) => {
            const t = m.timestamp.getTime()
            const garde =
              servis.has(m.id) ||
              m.id.startsWith("tmp") ||
              m.status === "sending" ||
              m.status === "failed" ||
              t < depuis ||
              t >= debut
            if (!garde) disparus.add(m.id)
            return garde
          })
        )
        queueMicrotask(() => {
          for (const id of disparus) void removeMessageFromCache(id)
        })
      },
      // Plus membre : la zone de saisie laisse la place à une phrase.
      (d) => {
        if (chatIdCourant.current === pour) setDepart(d)
      },
    )
  }, [chatId, fusionnerMessages])

  /*
   * REDONNE SON APERCU A CHAQUE MEDIA QUI ATTEND LE RESEAU.
   *
   * 🔴 UNE URL `blob:` NE SURVIT PAS AU RECHARGEMENT DE LA PAGE. La bulle en
   * attente relue depuis le cache portait donc une adresse morte : image brisee,
   * lecteur video vide — alors que le fichier, lui, est bien range en base
   * locale et partira des le retour du reseau. On refabrique les URL a partir
   * des octets.
   *
   * ⚠️ LIBEREES AU DEMONTAGE. Chacune retient son fichier en memoire tant
   * qu'elle vit : ouvrir et fermer dix fois la meme conversation en retiendrait
   * dix copies, et une video en pese plusieurs dizaines.
   */
  useEffect(() => {
    let annule = false
    const liberees: string[] = []

    void apercusMediasEnAttente(chatId).then((apercus) => {
      if (annule || apercus.size === 0) {
        apercus.forEach((a) => URL.revokeObjectURL(a.url))
        return
      }
      apercus.forEach((a) => liberees.push(a.url))
      setMessages((prev) =>
        prev.map((m) => {
          const a = apercus.get(m.id)
          // Ne touche qu'aux bulles SANS apercu : dans la session ou le fichier
          // a ete choisi, l'URL d'origine est encore vivante et deja affichee.
          // C'est apres un rechargement qu'elle manque.
          if (!a || m.mediaUrl) return m
          return {
            ...m,
            mediaUrl: a.url,
            mediaMime: m.mediaMime ?? a.mime,
            fileName: m.fileName ?? a.nom,
            durationMs: m.durationMs ?? a.durationMs,
          }
        })
      )
    })

    return () => {
      annule = true
      for (const url of liberees) {
        try {
          URL.revokeObjectURL(url)
        } catch {
          /* deja libere */
        }
      }
    }
  }, [chatId])

  // Evenements d'appel de cette conversation (pastilles dans le fil).
  const refreshCallEvents = useCallback(async () => {
    try {
      setCallEvents(await fetchCallsForConversation(chatId))
    } catch {
      // non bloquant : le fil de messages reste utilisable sans l'historique d'appels
    }
  }, [chatId])

  useEffect(() => {
    if (!chat) return

    if (fallbackContact) {
      ensureDirectConversation(fallbackContact)
    }
    if (fallbackGroup) {
      ensureGroupConversation(fallbackGroup)
    }

    let cancelled = false

    // Nouvelle conversation : le fil et sa pagination repartent de zero. Ce vidage
    // etait implicite tant que les lots remplacaient la liste ; la fusion l'exige
    // desormais, sinon deux discussions se melangeraient.
    setMessages([])
    setDepart(null)
    setOlderExhausted(false)
    setOlderError(false)

    // Charge l'historique initial via GET /api/chats/{id}/messages
    void refreshMessages().catch((err) => {
      // eslint-disable-next-line no-console
      console.warn("[chat] fetchMessages a echoue", err)
      if (!cancelled) setMessages([])
    })
    void refreshCallEvents()


  // Temps reel : abonnement aux nouveaux messages de la conversation
    const myId = getMyUserId()
    // Correspondant d'une conversation directe : sert a filtrer les evenements
    // de presence, qui sont diffuses toutes conversations confondues.
    const peerUserId = chat?.isGroup
      ? null
      : (chat?.membersInfo?.find((member) => member.id !== myId)?.id ?? null)
    // isOnline vient de GET /api/conversations. On ne seme que le "en ligne" :
    // un false peut aussi signifier "presence masquee", auquel cas le repli sur
    // l'activite reelle reste plus juste.
    if (!chat?.isGroup && chat?.online) setPeerPresence(true)
    // Et sa derniere connexion, pour avoir quelque chose a ecrire tout de
    // suite si elle est absente — sans attendre une trame temps reel.
    if (!chat?.isGroup && peerUserId) {
      const vuA = chat?.membersInfo?.find((membre) => membre.id === peerUserId)?.lastSeen
      const quand = typeof vuA === "string" ? Date.parse(vuA) : NaN
      if (Number.isFinite(quand)) setPeerLastSeen(quand)
    }

    /*
     * LA SONNETTE DES FILS CHIFFRES.
     *
     * 🔴 ON RELIT LE FIL AU LIEU DE FABRIQUER LA BULLE. La trame ne porte ni
     * la ligne du message ni son texte — elle ne porte RIEN, exprès. Il faut
     * donc aller chercher les deux, et `refreshMessages` fait deja exactement
     * ça : il relit le fil ET releve les enveloppes en passant.
     *
     * ⚠️ C'EST LE MEME CHEMIN QUE CELUI QUI MARCHAIT DEJA. Avant ce correctif,
     * le message finissait par apparaitre — quand le destinataire ecrivait a
     * son tour, ce qui rafraichissait le fil. On ne change donc pas la façon
     * dont le message arrive, seulement le MOMENT : maintenant, au lieu de
     * quand la personne veut bien agir.
     */
    /*
     * La clé de CE groupe vient d'arriver (lot 7) : les bulles « en attente de
     * la clé » se rouvrent sans qu'on ait à quitter le fil.
     */
    const unsubscribeTrousseau = subscribeToTrousseau((convId) => {
      if (cancelled || convId !== chatId) return
      void refreshMessages().catch(() => undefined)
    })

    // Retiré de CE groupe à l'instant : on redemande le fil, le serveur dit
    // `PLUS_MEMBRE` et qui m'a retiré.
    const unsubscribeRetire = subscribeToGroupeRetire((convId) => {
      if (cancelled || convId !== chatId) return
      void refreshMessages().catch(() => undefined)
    })

    const unsubscribeSonnette = subscribeToE2eeArrivee(chatId, () => {
      if (cancelled) return
      void refreshMessages()
        .then(() => {
          /*
           * 🔴 « J'AI LU » PART AUSSI POUR UN MESSAGE CHIFFRÉ.
           *
           * 🐛 SEUL L'ÉVÉNEMENT TEMPS RÉEL ORDINAIRE ENVOYAIT L'ACCUSÉ DE
           * LECTURE. Un message chiffré n'arrive jamais par lui (sa route REST
           * ne diffuse rien) : il arrive par cette sonnette. Le fil ouvert
           * affichait donc le message sans jamais le dire lu, et l'expéditeur
           * restait sur la coche grise (signalé le 29/09/2026 : « l'état du
           * message chiffré lu n'est pas affiché par le mobile »). Prouvé par
           * `scripts/e2ee-lu.mjs`.
           *
           * ⚠️ APRÈS LA RELÈVE, pas avant : on ne dit lu que ce qui est affiché.
           * Même règle que le mobile (`chat_screen.dart`, après
           * `fusionnerReleve`).
           */
          if (!cancelled) void markChatAsRead(chatId)
        })
        .catch(() => {
          // Le reseau a bronche : les enveloppes attendent, la prochaine
          // ouverture du fil les relevera. Rien n'est perdu.
        })
    })

    const unsubscribeMessages = subscribeToConversation(chatId, (recu, tempId) => {
      if (cancelled) return
      /*
       * 🔴 DANS UN FIL CHIFFRÉ, UN TEXTE ARRIVÉ EN CLAIR NE S'AFFICHE PAS.
       *
       * Le serveur refuse tout texte en clair dans un fil chiffré ; un texte qui
       * arrive quand même ne peut venir que de lui — erreur ou interposition.
       * 🐛 Il s'affichait comme les autres, sous la bannière « chiffré ».
       * Prouvé par `scripts/e2ee-etat-memorise.mjs` ④ le 28/09/2026.
       *
       * ⚠️ ON LE TRAITE COMME UN MESSAGE SANS CONTENU : la relève ira chercher
       * son enveloppe, s'il en a une, et c'est elle seule qui fait foi.
       * ⚠️ LE TEXTE SEULEMENT : les avis système portent un contenu légitime.
       */
      const message =
        estChiffree(chatId) && recu.type === "TEXT" && (recu.content ?? "") !== ""
          ? { ...recu, content: "" }
          : recu
      if (message !== recu) {
        console.warn(`[e2ee] texte en clair reçu dans un fil chiffré (${recu.id.slice(0, 8)}) — écarté.`)
      }
      const incoming = toFrontMessage(message, myId)
      // Persiste le message entrant en IndexedDB
      void persistIncomingWsMessage(message)

      /*
       * 🐛 « LE MESSAGE N'ARRIVE PAS INSTANTANEMENT ».
       *
       * Le temps reel transporte la LIGNE du message, pas son contenu — qui
       * pour un fil chiffre vit dans une enveloppe, relevee separement. Le
       * destinataire voyait donc arriver une bulle VIDE, et n'en decouvrait le
       * texte qu'au prochain rafraichissement du fil, c'est-a-dire quand il
       * ecrivait lui-meme.
       *
       * ⚠️ LA TRAME SERT DE SONNETTE. On ne change rien a `ws-server.mjs` — il
       * n'a pas a connaitre le chiffrement : on se contente de relever quand
       * il nous previent que quelque chose est arrive.
       *
       * ⚠️ SEULEMENT SUR UN FIL CHIFFRE, et seulement quand le contenu manque :
       * partout ailleurs la trame porte deja le texte, et relever serait un
       * aller-retour pour rien.
       *
       * 🐛 CE CHEMIN NE RANGEAIT RIEN : le texte relevé ici n'allait que dans
       * l'état de l'écran. Au rechargement suivant, l'enveloppe étant déjà
       * acquittée, le message redevenait « indisponible ». `releverEtRanger`
       * range tout — ce fil comme les autres — avant d'acquitter.
       */
      if (!incoming.content && estChiffree(chatId)) {
        void releverEtRanger().then((clairs) => {
          /*
           * 🔁 AUCUNE ENVELOPPE POUR CE MESSAGE ICI (04/12/2026) : il a été
           * chiffré avant que ce navigateur s'inscrive. On le réclame à
           * l'expéditeur — demande groupée et retardée, voir `e2ee-renvois.ts`.
           */
          if (
            !cancelled &&
            incoming.senderId !== getMyUserId() &&
            chargePour(clairs, incoming.id, incoming.senderId, chatId) === undefined
          ) {
            demanderRenvoisBientot()
          }
          if (cancelled || clairs.size === 0) return
          setMessages((prev) =>
            prev.map((m) => {
              // ⚠️ Seulement la ligne de CET expéditeur, dans CE fil : voir `clairPour`.
              const recu = chargePour(clairs, m.id, m.senderId, chatId)
              if (recu === undefined) return m
              return recu.media
                ? { ...m, content: recu.texte, mediaChiffre: recu.media }
                : { ...m, content: recu.texte }
            }),
          )
        })
      }
      setMessages((prev) => {
        if (prev.some((m) => m.id === incoming.id)) {
          // Deja affiche : il reste peut-etre sa bulle d'attente a retirer.
          return tempId ? prev.filter((m) => m.id !== tempId) : prev
        }
        /*
         * 🔴 LA BULLE D'ATTENTE CEDE SA PLACE, elle ne s'ajoute pas a cote.
         *
         * Un media envoye hors ligne part tout seul au retour du reseau, souvent
         * bien apres — parfois apres un rechargement de la page. Le serveur le
         * confirme alors par cette voie, en rappelant le `tempId` de la bulle
         * affichee. Sans ce remplacement, l'ecran montrerait DEUX FOIS le meme
         * media : une copie confirmee, et une copie qui tourne pour toujours.
         *
         * ⚠️ L'HORODATAGE DE LA BULLE EST CONSERVE. Le message doit rester a sa
         * place dans le fil — celle du moment ou on l'a ecrit — et non sauter en
         * bas de la conversation a l'heure ou le reseau est revenu.
         */
        if (tempId) {
          const attente = prev.find((m) => m.id === tempId)
          if (attente) {
            if (attente.mediaUrl?.startsWith("blob:") && incoming.mediaUrl) {
              try {
                URL.revokeObjectURL(attente.mediaUrl)
              } catch {
                /* deja libere */
              }
            }
            return prev.map((m) =>
              m.id === tempId
                ? {
                    ...incoming,
                    timestamp: attente.timestamp,
                    // Le serveur fait foi ; l'apercu local ne sert que s'il n'a
                    // pas renvoye d'URL.
                    mediaUrl: incoming.mediaUrl || attente.mediaUrl,
                    mediaMime: incoming.mediaMime || attente.mediaMime,
                    fileName: incoming.fileName || attente.fileName,
                    fileSize: incoming.fileSize || attente.fileSize,
                    durationMs: incoming.durationMs ?? attente.durationMs,
                  }
                : m
            )
          }
        }
        return [...prev, incoming]
      })
      if (incoming.senderId !== "me") {
        setLastPeerActivity(Date.now())
        void markChatAsRead(chatId)
      }
    })

    // Abonnement aux evenements "en train d'ecrire"
    // Un filet par personne : si son « stop » n'arrive pas, on l'efface apres 6 s.
    const filetsFrappe = new Map<string, ReturnType<typeof setTimeout>>()
    const unsubscribeTyping = subscribeToTyping(chatId, (event) => {
      if (cancelled) return
      // Ignore ses propres evenements
      if (myId && event.userId === myId) return
      setLastPeerActivity(Date.now())
      const qui = typeof event.userId === "string" ? event.userId : ""
      const avant = filetsFrappe.get(qui)
      if (avant) clearTimeout(avant)
      filetsFrappe.delete(qui)
      if (event.isTyping) {
        filetsFrappe.set(
          qui,
          setTimeout(() => {
            filetsFrappe.delete(qui)
            setEcrivent((l) => l.filter((x) => x !== qui))
          }, 6000)
        )
        setEcrivent((l) => [...l.filter((x) => x !== qui), qui])
      } else {
        setEcrivent((l) => l.filter((x) => x !== qui))
      }
    })

    // Abonnement aux accuses de lecture : l'autre a ouvert la conversation,
    // tous nos messages envoyes passent en "lu".
    // Les epingles courants, a l'ouverture. Les trames ne racontent que la suite.
    void fetchPinnedMessages(chatId)
      .then((liste) => {
        if (!cancelled) setMessagesEpingles(liste.map((m) => m.id))
      })
      .catch(() => undefined)

    const unsubscribeEpingle = subscribeToMessagePinned(chatId, (event) => {
      if (cancelled) return
      // Une liste VIDE est une valeur valide — c'est le detachement du dernier.
      // La refuser laisserait le bandeau en place chez tous les autres.
      setMessagesEpingles(event.messageIds)
    })

    const unsubscribeStatus = subscribeToStatus(chatId, (event) => {
      if (cancelled) return
      if (myId && event.readBy === myId) return // c'est nous qui avons lu
      setLastPeerActivity(Date.now())
      // Jusqu'ou CE membre a lu. C'est ce qui alimente le compteur en groupe.
      const quand = event.at
      if (quand !== undefined) {
        setLecturesParMembre((prev) =>
          (prev[event.readBy] ?? 0) >= quand ? prev : { ...prev, [event.readBy]: quand }
        )
      }
      // ⚠️ « En cours » est marqué lu, et c'est voulu : le destinataire peut
      // lire avant que le serveur nous ait répondu (voir `statutFusionne`). Un
      // message en ÉCHEC, lui, n'est jamais parti.
      setMessages((prev) =>
        prev.map((m) =>
          m.senderId === "me" && m.status !== "read" && m.status !== "failed"
            ? { ...m, status: "read" }
            : m,
        )
      )
    })

    /*
     * « Distribué » pour un message chiffré (backend d443124).
     *
     * ⚠️ L'ÉTAT PEUT PRÉCÉDER SON MESSAGE : la bulle porte encore son
     * identifiant provisoire tant que le serveur n'a pas répondu. On le garde
     * alors de côté ; `envoyerEnFond` l'appliquera au remplacement.
     */
    const unsubscribeDistribue = subscribeToDistribue(chatId, (messageId) => {
      if (cancelled) return
      setMessages((prev) => {
        if (!prev.some((m) => m.id === messageId)) {
          statutsEnAvanceRef.current.set(messageId, "delivered")
          return prev
        }
        return prev.map((m) =>
          m.id === messageId ? { ...m, status: statutFusionne(m.status, "delivered") } : m,
        )
      })
    })

    // Abonnement a la presence du correspondant (conversation directe).
    const unsubscribePresence = subscribeToPresence((event) => {
      if (cancelled) return
      if (event.userId !== peerUserId) return
      setPeerPresence(event.isOnline)
      if (event.isOnline) setLastPeerActivity(Date.now())
      // Le serveur ne joint `lastSeen` qu'aux absents : c'est exactement
      // l'instant ou l'ecran doit passer de « en ligne » a « vu il y a… ».
      else if (event.lastSeen !== null) setPeerLastSeen(event.lastSeen)
    })

    // Vue unique ouverte ou effacee : la pastille suit. « Ouverte » ne vaut que
    // pour MES envois, ou si c'est moi qui ai ouvert depuis le telephone.
    const unsubscribeVueUnique = subscribeToVueUnique(chatId, (event) => {
      if (cancelled) return
      const moi = getMyUserId()
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== event.messageId) return m
          if (event.efface) return { ...m, vueUniqueEffacee: true }
          if (m.senderId === "me" || event.userId === moi) return { ...m, vueUniqueOuverte: true }
          return m
        })
      )
    })

    // Abonnement aux suppressions de messages (pour moi / pour tous)
    const unsubscribeDeleted = subscribeToMessageDeleted(chatId, (event) => {
      if (cancelled) return
      suppressionsEnAttente.current.delete(event.messageId)
      // BANDEAU FANTOME : supprimer un message ne detache pas l'epingle cote
      // serveur — `handleDeleteMessage` ne touche pas `pinnedMessageId`. Sans
      // cette ligne, le bandeau resterait sur un message qui n'existe plus, et
      // le clic ne menerait nulle part. Le mobile porte ce defaut ; on ne
      // l'herite pas.
      setMessagesEpingles((actuels) => actuels.filter((id) => id !== event.messageId))
      // Supprime aussi du cache IndexedDB
      void removeMessageFromDB(event.messageId)
      setMessages((prev) => {
        // Les traductions sont rangees sous l'empreinte du TEXTE : une fois le
        // contenu efface de l'etat, plus rien ne permet de les retrouver. C'est
        // donc ici, et nulle part ailleurs, qu'elles doivent partir. L'appel est
        // idempotent : une double invocation ne coute rien.
        const supprime = prev.find((m) => m.id === event.messageId)
        if (supprime?.content) void oublierTraductionsDuTexte(supprime.content)
        return event.scope === "me"
          ? prev.filter((m) => m.id !== event.messageId)
          : prev.map((m) =>
              m.id === event.messageId
                ? { ...m, isDeleted: true, content: "", mediaUrl: undefined }
                : m
            )
      })
    })

    // Abonnement aux EDITIONS de messages.
    //
    // Le serveur diffuse `message_edited` a tous les participants depuis
    // toujours, et le mobile le traite ; c'est le web qui ne l'ecoutait pas. Un
    // message modifie gardait donc son ancien texte jusqu'a ce qu'on rouvre la
    // conversation — le fameux « il faut rafraichir pour voir la modification ».
    /*
     * LE SERVEUR REFUSE une modification ou une suppression que l'écran a
     * déjà affichée : délai dépassé selon SON horloge. On remet l'état d'avant
     * et on le dit — sinon le message dirait une chose à son auteur et une
     * autre à ses lecteurs.
     */
    const unsubscribeRefus = subscribeToRefusMessage(({ code, messageId }) => {
      if (cancelled) return
      const avant = modifsEnAttente.current.get(messageId)
      if (avant) {
        modifsEnAttente.current.delete(messageId)
        revenirAvantModification(messageId, avant)
        error(code === DELAI_MODIFICATION_DEPASSE ? t("msg_modif_trop_tard") : t("msg_modif_echec"))
      }
      const supprime = suppressionsEnAttente.current.get(messageId)
      if (supprime) {
        suppressionsEnAttente.current.delete(messageId)
        setMessages((prev) => prev.map((m) => (m.id === messageId ? supprime : m)))
        if (code === DELAI_SUPPRESSION_DEPASSE) error(t("msg_suppr_trop_tard"))
      }
    })

    const unsubscribeEdited = subscribeToMessageEdited(chatId, (event) => {
      if (cancelled) return
      // Le serveur a enregistré : plus rien à défaire.
      modifsEnAttente.current.delete(event.messageId)

      // Le cache IndexedDB doit suivre, sinon le cache-first repeint l'ancien
      // texte au rechargement suivant avant que le reseau ne le corrige.
      void applyMessageEditToCache(chatId, event.messageId, event.content, event.editedAt)

      setMessages((prev) => {
        const ancien = prev.find((m) => m.id === event.messageId)
        if (!ancien) return prev

        // Meme raison qu'a la suppression : les traductions sont rangees sous
        // l'empreinte du TEXTE. Celle de l'ancien contenu ne correspond plus a
        // rien d'affiche et deviendrait introuvable une fois l'etat remplace —
        // pire, une traduction perimee pourrait etre reservie pour un texte qui
        // a change de sens. On l'oublie AVANT de poser le nouveau contenu.
        if (ancien.content && ancien.content !== event.content) {
          void oublierTraductionsDuTexte(ancien.content)
        }

        return prev.map((m) =>
          m.id === event.messageId
            ? { ...m, content: event.content, editedAt: event.editedAt }
            : m
        )
      })
    })

    const unsubscribeReaction = subscribeToReaction(chatId, ({ messageId, userId, emoji }) => {
      if (cancelled) return
      void applyReactionToCache(chatId, messageId, userId, emoji)
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, reactions: avecReaction(m.reactions, userId, emoji) } : m
        )
      )
    })

    // Apres une coupure du WebSocket, on recharge l'historique pour rattraper
    // les messages arrives pendant la deconnexion.
    // Après reconnexion WS : delta sync — on ne recharge que les messages
    // plus récents que le dernier connu (au lieu de tout recharger).
    const unsubscribeConnected = subscribeToWsConnected(() => {
      if (cancelled) return
      /*
       * 🔴 ON OUBLIE LA PRESENCE QU'ON CROYAIT CONNAITRE (13/12/2026).
       *
       * `peerPresence` ne passait JAMAIS de vrai a faux tout seul : seule une
       * trame `presence: 0` pouvait l'eteindre. Or si le correspondant est
       * parti pendant que NOTRE socket etait tombee, cette trame est partie
       * dans le vide — un evenement temps reel n'est jamais rejoue. « En
       * ligne » restait donc affiche pour le reste de la session, et le repli
       * sur l'activite recente, qui expire au bout de 2 minutes, n'etait meme
       * plus consulte (`peerPresence ?? repli` court-circuite des que la
       * valeur de gauche existe).
       *
       * `null` remet « je ne sais pas » : le repli redevient actif, et le
       * serveur redit la verite dans la foulee — son instantane de reconnexion
       * annonce desormais AUSSI les absents.
       */
      setPeerPresence(null)
      void refreshMessages().catch(() => undefined)
      void markChatAsRead(chatId)
    })

    // Filet de securite : si le WebSocket de L'AUTRE participant est degrade
    // (4G capricieuse), ses messages partent en REST sans diffusion temps reel.
    // On resynchronise donc la conversation ouverte toutes les 10 s (onglet
    // visible uniquement) pour que rien ne reste bloque.
    // Intervalle augmenté de 10s → 30s car le cache IndexedDB est fiable
    // et le WebSocket gère les messages temps réel
    const pollId = setInterval(() => {
      if (cancelled || document.hidden) return
      void refreshMessages().catch(() => undefined)
      void refreshCallEvents()
    }, 30_000)

    // Quand on ouvre la conv, on marque tout comme lu
    void markChatAsRead(chatId)

    return () => {
      cancelled = true
      unsubscribeMessages()
      unsubscribeSonnette()
      unsubscribeTrousseau()
      unsubscribeRetire()
      unsubscribeTyping()
      unsubscribeStatus()
      unsubscribeDistribue()
      unsubscribeEpingle()
      unsubscribePresence()
      unsubscribeDeleted()
      unsubscribeVueUnique()
      unsubscribeEdited()
      unsubscribeReaction()
      unsubscribeRefus()
      unsubscribeConnected()
      clearInterval(pollId)
      for (const filet of filetsFrappe.values()) clearTimeout(filet)
      filetsFrappe.clear()
      setEcrivent([])
    }
  }, [chat, chatId, refreshMessages, refreshCallEvents, fallbackContact, fallbackGroup])

  useEffect(() => {
    if (!chat || messages.length === 0) return

    syncConversationFromMessages(
      {
        id: chat.id,
        name: chat.name,
        initials: chat.initials,
        colorIdx: chat.colorIdx,
        online: chat.online,
        isGroup: chat.isGroup,
        members: chat.members,
      },
      messages
    )
  }, [chat, messages])

  /*
   * LA VUE SUIT TOUJOURS LE DERNIER MESSAGE (demande du user, 28/11/2026).
   *
   * Avant, la descente etait conditionnee a « etre deja en bas ». Deux
   * consequences, toutes deux signalees :
   *
   *  - À L'ENVOI : qui ecrivait depuis un peu plus haut dans le fil ne voyait
   *    pas partir son propre message. Il restait a l'ecran precedent, sans
   *    aucun signe que l'envoi avait eu lieu.
   *  - À LA RECEPTION : le message arrive restait hors de vue. Seule une
   *    frontiere « non lus » le signalait, plus haut, a un endroit que
   *    personne ne regarde.
   *
   * Desormais tout nouveau dernier message amene la vue en bas, sans
   * condition. Le chargement des apercus, lui, ne deplace toujours personne :
   * il ne change pas le dernier message, et cet effet ne se declenche donc pas.
   *
   * ⚠️ CE QUE CELA COUTE, ET C'EST VOULU : quelqu'un qui relit une vieille
   * partie de la conversation est ramene en bas des qu'un message arrive. La
   * frontiere « non lus » reste posee au-dessus pour qu'il puisse retrouver ou
   * il en etait.
   *
   * La descente est INSTANTANEE quand on venait de loin : une animation sur
   * plusieurs ecrans de hauteur n'est pas lisible, et elle retarde ce qu'on
   * cherche justement a montrer.
   */
  useEffect(() => {
    if (messages.length === 0) return
    const dernier = messages[messages.length - 1]
    const newestId = dernier?.id ?? null
    if (!initialScrollDoneRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: "auto" })
      initialScrollDoneRef.current = true
    } else if (newestId !== lastMessageIdRef.current) {
      const loin = !isNearBottomRef.current
      /*
       * DIRECTEMENT EN BAS (05/12/2026, demande du user), sans animation : une
       * descente animee envoyait des evenements de defilement « loin du bas »
       * qui coupaient l'ancrage en cours de route, et l'on s'arretait au-dessus
       * du message. L'ancrage est rearme : si le message porte une image ou un
       * apercu, dont la hauteur arrive apres, le fil se recolle au vrai bas
       * jusqu'au prochain geste de l'utilisateur.
       */
      ancrageInitialRef.current = true
      const corps = messagesBodyRef.current
      if (corps) corps.scrollTop = corps.scrollHeight
      else bottomRef.current?.scrollIntoView({ behavior: "auto" })
      // La frontiere se pose une seule fois, sur le PREMIER de la salve — et
      // jamais pour mes propres envois : rien n'est « non lu » dans ce que
      // je viens d'ecrire.
      if (loin && dernier?.senderId !== "me") {
        setFrontiereNonLus((actuelle) => actuelle ?? newestId)
      }
      // On est en bas : l'etat le dit tout de suite, sans attendre l'evenement
      // de defilement que le navigateur enverra apres l'animation.
      isNearBottomRef.current = true
    }
    lastMessageIdRef.current = newestId
  }, [messages])

  /**
   * ON RESTE COLLE AU BAS TANT QUE LE FIL GRANDIT.
   *
   * Le calage initial ne se faisait qu'UNE FOIS, au premier rendu — et a cet
   * instant les images, les apercus de lien, les cartes et les fiches de
   * document n'ont pas encore leur hauteur. On se posait donc sur un bas qui
   * n'etait pas le vrai : le contenu grandissait ensuite, et l'on se retrouvait
   * loin au-dessus du dernier message, oblige de defiler vers le bas alors
   * qu'on n'avait rien manque.
   *
   * L'observateur de taille recolle au bas a chaque fois que le contenu
   * s'agrandit, jusqu'a ce que l'utilisateur touche lui-meme au defilement.
   * C'est lui qui decide d'arreter, pas un delai devine : une image lente sur
   * un reseau lent depasserait n'importe quelle duree qu'on aurait fixee.
   */
  const ancrageInitialRef = useRef(true)
  useEffect(() => {
    const corps = messagesBodyRef.current
    if (!corps || typeof ResizeObserver === "undefined") return
    const observateur = new ResizeObserver(() => {
      if (!ancrageInitialRef.current) return
      // `scrollTop` plutot que `scrollIntoView` : on est deja en bas, il s'agit
      // de RESTER colle, pas d'y aller — et un defilement anime a chaque image
      // chargee donnerait une page qui tressaute.
      corps.scrollTop = corps.scrollHeight
    })
    observateur.observe(corps)
    for (const enfant of Array.from(corps.children)) observateur.observe(enfant)
    return () => observateur.disconnect()
  }, [chatId, messages.length])

  // Chaque conversation possède son propre chargement initial.
  useEffect(() => {
    ancrageInitialRef.current = true
    initialScrollDoneRef.current = false
    lastMessageIdRef.current = null
    isNearBottomRef.current = true
    frontiereOuvertureFaiteRef.current = false
    setFrontiereNonLus(null)
    setLoinDuBas(false)
  }, [chatId])

  /**
   * Reprise de lecture a l'ouverture.
   *
   * Le compteur de la conversation dit combien de messages sont arrives depuis
   * la derniere visite : on remonte le fil d'autant, on pose la frontiere sur
   * le premier d'entre eux et on ouvre la conversation LA, pas tout en bas.
   * Sans cela, la frontiere n'existerait que pour les messages arrives sous les
   * yeux — le cas le plus rare — et on rouvrirait toujours au dernier message
   * en ayant saute ceux qu'on n'a pas lus.
   *
   * On ne compte que les messages RECUS : le compteur du serveur ignore les
   * notres, et melanger les deux decalerait la frontiere vers le bas.
   */
  useEffect(() => {
    if (frontiereOuvertureFaiteRef.current || !initialScrollDoneRef.current) return
    const nonLus = backendChat?.unread ?? 0
    if (nonLus <= 0 || messages.length === 0) return
    frontiereOuvertureFaiteRef.current = true

    let restants = nonLus
    let premier: string | null = null
    for (let i = messages.length - 1; i >= 0 && restants > 0; i--) {
      if (messages[i].senderId === "me") continue
      restants -= 1
      premier = messages[i].id
    }
    if (!premier) return

    setFrontiereNonLus(premier)
    // L'ANCRAGE AU BAS S'ARRETE ICI. Il sert a compenser les images qui
    // arrivent quand on ouvre sur le dernier message ; mais des qu'il y a du
    // non-lu, la place voulue est la FRONTIERE, pas le bas. Sans cette ligne,
    // l'observateur de taille ramenerait le fil au bas a la premiere image
    // chargee, et la reprise de lecture serait perdue.
    ancrageInitialRef.current = false
    // Un tour de boucle pour laisser le separateur entrer dans le DOM : il
    // n'existe pas encore au moment ou l'on demande le defilement.
    requestAnimationFrame(() => {
      messagesBodyRef.current
        ?.querySelector('[data-separateur-non-lus="1"]')
        ?.scrollIntoView({ behavior: "auto", block: "center" })
    })
  }, [backendChat, messages])

  /**
   * Le separateur s'efface tout seul huit secondes apres qu'on a rejoint le bas.
   *
   * Il repond a « ou en etais-je ? » — une fois la reponse lue, il n'est plus
   * qu'une ligne de plus dans le fil. On ne l'efface pas des l'arrivee en bas :
   * il faut le temps de le voir passer.
   */
  useEffect(() => {
    if (frontiereNonLus === null || loinDuBas) return
    const minuteur = setTimeout(() => setFrontiereNonLus(null), 8000)
    return () => clearTimeout(minuteur)
  }, [frontiereNonLus, loinDuBas])

  /**
   * Nombre de messages sous la frontiere. Sert le badge du bouton : « revenir
   * en bas » et « il y a 3 messages non lus » ne demandent pas le meme geste.
   */
  const nbNonLus = useMemo(() => {
    if (!frontiereNonLus) return 0
    const index = messages.findIndex((m) => m.id === frontiereNonLus)
    return index === -1 ? 0 : messages.length - index
  }, [messages, frontiereNonLus])

  /**
   * Retour au premier non-lu s'il y en a un, au dernier message sinon.
   *
   * L'ordre compte : quelqu'un qui remonte le fil veut reprendre la ou il s'est
   * arrete, pas sauter la fin qu'il n'a pas lue.
   */
  const revenirEnBas = () => {
    const corps = messagesBodyRef.current
    const cible = frontiereNonLus ? corps?.querySelector('[data-separateur-non-lus="1"]') : null
    // Si la frontiere est deja sous les yeux, y sauter ne bougerait rien : le
    // geste suivant attendu est d'aller au bout. Un seul bouton, deux etapes.
    if (cible && corps) {
      const zone = corps.getBoundingClientRect()
      const ligne = cible.getBoundingClientRect()
      const dejaVisible = ligne.bottom > zone.top && ligne.top < zone.bottom
      if (!dejaVisible) {
        cible.scrollIntoView({ behavior: "smooth", block: "center" })
        return
      }
    }
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }

  /**
   * Charge la page precedente et la prepose au fil, en conservant la position de
   * lecture : sans compensation, inserer du contenu au-dessus ferait sauter la
   * vue de la hauteur ajoutee, et l'utilisateur perdrait le message qu'il lisait.
   */
  const loadOlderMessages = useCallback(async () => {
    const body = messagesBodyRef.current
    if (!body || loadingOlderRef.current || olderExhausted) return

    // Le curseur est l'identifiant du plus ancien message REEL : un message
    // optimiste (tmp-) n'existe pas encore pour le serveur.
    const oldest = messages.find((m) => !m.id.startsWith("tmp-"))
    if (!oldest) return

    loadingOlderRef.current = true
    setLoadingOlder(true)
    setOlderError(false)
    const hauteurAvant = body.scrollHeight
    const positionAvant = body.scrollTop

    try {
      const pour = chatId
      const older = await fetchOlderMessages(chatId, oldest.id)
      // Page d'une conversation qu'on a quittée : voir `chatIdCourant`.
      if (chatIdCourant.current !== pour) return
      if (older.length === 0) {
        setOlderExhausted(true)
        return
      }
      setMessages((prev) => {
        // Dedoublonnage par identifiant : un message deja present ne doit pas
        // reapparaitre, le backend pouvant renvoyer une page qui chevauche.
        const connus = new Set(prev.map((m) => m.id))
        const nouveaux = older.filter((m) => !connus.has(m.id))
        if (nouveaux.length === 0) {
          setOlderExhausted(true)
          return prev
        }
        return [...nouveaux, ...prev]
      })
      // Apres le rendu, on rend a la vue la hauteur qu'elle a gagnee.
      requestAnimationFrame(() => {
        const apres = messagesBodyRef.current
        if (apres) apres.scrollTop = positionAvant + (apres.scrollHeight - hauteurAvant)
      })
    } catch {
      // Reseau en defaut : on ne declare pas l'historique epuise, et on affiche
      // de quoi reessayer.
      setOlderError(true)
    } finally {
      loadingOlderRef.current = false
      setLoadingOlder(false)
    }
  }, [chatId, messages, olderExhausted])

  /** Distance au haut du fil a partir de laquelle on precharge la page suivante. */
  const OLDER_LOAD_THRESHOLD_PX = 240

  const handleMessagesScroll = () => {
    const body = messagesBodyRef.current
    if (!body) return
    const distanceDuBas = body.scrollHeight - body.scrollTop - body.clientHeight
    // Des qu'on s'eloigne du bas, l'ancrage automatique s'arrete : c'est le
    // geste de l'utilisateur qui y met fin, et lui seul. Tant qu'il reste au
    // bas, le fil continue de se recoller pendant que les images arrivent.
    if (distanceDuBas > 100) ancrageInitialRef.current = false
    isNearBottomRef.current = distanceDuBas < 100
    // 240 px : au-dela, le bas n'est plus a portee de regard, le bouton se
    // justifie. En deca il ferait doublon avec un simple coup de molette.
    setLoinDuBas(distanceDuBas > 240)
    // Meme seuil que le mobile (chat_screen.dart) : le chargement part avant que
    // l'utilisateur ne touche le haut, pour qu'il ne voie pas d'attente.
    if (body.scrollTop <= OLDER_LOAD_THRESHOLD_PX) void loadOlderMessages()
  }

  // Reevalue la presence toutes les 30 s : pour faire expirer le "En ligne",
  // et pour que « vu il y a 5 min » devienne « vu il y a 6 min » sans qu'il
  // faille rouvrir la conversation.
  useEffect(() => {
    if (lastPeerActivity === null && peerLastSeen === null) return
    const id = setInterval(() => setPresenceTick((t) => t + 1), 30_000)
    return () => clearInterval(id)
  }, [lastPeerActivity, peerLastSeen])

  // Presence du serveur si on l'a recue ; sinon "En ligne" sur activite reelle
  // (message, frappe, lecture) dans les 2 dernieres minutes.
  void presenceTick
  const peerOnline =
    peerPresence ?? (lastPeerActivity !== null && Date.now() - lastPeerActivity < 2 * 60 * 1000)
  /*
   * « vu il y a… » — MEMES SEUILS ET MEMES MOTS QUE LE MOBILE
   * (`_lastSeenLabel` de `chat_screen.dart`) : les deux applications doivent
   * dire exactement la meme chose de la meme personne, sinon c'est l'une des
   * deux qu'on croit cassee.
   */
  const libellePresence = ((): string | null => {
    if (peerOnline || peerLastSeen === null) return null
    const minutes = Math.floor((Date.now() - peerLastSeen) / 60_000)
    if (minutes < 0) return null
    if (minutes < 1) return t("presence_just_now")
    if (minutes < 60) return t("presence_min", { n: minutes })
    const heures = Math.floor(minutes / 60)
    if (heures < 24) return t("presence_hour", { n: heures })
    return t("presence_day", { n: Math.floor(heures / 24) })
  })()

  // Envoi automatique lors d'un clic sur un bouton interactif
  const sendQuickReplyText = useCallback(async (buttonTitle: string, replyToMsg?: Message) => {
    const text = buttonTitle.trim()
    if (!text || sending) return

    const tempId = `tmp-${Date.now()}`
    const optimistic: Message = {
      id: tempId,
      senderId: "me",
      content: text,
      type: "text",
      status: "sending",
      timestamp: new Date(),
      replyTo: replyToMsg?.id,
    }

    setMessages((prev) => [...prev, optimistic])
    setSending(true)

    try {
      const saved = await sendChatMessage(chatId, text, "text", {
        replyToId: replyToMsg?.id,
        mentions: mentionsAEnvoyer(text),
        mentionTousLibelle: mentionTousAEnvoyer(text) ?? undefined,
      })
      setMentionsEnCours([])
    setMentionTousLibelle(null)
      setMessages((prev) => {
        const alreadyReceived = prev.some((m) => m.id === saved.id)
        if (alreadyReceived) return prev.filter((m) => m.id !== tempId)
        return prev.map((m) => (m.id === tempId ? { ...saved, timestamp: m.timestamp } : m))
      })
    } catch (err) {
      setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, status: "sending" } : m)))
    } finally {
      setSending(false)
    }
  }, [chatId, sending])

  /*
   * ══════════════ LA FILE DES ENVOIS DE TEXTE ══════════════
   *
   * 🐛 « QUAND ON CLIQUE SUR ENVOYER, ÇA PREND DU TEMPS ET ÇA BLOQUE LE
   * CHAMP » (user, 28/09/2026). Le texte s'effaçait bien, mais `sending`
   * restait vrai jusqu'à la réponse du serveur : le bouton était désactivé et
   * Entrée ne faisait rien. Dans un fil chiffré, c'est quatre à cinq
   * allers-retours — deux secondes à 300 ms de latence — pendant lesquelles
   * l'utilisateur tapait sans pouvoir envoyer.
   *
   * → Chaque message entre dans une FILE et part en fond ; le champ, le bouton
   *   et Entrée ne sont plus jamais bloqués par un envoi en cours.
   *
   * ⚠️ UNE FILE, PAS DES ENVOIS EN PARALLÈLE : deux messages tapés vite
   * pourraient sinon créer leur ligne sur le serveur dans le désordre.
   */
  const fileEnvoisRef = useRef<Promise<void>>(Promise.resolve())

  /** États reçus pour un message encore connu sous son identifiant provisoire. */
  const statutsEnAvanceRef = useRef(new Map<string, Message["status"]>())

  const envoyerEnFond = useCallback(
    (
      tempId: string,
      text: string,
      options: SendOptions,
    ) => {
      fileEnvoisRef.current = fileEnvoisRef.current.then(async () => {
        try {
          const saved = await sendChatMessage(chatId, text, "text", options)
          // Replace le message optimiste par celui renvoye par le backend.
          // Si le broadcast WebSocket est arrive avant (id deja present), on retire juste le tempId.
          /*
           * 🔴 LA RÉPONSE NE DOIT PAS EFFACER UN « LU » OU UN « DISTRIBUÉ » DÉJÀ
           * REÇU. Le serveur prévient le destinataire avant d'attendre Google,
           * et ne nous répond qu'après : l'état a pu arriver pendant ce temps,
           * sur la bulle provisoire ou mis de côté. Voir `statutFusionne`.
           */
          const enAvance = statutsEnAvanceRef.current.get(saved.id)
          statutsEnAvanceRef.current.delete(saved.id)
          setMessages((prev) => {
            const alreadyReceived = prev.some((m) => m.id === saved.id)
            if (alreadyReceived) return prev.filter((m) => m.id !== tempId)
            return prev.map((m) => {
              if (m.id !== tempId) return m
              let status = statutFusionne(m.status, saved.status)
              if (enAvance) status = statutFusionne(status, enAvance)
              return { ...saved, status, timestamp: m.timestamp }
            })
          })
        } catch (err) {
          /*
           * ⚠️ « ÉCHEC », PLUS « EN COURS ». L'ancien code remettait le statut à
           * `sending` : la bulle tournait pour toujours. Elle passe en échec,
           * garde son texte, et « Réessayer » la renvoie depuis son menu.
           */
          setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, status: "failed" } : m)))
          const message = err instanceof Error ? err.message : t("send_failed")
          error(t("f2_message_not_sent"), message)
        }
      })
    },
    [chatId, error, t],
  )

  // Envoi d'un message — POST /api/chats/{chatId}/messages
  /*
   * ══════════════ MODIFIER UN MESSAGE (web, 07/10/2026) ══════════════
   *
   * 🐛 « Tu n'as pas mis la modification des messages sur le web. » Le web
   * savait AFFICHER une modification reçue, jamais en faire une. Même geste que
   * WhatsApp : « Modifier » remplit le champ de saisie, un bandeau dit ce qu'on
   * modifie, « Envoyer » remplace le texte.
   *
   * Règles (décision du user) : mes messages TEXTE seulement, et pendant 2
   * heures après l'envoi. Dans un fil chiffré, seul un message chiffré se
   * modifie — un ancien message écrit en clair avant l'activation, le serveur
   * le refuse : son clair a déjà été reçu tel quel.
   */
  const peutModifier = useCallback(
    (m: Message) =>
      m.senderId === "me" &&
      m.type === "text" &&
      !m.isDeleted &&
      !m.vueUnique &&
      !m.id.startsWith("tmp-") &&
      m.status !== "sending" &&
      m.status !== "failed" &&
      Boolean(m.content) &&
      peutEncoreModifier(m.timestamp) &&
      (!estChiffree(chatId) || Boolean(m.chiffre)),
    [chatId]
  )

  const demarrerModification = useCallback((m: Message) => {
    setEdition(m)
    setReplyTo(null)
    setInput(m.content ?? "")
    window.setTimeout(() => {
      const champ = inputRef.current
      if (!champ) return
      champ.focus()
      champ.setSelectionRange(champ.value.length, champ.value.length)
    }, 0)
  }, [])

  const annulerModification = useCallback(() => {
    setEdition(null)
    setInput("")
  }, [])

  /** Remet le texte d'avant : le serveur a refusé, ou le réseau a cédé. */
  const revenirAvantModification = useCallback(
    (messageId: string, avant: { content: string; editedAt?: Date }) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, content: avant.content, editedAt: avant.editedAt } : m))
      )
      void applyMessageEditToCache(chatId, messageId, avant.content, avant.editedAt ?? new Date(0))
    },
    [chatId]
  )

  const validerModification = useCallback(() => {
    const m = edition
    const texte = input.trim()
    if (!m || !texte) return
    setEdition(null)
    setInput("")
    if (texte === (m.content ?? "").trim()) return
    // Le délai a pu passer pendant la saisie : on ne l'apprend pas du serveur.
    if (!peutEncoreModifier(m.timestamp)) {
      error(t("msg_modif_trop_tard"))
      return
    }
    const avant = { content: m.content ?? "", editedAt: m.editedAt }
    const maintenant = new Date()
    setMessages((prev) =>
      prev.map((x) => (x.id === m.id ? { ...x, content: texte, editedAt: maintenant } : x))
    )
    // Les traductions sont rangées sous l'empreinte du TEXTE : celle de
    // l'ancien ne correspond plus à rien d'affiché.
    if (avant.content) void oublierTraductionsDuTexte(avant.content)
    clearTimeout(typingTimer.current)
    publishTyping(chatId, false)

    const chiffre = Boolean(m.chiffre) && estChiffree(chatId)
    if (!chiffre) modifsEnAttente.current.set(m.id, avant)
    modifierMessage(chatId, m.id, texte, { chiffre, envoyeLe: m.timestamp })
      .then((date) => {
        if (chiffre) {
          setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, editedAt: date } : x)))
        }
      })
      .catch((err) => {
        modifsEnAttente.current.delete(m.id)
        revenirAvantModification(m.id, avant)
        const code = err instanceof ApiError ? (err.payload as { error?: { code?: string } })?.error?.code : undefined
        error(code === DELAI_MODIFICATION_DEPASSE ? t("msg_modif_trop_tard") : t("msg_modif_echec"))
      })
  }, [edition, input, chatId, error, t, revenirAvantModification])

  // Échap annule la modification, comme il annule une réponse.
  useEffect(() => {
    if (!edition) return
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === "Escape") annulerModification()
    }
    document.addEventListener("keydown", surTouche)
    return () => document.removeEventListener("keydown", surTouche)
  }, [edition, annulerModification])

  /*
   * ÉCHAP FERME LA CONVERSATION, comme sur WhatsApp et Telegram (demande du
   * user, 20/11/2026) — mais en DERNIER : tant qu'un menu, une fenêtre, une
   * réponse, une modification ou un aperçu est ouvert, c'est lui qui prend
   * Échap. L'écoute est en phase de CAPTURE, donc AVANT celles des menus :
   * elle voit encore l'état « ouvert » et s'efface. Écoutée après eux, elle
   * voyait le menu déjà refermé par la même frappe et fermait aussi la
   * conversation. Le panneau d'informations, s'il est ouvert, se ferme
   * d'abord ; un second Échap ferme la conversation.
   */
  const ouvertParDessus =
    !!replyTo ||
    !!edition ||
    showAttach ||
    emojisOuverts ||
    barreFormatOuverte ||
    mentionOuverte ||
    listeEpinglesOuverte ||
    listeMembresOuverte ||
    partageContact ||
    verifOuverte ||
    !!demandeProtection ||
    !!lightbox ||
    !!gallery ||
    photoAModifier !== null ||
    pendingMedia.length > 0 ||
    !!forwardMsg ||
    !!partageMsg ||
    !!infosMsg ||
    !!aSignaler ||
    recording
  const etatEchap = useRef({ ouvertParDessus, infoPanelOpen })
  etatEchap.current = { ouvertParDessus, infoPanelOpen }
  useEffect(() => {
    const surEchap = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return
      if (etatEchap.current.ouvertParDessus) return
      // Une fenêtre ou un menu d'un autre composant (fiche, menu d'actions…).
      if (
        document.querySelector(
          '[role="dialog"], [aria-modal="true"], [role="menu"], [role="listbox"], .attach-menu'
        )
      )
        return
      if (etatEchap.current.infoPanelOpen) {
        setInfoPanelOpen(false)
        return
      }
      navigate("/chats")
    }
    window.addEventListener("keydown", surEchap, true)
    return () => window.removeEventListener("keydown", surEchap, true)
  }, [navigate])

  const sendMessage = useCallback(() => {
    if (edition) {
      validerModification()
      return
    }
    const text = input.trim()
    if (!text) return

    const tempId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const optimistic: Message = {
      id: tempId,
      senderId: "me",
      content: text,
      type: "text",
      status: "sending",
      timestamp: new Date(),
      replyTo: replyTo?.id,
    }

    // ⚠️ Les mentions se lisent MAINTENANT, avant qu'on vide l'état : le
    // message suivant aura les siennes.
    const options = {
      replyToId: replyTo?.id,
      mentions: mentionsAEnvoyer(text),
      mentionTousLibelle: mentionTousAEnvoyer(text) ?? undefined,
    }

    setMessages((prev) => [...prev, optimistic])
    setInput("")
    setReplyTo(null)
    setMentionsEnCours([])
    setMentionTousLibelle(null)

    // On a envoye -> on n'ecrit plus
    clearTimeout(typingTimer.current)
    publishTyping(chatId, false)

    envoyerEnFond(tempId, text, options)
  }, [input, replyTo, chatId, envoyerEnFond, edition, validerModification])

  /** « Réessayer » sur une bulle en échec : même bulle, même texte. */
  const reessayerEnvoi = useCallback(
    (msg: Message) => {
      if (msg.status !== "failed" || !msg.content) return
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, status: "sending" } : m)))
      envoyerEnFond(msg.id, msg.content, { replyToId: msg.replyTo })
    },
    [envoyerEnFond],
  )

  /**
   * Envoi d'une FICHE DE CONTACT.
   *
   * ⚠️ AUCUNE ROUTE NOUVELLE. La charge JSON — deja encodee et bornee par
   * `partager-contact.tsx` — part par le meme `sendChatMessage` que le texte,
   * avec le type `contact`. Le serveur connait ce type depuis toujours
   * (`sendMessageSchema` accepte CONTACT et valide la charge par `chargeValide`)
   * et c'est precisement pour cela qu'il ne fallait rien ajouter cote serveur.
   *
   * Le message optimiste porte deja son type : sans lui, la bulle afficherait
   * le JSON brut le temps que le serveur reponde, puis se transformerait en
   * fiche. La reponse a une fiche (`replyTo`) suit le meme chemin que partout
   * ailleurs.
   */
  const envoyerFicheContact = useCallback(
    async (charge: string) => {
      if (sending) return

      const tempId = `tmp-${Date.now()}`
      const optimiste: Message = {
        id: tempId,
        senderId: "me",
        content: charge,
        type: "contact",
        status: "sending",
        timestamp: new Date(),
        replyTo: replyTo?.id,
      }

      setMessages((prev) => [...prev, optimiste])
      setReplyTo(null)
      setSending(true)

      try {
        const saved = await sendChatMessage(chatId, charge, "contact", {
          replyToId: replyTo?.id,
        })
        setMessages((prev) => {
          const dejaRecu = prev.some((m) => m.id === saved.id)
          if (dejaRecu) return prev.filter((m) => m.id !== tempId)
          return prev.map((m) => (m.id === tempId ? { ...saved, timestamp: m.timestamp } : m))
        })
      } catch (err) {
        setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, status: "sending" } : m)))
        const detail = err instanceof Error ? err.message : t("send_failed")
        error(t("f2_message_not_sent"), detail)
      } finally {
        setSending(false)
      }
    },
    [chatId, error, replyTo, sending, t]
  )

  /**
   * ENVOIE UN STICKER (24/10/2026), dès le clic, comme WhatsApp : pas
   * d'aperçu ni de légende. Même chemin que la fiche de contact — chiffré si
   * le fil l'est (`chiffrable`, genre STICKER). Le panneau reste ouvert, et
   * plusieurs stickers peuvent partir à la suite : pas de verrou `sending`.
   */
  const envoyerSticker = useCallback(
    async (sticker: Sticker) => {
      const charge = chargeSticker(sticker)
      const tempId = `tmp-${Date.now()}-${sticker.id}`
      setMessages((prev) => [
        ...prev,
        {
          id: tempId,
          senderId: "me",
          content: charge,
          type: "sticker",
          status: "sending",
          timestamp: new Date(),
          replyTo: replyTo?.id,
        },
      ])
      setReplyTo(null)
      noterStickerRecent(sticker.id)
      try {
        const saved = await sendChatMessage(chatId, charge, "sticker", { replyToId: replyTo?.id })
        setMessages((prev) => {
          const dejaRecu = prev.some((m) => m.id === saved.id)
          if (dejaRecu) return prev.filter((m) => m.id !== tempId)
          return prev.map((m) => (m.id === tempId ? { ...saved, timestamp: m.timestamp } : m))
        })
      } catch (err) {
        const detail = err instanceof Error ? err.message : t("send_failed")
        error(t("f2_message_not_sent"), detail)
      }
    },
    [chatId, error, replyTo, t]
  )

  // Touche Entree = envoi ; Maj+Entree = saut de ligne, qui continue la liste en
  // cours. Sur un clavier tactile, Entree va a la ligne : voir `clavierTactile`.
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Ctrl/Cmd + B, I, U : les raccourcis de tout traitement de texte, mappés
    // sur les marqueurs du mobile. Barré et manuscrit restent à la barre.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
      const code = { b: "*", i: "_", u: "__" }[e.key.toLowerCase()]
      if (code) {
        e.preventDefault()
        appliquerStyle(code)
        return
      }
    }
    // Un clavier chinois valide son mot par Entree : ce n'est pas un envoi.
    if (e.nativeEvent.isComposing) return
    const aLaLigne = e.shiftKey || clavierTactile()
    if (gererFrappeListe(e.currentTarget, e.key, aLaLigne)) {
      e.preventDefault()
      return
    }
    if (e.key === "Enter" && !aLaLigne) {
      e.preventDefault()
      sendMessage()
    }
  }

  // Auto-resize du textarea + emission typing via WebSocket
  /* ═══════════ MENTIONS @ — GROUPES SEULEMENT ═══════════
   *
   * 🔴 UNE MENTION DESIGNE UNE PERSONNE, PAS UNE CHAINE. Le texte porte
   * « @Dominique » en clair — lisible par n'importe quel client — et cette
   * liste retient QUI a ete choisi. Sans elle, notifier reviendrait a deviner
   * un pseudo, ce qui echoue des que deux membres portent le meme nom.
   *
   * Miroir du mobile (`chat_screen.dart`) : memes regles de detection, meme
   * filtre a l'envoi, meme mise en evidence. Les deux clients doivent produire
   * des messages identiques.
   */

  /** Ce qui suit le `@` en cours de frappe. `null` = pas dans une mention. */
  const [requeteMention, setRequeteMention] = useState<string | null>(null)
  /** Position du `@` qui a ouvert la liste, pour savoir quoi remplacer. */
  const [debutMention, setDebutMention] = useState(-1)
  /** Les comptes choisis dans le message en cours. */
  const [mentionsEnCours, setMentionsEnCours] = useState<
    Array<{ userId: string; libelle: string }>
  >([])
  /**
   * Le libelle de la mention COLLECTIVE choisie, ou `null`.
   *
   * Un libelle et non un booleen : c'est le texte TAPE qui permet de surligner,
   * et il depend de la langue de l'auteur — « all », « tous », « alle ».
   */
  const [mentionTousLibelle, setMentionTousLibelle] = useState<string | null>(null)

  /**
   * Detecte si le curseur est dans un `@…`.
   *
   * ⚠️ ON REMONTE DEPUIS LE CURSEUR, jamais depuis le debut du texte : un
   * message peut porter plusieurs mentions deja posees, et repartir du debut
   * rouvrirait la liste sur la premiere pendant qu'on ecrit a la fin.
   *
   * Le `@` doit ouvrir un mot — « alanya@exemple.com » n'est pas une mention —
   * et la requete s'arrete a la premiere espace, sinon une phrase entiere
   * serait prise pour une recherche apres un `@` isole.
   */
  const majRequeteMention = (valeur: string, curseur: number) => {
    if (!chat?.isGroup) return
    const avant = valeur.slice(0, curseur)
    const at = avant.lastIndexOf("@")
    if (at < 0 || (at > 0 && !/\s/.test(avant[at - 1]))) {
      setRequeteMention(null)
      return
    }
    const requete = avant.slice(at + 1)
    if (/\s/.test(requete)) {
      setRequeteMention(null)
      return
    }
    setRequeteMention(requete)
    setDebutMention(at)
  }

  /**
   * Le libelle de la mention collective, DANS LA LANGUE DU LECTEUR.
   *
   * Ce qui est ecrit part tel quel au serveur, qui le range : le destinataire
   * verra donc le mot choisi par l'AUTEUR, pas le sien. C'est voulu — surligner
   * suppose de retrouver le texte, et le traduire le rendrait introuvable.
   */
  const libelleTous = t("chat_mention_all")

  /** La mention collective est-elle proposee pour ce qui suit le `@` ? */
  const proposerTous = (): boolean => {
    if (!chat?.isGroup || requeteMention === null) return false
    const requete = requeteMention.toLowerCase()
    // On accepte le mot de la langue courante, et « all » qui sert de forme
    // commune : quelqu'un qui a appris « @all » ailleurs le retrouve ici.
    return libelleTous.toLowerCase().startsWith(requete) || "all".startsWith(requete)
  }

  /** Les membres proposes, filtres par ce qui suit le `@`. Sans moi. */
  const membresProposes = (): Array<{ id: string; nom: string }> => {
    const requete = (requeteMention ?? "").toLowerCase()
    return (backendChat?.membersInfo ?? [])
      .filter((m) => m.id !== getMyUserId())
      .map((m) => ({ id: m.id, nom: (m.pseudo ?? "").trim() }))
      .filter((m) => m.nom !== "")
      .filter((m) => requete === "" || m.nom.toLowerCase().includes(requete))
      .sort((a, b) => a.nom.toLowerCase().localeCompare(b.nom.toLowerCase()))
  }

  /**
   * Remplace le `@requete` en cours par `@Nom `, et retient le compte vise.
   *
   * L'espace finale n'est pas cosmetique : sans elle, le curseur reste DANS la
   * mention et la liste se rouvre aussitot sur le nom qu'on vient de choisir.
   */
  /** Insere la mention COLLECTIVE. Meme geste que pour une personne. */
  /**
   * Remplace le texte du champ et replace la sélection, puis réajuste sa
   * hauteur — `handleInput` ne voit pas les changements faits par programme.
   */
  const majChamp = (texte: string, debut: number, fin: number) => {
    const champ = inputRef.current
    setInput(texte)
    window.requestAnimationFrame(() => {
      if (!champ) return
      champ.focus()
      champ.setSelectionRange(debut, fin)
      champ.style.height = "auto"
      champ.style.height = Math.min(champ.scrollHeight, 120) + "px"
    })
  }

  /**
   * Applique (ou retire) un marqueur autour de la sélection — le même calcul
   * que le mobile (`appliquerMarqueur` = `calculeMarqueur`).
   *
   * ⚠️ REFUSÉ SI LE RÉSULTAT DÉPASSE LA LONGUEUR MAXIMALE : le couper ferait
   * perdre le marqueur fermant, et le texte partirait à moitié mis en forme.
   */
  const appliquerStyle = (code: string) => {
    const champ = inputRef.current
    const debut = champ?.selectionStart ?? input.length
    const fin = champ?.selectionEnd ?? input.length
    const r = appliquerMarqueur(input, debut, fin, code)
    if (r.texte.length > LONGUEUR_MAX_CONTENU) return
    majChamp(r.texte, r.debut, r.fin)
  }

  /** Insère un emoji au curseur (ou à la place de la sélection). */
  const insereEmoji = (emoji: string) => {
    const champ = inputRef.current
    const debut = champ?.selectionStart ?? input.length
    const fin = champ?.selectionEnd ?? input.length
    const texte = input.slice(0, debut) + emoji + input.slice(fin)
    if (texte.length > LONGUEUR_MAX_CONTENU) return
    majChamp(texte, debut + emoji.length, debut + emoji.length)
  }

  const insereMentionTous = () => {
    const champ = inputRef.current
    const curseur = champ?.selectionStart ?? input.length
    if (debutMention < 0 || debutMention > curseur) return
    const nouveau =
      input.slice(0, debutMention) + `@${libelleTous} ` + input.slice(curseur)
    setInput(nouveau.slice(0, LONGUEUR_MAX_CONTENU))
    setRequeteMention(null)
    setDebutMention(-1)
    setMentionTousLibelle(libelleTous)
    window.requestAnimationFrame(() => {
      champ?.focus()
      const pos = Math.min(debutMention + libelleTous.length + 2, LONGUEUR_MAX_CONTENU)
      champ?.setSelectionRange(pos, pos)
    })
  }

  const insereMention = (userId: string, nom: string) => {
    const champ = inputRef.current
    const curseur = champ?.selectionStart ?? input.length
    if (debutMention < 0 || debutMention > curseur) return
    const remplacement = `@${nom} `
    const nouveau =
      input.slice(0, debutMention) + remplacement + input.slice(curseur)
    setInput(nouveau.slice(0, LONGUEUR_MAX_CONTENU))
    setRequeteMention(null)
    setDebutMention(-1)
    setMentionsEnCours((prev) => [
      // Une meme personne ne figure qu'une fois : la mentionner deux fois ne
      // doit pas la notifier deux fois.
      ...prev.filter((m) => m.userId !== userId),
      { userId, libelle: nom },
    ])
    // Le focus revient au champ, curseur apres la mention : sans cela, le
    // clavier se ferme sur mobile et la frappe reprend au debut du texte.
    window.requestAnimationFrame(() => {
      const pos = debutMention + remplacement.length
      champ?.focus()
      champ?.setSelectionRange(pos, pos)
    })
  }

  /**
   * Les mentions a ENVOYER, reduites a celles encore presentes dans le texte.
   *
   * 🔴 SANS CE FILTRE, EFFACER « @Dominique » DU TEXTE LE NOTIFIERAIT QUAND
   * MEME : la liste retient ce qui a ete choisi, pas ce qui reste ecrit.
   */
  /** La mention collective survit-elle dans le texte ? Meme regle que les autres. */
  const mentionTousAEnvoyer = (texte: string): string | null =>
    mentionTousLibelle && texte.includes(`@${mentionTousLibelle}`) ? mentionTousLibelle : null

  const mentionsAEnvoyer = (texte: string) => {
    const vues = new Set<string>()
    const sortie: Array<{ userId: string; libelle: string }> = []
    for (const m of mentionsEnCours) {
      if (vues.has(m.userId)) continue
      if (!texte.includes(`@${m.libelle}`)) continue
      vues.add(m.userId)
      sortie.push(m)
    }
    return sortie
  }

  /*
   * LA ZONE DE SAISIE GRANDIT AVEC LE TEXTE — jusqu'à cinq lignes, puis défile.
   *
   * 🐛 « LA ZONE D'ÉCRITURE N'EST PAS ASSEZ GRANDE » (testeurs, 20/11/2026) :
   * elle avait une hauteur FIXE d'une ligne, pour une saisie qui accepte 500
   * caractères. On écrivait à l'aveugle, et se relire était impossible.
   *
   * ⚠️ UN EFFET SUR `input`, ET NON UN GESTE DANS `handleInput` : le texte
   * change aussi par d'autres chemins que la frappe — l'envoi qui vide le
   * champ, un brouillon rechargé, une mention insérée, un texte collé. Un
   * ajustement posé sur la seule frappe aurait laissé la zone haute après
   * l'envoi, ou basse après un brouillon.
   *
   * ⚠️ REMISE À « auto » AVANT DE MESURER : sans cela `scrollHeight` ne
   * redescend jamais — il rend la hauteur actuelle, et la zone ne saurait que
   * grandir.
   */
  useEffect(() => {
    const zone = inputRef.current
    if (!zone) return
    zone.style.height = "auto"
    // Les bornes (une ligne, cinq au plus) sont dans la feuille de style, en
    // em : elles suivent la taille du texte, 16 px au doigt (20/11/2026).
    zone.style.height = `${zone.scrollHeight}px`
  }, [input])

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    // Coupe defensive : `maxLength` sur le textarea couvre la frappe et le
    // coller, mais pas tout (glisser-deposer de texte, certaines saisies
    // predictives). Ce qui depasse serait coupe par le serveur de toute facon —
    // autant que l'ecran montre des maintenant ce qui sera reellement envoye.
    const valeur = e.target.value.slice(0, LONGUEUR_MAX_CONTENU)
    setInput(valeur)
    puceApresEspace(e.target, e.nativeEvent)
    majRequeteMention(valeur, e.target.selectionStart ?? valeur.length)
    e.target.style.height = "auto"
    e.target.style.height = e.target.scrollHeight + "px"

    publishTyping(chatId, true)
    clearTimeout(typingTimer.current)
    typingTimer.current = setTimeout(() => {
      publishTyping(chatId, false)
    }, 1500)
  }

  // Envoie un blob/fichier : upload vers /api/media puis message avec mediaId.
  const sendMediaMessage = useCallback(
    async (
      file: File | Blob,
      filename: string,
      mime: string,
      msgType: "image" | "audio" | "file" | "video",
      durationMs?: number,
      /** Legende saisie a l'ecran de confirmation : elle voyage dans le meme message. */
      caption = "",
      /**
       * Le fichier COMPRESSÉ, quand il est encore en préparation.
       *
       * 🐛 LA BULLE N'APPARAISSAIT QU'APRÈS LA COMPRESSION (06/10/2026). Pour
       * une photo, l'attente passait inaperçue ; pour une vidéo, qui se
       * transcode en plusieurs secondes, l'écran restait vide comme si l'envoi
       * avait échoué. La bulle part maintenant tout de suite, avec l'aperçu
       * de l'original, et l'on attend la compression ICI.
       */
      preparation?: Promise<File>,
      /** Document SENSIBLE : marqué dans l'enveloppe chiffrée (24/10/2026). */
      sensible = false,
      /** La protection d'un PDF sensible (26/10/2026). */
      protection?: ProtectionPdf
    ) => {
      const tempId = `tmp-${Date.now()}-${(tempSeqRef.current += 1)}`
      const localUrl = URL.createObjectURL(file)
      const optimistic: Message = {
        id: tempId,
        senderId: "me",
        content: caption,
        type: msgType,
        status: "sending",
        timestamp: new Date(),
        fileName: filename,
        // Meme fonction que le message confirme par le serveur : le message
        // optimiste et le definitif doivent s'ecrire pareil.
        fileSize: formatBytes(file.size),
        mediaMime: mime,
        durationMs,
        mediaUrl: localUrl,
      }
      setMessages((prev) => [...prev, optimistic])

      if (preparation) {
        const pret = await preparation
        if (pret !== file) {
          file = pret
          filename = pret.name
          mime = pret.type || mime
        }
      }
      // La limite du serveur porte sur ce qui PART. Une vidéo acceptée parce
      // qu'elle serait compressée peut la dépasser encore : on le dit, avant
      // de téléverser des mégaoctets pour rien.
      if (file.size > TAILLE_MEDIA_MAX_OCTETS) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId))
        URL.revokeObjectURL(localUrl)
        error(
          t("f2_files_too_large"),
          t(preparation ? "media_video_compressee_trop_lourde" : "media_video_trop_lourde", {
            taille: formatBytes(file.size) ?? "",
            max: TAILLE_MEDIA_MAX_MO,
          })
        )
        return
      }

      /*
       * 🔴 FIL CHIFFRÉ : LE MÉDIA PART CHIFFRÉ DE BOUT EN BOUT (chapitre 24).
       *
       * Le serveur ne reçoit qu'un fichier illisible ; la clé, l'aperçu et la
       * légende voyagent dans l'enveloppe Signal. Rien ne passe par le chemin
       * ordinaire, et surtout pas la file hors ligne : elle renverrait plus
       * tard le fichier EN CLAIR.
       *
       * 🔴 ÉTAT INCONNU → ON DEMANDE AVANT DE TÉLÉVERSER (lot D, chapitre 26).
       * Le serveur refuse désormais un fichier en clair dans un fil chiffré ;
       * mais il le refuse au moment du MESSAGE, après le téléversement — le
       * fichier en clair serait déjà sur le stockage. Seul l'expéditeur peut
       * l'éviter, en sachant avant d'envoyer. Même garde que pour le texte.
       */
      if (!etatConnu(chatId)) await lireEtatE2ee(chatId).catch(() => undefined)

      /*
       * LE CONTRÔLE DE CET ENVOI (25/11/2026) : il porte la pause.
       *
       * ⚠️ SEULEMENT AU-DELÀ DU SEUIL DES MORCEAUX. Sous un mébioctet le
       * fichier part d'un seul bloc, que rien ne sait interrompre : proposer
       * la pause y serait un bouton sans effet. La taille est connue ICI, et
       * pas plus tôt — c'est celle du fichier COMPRESSÉ.
       */
      const controle = new ControleTransfert()
      const pausable = file.size > SEUIL_MORCEAUX
      if (pausable) {
        controlesEnvoi.current.set(tempId, controle)
        // L'affichage suit le contrôle : lui seul sait s'il est en pause.
        controle.surChangement((enPause) => {
          setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, envoiEnPause: enPause } : m)))
        })
        setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, envoiPausable: true } : m)))
      }
      const oublierControle = () => {
        controlesEnvoi.current.delete(tempId)
      }

      /*
       * LE POURCENTAGE DE L'ENVOI (demande du user, 10/10/2026) : « 18 % » à
       * côté de l'horloge de la bulle. Rafraîchi au changement de pour cent
       * seulement — un rendu par paquet réseau redessinerait tout le fil.
       */
      let dernierPourcent = -1
      const progression = (fraction: number) => {
        const p = Math.floor(fraction * 100)
        if (p === dernierPourcent) return
        dernierPourcent = p
        setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, progressionEnvoi: fraction } : m)))
      }

      if (estChiffree(chatId)) {
        try {
          const envoi = await envoyerMediaChiffre(chatId, file, {
            nom: filename,
            mime,
            dureeMs: durationMs,
            legende: caption,
            replyToId: replyTo?.id,
            onProgression: progression,
            controle,
            sensible,
            protection,
          })
          setReplyTo(null)
          setMessages((prev) => {
            if (prev.some((m) => m.id === envoi.id)) return prev.filter((m) => m.id !== tempId)
            return prev.map((m) =>
              m.id === tempId
                ? {
                    ...m,
                    id: envoi.id,
                    status: "sent",
                    chiffre: true,
                    content: caption,
                    // L'adresse locale cède la place au descripteur : la bulle
                    // affiche le clair gardé en cache, sans rien télécharger.
                    mediaUrl: undefined,
                    medias: [
                      {
                        id: envoi.descripteur.id,
                        url: `/api/media/${envoi.descripteur.id}`,
                        filename: "chiffre.bin",
                        mimeType: "application/octet-stream",
                        sizeBytes: 0,
                        durationMs: null,
                        chiffre: true,
                      },
                    ],
                    mediaChiffre: envoi.descripteur,
                  }
                : m
            )
          })
          URL.revokeObjectURL(localUrl)
        } catch (err) {
          setMessages((prev) => prev.filter((m) => m.id !== tempId))
          URL.revokeObjectURL(localUrl)
          error(t("f2_file_not_sent"), err instanceof Error ? err.message : t("send_file_failed"))
        } finally {
          oublierControle()
        }
        return
      }

      /*
       * LA RÉSERVATION D'ENVOI, GARDÉE SOUS LA MAIN.
       *
       * 🔴 C'EST ELLE QUI PERMET DE REPRENDRE (user, 17/10/2026 : « quand la
       * connexion revient, ça doit seulement continuer au lieu de
       * recommencer »). Si l'envoi casse en route, elle part avec le fichier
       * dans la file d'attente, et le prochain essai ne redemande au serveur
       * que les morceaux qui lui manquent.
       */
      let reservation: Reprise | undefined
      try {
        // En morceaux au-delà d'un mébioctet (chapitre 46).
        const media = await televerser(file, {
          nom: filename,
          mime,
          dureeMs: durationMs,
          onProgression: progression,
          controle,
          onReservation: (r) => {
            reservation = r
          },
        })
        const saved = await sendChatMessage(chatId, caption, msgType, {
          mediaId: media.id,
          replyToId: replyTo?.id,
        })
        setReplyTo(null)
        setMessages((prev) => {
          const alreadyReceived = prev.some((m) => m.id === saved.id)
          const optMsg = prev.find((m) => m.id === tempId)
          if (alreadyReceived) return prev.filter((m) => m.id !== tempId)
          return prev.map((m) =>
            m.id === tempId
              ? {
                  ...saved,
                  timestamp: optMsg?.timestamp ?? saved.timestamp,
                  // Le média confirmé est prioritaire; le blob garde le preview si le WS est incomplet.
                  mediaUrl: saved.mediaUrl || optMsg?.mediaUrl,
                  mediaMime: saved.mediaMime || optMsg?.mediaMime,
                  fileName: saved.fileName || optMsg?.fileName,
                  fileSize: saved.fileSize || optMsg?.fileSize,
                  content: saved.content || caption,
                  durationMs: saved.durationMs ?? optMsg?.durationMs,
                  type: saved.mediaMime?.startsWith("video/") ? "video" : saved.type,
                }
              : m
          )
        })
        // Le blob local n'est plus affiche des que le media confirme prend sa
        // place. Sans cette liberation, chaque fichier envoye restait retenu en
        // memoire jusqu'au rechargement de la page. On ne libere que si le
        // backend a bien renvoye une URL : sinon le blob porte encore l'apercu.
        if (saved.mediaUrl) {
          try {
            URL.revokeObjectURL(localUrl)
          } catch {
            /* deja libere */
          }
        }
      } catch (err) {
        /*
         * 🔴 PAS DE RESEAU N'EST PAS UN ECHEC — c'est une attente.
         *
         * L'ecran retirait la bulle et annoncait « Fichier non envoye ». Le
         * fichier etait alors PERDU : l'utilisateur devait le retrouver et
         * recommencer, souvent sans savoir quand la connexion reviendrait. Or
         * c'est exactement le cas ou l'application peut s'en charger seule.
         *
         * La bulle RESTE, avec son apercu et sa pastille d'attente ; les octets
         * partent en file d'attente ; le retour du reseau les envoie. Aucune
         * alerte : rien n'a echoue, l'envoi n'a pas encore eu lieu.
         *
         * ⚠️ SEULEMENT POUR UNE PANNE RESEAU. Un refus du serveur — fichier trop
         * lourd, correspondant bloque — ne se reparera jamais tout seul : le
         * mettre en file le ferait echouer en boucle et en silence, et
         * l'utilisateur croirait son fichier parti. Celui-la se dit, comme
         * avant.
         */
        if (estPanneReseau(err)) {
          try {
            await mettreMediaEnFile(chatId, {
              tempId,
              blob: file,
              filename,
              mime,
              type: msgType,
              durationMs,
              caption,
              replyToId: replyTo?.id,
              envoi: reservation,
            })
            setReplyTo(null)
            // ⚠️ NE PAS LIBERER `localUrl` ICI : c'est lui qui porte l'apercu de
            // la bulle en attente. Il sera libere quand le message confirme
            // prendra sa place, au retour du reseau.
            return
          } catch {
            // IndexedDB refuse (mode prive, quota) : on ne peut RIEN promettre,
            // donc on ne promet rien et on retombe sur l'ancien comportement.
          }
        }

        setMessages((prev) => {
          const msg = prev.find((m) => m.id === tempId)
          if (msg?.mediaUrl && msg.mediaUrl.startsWith("blob:")) {
            try {
              URL.revokeObjectURL(msg.mediaUrl)
            } catch {
              /* ignore */
            }
          }
          return prev.filter((m) => m.id !== tempId)
        })
        const message = err instanceof Error ? err.message : t("send_file_failed")
        error(t("f2_file_not_sent"), message)
      } finally {
        oublierControle()
      }
    },
    [chatId, replyTo, error, t]
  )

  /**
   * Le bouton « pause »/« reprendre » de la bulle (25/11/2026).
   *
   * ⚠️ RIEN À FAIRE SI L'ENVOI N'EST PLUS LÀ : il a pu finir entre le rendu de
   * la bulle et le clic.
   */
  const basculerPauseEnvoi = useCallback((m: Message) => {
    controlesEnvoi.current.get(m.id)?.basculer()
  }, [])

  const mediaKindFromFile = (file: File): "image" | "audio" | "video" | "file" => {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? ""
    if (
      file.type.startsWith("image/") ||
      ["jpg", "jpeg", "png", "gif", "webp", "bmp", "heic"].includes(ext)
    )
      return "image"
    if (file.type.startsWith("video/") || ["mp4", "mov", "avi", "mkv", "webm"].includes(ext))
      return "video"
    if (
      file.type.startsWith("audio/") ||
      ["mp3", "aac", "acc", "wav", "ogg", "m4a", "flac", "webm"].includes(ext)
    )
      return "audio"
    return "file"
  }

  const readAudioDuration = (file: File): Promise<number | undefined> =>
    new Promise((resolve) => {
      const url = URL.createObjectURL(file)
      const audio = document.createElement("audio")
      audio.preload = "metadata"
      const done = () => {
        URL.revokeObjectURL(url)
        resolve(Number.isFinite(audio.duration) ? Math.round(audio.duration * 1000) : undefined)
      }
      audio.onloadedmetadata = done
      audio.onerror = done
      audio.src = url
    })

  // Selection de fichier (photo, document, audio) — supporte la selection multiple.
  // Certains téléphones ne renseignent pas File.type : l'extension est donc aussi reconnue.
  // Rien ne part ici : les fichiers passent par l'ecran de confirmation.
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    // Le choix vient-il de « Sensible » ? Lu une fois, puis remis à faux.
    const sensible = envoiSensibleRef.current
    envoiSensibleRef.current = false
    if (!files || files.length === 0) return
    setShowAttach(false)
    const choisis = Array.from(files)
    e.target.value = ""
    if (!sensible) {
      await preparerFichiers(choisis)
      return
    }
    /*
     * 🔴 UN DOCUMENT SENSIBLE NE PART QUE DANS UN FIL CHIFFRÉ : son caractère
     * « sensible » voyage dans l'enveloppe chiffrée (même règle que le mobile).
     */
    if (!estChiffree(chatId)) {
      error(t("sens_titre"), t("sens_chiffre_requis"))
      return
    }
    /*
     * 🔴 UNE COPIE SIGNÉE NE REPART PAS EN « SENSIBLE » (24/10/2026, user) : re-
     * signée, elle prendrait l'empreinte du compte qui la renvoie, et la trace
     * du vrai fuiteur serait perdue. Elle ne part qu'en document ordinaire,
     * qui garde ses métadonnées.
     */
    const signees: File[] = []
    for (const f of choisis) if (await estCopieSignee(f)) signees.push(f)
    if (signees.length > 0) {
      const ordinaire = window.confirm(
        `${t("sens_copie_titre")}\n\n${t("sens_copie_texte", { nom: signees.map((f) => f.name).join(", ") })}\n\n${t("sens_copie_ordinaire")} ?`
      )
      if (!ordinaire) return
    }
    const sensibles = new Set(choisis.filter((f) => !signees.includes(f)))
    /*
     * 🔴 LES PERMISSIONS D'UN PDF SENSIBLE (26/10/2026, comme le mobile) :
     * l'expéditeur les règle UNE FOIS pour tous les PDF sensibles de l'envoi
     * — impression, mot de passe d'ouverture et propriétaire. Annuler annule
     * l'envoi.
     */
    const nbPdf = [...sensibles].filter(estPdf).length
    let protection: ProtectionPdf | null = null
    if (nbPdf > 0) {
      const choix = await new Promise<ChoixProtectionPdf | null>((resoudre) => setDemandeProtection({ nombre: nbPdf, resoudre }))
      setDemandeProtection(null)
      if (!choix) return
      protection = choix.protection
    }
    await preparerFichiers(choisis, sensibles, protection)
  }

  /**
   * Prépare des fichiers pour l'écran d'envoi — qu'ils viennent du sélecteur
   * ou d'un PARTAGE reçu d'une autre application (07/10/2026).
   *
   * `sensibles` : ceux qui partent en document SENSIBLE (24/10/2026) — tels
   * quels, sans compression.
   */
  const preparerFichiers = async (toSend: File[], sensibles?: Set<File>, protection?: ProtectionPdf | null) => {
    /*
     * 🔴 UNE VIDÉO TROP LOURDE PASSE SI ELLE SERA COMPRESSÉE (06/10/2026).
     * La limite du serveur porte sur ce qui PART : une vidéo de 70 Mo en
     * ressort sous les 10. Si, même compressée, elle dépasse encore, l'envoi
     * le dit — voir `sendMediaMessage`.
     */
    // Un document sensible part tel quel : il n'est jamais compressé.
    const compresseeAvant = (f: File) =>
      !sensibles?.has(f) &&
      mediaKindFromFile(f) === "video" &&
      videoCompressible() &&
      f.size <= TAILLE_VIDEO_A_COMPRESSER_MAX
    const oversized = toSend.filter((f) => f.size > TAILLE_MEDIA_MAX_OCTETS && !compresseeAvant(f))
    if (oversized.length > 0) {
      /*
       * UN REFUS QUI EXPLIQUE, au lieu d'un refus qui constate.
       *
       * Une video de 30 s en 1080p — la qualite par defaut de tout telephone —
       * pese 65 a 75 Mo et ne PEUT PAS passer. L'utilisateur ne le devine pas :
       * il voit son envoi refuse sans comprendre, recommence, et echoue encore.
       *
       * On dit donc le poids REEL du fichier, la limite, et surtout CE QU'IL
       * FAUT FAIRE — filmer plus court, ou baisser la qualite dans l'appareil
       * photo. Un message qui ne donne pas d'issue ne sert a rien.
       */
      const videoTropLourde = oversized.find((f) => mediaKindFromFile(f) === "video")
      if (videoTropLourde && oversized.length === 1) {
        error(
          t("f2_files_too_large"),
          t("media_video_trop_lourde", {
            taille: formatBytes(videoTropLourde.size) ?? "",
            max: TAILLE_MEDIA_MAX_MO,
          })
        )
      } else {
        error(
          t("f2_files_too_large"),
          t("f2_files_over_limit", { count: oversized.length, max: TAILLE_MEDIA_MAX_MO })
        )
      }
    }
    const valid = toSend.filter((f) => f.size <= TAILLE_MEDIA_MAX_OCTETS || compresseeAvant(f))
    const prepared: PendingMedia[] = []
    for (const file of valid) {
      const kind = mediaKindFromFile(file)
      const ext = file.name.split(".").pop()?.toLowerCase()
      // Certains gestionnaires Android annoncent .aac/.acc comme octet-stream.
      // On transmet le MIME attendu par le backend afin qu'il ne soit pas rejeté.
      const mime =
        ext === "aac" || ext === "acc" ? "audio/aac" : file.type || "application/octet-stream"
      const durationMs = kind === "audio" ? await readAudioDuration(file) : undefined
      const sensible = sensibles?.has(file) ?? false
      const suivi = kind === "video" && videoCompressible() && !sensible ? creerSuivi() : undefined
      prepared.push({
        sensible,
        ...(sensible && protection && estPdf(file) ? { protection } : {}),
        file,
        url: URL.createObjectURL(file),
        kind,
        mime,
        durationMs,
        caption: "",
        /*
         * L'APERCU MONTRE L'ORIGINAL, ON ENVOIE LE COMPRESSE.
         *
         * L'URL blob ci-dessus pointe le fichier d'origine : l'apercu reste
         * donc net et immediat, sans attendre l'encodage. Ce qui part sur le
         * reseau, lui, est le resultat de cette promesse.
         *
         * Sequentiel, et c'est voulu : la selection multiple autorise dix
         * fichiers, et dix bitmaps 12 Mpx decodes ensemble retiennent pres de
         * 500 Mo. La boucle qui nous porte est deja sequentielle.
         */
        compression:
          kind === "image" && !sensible
            ? compresserImage(file)
            : suivi
              ? compresserVideo(file, suivi.publier)
              : null,
        suivi,
      })
    }
    if (prepared.length > 0) {
      setPendingMedia(prepared)
      setPendingIndex(0)
    }
  }

  /*
   * UN PARTAGE REÇU arrive ici par `?partage=<id>`, après le choix de la
   * discussion (`partage-recu.tsx`). Les fichiers ouvrent l'écran d'envoi
   * ordinaire ; un texte se pose dans le champ. Rien ne part sans un geste.
   * Le paramètre est retiré aussitôt : revenir en arrière ne doit pas
   * proposer une seconde fois le même partage.
   */
  const [parametres, setParametres] = useSearchParams()
  const partageId = parametres.get("partage")
  useEffect(() => {
    if (!partageId) return
    setParametres(
      (p) => {
        p.delete("partage")
        return p
      },
      { replace: true }
    )
    void lirePartageRecu(partageId).then(async (recu) => {
      if (!recu) return
      if (recu.fichiers.length > 0) {
        await preparerFichiers(recu.fichiers)
        // Avec des fichiers, le texte partagé devient la LÉGENDE du premier,
        // comme sur WhatsApp ; seul, il se pose dans le champ.
        if (recu.texte) {
          setPendingMedia((liste) =>
            liste.map((item, i) => (i === 0 && !item.caption ? { ...item, caption: recu.texte } : item))
          )
        }
      } else if (recu.texte) {
        setInput((avant) => (avant ? `${avant}\n${recu.texte}` : recu.texte))
      }
      void oublierPartageRecu(partageId)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partageId])

  /** Libere les apercus locaux : ils ne servent qu'a l'ecran de confirmation. */
  const closeMediaComposer = useCallback(() => {
    setPendingMedia((prev) => {
      prev.forEach((item) => {
        try {
          URL.revokeObjectURL(item.url)
        } catch {
          /* deja libere */
        }
      })
      return []
    })
    setPendingIndex(0)
  }, [])

  const removePendingMedia = useCallback((index: number) => {
    setPendingMedia((prev) => {
      const target = prev[index]
      if (target) {
        try {
          URL.revokeObjectURL(target.url)
        } catch {
          /* deja libere */
        }
      }
      return prev.filter((_, i) => i !== index)
    })
    setPendingIndex((prev) => (index < prev || prev > 0 ? Math.max(0, prev - 1) : prev))
  }, [])

  /** Confirmation : chaque fichier part avec sa propre legende, dans l'ordre choisi. */
  const sendPendingMedia = useCallback(() => {
    /*
     * On attend la compression AVANT d'envoyer, mais on ferme l'ecran TOUT DE
     * SUITE : l'utilisateur a fini son geste, il n'a pas a regarder une barre
     * tourner. Les bulles optimistes apparaissent des que chaque fichier est
     * pret, dans l'ordre de la selection.
     */
    const lot = pendingMedia
    void (async () => {
      for (const item of lot) {
        // `compression` ne rejette jamais : elle rend l'original en cas de
        // doute. Le `catch` n'est la que si une refonte future l'oubliait.
        const preparation = item.compression
          ? item.compression.then((r) => r.fichier).catch(() => item.file)
          : undefined
        await sendMediaMessage(
          item.file,
          item.file.name,
          item.file.type || item.mime,
          item.kind,
          item.durationMs,
          item.caption.trim(),
          preparation,
          item.sensible,
          item.protection
        )
      }
    })()
    closeMediaComposer()
  }, [pendingMedia, sendMediaMessage, closeMediaComposer])

  // --- Vocaux (MediaRecorder), comme sur WhatsApp ---
  const startRecording = async () => {
    if (recording) return
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      error(t("micro_unavailable"), t("allow_mic"))
      return
    }

    const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
      ? "audio/webm;codecs=opus"
      : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : ""
    const recorder = mime
      ? new MediaRecorder(stream, { mimeType: mime })
      : new MediaRecorder(stream)
    recorderRef.current = recorder
    recordChunksRef.current = []
    recordCancelledRef.current = false
    setRecordSec(0)
    setRecording(true)
    recordTimerRef.current = setInterval(() => setRecordSec((s) => s + 1), 1000)

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) recordChunksRef.current.push(event.data)
    }
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop())
      if (recordTimerRef.current) {
        clearInterval(recordTimerRef.current)
        recordTimerRef.current = null
      }
      setRecording(false)

      if (recordCancelledRef.current) return
      // Le backend valide le MIME exact : on retire le suffixe ";codecs=..." du navigateur.
      const type = (recorder.mimeType || "audio/webm").split(";")[0]
      const blob = new Blob(recordChunksRef.current, { type })
      if (blob.size === 0) return
      const ext = type.includes("mp4") ? "m4a" : "webm"
      const durationMs = recordChunksRef.current.length > 0 ? recordSecRef.current * 1000 : 0
      void sendMediaMessage(blob, `vocal-${Date.now()}.${ext}`, type, "audio", durationMs)
    }

    recorder.start()
  }

  // La duree est lue dans onstop : on la garde dans une ref pour eviter une closure figee.
  const recordSecRef = useRef(0)
  useEffect(() => {
    recordSecRef.current = recordSec
  }, [recordSec])

  const stopRecording = (cancelled: boolean) => {
    recordCancelledRef.current = cancelled
    recorderRef.current?.stop()
    recorderRef.current = null
  }

  useEffect(() => {
    return () => {
      // Nettoyage si on quitte la page en plein enregistrement.
      recordCancelledRef.current = true
      recorderRef.current?.stop()
      if (recordTimerRef.current) clearInterval(recordTimerRef.current)
    }
  }, [])

  // Les modeles de traduction du navigateur pesent lourd en memoire et se
  // recreent en quelques millisecondes : on les rend en quittant la
  // conversation plutot que de les garder pour un fil qu'on ne lit plus.
  useEffect(() => () => libererMoteurLocal(), [])

  // --- Actions sur un message ---
  const handleCopy = (msg: Message) => {
    void navigator.clipboard
      .writeText(msg.content)
      .then(() => success(t("copied"), t("message_copied")))
      .catch(() => error(t("f2_copy_failed"), t("clipboard_unavailable")))
  }

  const handleDelete = async (msg: Message, scope: "me" | "everyone") => {
    // Toujours confirmer une suppression (demande du user, 27/11/2026).
    const oui = await confirmer({
      titre: t(scope === "me" ? "suppr_msg_moi_q" : "suppr_msg_tous_q"),
      texte: t(scope === "me" ? "suppr_msg_moi_d" : "suppr_msg_tous_d"),
      confirmer: t("delete"),
      annuler: t("cancel"),
    })
    if (!oui) return
    // Vingt-quatre heures pour supprimer pour tous (décision du user,
    // 07/10/2026). Le menu ne le propose plus au-delà ; le délai a pu passer
    // pendant qu'il était ouvert.
    if (scope === "everyone" && !peutEncoreSupprimerPourTous(msg.timestamp)) {
      error(t("msg_suppr_trop_tard"))
      return
    }
    if (scope === "everyone") suppressionsEnAttente.current.set(msg.id, msg)
    deleteChatMessage(msg.id, scope)
    // Meme raison que dans l'abonnement a `message_deleted` : le contenu n'est
    // encore lisible qu'avant la mise a jour optimiste.
    if (msg.content) void oublierTraductionsDuTexte(msg.content)
    // L'evenement message_deleted confirmera ; mise a jour optimiste immediate.
    setMessages((prev) =>
      scope === "me"
        ? prev.filter((m) => m.id !== msg.id)
        : prev.map((m) =>
            m.id === msg.id ? { ...m, isDeleted: true, content: "", mediaUrl: undefined } : m
          )
    )
  }

  /**
   * Le bouton de traduction de la barre d'en-tete.
   *
   * 🔴 IL NE FAIT QUE CONDUIRE AUX REGLAGES. Il ACTIVAIT la traduction au
   * passage, si bien qu'il paraissait toujours allume et qu'on ne pouvait plus
   * l'eteindre : chaque clic rallumait ce qu'on venait d'eteindre. Une commande
   * qui ne sait que dire « oui » n'est pas un interrupteur.
   *
   * L'allumage et l'extinction vivent desormais dans la page des reglages de
   * traduction, ou l'on voit aussi ce qu'on allume — les paquets de langues, le
   * moteur, le cache. Ce bouton-ci n'est qu'un raccourci, et son apparence dit
   * l'etat pour qu'on sache s'il faut y aller.
   */
  const ouvrirReglagesTraduction = () => {
    navigate("/settings?section=translation")
  }

  // Demarre un appel WebRTC dans cette conversation puis ouvre la salle d'appel.
  const startCallFromChat = (callType: "audio" | "video") => {
    // L'ecran s'ouvre AVANT la reponse du serveur (06/11/2026).
    void lancerAppel(navigate, {
      conversation: async () => chatId,
      type: callType,
      titre: chat?.name ?? t("f2_contact"),
      returnTo,
    })
      .catch((err) => {
        const message = err instanceof Error ? err.message : t("call_start_failed")
        error(t("call_failed"), message)
      })
  }

  // Index des messages : le bloc de citation cherchait son origine avec un
  // find() par message rendu, soit un cout quadratique sur un fil charge.
  const messagesById = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages])

  /*
   * ══════════ L'APPEL MANQUE ET SA MESSAGERIE NE FONT QU'UN ══════════
   *
   * 🔴 DEUX ENTREES SEPAREES DISAIENT LA MEME CHOSE EN DEUX FOIS : « appel
   * manque » d'un cote, un vocal de l'autre, sans que rien ne relie les deux
   * pour qui n'a pas suivi. Un seul bloc dit l'histoire entiere — on a appele,
   * personne n'a repondu, voici ce qui a ete laisse.
   *
   * 🐛 UNE PREMIERE VERSION APPARIAIT EN PARCOURANT LE FIL, et retirait au
   * passage l'entree d'appel deja rencontree. Elle ne l'avait JAMAIS rencontree :
   * le fil se construit messages d'abord, appels ensuite, et n'est trie qu'apres.
   * L'appel arrivait donc toujours trop tard pour etre retire — et se retrouvait
   * DEUX FOIS a l'ecran, une fois dans le bloc et une fois tout seul. On decide
   * donc des paires AVANT de construire quoi que ce soit : plus rien ne depend
   * de l'ordre.
   *
   * ⚠️ LE BLOC PREND L'HORODATAGE DE L'APPEL, pas celui du message. La
   * messagerie est deposee quelques dizaines de secondes plus tard : la dater
   * ainsi la ferait glisser apres des messages qui l'ont precedee.
   *
   * ⚠️ UN VOCAL DONT L'APPEL N'EST PAS DANS LA FENETRE CHARGEE reste une bulle
   * ordinaire — l'appel peut etre sorti des cinquante derniers, et le message
   * doit rester ecoutable.
   */
  const messagerieParAppel = useMemo(() => {
    const paires = new Map<string, Message>()
    for (const msg of messages) {
      if (!msg.callId) continue
      if (callEvents.some((c) => c.id === msg.callId)) paires.set(msg.callId, msg)
    }
    return paires
  }, [messages, callEvents])

  // Fil unifie : messages + evenements d'appel (facon WhatsApp), tries par date.
  const timeline: TimelineItem[] = groupMediaRuns(
    [
      // Un message a plusieurs medias devient directement un lot : `groupMediaRuns`
      // le laisse alors intact, puisqu'il ne fusionne que des messages voisins.
      ...messages.flatMap((msg): TimelineItem[] => {
        // La messagerie appariee est rendue DANS le bloc de son appel : la
        // laisser ici aussi la ferait paraitre deux fois.
        if (msg.callId && messagerieParAppel.has(msg.callId)) return []
        const tuiles = eclaterMedias(msg)
        if (tuiles.length < 2) return [{ kind: "msg", ts: msg.timestamp, msg }]
        return [{ kind: "album", ts: msg.timestamp, msgs: tuiles }]
      }),
      ...callEvents.map((call): TimelineItem => {
        const vocal = messagerieParAppel.get(call.id)
        return vocal
          ? { kind: "repondeur", ts: call.ts, call, msg: vocal }
          : { kind: "call", ts: call.ts, call }
      }),
    ].sort((a, b) => a.ts.getTime() - b.ts.getTime()),
  )

  /** Nom affichable d'un expediteur : membre du groupe, contact, sinon debut d'UUID. */
  /**
   * QUI a ecrit ce message. Le seul endroit qui reponde a cette question.
   *
   * ⚠️ LE REPLI NE DOIT JAMAIS ETRE `chat.name`. En groupe, `chat.name` est le
   * TITRE DU GROUPE : les bulles se signaient « Direction Commerciale » au lieu
   * du nom de leur auteur. Et comme la recherche dans l'annuaire juste avant
   * etait DU CODE MORT — elle comparait `Contact.id`, l'identifiant de la
   * LIGNE d'annuaire, a un `senderId`, l'identifiant de la PERSONNE, deux uuid
   * qui ne se rencontrent jamais — on tombait sur ce repli a chaque fois qu'un
   * expediteur manquait aux participants.
   *
   * Et il en manque : un membre qui QUITTE le groupe est supprime des
   * participants (suppression dure cote API, sans date de depart), alors que
   * ses messages restent. Ses bulles portaient donc le nom du groupe.
   */
  /**
   * COMBIEN DE MEMBRES ONT LU CE MESSAGE.
   *
   * Un membre l'a lu si sa derniere lecture est POSTERIEURE a l'envoi. On
   * s'exclut soi-meme : lire son propre message ne veut rien dire.
   *
   * Rend `undefined` hors groupe — deux coches y suffisent, elles designent la
   * seule personne d'en face — et quand personne n'a encore lu, pour ne pas
   * ecrire « 0 lu » sous chaque message tout juste envoye.
   */
  const compterLectures = (msg: Message): number | undefined => {
    if (!chat?.isGroup || msg.senderId !== "me") return undefined
    const envoi = msg.timestamp.getTime()
    const moi = getMyUserId()
    let n = 0
    for (const [membre, lu] of Object.entries(lecturesParMembre)) {
      if (membre === moi) continue
      if (lu >= envoi) n += 1
    }
    return n > 0 ? n : undefined
  }

  /**
   * Epingle un message, ou detache celui qui l'est.
   *
   * On ne pose RIEN en optimiste : `handlePinMessage` echoue en SILENCE cote
   * serveur — il sort sans repondre quand le message est introuvable ou qu'on
   * n'est pas participant. Un bandeau pose d'avance resterait alors affiche sur
   * un epinglage qui n'a jamais eu lieu. C'est l'echo du serveur qui fait foi,
   * et il nous revient aussi : l'emetteur est dans la liste des destinataires.
   */
  /** Ma réaction s'affiche tout de suite ; le serveur la rediffuse à tous. */
  const reagirAuMessage = useCallback(
    (m: Message, choisi: string) => {
      const moi = getMyUserId()
      if (!moi) return
      const emoji = maReaction(m.reactions) === choisi ? null : choisi
      sendReaction(chatId, m.id, emoji)
      setMessages((prev) =>
        prev.map((x) =>
          x.id === m.id ? { ...x, reactions: avecReaction(x.reactions, moi, emoji) } : x
        )
      )
    },
    [chatId]
  )

  const basculerEpingle = useCallback(
    (messageId: string | null) => {
      // L'intention est EXPLICITE : deux appareils qui basculent en meme temps
      // sur le meme message s'annuleraient, la ou « epingle » / « detache »
      // converge. `null` reste le detachement global de l'ancien contrat.
      const epingle = messageId === null ? undefined : !messagesEpingles.includes(messageId)
      void definirMessageEpingle(chatId, messageId, epingle).catch(() => {
        error(t("server_unreachable"))
      })
    },
    [chatId, error, t]
  )

  /**
   * OUVRIR LA PERSONNE MENTIONNEE.
   *
   * Une mention designe quelqu'un : y toucher doit mener a lui. Trois cas,
   * dans cet ordre :
   *
   *  - c'est MOI : on ne s'ouvre pas une conversation avec soi-meme depuis un
   *    groupe. On ouvre les informations de la conversation, ou l'utilisateur
   *    se retrouve dans la liste des membres ;
   *  - on connait son numero : on ouvre — ou on cree — le tete-a-tete. C'est
   *    ce que l'utilisateur veut neuf fois sur dix ;
   *  - on ne le connait pas (ancien membre, cache non peuple) : on ouvre les
   *    informations de la conversation plutot que d'echouer en silence.
   */
  /**
   * SUIS-JE ADMINISTRATEUR de ce groupe ?
   *
   * Le role est pose a la creation et rendu par le serveur. On ne le devine
   * PLUS a la position dans la liste : chacun designait alors un administrateur
   * different, et aucun n'etait le createur.
   */
  const jeSuisAdminDuGroupe =
    backendChat?.membersInfo?.find((m) => m.id === getMyUserId())?.role === "ADMIN"

  /** Mode annonce et je n'en suis pas admin : un avis a la place du champ. */
  const annonceSansMoi =
    backendChat?.isGroup === true && reglagesGroupe?.adminsSeulsEcrivent === true && !jeSuisAdminDuGroupe

  const resterIci = () => {
    setReglagesGroupe((r) => (r ? { ...r, arriveeAConfirmer: false } : r))
    void resterDansGroupe(chatId).catch(() => {})
  }
  const quitterDepuisBanniere = () => {
    if (!window.confirm(t("cinfo_leave_group_detail"))) return
    void leaveGroup(chatId)
      .then(() => navigate("/chats"))
      .catch(() => error(t("server_unreachable")))
  }

  /** Retire un membre du groupe. Reserve a l'administrateur, jamais sur soi. */
  const retirerDuGroupe = useCallback(
    (membre: MembreDuGroupe) => {
      void removeGroupMember(chatId, membre.id)
        .then(() => {
          setMentionOuverte(null)
          setListeMembresOuverte(false)
          success(t("cinfo_remove_from_group"))
        })
        .catch(() => error(t("cinfo_remove_failed")))
    },
    [chatId, success, error, t]
  )

  /** Nomme un membre administrateur. */
  const nommerAdmin = useCallback(
    (membre: MembreDuGroupe) => {
      void setGroupMemberRole(chatId, membre.id, "ADMIN")
        .then(() => {
          setMentionOuverte(null)
          setListeMembresOuverte(false)
          success(t("cinfo_make_admin"))
        })
        .catch(() => error(t("server_unreachable")))
    },
    [chatId, success, error, t]
  )

  /** Tous les membres, dans la forme que le panneau attend. */
  const membresDuGroupe = useCallback(
    (): MembreDuGroupe[] =>
      (backendChat?.membersInfo ?? []).map((m) => ({
        id: m.id,
        nom: (m.pseudo ?? m.publicNumber) || t("chat_member_unknown"),
        numero: m.publicNumber,
        avatar: m.avatarUrl ?? null,
        estAdmin: m.role === "ADMIN",
      })),
    [backendChat?.membersInfo, t]
  )

  /** Ouvre — ou cree — le tete-a-tete avec ce membre. */
  const ecrireAuMembre = useCallback(
    (membre: MembreDuGroupe) => {
      if (!membre.numero) return
      setMentionOuverte(null)
      void createPrivateChat(membre.numero)
        .then((cree: { id: string }) => navigate(`/chats/${cree.id}`))
        .catch(() => error(t("server_unreachable")))
    },
    [navigate, error, t]
  )

  /** L'appelle, en audio ou en video. */
  const appelerMembre = useCallback(
    (membre: MembreDuGroupe, type: "audio" | "video") => {
      if (!membre.numero) return
      setMentionOuverte(null)
      /*
       * LA CONVERSATION D'ABORD, L'APPEL ENSUITE. `startOutgoingCall` attend un
       * identifiant de CONVERSATION, pas un numero : c'est le meme enchainement
       * que le repertoire et que le menu trois-points, et il ne se contourne pas.
       */
      void createPrivateChat(membre.numero)
        .then((cree: { id: string }) => startOutgoingCall(cree.id, type, membre.nom))
        .catch(() => error(t("server_unreachable")))
    },
    [error, t]
  )

  const ouvrirMention = useCallback(
    (userId: string) => {
      /*
       * MENTION COLLECTIVE : on ouvre les PARAMETRES DE LA DISCUSSION, a la
       * hauteur de la liste des membres.
       *
       * Et non un panneau a part : cette liste existe deja la-bas, avec ses
       * actions et son ordre. En recreer une seconde version aurait donne deux
       * listes a tenir a jour — et le jour ou l'une gagne une action, l'autre
       * ne l'a pas.
       *
       * L'ancre porte le defilement : le panneau s'ouvre directement au bon
       * endroit, sans que l'utilisateur cherche.
       */
      if (userId === "") {
        navigate(`/chats/${chatId}/info#membres`)
        return
      }
      const membre = backendChat?.membersInfo?.find((m) => m.id === userId)
      if (!membre) {
        // Ancien membre, ou cache non peuple : la fiche de la conversation
        // reste la meilleure reponse, plutot qu'un panneau vide.
        navigate(`/chats/${chatId}/info`)
        return
      }
      /*
       * 🔁 L'INFO CONTACT, ET NON PLUS LE PANNEAU « MEMBRES » (demande du user,
       * 14/11/2026, comme le mobile et l'application de reference) : un clic
       * sur un nom ou une @mention ouvre les infos de la discussion a deux
       * avec cette personne — profil, appels, groupes en commun, fichiers.
       *
       * ⚠️ Le web n'a pas d'ecran « contact » sans conversation : on retrouve
       * le tete-a-tete, ou on le cree s'il n'existe pas (meme chemin que
       * « Envoyer un message »). Le retour ramene au groupe.
       *
       * Moi-meme : mes reglages (mon profil), pas une fiche qui proposerait de
       * me bloquer. Sans numero (ancien membre), repli sur le panneau.
       */
      if (membre.id === getMyUserId()) {
        navigate("/settings")
        return
      }
      if (!membre.publicNumber) {
        setMentionOuverte({
          id: membre.id,
          nom: (membre.pseudo ?? membre.publicNumber) || t("chat_member_unknown"),
          numero: membre.publicNumber,
          avatar: membre.avatarUrl ?? null,
          estAdmin: membre.role === "ADMIN",
        })
        return
      }
      /*
       * 🔁 LA CONVERSATION A DEUX, ET NON PLUS SA FICHE (05/12/2026, demande du
       * user) : ouvrir un membre depuis un groupe mene au MEME ecran que depuis
       * la liste des discussions — les messages avec cette personne. Toucher
       * son nom en haut ouvre ensuite sa fiche, comme partout.
       */
      void createPrivateChat(membre.publicNumber)
        .then((cree: { id: string }) => navigate(`/chats/${cree.id}`))
        .catch(() => error(t("server_unreachable")))
    },
    [backendChat?.membersInfo, chatId, navigate, error, t]
  )

  /** Photo d'un membre du groupe, depuis la liste des membres (14/11/2026). */
  const resolveSenderAvatar = (senderId: string): string | null =>
    chat?.membersInfo?.find((m: { id: string; avatarUrl?: string | null }) => m.id === senderId)
      ?.avatarUrl ?? null

  const resolveSenderName = (senderId: string): string => {
    if (senderId === "me") return t("you")

    const backendMember = chat?.membersInfo?.find(
      (m: { id: string; pseudo?: string | null; publicNumber?: string }) => m.id === senderId
    )
    if (backendMember?.pseudo) return backendMember.pseudo
    if (backendMember?.publicNumber) return backendMember.publicNumber

    // Par la PERSONNE, et non par la ligne d'annuaire.
    const duRepertoire = contacts.find((c) => c.userId && c.userId === senderId)?.name
    if (duRepertoire) return duRepertoire

    // Hors groupe, le titre de la conversation EST le nom du correspondant :
    // le repli y reste juste.
    if (!chat?.isGroup) return chat?.name ?? senderId.slice(0, 8)

    // En groupe, mieux vaut avouer qu'on ne sait pas que nommer quelqu'un a
    // tort. Un identifiant technique ne dit rien non plus a qui lit.
    return t("chat_member_unknown")
  }

  /** « Ana ecrit… » dans un groupe ; `undefined` hors groupe ou si personne n'ecrit. */
  const dernierEcrivain = ecrivent[ecrivent.length - 1]
  const libelleFrappe =
    chat?.isGroup && dernierEcrivain
      ? t("f2_typing_nom", { nom: resolveSenderName(dernierEcrivain) })
      : undefined

  /** Les noms des membres, moi exclu ; repli sur « N membres ». */
  const sousTitreGroupe = (() => {
    const moi = getMyUserId()
    const noms = (chat?.membersInfo ?? [])
      .filter((m: { id: string }) => m.id !== moi)
      .map((m: { pseudo?: string | null; publicNumber?: string }) => (m.pseudo ?? m.publicNumber ?? "").trim())
      .filter(Boolean)
    return noms.length > 0
      ? noms.join(", ")
      : t("cinfo_members_count", { count: chat?.members?.length ?? 0 })
  })()


  /**
   * Remonte au message d'origine d'une citation et le fait briller brievement,
   * comme WhatsApp. Le flash est relance a chaque clic (on retire la classe puis
   * on force un reflow, sinon l'animation ne rejoue pas).
   */
  const jumpToMessage = (messageId: string) => {
    const target = messagesBodyRef.current?.querySelector<HTMLElement>(
      `[data-message-id="${messageId}"]`
    )
    if (!target) {
      error(t("f2_message_not_found"), t("too_old_to_show"))
      return
    }
    target.scrollIntoView({ behavior: "smooth", block: "center" })
    target.classList.remove("msg-highlight")
    void target.offsetWidth
    target.classList.add("msg-highlight")
    window.setTimeout(() => target.classList.remove("msg-highlight"), MSG_FLASH_MS)
  }

  /*
   * LA FRONTIERE DU CHIFFREMENT — le premier message chiffre du fil ENTIER.
   *
   * ⚠️ CALCULEE SUR TOUTE LA LISTE, PAS PAR JOUR. Cherchee dans chaque groupe
   * de date, la banniere reparaitrait tous les jours — et une indication qui
   * se repete cesse d etre lue. Une fois le fil passe au chiffre, il l est
   * pour de bon : la frontiere est unique.
   */
  const premierChiffreId = timeline.find(
    (it) =>
      (it.kind === "msg" && it.msg.chiffre === true) ||
      // 🐛 Une GRILLE de photos chiffrées (chapitre 24) est un élément à part :
      // sans elle, la bannière tombait APRÈS les premières photos chiffrées.
      (it.kind === "album" && it.msgs.some((m) => m.chiffre === true)),
  )

  // Grouper par date
  const grouped = timeline.reduce<{ date: string; items: TimelineItem[] }[]>((acc, item) => {
    const dateStr = formatDateSeparator(item.ts)
    const last = acc[acc.length - 1]
    if (!last || last.date !== dateStr) acc.push({ date: dateStr, items: [item] })
    else last.items.push(item)
    return acc
  }, [])

  if (chatLoading && !chat) {
    return (
      <div style={{ padding: 24, color: "var(--text-muted)" }}>{t("loading_conversation")}</div>
    )
  }

  if (!chat) {
    // Ne pas rediriger brutalement après un échec réseau temporaire : cela faisait
    // « disparaître » la discussion quelques secondes après son ouverture.
    return (
      <div className="room-root" style={{ padding: 24, color: "var(--text-muted)" }}>
        {t("conversation_unavailable")}
      </div>
    )
  }

  const color = chat.isGroup ? CHAT_COLOR_GROUPE : CHAT_COLORS[chat.colorIdx % CHAT_COLORS.length]

  return (
    <div className={`room-root ${infoPanelOpen ? "info-panel-open" : ""}`}>
      {demandeProtection && (
        <DialogueProtectionPdf
          nombre={demandeProtection.nombre}
          onValider={(c) => demandeProtection.resoudre(c)}
          onAnnuler={() => demandeProtection.resoudre(null)}
        />
      )}
      <div className="room-top">
        <button className="back-btn" onClick={() => navigate("/chats")} aria-label={t("back")}>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M19 12H5M12 5l-7 7 7 7" />
          </svg>
        </button>

        <div
          className="room-av room-ouvre-fiche"
          // Sans overflow: hidden, qui rognait le point de presence pose sur le
          // bord du cercle ; la photo est arrondie par elle-meme (20/11/2026).
          style={{ background: color.bg, color: color.text }}
          onClick={ouvrirFiche}
        >
          {avatarDisplaySrc((chat as { avatar?: string | null }).avatar) ? (
            <img
              src={avatarDisplaySrc((chat as { avatar?: string | null }).avatar)!}
              alt=""
              style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }}
            />
          ) : (
            chat.initials
          )}
          {peerOnline && !chat.isGroup && <div className="room-av-dot" />}
        </div>

        {/* Toucher le nom ouvre la fiche du contact ou du groupe (27/11/2026),
            comme sur le mobile. */}
        <div
          className="room-info room-ouvre-fiche"
          role="button"
          tabIndex={0}
          aria-label={t("cinfo_title")}
          onClick={ouvrirFiche}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault()
              ouvrirFiche()
            }
          }}
        >
          <div className="room-name">
            {chat.name}
            {backendChat?.badge && <BadgeCompteImage badge={backendChat.badge} taille={17} />}
          </div>
          <div
            className="room-sub"
            title={chat.isGroup && !libelleFrappe ? sousTitreGroupe : undefined}
            style={{
              color: isTyping
                ? "var(--accent)"
                : peerOnline
                  ? "var(--success)"
                  : "var(--text-muted)",
            }}
          >
            {/* Presence du serveur temps reel, avec repli sur l'activite recente
                si elle est masquee ; rien (plutot qu'un faux "Hors ligne") sinon. */}
            {/*
                🔴 LA FRAPPE NE S'AFFICHE PLUS ICI (demande du user, 27/09/2026) :
                « le online là devait toujours rester en haut, mais le typing
                devait être en dessous du dernier message ».

                Elle REMPLAÇAIT la présence : « en ligne » disparaissait pendant
                que l'autre tapait — une information perdue pour en afficher une
                autre, au même endroit. Elle vit maintenant dans son propre
                bandeau juste au-dessus du champ de saisie, comme l'app mobile
                (`ActivityIndicatorBar`) et comme WhatsApp.
            */}
            {/* Groupe (14/11/2026, jumeau du mobile) : « Ana ecrit… » pendant
                qu'un membre ecrit, sinon les noms des membres, moi exclu. */}
            {chat.isGroup
              ? (libelleFrappe ?? sousTitreGroupe)
              : peerOnline
                ? t("online")
                : (libellePresence ?? " ")}
          </div>
        </div>

        <div className="room-actions">
          {/* Appels. Retires — pas seulement desactives — quand un AUTRE
              appareil du compte a reserve la conversation : la reservation
              couvre toute la relation avec ce correspondant, pas seulement
              l'ecriture. Le serveur ne fait de toute facon pas sonner ce poste
              et refuserait l'appel sortant ; un bouton visible ne ferait que
              promettre une action impossible. */}
          {!verrou.parUnAutre && (
            <>
              {/* Les APPELS n'ont pas de sens vers soi-meme : les boutons
                  disparaissent plutot que d'echouer sous le doigt. Le menu de
                  contact partage applique deja la meme regle. Le compte
                  officiel non plus ne decroche jamais. */}
              {/* Pas d'appel dans un groupe pour l'instant (06/11/2026) : un
                  groupe se retrouve en REUNION. */}
              {!cestMoiMeme && !compteOfficiel && !chat?.isGroup && (
                <>
                  {/* 🔴 UN SEUL BOUTON D'APPEL, LE TYPE SE CHOISIT AU CLIC.

                      Deux boutons cote a cote occupaient une place que la barre
                      n'a pas, pour une distinction qu'on fait de toute facon
                      APRES avoir decide d'appeler. Le menu reutilise
                      `RowActionsMenu` : le placement haut/bas mesure sur la
                      hauteur reelle, la fermeture au clic exterieur et
                      l'echappement y sont deja justes, et les refaire ici aurait
                      duplique quatre comportements qui ont chacun coute un
                      defaut avant de l'etre. */}
                  <RowActionsMenu
                    ariaLabel={t("call")}
                    triggerClassName="action-btn"
                    trigger={
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      >
                        <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
                      </svg>
                    }
                    actions={[
                      { label: t("audio_call"), onSelect: () => startCallFromChat("audio") },
                      { label: t("video_call"), onSelect: () => startCallFromChat("video") },
                    ]}
                  />
                </>
              )}

              {/* La place liberee par la fusion des deux boutons d'appel.

                  ⚠️ L'ETAT SE LIT D'UN COUP D'OEIL : un bouton qui commande
                  toute l'application doit dire s'il est allume, sinon on
                  l'actionne pour savoir — et on eteint ce qu'on voulait
                  verifier. */}
              {/*
                ══════ LE BOUCLIER DU CHIFFREMENT A ÉTÉ RETIRÉ ══════

                🔴 DÉCISION DU USER, 12/10/2026 : « ce bouton ne doit pas être
                présent, ça encombre pour rien ; par défaut le chiffrement doit
                être activé, et si quelqu'un veut, il le désactive pour toute
                l'application depuis les paramètres ».

                Il avait raison sur le fond : c'était un bouton qu'on actionne
                UNE fois et qui occupait ensuite la barre pour toujours — et il
                demandait à chacun de comprendre ce qu'est le chiffrement avant
                d'en profiter. Le chiffrement s'active maintenant TOUT SEUL dès
                que c'est possible (voir l'effet `activation silencieuse`).

                ⚠️ LA VÉRIFICATION DU CODE DE SÉCURITÉ N'EST PAS PERDUE : elle
                vivait derrière ce bouton une fois la conversation chiffrée, et
                elle est dans la page « Infos de la discussion » (`chat-info`),
                ainsi que derrière l'alerte de changement de clé — les deux
                endroits où l'on va justement quand on se pose la question.
              */}
              <button
                className="action-btn"
                aria-label={t("trad_globale_titre")}
                aria-pressed={tradGlobale}
                title={tradGlobale ? t("trad_globale_on") : t("trad_globale_off")}
                onClick={ouvrirReglagesTraduction}
                style={
                  tradGlobale
                    ? { background: "var(--accent)", color: "var(--accent-text)" }
                    : undefined
                }
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                >
                  <circle cx="12" cy="12" r="9.5" />
                  <path d="M2.5 12h19" />
                  <path d="M12 2.5c2.5 2.6 3.8 6 3.8 9.5s-1.3 6.9-3.8 9.5c-2.5-2.6-3.8-6-3.8-9.5S9.5 5.1 12 2.5z" />
                </svg>
              </button>
            </>
          )}
          {/* Verrou de conversation. Absent — pas seulement desactive — quand un
              AUTRE appareil du compte a la main : il n'y a rien a reprendre, et
              un bouton grise inviterait a essayer.

              La reservation couvre TOUTE la relation avec ce correspondant :
              les boutons d'appel disparaissent aussi (voir plus haut), et le
              serveur ne fait meme pas sonner ce poste. Il suit le fil en
              lecture, et retrouve tous ses droits quand le detenteur rend la
              main.

              Réservé aux comptes d'entreprise (14/12/2026). Celui qui a la
              main garde toujours le bouton, pour pouvoir la rendre. */}
          {!verrou.parUnAutre && (verrou.parMoi || chat?.reservable === true) && (
            <button
              className={`action-btn${verrou.parMoi ? " action-btn-on" : ""}`}
              aria-label={verrou.parMoi ? t("release_hand") : t("reserve_conversation")}
              title={verrou.parMoi ? t("you_have_hand") : t("reserve_hint")}
              aria-pressed={verrou.parMoi}
              onClick={basculerVerrou}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <rect x="4" y="11" width="16" height="10" rx="2" />
                {verrou.parMoi ? (
                  <path d="M8 11V7a4 4 0 018 0v4" />
                ) : (
                  <path d="M8 11V7a4 4 0 017.5-2" />
                )}
              </svg>
            </button>
          )}
          {/* La traduction automatique n'a plus de bouton ici : c'est un reglage
              de la conversation, pas une action qu'on refait a chaque message. Sa
              place est dans les informations de la discussion, avec la sourdine et
              le blocage. L'en-tete garde les gestes, pas les preferences. */}
          {!infoPanelOpen && (
            <button
              className="action-btn"
              aria-label={t("cinfo_title")}
              title={t("cinfo_title")}
              onClick={ouvrirFiche}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="16" x2="12" y2="12" />
                <line x1="12" y1="8" x2="12.01" y2="8" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Ajoute par quelqu'un : « Rester / Quitter » (01/11/2026). */}
      {arriveeAConfirmer && (
        <div className="bandeau-arrivee">
          <span>{t("grp_join_banner")}</span>
          <button type="button" className="quitter" onClick={quitterDepuisBanniere}>
            {t("grp_leave_short")}
          </button>
          <button type="button" className="rester" onClick={resterIci}>
            {t("grp_stay")}
          </button>
        </div>
      )}

      {/* Quelqu'un qui n'est pas dans mes contacts : l'enregistrer sans
          recopier son ID, ou le bloquer (14/11/2026). */}
      {correspondantAEnregistrer?.publicNumber && (
        <BandeauInconnu
          convId={chatId}
          numero={correspondantAEnregistrer.publicNumber}
          nomProfil={correspondantAEnregistrer.pseudo ?? ""}
        />
      )}

      {/*
        LE BANDEAU DES MESSAGES EPINGLES.

        Hors du corps defilant : dedans, il s'en irait avec le defilement, or
        tout son interet est de rester sous les yeux.

        ⚠️ UNE SEULE LIGNE, QUEL QUE SOIT LE NOMBRE. Empiler les epingles
        mangerait l'ecran — a dix, il ne resterait plus de place pour la
        conversation, qui est ce qu'on est venu lire. Le bandeau montre donc le
        PLUS RECENT et compte les autres ; la liste complete se deroule au clic
        sur le compteur, et se replie aussitot.

        Les epingles dont le message n'est pas CHARGE sont ecartes : le fil ne
        garde que trente messages, et un apercu vide ne menerait nulle part.
      */}
      {(() => {
        const charges = messagesEpingles.filter((id) => messagesById.has(id))
        if (charges.length === 0) return null
        const premier = messagesById.get(charges[0])!
        return (
          <div className="bandeau-epingle-zone">
            <div className="bandeau-epingle">
              <button
                type="button"
                className="bandeau-epingle-principal"
                onClick={() => jumpToMessage(charges[0])}
                title={t("chat_pinned_banner")}
              >
                <span className="bandeau-epingle-icone" aria-hidden="true">
                  <Icone nom="epingle" taille={16} />
                </span>
                <span className="bandeau-epingle-textes">
                  <span className="bandeau-epingle-titre">{t("chat_pinned_banner")}</span>
                  <span className="bandeau-epingle-apercu">
                    {decrireMessageEnLigneSansIcone(premier)}
                  </span>
                </span>
              </button>

              {/* Le compteur n'apparait qu'a partir de DEUX : a un seul epingle,
                  « 1 » n'apprend rien et invite a ouvrir une liste d'une ligne. */}
              {charges.length > 1 && (
                <button
                  type="button"
                  className={`bandeau-epingle-compteur${listeEpinglesOuverte ? " ouvert" : ""}`}
                  onClick={() => setListeEpinglesOuverte((v) => !v)}
                  aria-expanded={listeEpinglesOuverte}
                  aria-label={t("chat_pinned_count", { n: charges.length })}
                  title={t("chat_pinned_count", { n: charges.length })}
                >
                  {charges.length}
                </button>
              )}
            </div>

            {/* La liste deroulee DEFILE dans sa propre boite, plafonnee a 40 %
                de la hauteur : cinquante epingles ne repoussent pas le fil hors
                de l'ecran. */}
            {listeEpinglesOuverte && charges.length > 1 && (
              <ul className="bandeau-epingle-liste">
                {charges.map((id) => {
                  const m = messagesById.get(id)!
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        onClick={() => {
                          jumpToMessage(id)
                          setListeEpinglesOuverte(false)
                        }}
                      >
                        <span className="bandeau-epingle-liste-auteur">
                          {m.senderId === "me" ? t("you") : resolveSenderName(m.senderId)}
                        </span>
                        <span className="bandeau-epingle-liste-apercu">
                          {decrireMessageEnLigneSansIcone(m)}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )
      })()}

      <div ref={messagesBodyRef} className="room-body" onScroll={handleMessagesScroll}>
        {/* Etat du chargement de l'historique ancien, en haut du fil. Rien ne
            s'affiche quand tout est charge : un « debut de la conversation »
            permanent n'apporte rien. */}
        {loadingOlder && (
          <div className="older-state" aria-live="polite">
            <span className="older-spinner" aria-hidden />
            {t("loading")}
          </div>
        )}
        {olderError && !loadingOlder && (
          <div className="older-state">
            <button className="older-retry" onClick={() => void loadOlderMessages()}>
              {t("retry")}
            </button>
          </div>
        )}

        {/*
          ══════ LA CLÉ DU CORRESPONDANT A CHANGÉ ══════

          🔴 C'EST LE SEUL SIGNAL QUI PUISSE RÉVÉLER UNE INTERPOSITION. Deux
          lectures sont possibles, et elles se ressemblent trait pour trait :
          le correspondant a réinstallé, ou quelqu'un a pris sa place entre
          vous. Seul l'utilisateur peut trancher, en vérifiant hors de ce
          canal.

          ⚠️ ON PRÉVIENT SANS BLOQUER — décision du user, 21/09/2026. Refuser
          figerait la conversation sans rien expliquer, alors que le cas le
          plus fréquent est parfaitement innocent : un changement de téléphone.

          ⚠️ EN TÊTE DU FIL, PAS DANS UNE NOTIFICATION QUI PASSE. Un
          avertissement de sécurité qui disparaît au bout de trois secondes
          n'avertit personne.

          ⚠️ FOND ROUGE, ICI, ET C'EST LA DIFFÉRENCE AVEC LA BANNIÈRE DU
          CHIFFREMENT : celle-ci informe, celle-là alerte. Leur donner la même
          couleur reviendrait à dire que les deux se valent.
        */}
        {e2ee?.e2eeActif &&
          peerIdPourCle !== null &&
          alerteCleEcartee !== peerIdPourCle &&
          cleAChange(peerIdPourCle) && (
          <div className="e2ee-alerte" role="alert">
            {/*
              🎨 REFAIT LE 02/10/2026 (« plus beau et professionnel ») : titre,
              nom du correspondant, ce qui est NORMAL avant ce qui inquiète, et
              « Plus tard ». Mêmes textes et même ordre que le mobile
              (`AvertissementCleChangee`, `e2ee_widgets.dart`).
            */}
            <span className="e2ee-alerte-pastille" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M12 3 4.5 6v5.5c0 4.6 3.1 8.6 7.5 9.5 4.4-.9 7.5-4.9 7.5-9.5V6L12 3Z" />
                <path d="M12 8.5v4" />
                <path d="M12 15.5h.01" />
              </svg>
            </span>
            <div className="e2ee-alerte-texte">
              <strong>{t("e2ee_cle_titre")}</strong>
              <span>{t("e2ee_cle_corps", { nom: chat?.name ?? "" })}</span>
              <div className="e2ee-alerte-actions">
                <button
                  type="button"
                  className="e2ee-alerte-plus-tard"
                  onClick={() => {
                    // Un accusé de lecture, pas un accord — même règle que le
                    // mobile : l'alerte vue ne revient pas chaque jour.
                    oublierAvertissement(peerIdPourCle)
                    setAlerteCleEcartee(peerIdPourCle)
                  }}
                >
                  {t("e2ee_cle_plus_tard")}
                </button>
            {/*
              🔴 L'ALERTE MENE A L'ACTION, ELLE N'INFORME PLUS SEULEMENT.

              Dire « la cle a change » a quelqu'un qui n'a aucun moyen de
              trancher, c'est l'inquieter sans l'aider — et lui apprendre a
              ignorer la prochaine. Le bouton mene a la seule chose qui
              reponde a la question : comparer le code hors de ce canal.
            */}
                <button
                  type="button"
                  className="e2ee-alerte-action"
                  onClick={() => setVerifOuverte(true)}
                >
                  {t("e2ee_cle_verifier")}
                </button>
              </div>
            </div>
          </div>
        )}

        {grouped.map(({ date, items }) => (
          <div key={date}>
            <div className="date-sep">
              <div className="date-sep-line" />
              <div className="date-sep-txt">{date}</div>
              <div className="date-sep-line" />
            </div>

            {(() => {
              /*
               * ══════ « À PARTIR D'ICI, CHIFFRÉ » ══════
               *
               * 🔴 LES ANCIENS MESSAGES RESTENT LISIBLES, et c'est une
               * décision, pas un oubli : le serveur ne peut pas les chiffrer
               * rétroactivement — il faudrait qu'un client les relise, les
               * chiffre et les repose, ce qui suppose qu'il les ait TOUS et
               * que personne n'ait changé d'appareil depuis.
               *
               * ⚠️ IL FAUT DONC LE DIRE. Un fil dont la moitié est protégée et
               * l'autre non, sans rien qui marque la frontière, laisse croire
               * que TOUT l'est. Cette ligne est la seule chose qui empêche ce
               * malentendu — et sur du chiffrement, un malentendu fait prendre
               * des risques qu'on croyait écartés.
               *
               * ⚠️ ON ENVELOPPE LA BOUCLE AU LIEU D'Y TOUCHER. Elle rend des
               * formes différentes selon le type d'entrée — appel, répondeur,
               * message — et y insérer une branche de plus aurait demandé de
               * modifier chacun de ses retours. Poser la bannière APRÈS coup,
               * dans le tableau rendu, ne touche à aucun d'eux.
               */
              const rendus = items.map((item, indexFil) => {
              if (item.kind === "call") {
                return <CallEventChip key={`call-${item.call.id}`} call={item.call} />
              }
              /*
               * ══════ L'APPEL MANQUE ET SA MESSAGERIE, DANS UN SEUL CADRE ══════
               *
               * 🔴 ILS PARAISSAIENT EN DEUX FOIS : l'avis d'appel manque, puis une
               * bulle vocale sans rapport visible. Qui n'avait pas suivi lisait
               * deux evenements la ou il n'y en a qu'un — on a appele, personne
               * n'a repondu, voici ce qui a ete dit.
               *
               * ⚠️ `isMe` VAUT TOUJOURS `false` POUR LE LECTEUR. Le fond de la
               * pastille est clair des deux cotes ; le rendu « mes bulles »,
               * blanc sur fond fonce, y serait illisible. Ce n'est pas une
               * erreur de bord : c'est le fond qui commande, pas l'auteur.
               */
              if (item.kind === "repondeur") {
                const vocal = item.msg
                return (
                  <MessageErrorBoundary key={`rep-${item.call.id}`} name={t("rep_messagerie")}>
                    <CallEventChip
                      call={item.call}
                      enfant={
                        <div>
                          <div
                            style={{
                              fontSize: "0.6875rem",
                              fontWeight: 600,
                              opacity: 0.8,
                              marginBottom: 4,
                            }}
                          >
                            {t("rep_messagerie")}
                          </div>
                          {vocal.mediaUrl && vocal.type === "video" ? (
                            /* Une messagerie laissee apres un appel VIDEO est
                               une video : on avait appele en video, et repondre
                               par la voix seule perdrait ce qu'on montrait. */
                            <video
                              src={resolveMediaUrl(vocal.mediaUrl)}
                              controls
                              preload="metadata"
                              playsInline
                              style={{
                                width: "100%",
                                maxWidth: 240,
                                borderRadius: 10,
                                background: "#000",
                                display: "block",
                              }}
                            />
                          ) : vocal.mediaUrl ? (
                            <AudioPlayer
                              src={resolveMediaUrl(vocal.mediaUrl)}
                              durationMs={vocal.durationMs}
                              isMe={false}
                            />
                          ) : (
                            /* Le media peut manquer — envoi encore en cours, ou
                               efface. Dire qu'il y a eu un message vaut mieux
                               qu'un lecteur qui ne jouerait rien. */
                            <div style={{ fontSize: "0.6875rem", opacity: 0.7 }}>{t("rep_envoi")}</div>
                          )}
                        </div>
                      }
                    />
                  </MessageErrorBoundary>
                )
              }
              if (item.kind === "album") {
                const lot = item.msgs
                const head = lot[0]
                const albumIsMe = head.senderId === "me"
                // Les actions portent sur tout le lot : c'est ce que l'utilisateur
                // voit, un seul envoi. Supprimer une tuile sur cinq n'aurait pas
                // de sens face a une grille unique.
                return (
                  <MessageErrorBoundary
                    key={`album-${head.id}`}
                    name={t("f2_n_files", { count: lot.length })}
                  >
                    <MessageBubble
                    conversationId={chatId}
                      msg={head}
                      isMe={albumIsMe}
                      replyMsg={head.replyTo ? messagesById.get(head.replyTo) : undefined}
                      onReply={setReplyTo}
                      onQuickReply={sendQuickReplyText}
                      onOpenImage={(url, name) => setLightbox({ url, name })}
                      onOpenGalerie={(msgs, index) => setGallery({ msgs, index })}
                      // Dedoublonne par id : les tuiles issues d'UN message a
                      // plusieurs medias le partagent, et il ne faut pas
                      // envoyer N suppressions pour un seul message.
                      onDelete={(_, scope) => {
                        const vus = new Set<string>()
                        lot.forEach((m) => {
                          if (vus.has(m.id)) return
                          vus.add(m.id)
                          handleDelete(m, scope)
                        })
                      }}
                      onForward={demanderTransfert}
                      onSignaler={demanderSignalement}
                      onShare={demanderPartage}
                      onReessayer={reessayerEnvoi}
                      onBasculerPause={basculerPauseEnvoi}
                      onCopy={handleCopy}
                      onReagir={depart ? undefined : reagirAuMessage}
                      nomDe={resolveSenderName}
                      isGroup={chat?.isGroup}
                      senderName={
                        !albumIsMe && chat?.isGroup ? resolveSenderName(head.senderId) : undefined
                      }
                      senderAvatar={
                        !albumIsMe && chat?.isGroup ? resolveSenderAvatar(head.senderId) : undefined
                      }
                      onOuvrirMention={ouvrirMention}
                      albumMsgs={lot}
                      onOpenAlbum={(index) => {
                        // Un lot chiffré s'ouvre sur ses copies déchiffrées : la
                        // galerie ne sait lire que des adresses, on lui en donne
                        // de locales (blob:), jamais le fichier du serveur.
                        if (!lot.some((m) => m.mediaChiffre)) {
                          setGallery({ msgs: lot, index })
                          return
                        }
                        void Promise.all(
                          lot.map(async (m) =>
                            m.mediaChiffre
                              ? {
                                  ...m,
                                  mediaUrl: URL.createObjectURL(await ouvrirMediaChiffre(m.mediaChiffre)),
                                  mediaMime: m.mediaChiffre.mime,
                                  fileName: m.mediaChiffre.nom,
                                }
                              : m
                          )
                        )
                          .then((msgs) => setGallery({ msgs, index }))
                          .catch(() => error(t("e2ee_media_echec")))
                      }}
                      autoTraduction={autoTraduction}
                      sansTraduction={!!chat?.isGroup || compteOfficiel}
                      langueSourceDeclaree={langueDeclaree}
                    />
                  </MessageErrorBoundary>
                )
              }
              const msg = item.msg
              const isMe = msg.senderId === "me"
              const reply = msg.replyTo ? messagesById.get(msg.replyTo) : undefined
              /*
               * LE NOM SUR LE PREMIER MESSAGE D'UNE SERIE SEULEMENT.
               *
               * Repeter le nom sous chaque bulle d'un meme auteur bruite le fil
               * et fait perdre le fil justement — c'est pourquoi toutes les
               * messageries l'omettent. Une bulle ouvre une serie des que la
               * precedente vient de quelqu'un d'autre, ou n'est pas une bulle
               * du tout : un avis d'appel, une grille de medias ou un separateur
               * de jour coupent la serie, sinon deux messages separes par une
               * heure de conversation paraitraient consecutifs.
               *
               * Le separateur de non-lus coupe aussi : il marque une reprise de
               * lecture, et le premier message d'apres doit se presenter.
               *
               * Un AVIS du groupe coupe aussi (recette du 10/12/2026). Il est
               * range au nom de celui qui a agi (« bob a ete retire par carol »
               * porte l'identifiant de Carol) : sans cette regle, le message
               * que Carol ecrit juste apres paraissait la suite d'une serie,
               * et son nom disparaissait.
               */
              const precedent = indexFil > 0 ? items[indexFil - 1] : undefined
              const ouvreUneSerie =
                precedent === undefined ||
                precedent.kind !== "msg" ||
                precedent.msg.type === "system" ||
                precedent.msg.senderId !== msg.senderId ||
                msg.id === frontiereNonLus
              const resolvedName =
                !isMe && chat?.isGroup && ouvreUneSerie
                  ? resolveSenderName(msg.senderId)
                  : undefined
              // Auteur du message cite : affiche en tete du bloc de citation.
              const quotedSenderId = msg.replySnapshot?.senderId ?? reply?.senderId
              const quoteAuthor = quotedSenderId ? resolveSenderName(quotedSenderId) : undefined
              return (
                <MessageErrorBoundary
                  key={msg.id}
                  name={msg.fileName ?? msg.content}
                  size={msg.fileSize}
                >
                  {/* Frontiere du non-lu : une ligne centree, juste au-dessus du
                      premier message arrive pendant qu'on lisait ailleurs. Elle
                      repond a « ou en etais-je ? » puis s'efface d'elle-meme. */}
                  {msg.id === frontiereNonLus && (
                    <div className="separateur-non-lus" data-separateur-non-lus="1">
                      <span>{t("unread_below")}</span>
                    </div>
                  )}
                  <MessageBubble
                    conversationId={chatId}
                    key={msg.id}
                    msg={msg}
                    isMe={isMe}
                    replyMsg={reply}
                    onReply={setReplyTo}
                    onQuickReply={sendQuickReplyText}
                    onOpenImage={(url, name) => setLightbox({ url, name })}
                    onOpenGalerie={(msgs, index) => setGallery({ msgs, index })}
                    onDelete={handleDelete}
                    onForward={demanderTransfert}
                    onSignaler={demanderSignalement}
                    onShare={demanderPartage}
                    onEdit={peutModifier(msg) ? demarrerModification : undefined}
                    onReessayer={reessayerEnvoi}
                    onBasculerPause={basculerPauseEnvoi}
                    onCopy={handleCopy}
                    isGroup={chat?.isGroup}
                    nbLectures={compterLectures(msg)}
                    onOuvrirMention={ouvrirMention}
                    onInfos={setInfosMsg}
                    estEpingle={messagesEpingles.includes(msg.id)}
                    onTogglePin={basculerEpingle}
                    onReagir={depart ? undefined : reagirAuMessage}
                    nomDe={resolveSenderName}
                    senderName={resolvedName}
                    senderAvatar={resolvedName ? resolveSenderAvatar(msg.senderId) : undefined}
                    quoteAuthor={quoteAuthor}
                    onJumpToMessage={jumpToMessage}
                    autoTraduction={autoTraduction}
                    sansTraduction={!!chat?.isGroup || compteOfficiel}
                      langueSourceDeclaree={langueDeclaree}
                  />
                </MessageErrorBoundary>
              )
            })
              /*
               * ⚠️ LE PREMIER MESSAGE CHIFFRE DU JOUR AFFICHE, et la garde
               * ci-dessous evite qu elle reparaisse a chaque separateur de date :
               * une fois le fil passe au chiffre, TOUS les jours suivants le sont.
               * Sans cela, la banniere se repeterait tous les jours, et une
               * indication qui se repete cesse d etre lue.
               */
              const place = items.findIndex(
                (it) => it === premierChiffreId,
              )
              if (place >= 0) {
                rendus.splice(
                  place,
                  0,
                  <div className="e2ee-banniere" key="e2ee-banniere">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      {/* ⚠️ LE MÊME BOUCLIER QUE LE BOUTON. Deux dessins pour
                          une seule idée obligeraient à apprendre deux fois. */}
                      <path d="M12 2.8 4.5 6v6c0 4.6 3.1 8.2 7.5 9.2 4.4-1 7.5-4.6 7.5-9.2V6L12 2.8z" />
                      <path d="m8.8 11.8 2.3 2.3 4.1-4.4" />
                    </svg>
                    <span>{t("e2ee_banner")}</span>
                    {/*
                      LE BADGE « VERIFIE », DANS LA BANNIERE ET NULLE PART AILLEURS.

                      🔴 IL NE DIT PAS « C'EST SUR ». Il dit « VOUS avez compare
                      ce code ». Le produit n'en sait rien de plus que ce que
                      l'utilisateur a declare — et la nuance est tout le sujet.

                      ⚠️ IL DISPARAIT TOUT SEUL si la cle change, parce que la
                      verification est rangee AVEC la cle comparee. Un badge qui
                      survivrait a un changement de cle affirmerait le contraire
                      de la verite au moment exact ou ca compte.
                    */}
                    {peerIdPourCle !== null && estVerifie(peerIdPourCle) && (
                      <span className="e2ee-badge-verifie">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M20 6 9 17l-5-5" />
                        </svg>
                        {t("e2ee_verif_fait")}
                      </span>
                    )}
                  </div>,
                )
              }
              return rendus
            })()}
          </div>
        ))}

        <div ref={bottomRef} />
      </div>

      {/* Retour au fil. N'apparait qu'une fois eloigne du bas : pose en
          permanence, il masquerait un message pour rien. Le compte des non-lus
          le change de nature — « revenir en bas » et « trois messages
          t'attendent » n'appellent pas le meme geste, et la fleche vise alors
          la frontiere du non-lu plutot que le dernier message. */}
      <div className="retour-fil-zone" aria-hidden={!loinDuBas}>
        {loinDuBas && (
          <button
            type="button"
            className={`retour-fil${nbNonLus > 0 ? " a-des-non-lus" : ""}`}
            onClick={revenirEnBas}
            aria-label={nbNonLus > 0 ? t("go_to_unread") : t("go_to_latest")}
            title={nbNonLus > 0 ? t("go_to_unread") : t("go_to_latest")}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M19 12l-7 7-7-7" />
            </svg>
            {nbNonLus > 0 && (
              <span className="retour-fil-compte">{nbNonLus > 99 ? "99+" : nbNonLus}</span>
            )}
          </button>
        )}
      </div>

      {/*
        LE BANDEAU D'ACTIVITÉ — « en train d'écrire… », sous le dernier message.

        🔴 IL EST HORS DE LA ZONE DÉFILANTE, ET C'EST VOULU. Placé DEDANS, il
        n'était visible qu'en bas de conversation : remonter de trois messages le
        faisait disparaître alors que l'autre tapait toujours. Ici il reste sous
        les yeux, juste au-dessus du champ.

        ⚠️ MÊME PLACE ET MÊME ORDRE QUE L'APP MOBILE — la liste, puis l'activité,
        puis le champ (`chat_screen.dart`, `ActivityIndicatorBar`). Les deux
        clients doivent se ressembler : c'est la même conversation vue de deux
        écrans.

        ⚠️ LE CONTENEUR EST TOUJOURS RENDU, vide quand personne ne tape. C'est ce
        qui permet à la hauteur de s'animer au lieu de faire sauter le champ de
        saisie d'un coup — l'équivalent de l'`AnimatedSize` du mobile.
      */}
      <div className={`bandeau-activite${isTyping ? " visible" : ""}`} aria-live="polite">
        {isTyping && (
          <div className="activite-pastille">
            <span className="activite-points" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="activite-texte">{libelleFrappe ?? t("f2_typing")}</span>
          </div>
        )}
      </div>

      {edition && (
        <div className="reply-bar">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z" />
          </svg>
          <div className="reply-bar-content">
            <div className="reply-bar-label">{t("msg_modification_en_cours")}</div>
            <div className="reply-bar-txt">{sansMarqueurs(edition.content ?? "")}</div>
          </div>
          <button
            className="reply-cancel"
            onClick={annulerModification}
            aria-label={t("msg_annuler_modification")}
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
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      )}

      {replyTo && (
        <div className="reply-bar">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <polyline points="9 17 4 12 9 7" />
            <path d="M20 18v-2a4 4 0 00-4-4H4" />
          </svg>
          {/* Sur un media, content est vide : le bandeau restait blanc et on ne
              savait plus a quoi on repondait. */}
          {hasQuotedMedia(replyTo) && <QuoteThumbnail msg={replyTo} />}
          <div className="reply-bar-content">
            <div className="reply-bar-label">{t("reply_to")}</div>
            <div className="reply-bar-txt">
              {hasQuotedMedia(replyTo) ? quotedMediaLabel(replyTo) : sansMarqueurs(replyTo.content ?? "")}
            </div>
          </div>
          <button
            className="reply-cancel"
            onClick={() => setReplyTo(null)}
            aria-label={t("cancel_reply")}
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
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      )}

      {/* Un autre appareil du compte a la main : on remplace la zone de saisie
          plutot que de la desactiver. Un champ grise laisse chercher pourquoi ;
          une phrase qui nomme le detenteur repond avant qu'on se pose la
          question. Le fil, lui, reste entierement lisible. */}
      {/* Le compte officiel ne recoit pas de reponse : on le dit a la place
          du champ, comme les comptes d'entreprise de WhatsApp. */}
      {depart ? (
        // Plus membre du groupe : les messages restent lisibles, l'écriture non.
        <div className="room-input-wrap">
          <div className="room-locked" data-depart-groupe>
            <span>
              {!depart.exclu
                ? t("grp_quitte")
                : depart.par
                  ? t("grp_retire_par").replace("{name}", depart.par)
                  : t("grp_retire")}
            </span>
          </div>
        </div>
      ) : compteOfficiel ? (
        <div className="room-input-wrap">
          <div className="room-locked">
            <span>
              {t(
                backendChat?.badge?.type === "organisation"
                  ? "organisation_pas_de_reponse"
                  : "officiel_pas_de_reponse",
              )}
            </span>
          </div>
        </div>
      ) : annonceSansMoi ? (
        // Mode annonce : seuls les admins ecrivent dans ce groupe.
        <div className="room-input-wrap">
          <div className="room-locked">
            <span>{t("grp_only_admins_send")}</span>
          </div>
        </div>
      ) : verrou.parUnAutre ? (
        <div className="room-input-wrap">
          <div className="room-locked">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <rect x="4" y="11" width="16" height="10" rx="2" />
              <path d="M8 11V7a4 4 0 018 0v4" />
            </svg>
            <span>
              {verrou.detenteur
                ? t("has_the_hand").replace("{name}", verrou.detenteur)
                : t("locked_by_device")}
              {/* On dit ce qui est reserve, pas seulement qu'il l'est : sans
                  cette precision, on chercherait pourquoi les boutons d'appel
                  ont disparu. */}
              <span className="room-locked-detail">{t("locked_detail")}</span>
            </span>
          </div>
        </div>
      ) : (
        <div className="room-input-wrap">
          <input
            ref={fileRef}
            type="file"
            multiple
            style={{ display: "none" }}
            onChange={handleFileSelect}
          />

          {barreFormatOuverte && !recording && (
            <div className="barre-format" role="toolbar" aria-label={t("formatting")}>
              {MARQUEURS.map((m) => (
                <button
                  key={m.code}
                  type="button"
                  className={`barre-format-btn mf-${m.style}`}
                  /*
                   * ⚠️ `onMouseDown` + `preventDefault` : sans lui, cliquer le
                   * bouton retire le focus du champ, et la sélection qu'on veut
                   * mettre en forme est perdue avant même le clic.
                   */
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => appliquerStyle(m.code)}
                  title={t(m.cle as "format_bold")}
                  aria-label={t(m.cle as "format_bold")}
                >
                  {m.style === "manuscrit" ? "Aa" : m.style === "souligne" ? "U" : m.style === "barre" ? "S" : m.style === "italique" ? "I" : "B"}
                </button>
              ))}
            </div>
          )}

          <div
            ref={attachRef}
            className="room-input-row"
            style={{ position: "relative" }}
            onMouseLeave={() => setShowAttach(false)}
          >
            {emojisOuverts && (
              <SelecteurEmojis
                onChoisir={insereEmoji}
                onFermer={() => setEmojisOuverts(false)}
                onSticker={(s) => void envoyerSticker(s)}
              />
            )}

            {/* Popup attachement */}
            {showAttach && (
              <div className="attach-menu">
                {/*
                  ✅ LES PIÈCES JOINTES D'UN FIL CHIFFRÉ SONT CHIFFRÉES depuis le
                  03/10/2026 (chapitre 24) : l'avertissement « les pièces jointes
                  ne sont pas chiffrées » posé le 21/09 a été retiré — il serait
                  devenu faux. Voir `envoyerMediaChiffre`.
                */}
                <button
                  className="attach-opt"
                  onClick={() => {
                    envoiSensibleRef.current = false
                    fileRef.current!.accept = "image/*"
                    fileRef.current!.click()
                  }}
                >
                  <div
                    className="attach-icon"
                    style={{ background: "#a78bfa20", color: "#a78bfa" }}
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
                      <rect x="3" y="3" width="18" height="18" rx="2" />
                      <circle cx="8.5" cy="8.5" r="1.5" />
                      <polyline points="21 15 16 10 5 21" />
                    </svg>
                  </div>
                  {t("f2_photo_image")}
                </button>
                <button
                  className="attach-opt"
                  onClick={() => {
                    envoiSensibleRef.current = false
                    fileRef.current!.accept = ".mp4,.mov,.avi,.mkv,.webm"
                    fileRef.current!.click()
                  }}
                >
                  <div
                    className="attach-icon"
                    style={{ background: "#8b5cf620", color: "#8b5cf6" }}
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
                      <polygon points="23 7 16 12 23 17 23 7" />
                      <rect x="1" y="5" width="15" height="14" rx="2" />
                    </svg>
                  </div>
                  {t("video")}
                </button>
                <button
                  className="attach-opt"
                  onClick={() => {
                    envoiSensibleRef.current = false
                    fileRef.current!.accept =
                      ".pdf,.doc,.docx,.txt,.tsx,.css,.json,.py,.java,.cpp,.h,.md,.yaml,.yml,.properties,.xml,.php"
                    fileRef.current!.click()
                  }}
                >
                  <div
                    className="attach-icon"
                    style={{ background: "var(--info)20", color: "var(--info)" }}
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
                      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                    </svg>
                  </div>
                  {t("f2_document")}
                </button>
                <button
                  className="attach-opt"
                  onClick={() => {
                    envoiSensibleRef.current = false
                    fileRef.current!.accept = ".mp3,.aac,.acc,.wav,.ogg,.m4a,.flac,.webm"
                    fileRef.current!.click()
                  }}
                >
                  <div
                    className="attach-icon"
                    style={{ background: "var(--success)20", color: "var(--success)" }}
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
                      <path d="M9 18V5l12-2v13" />
                      <circle cx="6" cy="18" r="3" />
                      <circle cx="18" cy="16" r="3" />
                    </svg>
                  </div>
                  {t("cinfo_audio")}
                </button>
                <button
                  className="attach-opt"
                  onClick={() => {
                    envoiSensibleRef.current = false
                    fileRef.current!.accept = "*/*"
                    fileRef.current!.click()
                  }}
                >
                  <div
                    className="attach-icon"
                    style={{ background: "#6b728020", color: "#6b7280" }}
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
                      <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
                    </svg>
                  </div>
                  {t("f2_any_file")}
                </button>
                {/* DOCUMENT SENSIBLE (24/10/2026) : fils chiffrés seulement,
                    comme sur le mobile. Le destinataire l'ouvre dans la
                    visionneuse protégée ; il ne se partage ni ne se transfère,
                    et toute copie téléchargée est signée. */}
                {estChiffree(chatId) && (
                  <button
                    className="attach-opt"
                    onClick={() => {
                      envoiSensibleRef.current = true
                      fileRef.current!.accept = "*/*"
                      fileRef.current!.click()
                    }}
                  >
                    <div
                      className="attach-icon"
                      style={{ background: "#e5393520", color: "#e53935" }}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                        <path d="m9 12 2 2 4-4" />
                      </svg>
                    </div>
                    {t("sens_option")}
                  </button>
                )}
                {/* Fiche de contact. Seule entree du menu qui n'ouvre PAS le
                    selecteur de fichiers : elle ouvre la fenetre de choix, d'ou
                    l'on prend un contact du repertoire ou l'on compose un
                    numero. L'allure est celle des entrees voisines ; la teinte
                    vient de la variable d'accent et non d'une couleur ecrite en
                    dur, pour suivre les quatre themes. */}
                <button
                  className="attach-opt"
                  onClick={() => {
                    setShowAttach(false)
                    setPartageContact(true)
                  }}
                >
                  <div
                    className="attach-icon"
                    style={{ background: "var(--accent-dim)", color: "var(--accent)" }}
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <path d="M19 8v6M22 11h-6" />
                    </svg>
                  </div>
                  {t("pc_menu_entry")}
                </button>
              </div>
            )}

            <button
              className="attach-btn"
              /* PAS D'OUVERTURE AU SURVOL. `onMouseEnter` se declenche sur
                 tactile au PREMIER CONTACT : le menu surgissait donc des qu'on
                 posait le doigt pour faire defiler la zone de saisie, et il
                 fallait le refermer avant de pouvoir ecrire. Sur ordinateur, il
                 s'ouvrait sous le curseur qui ne faisait que passer.
                 Le clic ouvre, le clic ailleurs ferme, Echap ferme — le meme
                 geste que tous les autres menus de l'application. */
              onClick={() => setShowAttach((v) => !v)}
              aria-expanded={showAttach}
              aria-label={t("attach_file")}
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
              </svg>
            </button>

            {!recording && (
              <button
                type="button"
                className={`attach-btn emoji-declencheur${emojisOuverts ? " actif" : ""}`}
                onClick={() => {
                  setShowAttach(false)
                  setEmojisOuverts((v) => !v)
                }}
                aria-expanded={emojisOuverts}
                aria-label={t("emojis")}
                title={t("emojis")}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M8.5 14.5c.9 1.3 2.1 2 3.5 2s2.6-.7 3.5-2M9 9.5h.01M15 9.5h.01" />
                </svg>
              </button>
            )}

            {recording ? (
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "8px 12px",
                }}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    background: "var(--danger)",
                    animation: "pulse 1.2s ease-in-out infinite",
                  }}
                />
                <span
                  style={{
                    color: "var(--text-primary)",
                    fontSize: "0.8125rem",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {formatAudioDuration(recordSec * 1000)}
                </span>
                <span style={{ color: "var(--text-muted)", fontSize: "0.75rem", flex: 1 }}>
                  {t("recording_voice")}
                </span>
                <button
                  onClick={() => stopRecording(true)}
                  aria-label={t("cancel_voice")}
                  style={{
                    background: "none",
                    border: "1px solid var(--border-default)",
                    borderRadius: 8,
                    padding: "6px 12px",
                    color: "var(--text-secondary)",
                    fontSize: "0.75rem",
                    cursor: "pointer",
                  }}
                >
                  {t("cancel")}
                </button>
                <button
                  className="send-btn"
                  onClick={() => stopRecording(false)}
                  aria-label={t("send_voice")}
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="var(--bg-base)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  >
                    <line x1="22" y1="2" x2="11" y2="13" />
                    <polygon points="22 2 15 22 11 13 2 9 22 2" />
                  </svg>
                </button>
              </div>
            ) : (
              <>
                {/*
                  LA LISTE DES MEMBRES, au-dessus du champ. Elle sort du `@`
                  qu'on vient de taper et doit rester sous les yeux. Rien ne
                  s'affiche si aucun membre ne correspond : un panneau vide
                  au-dessus du clavier serait pire que pas de panneau.
                */}
                {requeteMention !== null &&
                  (proposerTous() || membresProposes().length > 0) && (
                  <div className="room-mentions" role="listbox">
                    {/* EN TETE : c'est la mention la plus consequente — elle
                        notifie tout le monde — et celle qu'on cherche le plus
                        souvent quand on ouvre la liste. */}
                    {proposerTous() && (
                      <button
                        type="button"
                        role="option"
                        aria-selected={false}
                        className="room-mention-item tous"
                        onClick={insereMentionTous}
                        title={t("chat_mention_all_hint")}
                      >
                        <span className="room-mention-tous-nom">@{libelleTous}</span>
                        <span className="room-mention-tous-aide">
                          {t("chat_mention_all_hint")}
                        </span>
                      </button>
                    )}
                    {membresProposes().map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        role="option"
                        aria-selected={false}
                        className="room-mention-item"
                        onClick={() => insereMention(m.id, m.nom)}
                      >
                        {m.nom}
                      </button>
                    ))}
                  </div>
                )}
                <textarea
                  ref={inputRef}
                  className="room-textarea"
                  placeholder={t("thr_message_placeholder")}
                  value={input}
                  onChange={handleInput}
                  onKeyDown={handleKeyDown}
                  rows={1}
                  aria-label={t("type_message")}
                  /*
                   * La colonne `message.content` est un VARCHAR(500) : au-dela,
                   * le serveur COUPE. Borner la saisie evite d'ecrire un texte
                   * qui arriverait ampute sans avertissement.
                   *
                   * `maxLength` borne aussi le COLLER, pas seulement la frappe
                   * — c'est le cas qui compte, personne ne tape 500 caracteres
                   * a la main. La coupe defensive de `handleInput` reste utile
                   * pour ce que l'attribut ne couvre pas (glisser-deposer de
                   * texte, saisie predictive de certains navigateurs).
                   */
                  maxLength={LONGUEUR_MAX_CONTENU}
                />
                {/*
                 * Compteur « reste N caracteres », visible seulement a partir de
                 * 50 caracteres de la fin : toujours affiche, il occuperait une
                 * place permanente pour une limite que la quasi-totalite des
                 * messages n'atteint jamais.
                 */}
                {/* Le « A » du mobile : ouvre la barre de mise en forme. */}
                <button
                  type="button"
                  className={`attach-btn bouton-format${barreFormatOuverte ? " actif" : ""}`}
                  onClick={() => setBarreFormatOuverte((v) => !v)}
                  aria-expanded={barreFormatOuverte}
                  aria-label={t("formatting")}
                  title={t("formatting")}
                >
                  <span aria-hidden="true">A</span>
                </button>
                {LONGUEUR_MAX_CONTENU - input.length <= 50 && (
                  <span
                    className="compteur-longueur"
                    aria-live="polite"
                    style={{
                      fontSize: "0.6875rem",
                      marginRight: "6px",
                      alignSelf: "flex-end",
                      // A zero la saisie est bloquee : le rouge explique
                      // pourquoi le clavier « ne repond plus ».
                      color:
                        input.length >= LONGUEUR_MAX_CONTENU
                          ? "var(--danger, #d33)"
                          : "var(--text-muted, #888)",
                      fontWeight: input.length >= LONGUEUR_MAX_CONTENU ? 600 : 400,
                    }}
                  >
                    {LONGUEUR_MAX_CONTENU - input.length}
                  </span>
                )}

                {input.trim() ? (
                  <button
                    className="send-btn"
                    onClick={sendMessage}
                    aria-label={t("send")}
                  >
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="var(--bg-base)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    >
                      <line x1="22" y1="2" x2="11" y2="13" />
                      <polygon points="22 2 15 22 11 13 2 9 22 2" />
                    </svg>
                  </button>
                ) : (
                  <button
                    className="send-btn"
                    onClick={() => void startRecording()}
                    aria-label={t("record_voice")}
                    title={t("record_voice")}
                  >
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="var(--bg-base)"
                      strokeWidth="2"
                      strokeLinecap="round"
                    >
                      <path d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z" />
                      <path d="M19 10v2a7 7 0 01-14 0v-2M12 19v4M8 23h8" />
                    </svg>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {infoPanelOpen && (
        <aside className="chat-info-drawer">
          <ChatInfoPage
            embedded
            onEmbeddedClose={() => {
              setInfoPanelOpen(false)
              retenirPanneauInfos(false)
            }}
          />
        </aside>
      )}

      {/* Visionneuse d'image plein ecran */}
      {gallery && (
        <MediaGallery msgs={gallery.msgs} index={gallery.index} onClose={() => setGallery(null)} />
      )}

      {photoAModifier !== null && pendingMedia[photoAModifier] && (
        <EditeurStatut
          fichier={pendingMedia[photoAModifier].file}
          onAnnuler={() => setPhotoAModifier(null)}
          onValider={(modifie) => {
            const i = photoAModifier
            setPhotoAModifier(null)
            if (modifie === pendingMedia[i]?.file) return
            setPendingMedia((prev) =>
              prev.map((item, j) => {
                if (j !== i) return item
                try {
                  URL.revokeObjectURL(item.url)
                } catch {
                  /* deja libere */
                }
                return {
                  ...item,
                  file: modifie,
                  url: URL.createObjectURL(modifie),
                  mime: modifie.type || item.mime,
                  compression: compresserImage(modifie, item.niveau),
                }
              })
            )
          }}
        />
      )}
      {aSignaler && (
        <FenetreSignalement
          cible={{
            type: "message",
            messageId: aSignaler.id,
            extrait: aSignaler.content || undefined,
            chiffre: Boolean(aSignaler.chiffre),
            auteurNumero: chat?.membersInfo?.find((m) => m.id === aSignaler.senderId)?.publicNumber ?? null,
          }}
          onFermer={() => setASignaler(null)}
        />
      )}
      {pendingMedia.length > 0 && (
        <MediaComposer
          items={pendingMedia}
          index={Math.min(pendingIndex, pendingMedia.length - 1)}
          onIndexChange={setPendingIndex}
          onCaptionChange={(index, caption) =>
            setPendingMedia((prev) =>
              prev.map((item, i) => (i === index ? { ...item, caption } : item))
            )
          }
          onRemove={removePendingMedia}
          onCancel={closeMediaComposer}
          onSend={sendPendingMedia}
          onModifier={setPhotoAModifier}
          /*
           * CHANGER DE NIVEAU RELANCE LA COMPRESSION, et il n'y a pas d'autre
           * voie : le résultat de l'autre niveau n'existe pas encore. On ne
           * garde pas les deux en mémoire — dix vidéos transcodées deux fois
           * feraient tomber l'onglet — et on ne les calcule pas d'avance, ce
           * qui doublerait le travail pour un bouton rarement touché.
           *
           * ⚠️ UN SUIVI NEUF À CHAQUE FOIS : l'ancien a déjà publié 100 %, et
           * le réutiliser afficherait une compression finie avant de commencer.
           */
          onBasculerNiveau={(index) =>
            setPendingMedia((prev) =>
              prev.map((item, i) => {
                if (i !== index) return item
                const niveau: NiveauQualite = item.niveau === "haute" ? "normal" : "haute"
                const suivi = item.kind === "video" && videoCompressible() ? creerSuivi() : undefined
                return {
                  ...item,
                  niveau,
                  suivi,
                  compression:
                    item.kind === "image"
                      ? compresserImage(item.file, niveau)
                      : item.kind === "video" && suivi
                        ? compresserVideo(item.file, suivi.publier, niveau)
                        : item.compression,
                }
              })
            )
          }
        />
      )}

      {/*
        LA FICHE OUVERTE DEPUIS UNE MENTION.
        Feuille montante sur telephone, panneau a droite sur grand ecran : la
        bascule vit dans le composant, cet ecran ne connait que « ouvert ».
      */}
      {listeMembresOuverte && (
        <PanneauMembre
          membres={membresDuGroupe()}
          titreListe={chat?.name}
          monId={getMyUserId()}
          jeSuisAdmin={jeSuisAdminDuGroupe}
          onFermer={() => setListeMembresOuverte(false)}
          onRetirer={jeSuisAdminDuGroupe ? retirerDuGroupe : undefined}
          onNommerAdmin={jeSuisAdminDuGroupe ? nommerAdmin : undefined}
        />
      )}

      {mentionOuverte && (
        <PanneauMembre
          membre={mentionOuverte}
          monId={getMyUserId()}
          jeSuisAdmin={jeSuisAdminDuGroupe}
          onEcrire={ecrireAuMembre}
          onAppeler={appelerMembre}
          onFermer={() => setMentionOuverte(null)}
          onRetirer={jeSuisAdminDuGroupe ? retirerDuGroupe : undefined}
          onNommerAdmin={jeSuisAdminDuGroupe ? nommerAdmin : undefined}
        />
      )}

      {/*
        L'ECRAN DE COMPARAISON DES CODES DE SECURITE.

        ⚠️ SEULEMENT SUR UN FIL CHIFFRE ET EN TETE-A-TETE. En groupe il n'y a
        pas d'identite unique a comparer — le chiffrement des groupes est hors
        perimetre, et proposer l'ecran laisserait croire le contraire.
      */}
      {verifOuverte && peerIdPourCle !== null && (
        <E2eeVerification
          peerUserId={peerIdPourCle}
          peerName={chat?.name ?? ""}
          onClose={() => setVerifOuverte(false)}
        />
      )}

      {lightbox && (
        <ImageLightbox url={lightbox.url} name={lightbox.name} onClose={() => setLightbox(null)} />
      )}

      {/* Infos d'un de mes messages de groupe (14/11/2026). */}
      {infosMsg && chatId && (
        <FenetreInfosMessage convId={chatId} messageId={infosMsg.id} onFermer={() => setInfosMsg(null)} />
      )}

      {/* Partager : dans Alanya Work (le transfert) ou vers une autre application. */}
      {partageMsg && (
        <FenetrePartage
          msg={{
            type: partageMsg.type,
            content: partageMsg.content,
            mediaUrl: partageMsg.mediaUrl,
            mediaMime: partageMsg.mediaMime,
            fileName: partageMsg.fileName,
            mediaChiffre: partageMsg.mediaChiffre,
          }}
          onFermer={() => setPartageMsg(null)}
          onDansAlanya={() => setForwardMsg(partageMsg)}
          onInfo={(texte) => info(texte)}
          onErreur={(texte) => error(texte)}
        />
      )}

      {/* Selecteur de conversations pour le transfert */}
      {forwardMsg && (
        <ForwardDialog
          onClose={() => setForwardMsg(null)}
          onForward={async (convIds) => {
            try {
              /*
               * 🔴 DEUX CHEMINS (07/10/2026). Le serveur recopie la ligne entre
               * deux fils ordinaires ; dès qu'un fil chiffré est en jeu, c'est
               * ce navigateur qui renvoie le contenu en clair qu'il a — chiffré
               * si la cible l'est. Voir `transfert-appareil.ts`.
               */
              const source = estChiffree(chatId)
              const parServeur: string[] = []
              const parAppareil: string[] = []
              for (const id of convIds) {
                const cible = await filChiffre(id)
                ;(transfertParLAppareil(forwardMsg, source, cible) ? parAppareil : parServeur).push(id)
              }
              let count = parServeur.length > 0 ? await forwardChatMessage(forwardMsg.id, parServeur) : 0
              for (const id of parAppareil) {
                try {
                  await transfererDepuisLAppareil(forwardMsg, id)
                  count++
                } catch (err) {
                  console.warn("[transfert] échec vers", id, err)
                }
              }
              /*
               * ⚠️ ZÉRO TRANSFERT N'EST PAS UN SUCCÈS. Le serveur écarte les fils
               * chiffrés quand le message porte du texte (il y entrerait en
               * clair) : sans ce contrôle, l'écran annonçait « envoyé dans 0
               * conversation » sous une bannière verte.
               */
              if (count === 0) {
                error(t("f2_forward_error"), t("f2_forward_failed"))
                return
              }
              success(t("forwarded_success"), t("f2_sent_in_n_convs", { count }))
            } catch (err) {
              const message = err instanceof Error ? err.message : t("f2_forward_failed")
              error(t("f2_forward_error"), message)
            } finally {
              setForwardMsg(null)
            }
          }}
        />
      )}

      {/* Choix du contact a envoyer : repertoire ou numero compose. */}
      {partageContact && (
        <PartagerContact
          onFermer={() => setPartageContact(false)}
          onEnvoyer={(charge) => void envoyerFicheContact(charge)}
        />
      )}
    </div>
  )
}

/** Modal de selection des conversations cibles pour transferer un message. */
function ForwardDialog({
  onClose,
  onForward,
}: {
  onClose: () => void
  onForward: (convIds: string[]) => Promise<void>
}) {
  const { t } = useTranslation()
  const [conversations, setConversations] = useState<
    Array<{ id: string; name: string; initials: string }>
  >([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)

  useEffect(() => {
    let cancelled = false
    void fetchChatConversations().then((list) => {
      if (cancelled) return
      setConversations(list.map((c) => ({ id: c.id, name: c.name, initials: c.initials })))
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 8500,
        background: "var(--overlay)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(420px, 100%)",
          maxHeight: "80vh",
          display: "flex",
          flexDirection: "column",
          borderRadius: 16,
          border: "1px solid var(--border-subtle)",
          background: "var(--bg-surface)",
          boxShadow: "0 24px 64px #00000080",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            padding: "16px 18px",
            borderBottom: "1px solid var(--border-subtle)",
            fontFamily: "'Bricolage Grotesque', sans-serif",
            fontWeight: 800,
            fontSize: "1.0625rem",
            color: "var(--text-primary)",
          }}
        >
          {t("forward_to")}
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: 8 }}>
          {loading && (
            <div style={{ padding: 16, color: "var(--text-muted)", fontSize: "0.8125rem" }}>
              {t("loading")}
            </div>
          )}
          {!loading && conversations.length === 0 && (
            <div style={{ padding: 16, color: "var(--text-muted)", fontSize: "0.8125rem" }}>
              {t("no_conversation_available")}
            </div>
          )}
          {conversations.map((conv) => (
            <label
              key={conv.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "9px 10px",
                borderRadius: 10,
                cursor: "pointer",
                background: selected.has(conv.id) ? "var(--accent-dim)" : "transparent",
              }}
            >
              <input
                type="checkbox"
                checked={selected.has(conv.id)}
                onChange={() => toggle(conv.id)}
              />
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: "50%",
                  background: "var(--accent-dim)",
                  color: "var(--accent)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "0.6875rem",
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {conv.initials}
              </span>
              <span style={{ color: "var(--text-primary)", fontSize: "0.8125rem" }}>{conv.name}</span>
            </label>
          ))}
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 10,
            padding: 14,
            borderTop: "1px solid var(--border-subtle)",
          }}
        >
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: "1px solid var(--border-default)",
              borderRadius: 8,
              padding: "8px 14px",
              color: "var(--text-secondary)",
              fontSize: "0.75rem",
              cursor: "pointer",
            }}
          >
            {t("cancel")}
          </button>
          <button
            disabled={selected.size === 0 || sending}
            onClick={() => {
              setSending(true)
              void onForward(Array.from(selected))
            }}
            style={{
              background: "var(--accent)",
              border: "none",
              borderRadius: 8,
              padding: "8px 16px",
              color: "var(--accent-text)",
              fontSize: "0.75rem",
              fontWeight: 600,
              cursor: selected.size === 0 || sending ? "not-allowed" : "pointer",
              opacity: selected.size === 0 || sending ? 0.6 : 1,
            }}
          >
            {sending ? t("f2_forwarding") : t("f2_forward_count", { count: selected.size })}
          </button>
        </div>
      </div>
    </div>
  )
}
