"use client"

import { useEffect, useRef, useState } from "react"
import { useTranslation } from "../../../../src/i18n"
import {
  publicitesAMontrer,
  signalerVue,
  type Publicite,
} from "../../../../src/services/publicites-service"

/**
 * L'ENCART PUBLICITAIRE DU PANNEAU D'INFORMATIONS (18/12/2026, demande du user).
 *
 * Il se pose EN HAUT du corps du panneau et prend au plus les deux tiers de sa
 * hauteur. Les informations de la conversation ne disparaissent pas : elles
 * restent dessous, on y descend en faisant défiler.
 *
 * 🔁 LES PUBLICITÉS SE SUCCÈDENT (22/12/2026) : voir `restantes` plus bas pour
 * les règles de la file. Une durée de 0 ne veut plus dire « seule à l'écran
 * pour toujours » mais « ne se consomme pas » — elle s'installe seulement
 * lorsqu'il ne reste qu'elle dans son rang. Et quand toute la file est
 * consommée, l'encart s'efface et les informations reprennent toute la place.
 *
 * 🔴 CE COMPOSANT NE DOIT JAMAIS EMPÊCHER DE VOIR LA CONVERSATION. Pas de
 * publicité, erreur réseau, média illisible, lecture refusée par le
 * navigateur : dans tous ces cas il passe à la suivante, et s'il n'y en a
 * plus il ne rend RIEN — le panneau est alors celui d'avant. Jamais de
 * message d'erreur : personne n'a envie qu'on lui explique qu'une publicité
 * n'a pas pu s'afficher.
 */
