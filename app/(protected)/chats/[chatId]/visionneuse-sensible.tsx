import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useParams } from "react-router-dom"

import { useAuth } from "../../../../src/components/auth-provider"
import { useToast } from "../../../../src/components/toast"
import { useTranslation } from "../../../../src/i18n"
import { formatAlanyaNumber } from "../../../../src/lib/alanya-number"
import type { DescripteurMedia } from "../../../../src/services/e2ee-media"
import { ensurePdfWorker } from "../../../../src/services/pdf-worker"
import { appareilNavigateur, codeLisible, dateLisible, nouveauCode } from "../../../../src/services/signature-document"
import {
  copieSignee,
  noterConsultation,
  sortieInterdite as estSortieInterdite,
  telechargerFichier,
} from "../../../../src/services/sortie-document-sensible"
import "./visionneuse-sensible.css"

/**
 * LA VISIONNEUSE D'UN DOCUMENT SENSIBLE DANS LE NAVIGATEUR (22/10/2026).
 *
 * Jusqu'au 22/10, le web renvoyait vers l'application mobile. Le user a permis
 * le téléchargement : le navigateur ouvre donc le document, comme le mobile —
 *   - la signature « Consulté par Alanya … · Chrome · Windows · date » court
 *     aux QUATRE BORDS ;
 *   - sur une PHOTO, l'empreinte de cette lecture barre l'image en DIAGONALE
 *     (29/12/2026, user) : les bords se rognent, pas elle. Dans l'aperçu
 *     seulement — la copie téléchargée garde ses quatre bords ;
 *   - la consultation est notée au serveur ;
 *   - Télécharger donne une copie SIGNÉE (bords, métadonnées, empreinte
 *     numérique notée au serveur), jamais le fichier d'origine.
 * Le partage, permis du 22 au 24/10, est de nouveau bloqué.
 *
 * Le PDF est dessiné par PDF.js, pas par le lecteur du navigateur : celui-ci a
 * son propre bouton « Télécharger », qui donnerait l'original non signé.
 *
 * ⚠️ Un navigateur ne sait pas interdire la capture d'écran : la signature aux
 * bords est la réponse — la capture porte le nom de qui l'a faite.
 *
 * 🔴 « IMPRESSION INTERDITE » EST MAINTENANT TENU (29/12/2026, signalé par le
 * user). L'expéditeur décochait l'impression, et le destinataire imprimait
 * quand même. Deux trous, pas un :
 *
 *   1. CETTE VISIONNEUSE N'AVAIT AUCUNE RÈGLE D'IMPRESSION — il n'y en avait
 *      aucune dans tout le web. `Ctrl+P` imprimait le document depuis ici,
 *      sans rien contourner du tout.
 *   2. LA COPIE TÉLÉCHARGÉE PORTE BIEN LA RESTRICTION (`printing: false`,
 *      AES-256, voir `signature-pdf.ts`) MAIS PERSONNE NE L'APPLIQUE. Les
 *      indicateurs de permission d'un PDF sont déclaratifs : Adobe Reader les
 *      respecte, le lecteur intégré de Chrome et celui de Firefox les
 *      IGNORENT. Le mot de passe, lui, est du vrai chiffrement — c'est
 *      pourquoi il marchait et pas l'interdiction d'imprimer.
 *
 * ⚠️ DONC, IMPRESSION INTERDITE ⇒ LE FICHIER NE SORT PAS. C'est la seule
 * manière de tenir la promesse : tant que le destinataire tient les octets,
 * son système les imprime et les recopie sur une clé, quoi qu'écrive le PDF.
 * Pas de bouton « Télécharger », et l'impression de la page est refusée.
 * Impression autorisée ⇒ la copie signée se télécharge, et l'imprimer demande le
 * mot de passe propriétaire (user, 29/12/2026). La page, elle, ne s'imprime pas
 * non plus : `Ctrl+P` n'a personne à qui demander ce mot de passe.
 */
