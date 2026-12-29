import { useEffect, useRef, useState } from "react"

import { useTranslation } from "../../../../src/i18n"
import { Icone } from "../../../../src/components/icone"
import type { DescripteurMedia } from "../../../../src/services/e2ee-media"
import { FichierInvalide, urlApercu } from "../../../../src/services/e2ee-media"
import { basculerPauseTelechargement, ouvrirMediaChiffre } from "../../../../src/services/e2ee-media-ouverture"
import { formatBytes } from "../../../../src/services/messages-service"
import { VisionneuseSensible } from "./visionneuse-sensible"
import { InfosProtectionPdf } from "../../../../src/components/protection-pdf"
import { MediaATelecharger } from "../../../../src/components/media-a-telecharger"
import { useTelechargementAuto } from "../../../../src/hooks/use-telechargement-auto"
import "./media-chiffre.css"

/**
 * UN MÉDIA CHIFFRÉ DANS UNE BULLE — cours, chapitre 23.
 *
 * 🔴 L'APERÇU S'AFFICHE TOUT DE SUITE, SANS RIEN TÉLÉCHARGER. Il est arrivé
 * dans l'enveloppe, avec la clé : photo floutée, première image de la vidéo,
 * première page du document. Les dimensions aussi — la bulle prend sa taille
 * d'emblée, et le fil ne saute pas quand l'image nette arrive.
 *
 * Puis, selon le genre :
 *   - photo : téléchargée et déchiffrée d'office, elle remplace l'aperçu ;
 *   - vidéo, vocal, document : sur demande — on ne fait pas télécharger
 *     cinquante mégaoctets à qui fait défiler un fil.
 *
 * ⚠️ UN FICHIER ALTÉRÉ LE DIT. Si l'empreinte ou le déchiffrement échoue, on
 * n'affiche ni image cassée ni rien de trompeur : un message dit que le
 * fichier reçu n'est pas celui qui a été envoyé.
 *
 * 🐛 UNE PHOTO OU UN DOCUMENT S'OUVRE DANS LE LECTEUR DE L'APPLICATION
 * (signalé par le user le 06/10/2026). La photo s'ouvrait dans un simple voile
 * noir, sans bouton pour la télécharger ni pour fermer ; le document, lui, se
 * téléchargeait d'office sans s'ouvrir. Ce composant ne dessine plus de
 * visionneuse : il rend le fichier déchiffré à la discussion, qui l'ouvre dans
 * la MÊME galerie que les albums et la MÊME visionneuse que les documents en
 * clair.
 */
/**
 * OÙ EN EST LE TÉLÉCHARGEMENT, ET LE BOUTON POUR L'ARRÊTER (25/11/2026).
 *
 * ⚠️ UNE `span`, PAS UN `button` : la tuile entière EST déjà un bouton, et un
 * bouton dans un bouton est invalide — les navigateurs le réparent chacun à
 * leur façon. Le rôle et le clavier sont donc posés à la main.
 */
function PastilleTelechargement({
  pourcent,
  enPause,
  onBasculer,
}: {
  pourcent: number
  enPause: boolean
  onBasculer: () => void
}) {
  const { t } = useTranslation()
  const libelle = enPause ? t("dl_reprendre") : t("dl_pause")
  const agir = (e: { stopPropagation: () => void; preventDefault: () => void }) => {
    // Sans cela, le clic ouvrirait aussi le média derrière.
    e.stopPropagation()
    e.preventDefault()
    onBasculer()
  }
  return (
    <span
      className={`mc-dl${enPause ? " pause" : ""}`}
      role="button"
      tabIndex={0}
      title={libelle}
      aria-label={libelle}
      onClick={agir}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") agir(e)
      }}
    >
      <span className="mc-dl-pct">{pourcent}&nbsp;%</span>
      <Icone nom={enPause ? "lecture" : "pause"} taille={12} />
    </span>
  )
}

/** Au-delà, une vidéo ou un document attend toujours un clic. */
const TAILLE_MAX_AUTO = 100 * 1024 * 1024

