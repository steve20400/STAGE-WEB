"use client"

import { useEffect, useRef, useState } from "react"
import { useTranslation } from "../../../../src/i18n"
import {
  publiciteAMontrer,
  signalerVue,
  type Publicite,
} from "../../../../src/services/publicites-service"

/**
 * L'ENCART PUBLICITAIRE DU PANNEAU D'INFORMATIONS (18/12/2026, demande du user).
 *
 * Il se pose EN HAUT du corps du panneau et prend les deux tiers de sa
 * hauteur. Les informations de la conversation ne disparaissent pas : elles
 * restent dessous, on y descend en faisant défiler. Au bout de la durée que la
 * console a fixée, l'encart s'en va et elles reprennent toute la place.
 *
 * Une durée de 0 veut dire « tant que la conversation est ouverte » : c'est ce
 * que paie l'annonceur qui veut rester à l'écran.
 *
 * 🔴 CE COMPOSANT NE DOIT JAMAIS EMPÊCHER DE VOIR LA CONVERSATION. Pas de
 * publicité, erreur réseau, média illisible, lecture refusée par le
 * navigateur : dans tous ces cas il ne rend RIEN, et le panneau est celui
 * d'avant. C'est pour ça que chaque échec mène à `partir()` et jamais à un
 * message d'erreur — personne n'a envie qu'on lui explique qu'une publicité
 * n'a pas pu s'afficher.
 */