export function VisionneuseSensible({
  d,
  clair,
  isMe,
  onFermer,
}: {
  d: DescripteurMedia
  /** Le fichier déchiffré. */
  clair: Blob
  /** Le document vient de moi : mon Alanya ID est aussi celui de l'expéditeur. */
  isMe: boolean
  onFermer: () => void
}) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { info, error } = useToast()
  const convId = useParams().chatId
  const alanyaId = user?.phone ?? ""
  const expediteurId = isMe ? alanyaId : undefined
  const onInfo = (texte: string) => info(t("sens_titre"), texte)
  const onErreur = (texte: string) => error(t("sens_titre"), texte)
  const [url] = useState(() => URL.createObjectURL(clair))
  const [occupe, setOccupe] = useState(false)
  /** L'avancement d'une vidéo signée (réencodée image par image), en %. */
  const [pourcent, setPourcent] = useState<number | null>(null)
  const [quand] = useState(() => new Date())

  /** L'expéditeur a interdit l'impression : rien ne sort d'ici. */
  const sortieInterdite = estSortieInterdite(d)

  const genre =
    d.mime === "application/pdf" || (d.nom ?? "").toLowerCase().endsWith(".pdf")
      ? "pdf"
      : d.mime.startsWith("image/")
        ? "image"
        : d.mime.startsWith("video/")
          ? "video"
          : "autre"

  const signature = t("sens_filigrane", {
    num: formatAlanyaNumber(alanyaId),
    appareil: appareilNavigateur(),
    date: dateLisible(quand),
  })

  /** L'empreinte de CETTE lecture, écrite sur la photo et notée au serveur. */
  const [code] = useState(nouveauCode)

  useEffect(() => {
    noterConsultation(d, convId, genre === "image" ? code : undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.id])

  useEffect(() => () => URL.revokeObjectURL(url), [url])

  /*
   * L'IMPRESSION DE LA PAGE, REFUSÉE TANT QUE CETTE VISIONNEUSE EST OUVERTE.
   *
   * ⚠️ UN NAVIGATEUR NE SAIT PAS ANNULER UNE IMPRESSION : `beforeprint` ne
   * s'annule pas, et masquer la fenêtre à ce moment-là arrive trop tard. La
   * seule prise, c'est la FEUILLE DE STYLE D'IMPRESSION — le document n'est
   * alors tout simplement pas sur le papier. La phrase imprimée à sa place
   * vient d'ici pour rester traduite (`attr()` la lit sur le corps).
   */
  useEffect(() => {
    if (!d.protection) return
    const corps = document.body
    corps.classList.add("vs-sans-impression")
    corps.dataset.vsImpression = t(sortieInterdite ? "sens_impression_refusee" : "sens_impression_mdp")
    return () => {
      corps.classList.remove("vs-sans-impression")
      delete corps.dataset.vsImpression
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortieInterdite])

  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFermer()
    }
    document.addEventListener("keydown", surTouche)
    return () => document.removeEventListener("keydown", surTouche)
  }, [onFermer])

  const telecharger = async () => {
    setOccupe(true)
    try {
      const c = await copieSignee({
        clair,
        d,
        geste: "TELECHARGEMENT",
        alanyaId,
        convId,
        expediteurId,
        // Au pour cent près : un rendu par image redessinerait 30 fois par seconde.
        onProgression: (f) => setPourcent((p) => (Math.round(f * 100) === p ? p : Math.round(f * 100))),
      })
      telechargerFichier(c.fichier)
      if (!c.signee) onInfo(t("sens_copie_non_signee"))
    } catch {
      onErreur(t("partage_echec"))
    } finally {
      setOccupe(false)
      setPourcent(null)
    }
  }

  const bloquer = (e: React.SyntheticEvent) => e.preventDefault()

  return createPortal(
    <div className="vs-fond" role="dialog" aria-modal="true" aria-label={d.nom ?? t("sens_titre")}>
      <header className="vs-barre">
        <span className="vs-titre">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            <path d="m9 12 2 2 4-4" />
          </svg>
          <span>{d.nom ?? t("sens_titre")}</span>
        </span>
        {/* Pas de « Partager » : un document sensible ne se partage pas (24/10/2026). */}
        {sortieInterdite ? (
          <span className="vs-sans-sortie">{t("sens_sans_sortie")}</span>
        ) : (
          <button type="button" className="vs-bouton" onClick={() => void telecharger()} disabled={occupe}>
            {pourcent !== null ? `${t("download")} ${pourcent} %` : t("download")}
          </button>
        )}
        <button type="button" className="vs-fermer" onClick={onFermer} aria-label={t("close")}>
          ×
        </button>
      </header>

      <div className="vs-scene" onContextMenu={bloquer}>
        <div className="vs-contenu">
          {genre === "pdf" && <PagesPdf clair={clair} />}
          {genre === "image" && <PhotoMarquee url={url} empreinte={codeLisible(code)} />}
          {genre === "video" && (
            <video
              src={url}
              controls
              controlsList="nodownload noplaybackrate"
              disablePictureInPicture
              className="vs-video"
            />
          )}
          {genre === "autre" && <p className="vs-message">{t("sens_format")}</p>}
        </div>
        {/* La signature court aux quatre bords, sans capter les clics. */}
        <span className="vs-bord haut" aria-hidden="true">{signature}</span>
        <span className="vs-bord bas" aria-hidden="true">{signature}</span>
        <span className="vs-bord gauche" aria-hidden="true">{signature}</span>
        <span className="vs-bord droite" aria-hidden="true">{signature}</span>
      </div>
    </div>,
    document.body,
  )
}