export default function EncartPublicite() {
  const { t } = useTranslation()
  /**
   * LA FILE D'ATTENTE, ET CELLE QUI OCCUPE L'ENCART (22/12/2026).
   *
   * Les publicités se succèdent au lieu qu'une seule accapare la place. Les
   * règles, telles que le user les a posées :
   *
   *   • le RANG commande — le rang le plus haut passe en entier, les rangs
   *     inférieurs attendent leur tour ;
   *   • dans un rang, la plus récente d'abord ;
   *   • une durée FINIE se consomme : la publicité prend son temps, cède la
   *     place et ne revient plus ;
   *   • une durée INFINIE ne se consomme pas : elle reprend la queue de son
   *     rang et revient à chaque tour.
   *
   * Ce qui en découle, sans avoir à l'écrire : deux durées infinies alternent
   * sans fin ; quand il ne reste qu'une infinie, elle s'installe ; un rang qui
   * contient une infinie ne s'épuise jamais, donc les rangs inférieurs
   * n'apparaissent pas — c'est ce que son annonceur a payé ; et quand tout est
   * consommé, l'encart s'efface comme avant.
   *
   * La file vit dans une référence et non dans un état : on la modifie en
   * place à chaque tour, et seule la publicité affichée doit provoquer un
   * nouveau rendu.
   */
  const restantes = useRef<Publicite[]>([])
  const [pub, setPub] = useState<Publicite | null>(null)
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Les vues déjà comptées, pour n'en compter qu'une par publicité et par passage. */
  const vuesComptees = useRef<Set<string>>(new Set())
  const lecteur = useRef<HTMLVideoElement | null>(null)
  /**
   * LE SON D'UNE VIDEO, COUPE TANT QUE PERSONNE NE L'A DEMANDE.
   *
   * Demande du user du 22/12/2026 : une vidéo passait toujours muette, sans
   * qu'on puisse l'entendre. Un bouton le permet maintenant — mais il part
   * COUPE, et rien ne le rallume tout seul.
   *
   * Deux raisons, et la seconde compte plus que la première. Les navigateurs
   * refusent de lancer une vidéo sonore sans geste de l'utilisateur : elle ne
   * démarrerait pas du tout. Et du son qui part seul pendant qu'on lit une
   * conversation, c'est la publicité qu'on ferme, puis le panneau, puis pour
   * de bon — l'annonceur y perdrait plus qu'il n'y gagne.
   */
  const [sonActif, setSonActif] = useState(false)

  useEffect(() => {
    let annule = false
    void publicitesAMontrer().then((liste) => {
      if (annule || liste.length === 0) return
      restantes.current = [...liste]
      setPub(liste[0])
    })
    return () => {
      annule = true
      if (minuteur.current) clearTimeout(minuteur.current)
    }
  }, [])

  if (!pub) return null

  const arreterMinuteur = () => {
    if (minuteur.current) clearTimeout(minuteur.current)
    minuteur.current = null
  }

  /** Les publicités du rang le plus haut encore en file. */
  const rangCourant = (): Publicite[] => {
    const q = restantes.current
    return q.length === 0 ? [] : q.filter((x) => x.priorite === q[0].priorite)
  }

  /** Au tour de la suivante. */
  const avancer = () => {
    arreterMinuteur()
    const q = restantes.current
    const partante = q.shift()
    if (partante && partante.dureeSecondes === 0) {
      /*
       * Une durée infinie ne se consomme pas : elle reprend la QUEUE DE SON
       * RANG — pas la fin de la file. La remettre tout au bout la ferait
       * passer après des rangs inférieurs, et la priorité ne voudrait plus
       * rien dire.
       */
      const apresSonRang = q.filter((x) => x.priorite === partante.priorite).length
      q.splice(apresSonRang, 0, partante)
    }
    // Chaque publicité repart avec le son coupé : c'est un nouveau contenu,
    // et personne n'a demandé à l'entendre.
    setSonActif(false)
    setPub(q[0] ?? null)
  }

  /**
   * Un média illisible SORT DE LA FILE, quelle que soit sa durée.
   *
   * ⚠️ Sans cette sortie, une publicité infinie dont le fichier est cassé
   * reviendrait à chaque tour et bloquerait tout le rang pour toujours — un
   * cadre vide à la place de celles qui, elles, s'affichent très bien.
   */
  const echec = () => {
    arreterMinuteur()
    const q = restantes.current
    q.shift()
    setSonActif(false)
    setPub(q[0] ?? null)
  }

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
  /** Le tour d'une publicité sans durée, quand elle doit céder la place. */
  const TOUR_SANS_DUREE_MS = 30_000

  /** En rotation : d'autres attendent dans le même rang. */
  const enRotation = rangCourant().length > 1

  const pret = () => {
    /*
     * UNE VUE PAR PUBLICITÉ ET PAR PASSAGE, pas une par tour. La personne a vu
     * cette publicité dans cette conversation : c'est ce que l'annonceur
     * achète. La recompter à chacun de ses retours dans la rotation gonflerait
     * sa facture d'un chiffre qu'aucune paire d'yeux de plus ne justifie.
     */
    if (!vuesComptees.current.has(pub.id)) {
      vuesComptees.current.add(pub.id)
      signalerVue(pub.id)
    }
    if (minuteur.current) return

    if (pub.dureeSecondes > 0) {
      minuteur.current = setTimeout(avancer, pub.dureeSecondes * 1000)
      return
    }
    /*
     * Durée infinie. Seule dans son rang, elle s'installe — rien ne la déloge,
     * et l'encart ne s'effacera pas. En rotation, elle doit rendre la main :
     * une vidéo après un passage complet (voir `onEnded`), une image au bout
     * d'un tour de durée fixe, faute de fin naturelle.
     */
    if (enRotation && pub.type !== "video") {
      minuteur.current = setTimeout(avancer, TOUR_SANS_DUREE_MS)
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
        ref={lecteur}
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
        /*
         * ⚠️ PAS DE BOUCLE pour une vidéo sans durée qui attend son tour de
         * céder : c'est `onEnded` qui la fait passer, et une vidéo en boucle
         * ne finit jamais. Partout ailleurs la boucle reste — une vidéo de
         * dix secondes à qui l'on a donné une minute doit remplir la minute.
         */
        loop={!animationsReduites && !(pub.dureeSecondes === 0 && enRotation)}
        playsInline
        preload="metadata"
        onLoadedData={pret}
        onEnded={pub.dureeSecondes === 0 && enRotation ? avancer : undefined}
        onError={echec}
      />
    ) : (
      <img
        className="pub-media"
        src={pub.mediaUrl}
        alt={pub.legende ?? ""}
        onLoad={pret}
        onError={echec}
      />
    )

  /*
   * ⚠️ `muted` SE POSE SUR L'ELEMENT, PAS PAR L'ATTRIBUT. React écrit bien
   * l'attribut, mais c'est la PROPRIETE que le navigateur lit pour décider de
   * couper le son — les deux ne sont pas liées après le premier rendu. Passer
   * par la référence est la seule façon fiable.
   */
  const basculerSon = (e: React.MouseEvent) => {
    /*
     * ⚠️ ON ARRETE LE CLIC ICI. L'encart est peut-être enveloppé dans un lien
     * vers le site de l'annonceur : sans cela, vouloir entendre la vidéo
     * ouvrirait un onglet, et compterait un clic que personne n'a voulu — un
     * chiffre faux sur une facture.
     */
    e.preventDefault()
    e.stopPropagation()
    const v = lecteur.current
    if (!v) return
    const actif = !sonActif
    v.muted = !actif
    setSonActif(actif)
    // « Animations réduites » laisse la vidéo à l'arrêt sur son affiche.
    // Demander le son EST un geste : on démarre alors la lecture.
    if (actif && v.paused) void v.play().catch(() => undefined)
  }

  /*
   * Le haut-parleur, en haut a droite, en miroir de l'etiquette qui est a
   * gauche. Un vrai `<button>` et non une icone cliquable : la tabulation doit
   * l'atteindre, et un lecteur d'ecran doit l'annoncer.
   */
  const boutonSon =
    pub.type !== "video" ? null : (
      <button
        type="button"
        className="pub-son"
        onClick={basculerSon}
        aria-pressed={sonActif}
        aria-label={sonActif ? t("pub_couper_son") : t("pub_activer_son")}
        title={sonActif ? t("pub_couper_son") : t("pub_activer_son")}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none" />
          {sonActif ? (
            <>
              <path d="M15.5 8.5a5 5 0 0 1 0 7" />
              <path d="M18.5 5.5a9 9 0 0 1 0 13" />
            </>
          ) : (
            <>
              <line x1="22" y1="9" x2="16" y2="15" />
              <line x1="16" y1="9" x2="22" y2="15" />
            </>
          )}
        </svg>
      </button>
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
        .pub-cadre {
          min-height: 0;
          position: relative;
          /* Centre le media dans sa boite : voir la note sur .pub-media. */
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .pub-cadre--lien { cursor: pointer; }
        .pub-media {
          display: block;
          /*
           * 🔴 LA BOITE EPOUSE LE MEDIA, elle ne l'enferme pas (22/12/2026).
           *
           * Avant : largeur imposee a 100 %, hauteur libre, et object-fit pour
           * rattraper le debordement. Une affiche haute voyait donc sa boite
           * plafonnee et son image centree dedans — avec des bandes vides
           * au-dessus et en dessous. La legende, repoussee sous la bande du
           * bas, paraissait decrochee ; c'est ce que le user a signale.
           *
           * Avec width:auto et deux plafonds, la boite vaut exactement la
           * taille affichee du media : plus aucune bande, la legende se colle
           * dessous. Le centrage est fait par le parent.
           */
          width: auto;
          height: auto;
          max-width: 100%;
          /* 44 px laisses a la legende, sinon une affiche haute la pousserait
             hors du plafond et c'est elle qui serait coupee. */
          max-height: calc(var(--pub-max) - 44px);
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
        /*
         * LE HAUT-PARLEUR, en miroir de l'etiquette. Memes fond et couleur
         * fixes, pour la meme raison : il se pose sur l'image de l'annonceur,
         * dont on ne connait ni les teintes ni la clarte.
         *
         * ⚠️ pointer-events:auto EST INDISPENSABLE. Le cadre peut etre un
         * lien ; sans cette ligne le clic traverserait le bouton et ouvrirait
         * le site de l'annonceur au lieu d'allumer le son.
         */
        .pub-son {
          position: absolute;
          top: 8px;
          right: 8px;
          width: 30px;
          height: 30px;
          padding: 0;
          border: none;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          background: rgba(12, 12, 20, .72);
          color: #FFFFFF;
          cursor: pointer;
          pointer-events: auto;
          transition: background .15s;
        }
        .pub-son:hover { background: rgba(12, 12, 20, .9); }
        .pub-son:focus-visible { outline: 2px solid #FFFFFF; outline-offset: 2px; }
        .pub-legende {
          flex-shrink: 0;
          /* Centree : elle legende une image elle-meme centree, et alignee a
             gauche sous un media plus etroit elle paraissait decalee. */
          text-align: center;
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
            {boutonSon}
          </a>
        ) : (
          <div className="pub-cadre">
            {contenu}
            <span className="pub-etiquette">{t("pub_etiquette")}</span>
            {boutonSon}
          </div>
        )}
        {pub.legende && <div className="pub-legende">{pub.legende}</div>}
      </div>
    </>
  )
}