export function MediaChiffre({
  d,
  isMe,
  typeFichier,
  onOuvrirImage,
  onOuvrirDocument,
  chargerSeul = true,
}: {
  d: DescripteurMedia
  isMe: boolean
  /**
   * La photo peut-elle venir d'elle-même ? Faux quand le téléchargement
   * automatique des photos est éteint (14/11/2026) : l'aperçu flouté de
   * l'enveloppe reste, et un clic la fait venir.
   */
  chargerSeul?: boolean
  /** Pastille du type de document (« PDF », « ZIP »…), la même qu'en clair. */
  typeFichier?: { color: string; label: string }
  /** Ouvre la photo déchiffrée (adresse `blob:`) dans la galerie. */
  onOuvrirImage: (url: string) => void
  /** Ouvre le document déchiffré (adresse `blob:`) dans la visionneuse. */
  onOuvrirDocument: (url: string) => void
}) {
  const { t } = useTranslation()
  const genre = d.mime.startsWith("image/")
    ? "image"
    : d.mime.startsWith("video/")
      ? "video"
      : d.mime.startsWith("audio/")
        ? "audio"
        : "document"

  const [url, setUrl] = useState<string | null>(null)
  const [etat, setEtat] = useState<"attente" | "chargement" | "pret" | "altere" | "echec">("attente")
  /** Document sensible déchiffré, ouvert dans sa visionneuse. */
  const [clairSensible, setClairSensible] = useState<Blob | null>(null)

  /*
   * L'AVANCEMENT DU TÉLÉCHARGEMENT (25/11/2026). Absent quand le serveur
   * n'annonce pas de taille : on n'invente pas de pourcentage.
   */
  const [dl, setDl] = useState<{ pourcent: number; enPause: boolean } | null>(null)
  /*
   * ⚠️ UN RENDU PAR PAQUET REÇU SERAIT INTENABLE : un fichier de 500 Mo arrive
   * en milliers de morceaux, et chacun redessinerait la bulle. On ne note que
   * les changements VISIBLES — un point de pourcentage, ou la pause.
   */
  const dernierDl = useRef<{ p: number; enPause: boolean } | null>(null)
  const suivreAvance = (fraction: number, enPause: boolean) => {
    const p = Math.floor(fraction * 100)
    const avant = dernierDl.current
    if (avant && avant.p === p && avant.enPause === enPause) return
    dernierDl.current = { p, enPause }
    setDl({ pourcent: p, enPause })
  }
  const finirAvance = () => {
    dernierDl.current = null
    setDl(null)
  }
  const basculerDl = () => basculerPauseTelechargement(d.id)

  const lancer = () => {
    setEtat("chargement")
    ouvrirMediaChiffre(d, { onProgression: suivreAvance })
      .then((blob) => {
        setUrl(URL.createObjectURL(blob))
        setEtat("pret")
      })
      .catch((e) => setEtat(e instanceof FichierInvalide ? "altere" : "echec"))
      .finally(finirAvance)
  }
  const charger = () => {
    if (etat === "chargement" || etat === "pret") return
    lancer()
  }
  /** Ouvert d'un clic : la vidéo démarre seule. Venue d'office, elle attend. */
  const [demande, setDemande] = useState(false)
  const chargerSurClic = () => {
    setDemande(true)
    charger()
  }

  /*
   * 🔴 VIDÉOS ET DOCUMENTS D'OFFICE (14/11/2026, comme le mobile) : ils
   * attendaient toujours un clic, même famille allumée. Ils viennent
   * maintenant seuls quand leur famille l'est, sauf au-delà de 100 Mo et sauf
   * un document sensible (sa visionneuse note chaque consultation).
   */
  const reglages = useTelechargementAuto()
  useEffect(() => {
    if (d.sensible || d.taille > TAILLE_MAX_AUTO) return
    if (genre !== "video" && genre !== "document") return
    if (!reglages[genre]) return
    charger()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.id, reglages.video, reglages.document])

  // La photo se charge d'elle-même ; le reste attend un geste. Une photo
  // SENSIBLE aussi : elle ne s'affiche que dans sa visionneuse.
  useEffect(() => {
    if (genre === "image" && !d.sensible && chargerSeul) charger()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.id, chargerSeul])

  // Le blob vit le temps de la bulle.
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url)
  }, [url])

  const apercu = d.apercu ? urlApercu(d.apercu) : null
  const ratio = d.largeur && d.hauteur ? `${d.largeur} / ${d.hauteur}` : undefined

  if (etat === "altere" || etat === "echec") {
    return (
      <span className="mc-erreur" role="status">
        {t(etat === "altere" ? "e2ee_media_altere" : "e2ee_media_echec")}
        {etat === "echec" && (
          <button type="button" onClick={lancer} className="mc-reessayer">
            {t("retry")}
          </button>
        )}
      </span>
    )
  }

  /*
   * 🔴 DOCUMENT SENSIBLE (18/10/2026, revu le 22/10/2026) : quel que soit son
   * genre — PDF, photo, vidéo —, une carte, puis la visionneuse protégée :
   * signature aux quatre bords, consultation notée, et Télécharger / Partager
   * qui donnent une copie SIGNÉE. Jamais la galerie ni le lecteur du
   * navigateur, qui donneraient l'original.
   */
  if (d.sensible) {
    const typeSensible =
      typeFichier ?? { color: "#6b7280", label: (d.nom?.split(".").pop() ?? "").slice(0, 4).toUpperCase() || "DOC" }
    const ouvrirSensible = () => {
      if (etat === "chargement") return
      setEtat("chargement")
      ouvrirMediaChiffre(d, { onProgression: suivreAvance })
        .then((blob) => {
          setEtat("attente")
          setClairSensible(blob)
        })
        .catch((e) => setEtat(e instanceof FichierInvalide ? "altere" : "echec"))
        .finally(finirAvance)
    }
    return (
      <>
        <button
          type="button"
          className={`mc-document${isMe ? " moi" : ""}`}
          onClick={ouvrirSensible}
          aria-label={d.nom ?? t("sens_titre")}
        >
          {/* La même carte que le mobile (29/12/2026) : la mention, l'aperçu
              reçu dans l'enveloppe, puis le nom, le poids et les pages. */}
          <span className="mc-doc-sensible">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            {t("sens_titre")}
          </span>
          {apercu && (
            <span className="mc-doc-page">
              <img src={apercu} alt="" className={genre === "image" ? "flou" : undefined} />
            </span>
          )}
          <span className="mc-doc-ligne">
            <span
              className="mc-doc-type"
              style={{ color: typeSensible.color, background: `${typeSensible.color}1f` }}
              aria-hidden="true"
            >
              {typeSensible.label}
            </span>
            <span className="mc-doc-texte">
              <span className="mc-doc-nom">{d.nom ?? t("file")}</span>
              <span className="mc-doc-detail">
                {[formatBytes(d.taille), d.pages ? `${d.pages} p.` : null].filter(Boolean).join(" · ")}
              </span>
            </span>
            {etat === "chargement" &&
              (dl ? (
                <PastilleTelechargement pourcent={dl.pourcent} enPause={dl.enPause} onBasculer={basculerDl} />
              ) : (
                <span className="mc-doc-attente" aria-label={t("loading")} />
              ))}
          </span>
        </button>
        {/* PDF protégé (26/10/2026) : mots de passe en clair chez l'expéditeur,
            en vue unique chez le destinataire. */}
        {d.protection && <InfosProtectionPdf protection={d.protection} mediaId={d.id} isMe={isMe} />}
        {clairSensible && (
          <VisionneuseSensible d={d} clair={clairSensible} isMe={isMe} onFermer={() => setClairSensible(null)} />
        )}
      </>
    )
  }

  if (genre === "image") {
    if (!url && !chargerSeul) {
      return (
        <MediaATelecharger
          famille="photo"
          taille={formatBytes(d.taille)}
          apercu={apercu}
          ratio={ratio}
          chargement={etat === "chargement"}
          onTelecharger={charger}
        />
      )
    }
    return (
      <button
        type="button"
        className="mc-visuel"
        style={{ aspectRatio: ratio }}
        onClick={() => url && onOuvrirImage(url)}
        aria-label={d.nom ?? t("photo")}
      >
        {apercu && <img src={apercu} alt="" className="mc-apercu flou" />}
        {url && <img src={url} alt="" className="mc-net" />}
        {etat === "chargement" &&
          (dl ? (
            <PastilleTelechargement pourcent={dl.pourcent} enPause={dl.enPause} onBasculer={basculerDl} />
          ) : (
            <span className="mc-sablier" aria-hidden="true" />
          ))}
      </button>
    )
  }

  if (genre === "video") {
    return url ? (
      <video className="mc-video" src={url} controls autoPlay={demande} style={{ aspectRatio: ratio }} />
    ) : (
      <button type="button" className="mc-visuel" style={{ aspectRatio: ratio }} onClick={chargerSurClic}>
        {apercu && <img src={apercu} alt="" className="mc-apercu" />}
        <span className={`mc-lecture${etat === "chargement" ? " charge" : ""}`} aria-hidden="true" />
        {etat === "chargement" && dl && (
          <PastilleTelechargement pourcent={dl.pourcent} enPause={dl.enPause} onBasculer={basculerDl} />
        )}
        {d.dureeMs ? <span className="mc-duree">{duree(d.dureeMs)}</span> : null}
      </button>
    )
  }

  if (genre === "audio") {
    return url ? (
      <audio className="mc-audio" src={url} controls autoPlay />
    ) : (
      <button type="button" className={`mc-vocal${isMe ? " moi" : ""}`} onClick={charger}>
        <span className={`mc-lecture petit${etat === "chargement" ? " charge" : ""}`} aria-hidden="true" />
        <span>{t("voice_message")}</span>
        {etat === "chargement" && dl && (
          <PastilleTelechargement pourcent={dl.pourcent} enPause={dl.enPause} onBasculer={basculerDl} />
        )}
        {d.dureeMs ? <span className="mc-duree-texte">{duree(d.dureeMs)}</span> : null}
      </button>
    )
  }

  /*
   * DOCUMENT : LE MÊME CADRE QU'UN DOCUMENT EN CLAIR.
   *
   * 🐛 « TU AS RÉDUIT LE CADRE DES DOCUMENTS » (signalé par le user le
   * 07/10/2026). Dans un fil chiffré, un document n'était qu'une petite carte
   * — vignette de 44 px, la taille d'un message — quand le même PDF en clair
   * montre sa première page en grand. Les fils étant désormais chiffrés, tous
   * les documents avaient « rétréci ». La première page arrive dans
   * l'enveloppe : on l'affiche en grand, sans rien télécharger.
   *
   * 🐛 ET LA CARTE DÉBORDAIT DE MA BULLE sur téléphone : elle réclamait 280 px
   * quelle que soit la place. Elle demande sa largeur, mais `max-width: 100%`
   * la borne à la bulle — même règle que la photo.
   *
   * Un clic l'OUVRE dans la visionneuse, d'où on le télécharge.
   */
  const ouvrirDocument = () => {
    if (url) {
      onOuvrirDocument(url)
      return
    }
    if (etat === "chargement") return
    setEtat("chargement")
    ouvrirMediaChiffre(d, { onProgression: suivreAvance })
      .then((blob) => {
        const u = URL.createObjectURL(blob)
        setUrl(u)
        setEtat("pret")
        onOuvrirDocument(u)
      })
      .catch((e) => setEtat(e instanceof FichierInvalide ? "altere" : "echec"))
      .finally(finirAvance)
  }
  const type = typeFichier ?? { color: "#6b7280", label: (d.nom?.split(".").pop() ?? "").slice(0, 4).toUpperCase() || "DOC" }

  return (
    <button
      type="button"
      className={`mc-document${isMe ? " moi" : ""}`}
      onClick={ouvrirDocument}
      aria-label={d.nom ?? t("file")}
    >
      {apercu && (
        <span className="mc-doc-page">
          <img src={apercu} alt="" />
        </span>
      )}
      <span className="mc-doc-ligne">
        <span
          className="mc-doc-type"
          style={{ color: type.color, background: `${type.color}1f` }}
          aria-hidden="true"
        >
          {type.label}
        </span>
        <span className="mc-doc-texte">
          <span className="mc-doc-nom">{d.nom ?? t("file")}</span>
          <span className="mc-doc-detail">
            {[formatBytes(d.taille), d.pages ? `${d.pages} p.` : null].filter(Boolean).join(" · ")}
          </span>
        </span>
        {etat === "chargement" ? (
          dl ? (
            <PastilleTelechargement pourcent={dl.pourcent} enPause={dl.enPause} onBasculer={basculerDl} />
          ) : (
            <span className="mc-doc-attente" aria-label={t("loading")} />
          )
        ) : (
          <svg className="mc-doc-ouvrir" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
        )}
      </span>
    </button>
  )
}