/**
 * La photo, son empreinte en diagonale (de bas en haut, blanche cernée de noir
 * comme les bords d'une copie : lisible sur tout fond, et transparente).
 *
 * La diagonale est celle de l'IMAGE affichée, pas de la fenêtre : une capture
 * rognée à la photo garde les 32 caractères.
 */
function PhotoMarquee({ url, empreinte }: { url: string; empreinte: string }) {
  const image = useRef<HTMLImageElement>(null)
  const [cadre, setCadre] = useState<{ x: number; y: number; l: number; h: number } | null>(null)
  useEffect(() => {
    const el = image.current
    if (!el) return
    const mesurer = () =>
      setCadre(el.offsetWidth > 0 ? { x: el.offsetLeft, y: el.offsetTop, l: el.offsetWidth, h: el.offsetHeight } : null)
    const suivi = new ResizeObserver(mesurer)
    suivi.observe(el)
    // La fenêtre peut déplacer la photo sans changer sa taille.
    if (el.parentElement) suivi.observe(el.parentElement)
    return () => suivi.disconnect()
  }, [])
  return (
    <>
      <img ref={image} src={url} alt="" draggable={false} className="vs-image" />
      {cadre && (
        <svg
          className="vs-diagonale"
          style={{ left: cadre.x, top: cadre.y, width: cadre.l, height: cadre.h }}
          viewBox={`0 0 ${cadre.l} ${cadre.h}`}
          aria-hidden="true"
        >
          <text
            x={cadre.l / 2}
            y={cadre.h / 2}
            transform={`rotate(${(-Math.atan2(cadre.h, cadre.l) * 180) / Math.PI} ${cadre.l / 2} ${cadre.h / 2})`}
            // Les quatre cinquièmes de la diagonale, sans devenir énorme.
            fontSize={Math.min(34, (0.8 * Math.hypot(cadre.l, cadre.h)) / (empreinte.length * 0.62))}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {empreinte}
          </text>
        </svg>
      )}
    </>
  )
}

/** Toutes les pages, dessinées par PDF.js à la largeur de la fenêtre. */
function PagesPdf({ clair }: { clair: Blob }) {
  const { t } = useTranslation()
  const hote = useRef<HTMLDivElement>(null)
  const [etat, setEtat] = useState<"chargement" | "pret" | "echec">("chargement")

  useEffect(() => {
    let annule = false
    let tache: { destroy?: () => unknown; promise: Promise<unknown> } | undefined
    const dessiner = async () => {
      try {
        const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs")
        await ensurePdfWorker(pdfjs)
        const t2 = pdfjs.getDocument({ data: new Uint8Array(await clair.arrayBuffer()) })
        tache = t2
        const pdf = await t2.promise
        const conteneur = hote.current
        if (!conteneur || annule) return
        conteneur.replaceChildren()
        const largeur = Math.min(conteneur.clientWidth || 800, 900)
        const densite = Math.min(window.devicePixelRatio || 1, 2)
        for (let n = 1; n <= pdf.numPages && !annule; n++) {
          const page = await pdf.getPage(n)
          const naturel = page.getViewport({ scale: 1 })
          const vue = page.getViewport({ scale: (largeur / naturel.width) * densite })
          const toile = document.createElement("canvas")
          toile.width = Math.round(vue.width)
          toile.height = Math.round(vue.height)
          toile.style.width = `${Math.round(vue.width / densite)}px`
          toile.className = "vs-page"
          const ctx = toile.getContext("2d")
          if (!ctx) continue
          ctx.fillStyle = "#ffffff"
          ctx.fillRect(0, 0, toile.width, toile.height)
          await page.render({ canvasContext: ctx, viewport: vue }).promise
          conteneur.appendChild(toile)
          if (n === 1) setEtat("pret")
        }
        if (!annule) setEtat("pret")
      } catch {
        if (!annule) setEtat("echec")
      }
    }
    void dessiner()
    return () => {
      annule = true
      void tache?.destroy?.()
    }
  }, [clair])

  return (
    <>
      {etat === "chargement" && <p className="vs-message">{t("loading_pdf")}</p>}
      {etat === "echec" && <p className="vs-message">{t("sens_format")}</p>}
      <div ref={hote} className="vs-pages" />
    </>
  )
}