export default function EncartPublicite() {
  const { t } = useTranslation()
  const [pub, setPub] = useState<Publicite | null>(null)
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null)
  const compte = useRef(false)

  useEffect(() => {
    let annule = false
    void publiciteAMontrer().then((p) => {
      if (annule || !p) return
      setPub(p)
    })
    return () => {
      annule = true
      if (minuteur.current) clearTimeout(minuteur.current)
    }
  }, [])

  if (!pub) return null

  const partir = () => setPub(null)

  /*
   * 🔴 TOUT PART DU MÉDIA PRÊT, ET RIEN AVANT.
   *
   * La vue ne se compte qu'ici parce que c'est le premier instant où la
   * personne a réellement vu quelque chose. Comptée à la réponse du serveur,
   * elle aurait aussi compté les médias qui n'arrivent jamais — et l'annonceur
   * aurait payé des affichages que personne n'a eus.
   *
   * Le minuteur part d'ici pour la raison symétrique : sur une connexion lente,
   * une vidéo de deux mégaoctets mangerait la moitié du temps payé avant
   * d'avoir montré une seule image.
   *
   * `compte` garde que ça n'arrive qu'une fois : une vidéo en boucle rappelle
   * `onLoadedData` à chaque tour.
   */
  const pret = () => {
    if (compte.current) return
    compte.current = true
    signalerVue(pub.id)
    if (pub.dureeSecondes > 0) {
      minuteur.current = setTimeout(() => setPub(null), pub.dureeSecondes * 1000)
    }
  }

  /*
   * « ANIMATIONS RÉDUITES » VAUT AUSSI POUR LA PUBLICITÉ. Une vidéo qui démarre
   * toute seule est exactement ce que ce réglage demande d'éviter : on montre
   * alors son affiche, immobile. Sans affiche, la première image fait l'affaire
   * — `preload="metadata"` la charge de toute façon.
   */
  const animationsReduites =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches

  const contenu =
    pub.type === "video" ? (
      <video
        className="pub-media"
        src={pub.mediaUrl}
        poster={pub.afficheUrl ?? undefined}
        /*
         * MUET, ET CE N'EST PAS NÉGOCIABLE. Les navigateurs refusent de lancer
         * une vidéo sonore sans geste de l'utilisateur — elle ne démarrerait
         * tout simplement pas. Et quand bien même : du son qui part tout seul
         * pendant qu'on lit une conversation, c'est la publicité qu'on ferme,
         * puis le panneau, puis pour de bon.
         */
        autoPlay={!animationsReduites}
        muted
        loop={!animationsReduites}
        playsInline
        preload="metadata"
        onLoadedData={pret}
        onError={partir}
      />
    ) : (
      <img
        className="pub-media"
        src={pub.mediaUrl}
        alt={pub.legende ?? ""}
        onLoad={pret}
        onError={partir}
      />
    )

  const cliquable = Boolean(pub.lien)

  return (
    <>
      <style>{`
        .pub-encart {
          /*
           * LES DEUX TIERS SONT UN PLAFOND, PAS UNE HAUTEUR (corrige le
           * 21/12/2026). Fixee, elle obligeait le media a remplir une boite
           * dont il n'avait pas le rapport : avec object-fit: cover, le logo
           * d'un annonceur etait agrandi et rogne de part et d'autre. Une
           * publicite deformee est pire que pas de publicite — c'est son image
           * de marque qu'on abime.
           *
           * Desormais la hauteur suit le media jusqu'a ce plafond : un bandeau
           * large et court reste court, une affiche haute s'arrete aux deux
           * tiers. Dans les deux cas la conversation reste accessible dessous.
           */
          --pub-max: calc((100dvh - 49px) * 2 / 3);
          max-height: var(--pub-max);
          position: relative;
          display: flex;
          flex-direction: column;
          background: var(--bg-elevated);
          border-bottom: 1px solid var(--border-subtle);
          overflow: hidden;
        }
        .pub-cadre { min-height: 0; display: block; position: relative; }
        .pub-cadre--lien { cursor: pointer; }
        .pub-media {
          display: block;
          /*
           * height:auto garde le rapport du media : il occupe toute la
           * largeur et prend la hauteur qu'il lui faut, jamais une de plus.
           * Rien n'est etire, rien n'est rogne.
           */
          width: 100%;
          height: auto;
          /* 44 px laisses a la legende, sinon une affiche haute la pousserait
             hors du plafond et c'est elle qui serait coupee. */
          max-height: calc(var(--pub-max) - 44px);
          /* Ne sert que lorsque le plafond s'applique : le media est alors
             contenu dans la boite, jamais recadre. */
          object-fit: contain;
          background: var(--bg-surface);
        }
        .pub-etiquette {
          position: absolute;
          top: 8px;
          left: 8px;
          padding: 3px 7px;
          border-radius: 5px;
          font-family: 'DM Sans', sans-serif;
          font-size: 0.625rem;
          font-weight: 500;
          letter-spacing: .4px;
          text-transform: uppercase;
          /* Lisible sur n'importe quelle image : fond sombre fixe et texte
             blanc, et non les couleurs du theme — on ne sait pas ce que
             l'annonceur enverra. */
          background: rgba(12, 12, 20, .72);
          color: #FFFFFF;
          pointer-events: none;
        }
        .pub-legende {
          flex-shrink: 0;
          padding: 9px 14px;
          font-family: 'DM Sans', sans-serif;
          font-size: 0.75rem;
          line-height: 1.45;
          color: var(--text-secondary);
          background: var(--bg-surface);
          border-top: 1px solid var(--border-subtle);
        }
        /* Le panneau en pleine page (telephone) : on ne mange pas tout
           l'ecran, sinon la fiche du contact devient introuvable. */
        .cip-standalone .pub-encart { --pub-max: 46dvh; }
      `}</style>

      <div className="pub-encart">
        {cliquable ? (
          <a
            className="pub-cadre pub-cadre--lien"
            href={pub.lien ?? undefined}
            target="_blank"
            rel="noopener noreferrer nofollow"
            onClick={() => signalerVue(pub.id, true)}
          >
            {contenu}
            <span className="pub-etiquette">{t("pub_etiquette")}</span>
          </a>
        ) : (
          <div className="pub-cadre">
            {contenu}
            <span className="pub-etiquette">{t("pub_etiquette")}</span>
          </div>
        )}
        {pub.legende && <div className="pub-legende">{pub.legende}</div>}
      </div>
    </>
  )
}