/**
 * La bulle d'un média chiffré dont CET appareil n'a pas la clé — enveloppe
 * jamais reçue ici, ou illisible. Même règle que pour un texte : le dire.
 */
export function MediaChiffreIndisponible() {
  const { t } = useTranslation()
  /*
   * 🔴 UNE TUILE, PLUS UNE PHRASE (E1 de la liste du professeur, 07/11/2026) :
   * « l'affichage est inesthétique, avant il y avait un trait au milieu ».
   *
   * Une ligne de texte en italique à la place d'une photo se lit comme un
   * défaut d'affichage — on croit que quelque chose a raté. Une tuile de la
   * taille d'un média, avec un cadenas barré au-dessus d'un filet et la phrase
   * dessous, dit la même chose en occupant la place que le média aurait prise :
   * il manque quelque chose ICI, et ce n'est pas une panne.
   *
   * ⚠️ MÊME DESSIN SUR LES DEUX CLIENTS (`bulle_media_chiffre.dart`). Le
   * professeur regardait le téléphone ; les deux affichaient la même phrase.
   */
  return (
    <div className="mc-absent" role="note">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
        <rect x="4" y="10" width="16" height="10" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
        <line x1="3" y1="21" x2="21" y2="3" />
      </svg>
      <span className="mc-absent-trait" />
      <span className="mc-absent-texte">{t("e2ee_media_indisponible")}</span>
    </div>
  )
}

function duree(ms: number): string {
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

/**
 * UNE TUILE DE GRILLE pour un média chiffré — photos envoyées à la suite,
 * regroupées à l'affichage (décision du user, 03/10/2026 : un message par
 * photo, mais une grille à l'écran).
 *
 * Photo : déchiffrée et affichée nette ; vidéo : sa première image, venue de
 * l'enveloppe. En attendant, l'aperçu flouté.
 */
export function TuileChiffree({
  d,
  taille,
  charger = true,
}: {
  d: DescripteurMedia
  taille: number
  /** Faux : téléchargement automatique éteint, seul l'aperçu flouté s'affiche. */
  charger?: boolean
}) {
  const [url, setUrl] = useState<string | null>(null)
  const image = d.mime.startsWith("image/")
  useEffect(() => {
    if (!image || !charger) return
    let vivant = true
    let cree: string | null = null
    void ouvrirMediaChiffre(d)
      .then((blob) => {
        if (!vivant) return
        cree = URL.createObjectURL(blob)
        setUrl(cree)
      })
      .catch(() => undefined)
    return () => {
      vivant = false
      if (cree) URL.revokeObjectURL(cree)
    }
  }, [d, image, charger])
  const apercu = d.apercu ? urlApercu(d.apercu) : null
  const style = { width: taille, height: taille, objectFit: "cover" as const, display: "block" }
  if (url) return <img src={url} alt="" style={style} />
  if (apercu) return <img src={apercu} alt="" style={{ ...style, filter: image ? "blur(6px)" : undefined }} />
  return <span style={{ ...style, background: "var(--bg-elevated)" }} />
}
