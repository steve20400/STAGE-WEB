import { useState, useMemo, useEffect, useRef, useCallback, type CSSProperties } from "react"
import { createPortal } from "react-dom"
import { NavLink, useNavigate } from "react-router-dom"
import { TexteForme } from "../../../src/components/texte-forme"
import { CHAT_COLORS, CHAT_COLOR_GROUPE, type ConversationMock } from "../../../src/mocks/chat-data"
import {
  archiverConversation,
  fetchChatConversations,
  fetchConversationsArchivees,
  fetchChatConversationsCacheFirst,
  type ConversationListItem,
} from "../../../src/services/chats-service"
import {
  subscribeToAllMessages,
  subscribeToToutesArriveesE2ee,
  subscribeToPresence,
  subscribeToWsConnected,
} from "../../../src/services/websocket-service"
import { releverEtRanger } from "../../../src/services/e2ee-releve"
import { useQuiEcrit } from "../../../src/services/frappes-en-direct"
import { useAuth } from "../../../src/components/auth-provider"
import { getMyUserId, toInitials } from "../../../src/data/session-user"
import { formatAlanyaNumber } from "../../../src/lib/alanya-number"
import { avatarDisplaySrc } from "../../../src/lib/avatar"
import { listerBlocages } from "../../../src/services/blocked-service"
import {
  listerListes,
  listesEnCache,
  parPriorite,
  type ListeContacts,
  type ResultatEcriture,
} from "../../../src/services/contact-lists-service"
import { teinteCss } from "../contacts/contact-lists-affichage"
import { ContactListModal } from "../contacts/contact-list-modal"
import { useContacts } from "../../../src/hooks/use-contacts"
import { useToast } from "../../../src/components/toast"
import {
} from "../../../src/services/message-payload"
import { langueInitiale, traduire, useTranslation } from "../../../src/i18n"
import { estChiffree } from "../../../src/services/e2ee-fil"
import { composerMessageSysteme } from "../../../src/i18n/messages-systeme"
import { chargerFil, groupeDe, useStatutsEnDirect } from "../../../src/services/statuts-en-direct"
import { ChoixActions, VisionneusePhotoProfil } from "../../../src/components/photo-profil"
import type { StatusGroup } from "../../../src/services/status-service"
import "./chats-page.css"

// Helper hors composant : la langue est relue a chaque appel, donc a chaque
// rendu. Un changement de langue se propage sans recharger la page.
/**
 * Le libellé d'un média dont le serveur n'a pas écrit d'aperçu.
 *
 * 🐛 « [Image] 📷 Photo » (user, 04/12/2026) : la liste ajoutait un préfixe
 * entre crochets devant l'aperçu du serveur, qui nomme DÉJÀ le média
 * (`apercuMessage` : « 📷 Photo », « 🎥 Vidéo », « 🎤 Message vocal »,
 * « 📎 nom »). Le préfixe ne servait plus qu'à répéter. Il ne reste que ce
 * repli, sans crochets, pour une ligne ancienne restée vide — qui affichait
 * jusque-là « [Image] null ».
 */
function libelleMediaSansApercu(type: ConversationMock["lastMessageType"]): string {
  const langue = langueInitiale()
  if (type === "file") return traduire(langue, "file")
  if (type === "audio") return traduire(langue, "cinfo_audio")
  if (type === "image") return traduire(langue, "l2_image")
  return ""
}

/**
 * LA LIGNE SOUS LE NOM DE LA CONVERSATION — l'apercu du dernier message.
 *
 * 🔴 UN MESSAGE STRUCTURE NE PORTE PAS DE TEXTE. Le `content` d'une fiche de
 * contact ou d'une position est du JSON (`services/message-payload`, miroir du
 * format que le serveur impose aux trois clients). La liste l'affichait tel
 * quel : on lisait `{"v":1,"contacts":[{"name":"Jean Dupont",…` sous le nom de
 * la conversation, et l'expediteur voyait exactement la meme chose apres avoir
 * envoye une fiche.
 *
 * Le resume se lit AVEC les lecteurs partages — jamais avec un `JSON.parse`
 * ecrit ici : ils ecartent deja une charge mal formee, une fiche sans nom ni
 * numero, une latitude hors bornes. Une seconde lecture locale finirait par
 * diverger de la leur, et la liste annoncerait une fiche que la discussion
 * refuserait d'afficher.
 *
 * Traduit au RENDU comme `libelleMediaSansApercu` juste au-dessus, et pour la meme raison :
 * un libelle calcule au chargement garderait la langue de ce moment-la.
 *
 * Les media gardent leur forme d'origine — `[Image] legende` : leur contenu EST
 * la legende, il n'y a rien a decoder.
 */
function apercuDernierMessage(conv: ConversationMock): string {
  const langue = langueInitiale()

  /*
   * 🔴 UN FIL CHIFFRE N'A PAS D'APERCU, ET C'EST NORMAL.
   *
   * Le serveur ecrit `lastMessage: null` pour un message chiffre — il ne le
   * lit pas, il ne peut rien en resumer. La liste tombait alors dans le repli
   * prevu pour les conversations sans message : elle affichait l'apercu du
   * dernier APPEL.
   *
   * 🐛 CE QUE CA DONNAIT A L'ECRAN : « Appel manque » sous le nom de quelqu'un
   * qui venait d'ecrire. Pas une fuite — l'inverse : une information FAUSSE,
   * qui donne l'impression que le message n'est pas arrive.
   *
   * ⚠️ LE LIBELLE VIENT D'ICI ET NON DU SERVEUR. Regle du projet : des CODES,
   * jamais des phrases — l'application parle neuf langues, et c'est le client
   * qui traduit. Le serveur n'a pas a inventer un texte qu'il ne peut pas
   * ecrire dans la bonne langue.
   *
   * ⚠️ AVANT TOUT LE RESTE : le type du dernier message n'a plus de sens ici,
   * la ligne etant vide de toute facon.
   */
  /*
   * ⚠️ CORRIGÉ LE 28/09/2026 : LE LIBELLÉ N'EST PLUS QU'UN REPLI. Le texte
   * déchiffré est désormais apporté par l'appareil lui-même
   * (`dernier-message-local.ts`) : quand on l'a, on l'affiche — c'était la
   * demande du user. Le libellé ne sert que si cet appareil ne l'a pas (message
   * reçu ailleurs, jamais relevé ici).
   */
  if (estChiffree(conv.id) && !conv.lastMessage) return traduire(langue, "e2ee_apercu")

  if (conv.lastMessageType === "sticker") return conv.lastMessage || "Sticker"
  if (conv.lastMessageType === "contact" || conv.lastMessageType === "location") {
    /*
     * LE SERVEUR A DEJA FAIT CE TRAVAIL, ET MIEUX QUE NOUS.
     *
     * `lastMessage` ne contient PAS le JSON de la fiche : le serveur y ecrit
     * deja un libelle — « 👤 Jean Dupont », « 📍 Douala ». Tenter de le decoder
     * ici partait donc d'une premisse fausse, et le nom se perdait en route :
     * la liste affichait « Contact » la ou elle affichait le nom de la personne
     * auparavant. Une correction qui retire de l'information.
     *
     * On rend donc le libelle tel quel, SANS le prefixe de type : ces deux
     * formes portent deja leur propre pictogramme, et y ajouter le trombone des
     * fichiers donnait « [Fichier] 👤 Jean Dupont » — un contact annonce comme
     * une piece jointe.
     *
     * Le repli ne sert qu'au cache local, seul chemin ou `lastMessage` peut
     * etre vide : une ligne vide se lirait comme une conversation sans dernier
     * message.
     */
    if (conv.lastMessage) return conv.lastMessage
    return traduire(
      langue,
      conv.lastMessageType === "contact" ? "f2_contact" : "thr_gps_position"
    )
  }

  /*
   * 🐛 « [Fichier] {"code":"e2ee_active","actor":"D… » (user, 27/10/2026). Un
   * avis SYSTÈME (membre ajouté, chiffrement activé…) est rangé en JSON avec le
   * type 2 — celui d'un fichier. Il se compose ici comme dans la discussion,
   * dans la langue de l'utilisateur et sans le préfixe « [Fichier] ».
   */
  const systeme = composerMessageSysteme(
    conv.lastMessage,
    getMyUserId(),
    (k) => traduire(langue, k),
    conv.lastMessageSenderId
  )
  if (systeme !== conv.lastMessage) return systeme

  return conv.lastMessage || libelleMediaSansApercu(conv.lastMessageType)
}

/**
 * Le nom sous lequel s'affiche une conversation.
 *
 * MES NOTES NE SONT PAS UN CORRESPONDANT. Une conversation avec soi-meme n'a
 * qu'un participant — moi — et le nom d'un tete-a-tete se lit d'ordinaire chez
 * l'AUTRE. Faute d'autre, elle s'annoncerait sous mon propre nom, ou sous mon
 * numero, comme si quelqu'un d'autre m'ecrivait. Le serveur le sait deja et
 * envoie `isSelf` : on s'en sert plutot que de deviner a la forme des membres.
 *
 * Le libelle se relit ici, a chaque rendu (meme raison que `libelleMediaSansApercu`), et
 * non au chargement : un changement de langue se voit donc aussitot, sans
 * attendre le prochain passage sur le reseau.
 */
function nomConversation(conv: ConversationListItem): string {
  return conv.isSelf ? traduire(langueInitiale(), "l2_me") : conv.name
}

/**
 * Les filtres du systeme, dans l'ordre de la rangee. Les listes de contacts
 * viennent APRES eux et ne s'y melangent jamais : un filtre du systeme decrit
 * un etat de la conversation (non lue, reservee), une liste designe un cercle
 * de personnes que l'utilisateur a lui-meme constitue. Les confondre ferait
 * croire que « Famille » est une notion de l'application.
 */
const FILTRES_SYSTEME = ["all", "unread", "groups", "locked", "blocked"] as const

type FiltreSysteme = (typeof FILTRES_SYSTEME)[number]

/**
 * Un seul filtre est actif a la fois : un etat unique, plutot que deux qu'il
 * faudrait tenir accordes a chaque clic. Le prefixe empeche l'identifiant d'une
 * liste — une chaine libre venue du serveur — de se faire passer pour un filtre
 * du systeme.
 */
type Filtre = FiltreSysteme | `liste:${string}`

const PREFIXE_LISTE = "liste:"

function idListeDuFiltre(filtre: Filtre): string | null {
  return filtre.startsWith(PREFIXE_LISTE) ? filtre.slice(PREFIXE_LISTE.length) : null
}

/**
 * Pastille de couleur d'une liste, la MEME que dans la page des contacts :
 * c'est elle qui relie les deux ecrans, et elle est posee en style inline pour
 * la meme raison que `--clist-teinte` la-bas — la teinte appartient au modele,
 * aucune feuille de styles ne peut la connaitre a l'avance.
 */
function stylePastille(teinte: string | null): CSSProperties {
  return {
    flexShrink: 0,
    boxSizing: "border-box",
    width: 8,
    height: 8,
    borderRadius: "50%",
    // Sans couleur choisie, un contour vide plutot qu'un point couleur d'accent,
    // qui ferait croire a un choix : c'est le dessin de `.clist-pastille-vide`.
    background: teinte ?? "transparent",
    border: teinte ? undefined : "1.5px solid var(--border-default)",
  }
}

/**
 * LA FENETRE « NOUVELLE LISTE », ouverte depuis la rangee des filtres.
 *
 * C'est LA MEME que celle de la page Contacts (`ContactListModal`) : meme
 * formulaire, meme enregistrement, memes erreurs. Une seconde fenetre ecrite
 * pour les discussions finirait par ne plus creer tout a fait la meme liste.
 *
 * ⚠️ UN COMPOSANT A PART, MONTE SEULEMENT A L'OUVERTURE : il lit le repertoire
 * (`useContacts`), dont le chargement n'a rien a faire a chaque affichage de la
 * liste des discussions.
 *
 * ⚠️ RENDUE DANS `body` (portail) : la fenetre se pose par-dessus tout l'ecran,
 * et aucun conteneur des discussions ne doit pouvoir la decaler ou la rogner.
 */
function FenetreNouvelleListe({
  onFermer,
  onEnregistre,
}: {
  onFermer: () => void
  onEnregistre: (resultat: ResultatEcriture) => void
}) {
  const { contacts } = useContacts()
  return createPortal(
    <ContactListModal
      liste={null}
      contacts={contacts}
      onFermer={onFermer}
      onEnregistre={(resultat) => onEnregistre(resultat)}
    />,
    document.body
  )
}

export default function ChatsPage() {
  /*
   * Les anneaux de statut autour des avatars (01/11/2026).
   *
   * 🐛 ILS NE SUIVAIENT PAS NON PLUS (28/11/2026). Le fil n'etait lu qu'a
   * l'arrivee sur cette page, et le serveur ne previent pas d'un nouveau
   * statut : un statut publie depuis le telephone n'entourait aucun avatar
   * tant qu'on ne quittait pas la liste. La page Statuts a recu ce remede-la
   * le 27/11 ; cette page-ci l'attendait encore. Meme cadence, pour que les
   * deux disent la meme chose en meme temps.
   */
  useEffect(() => {
    const siVisible = () => {
      if (document.visibilityState === "visible") void chargerFil()
    }
    siVisible()
    document.addEventListener("visibilitychange", siVisible)
    window.addEventListener("focus", siVisible)
    const minuteur = window.setInterval(siVisible, 60_000)
    return () => {
      document.removeEventListener("visibilitychange", siVisible)
      window.removeEventListener("focus", siVisible)
      window.clearInterval(minuteur)
    }
  }, [])

  /*
   * UN CLIC SUR UNE PHOTO (01/11/2026, comme le mobile) :
   *  - pas de statut → la photo de profil ;
   *  - des statuts pas encore vus → les statuts ;
   *  - deja vus → on demande : le statut ou la photo ?
   * Ma propre photo, dans la carte du haut, s'affiche en grand.
   */
  const [photoOuverte, setPhotoOuverte] = useState<{ nom: string; src: string | null } | null>(null)
  const [choixPour, setChoixPour] = useState<{
    nom: string
    src: string | null
    statuts: StatusGroup
  } | null>(null)
  const toucherAvatar = useCallback(
    (nom: string, src: string | null, statuts: StatusGroup | null) => {
      if (!statuts) setPhotoOuverte({ nom, src })
      else if (statuts.hasUnviewed) navigate(`/status?u=${encodeURIComponent(statuts.userId)}`)
      else setChoixPour({ nom, src, statuts })
    },
    // navigate est stable ; il est declare plus bas dans ce composant.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  const { t } = useTranslation()
  const { success, warning } = useToast()
  const navigate = useNavigate()
  const { user: sessionUser } = useAuth()
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<Filtre>("all")
  const idListeActive = idListeDuFiltre(filter)

  /**
   * Numeros concernes par un blocage, DANS LES DEUX SENS : ceux que j'ai
   * bloques, et ceux qui m'ont bloque. L'echange est rompu dans les deux cas,
   * c'est ce que le filtre rassemble.
   *
   * A ne pas confondre avec le futur filtre des conversations verrouillees, qui
   * portera sur les reservations posees par les appareils de VOTRE compte.
   */
  const [numerosBloques, setNumerosBloques] = useState<Set<string>>(new Set())
  useEffect(() => {
    let annule = false
    void listerBlocages().then(({ bloques, quiMOntBloque }) => {
      if (annule) return
      // Les DEUX sens : ceux que j'ai bloques, et ceux qui m'ont bloque. Dans
      // les deux cas l'echange est rompu, c'est ce que le filtre doit montrer.
      setNumerosBloques(
        new Set(
          [...bloques, ...quiMOntBloque]
            .map((b) => (b.publicNumber ?? "").replace(/\D/g, ""))
            .filter(Boolean)
        )
      )
    })
    return () => {
      annule = true
    }
  }, [])

  /** Vrai si le correspondant d'un tete-a-tete figure parmi les bloques. */
  const estConversationBloquee = useCallback(
    (c: ConversationMock) => {
      if (c.isGroup || numerosBloques.size === 0) return false
      const moi = getMyUserId()
      const pair = c.membersInfo?.find((m) => m.id !== moi)
      const numero = (pair?.publicNumber ?? "").replace(/\D/g, "")
      return numero !== "" && numerosBloques.has(numero)
    },
    [numerosBloques]
  )

  /**
   * Listes de contacts, proposees en filtres a la suite de ceux du systeme. Le
   * miroir du service les rend sans attendre le reseau : la rangee est complete
   * des le premier rendu, et le GET ne fait que la corriger.
   */
  const [listes, setListes] = useState<ListeContacts[]>(() => listesEnCache())
  /** La fenetre de creation d'une liste, ouverte par le « + » de la rangee. */
  const [creationListe, setCreationListe] = useState(false)

  /**
   * Une liste vient d'etre creee depuis la rangee.
   *
   * MEME SUITE QUE DANS LA PAGE CONTACTS (`contact-lists-section.tsx`) : la
   * liste rejoint la rangee — a sa place, la rangee etant triee par priorite —,
   * le succes est annonce, et les numeros qu'aucun compte ne porte sont dits en
   * UN seul message.
   */
  const surListeCreee = (resultat: ResultatEcriture) => {
    setListes((precedentes) => [
      ...precedentes.filter((liste) => liste.id !== resultat.liste.id),
      resultat.liste,
    ])
    setCreationListe(false)
    success(t("clist_created"), resultat.liste.nom)
    if (resultat.numerosInconnus.length > 0) {
      warning(
        t("clist_dial_unknown", {
          numero: resultat.numerosInconnus.map(formatAlanyaNumber).join(", "),
        })
      )
    }
  }
  useEffect(() => {
    let annule = false
    void listerListes().then((rendues) => {
      if (!annule) setListes(rendues)
    })
    return () => {
      annule = true
    }
  }, [])

  /**
   * Une liste supprimee ailleurs — l'ecran des contacts, un autre appareil du
   * compte — disparait de la rangee au rafraichissement. Si c'est elle qui
   * filtrait, on revient a « Tous » : sinon la liste des discussions resterait
   * vide, sans plus aucun bouton allume pour dire pourquoi.
   */
  /**
   * Membres de la liste qui filtre, prets a comparer. Deux ensembles construits
   * une fois plutot qu'un parcours du tableau par conversation : la liste des
   * discussions se refiltre a chaque message recu.
   *
   * Les identifiants sont mis en minuscules comme le fait le service, dont la
   * comparaison suit celle du serveur. Les numeros ne sont qu'un second essai,
   * pour une conversation venue d'un cache ancien dont le membre n'aurait pas
   * d'identifiant exploitable ; les deux facons d'alimenter une liste (contact
   * choisi, numero compose) aboutissent au meme compte, donc au meme resultat.
   */
  const membresDuFiltre = useMemo(() => {
    const liste = idListeActive ? listes.find((autre) => autre.id === idListeActive) : undefined
    if (!liste) return null
    return {
      identifiants: new Set(liste.membres.map((membre) => membre.id.toLowerCase())),
      numeros: new Set(
        liste.membres.map((membre) => membre.numero.replace(/\D/g, "")).filter(Boolean)
      ),
    }
  }, [listes, idListeActive])

  /**
   * Vrai si le correspondant d'un tete-a-tete est membre de la liste active.
   *
   * Un groupe n'a pas de correspondant : une liste rassemble des personnes, pas
   * des salons, et un groupe qui compterait un membre de la liste n'est pas
   * pour autant une conversation avec ce cercle. Le correspondant se lit comme
   * pour les blocages juste au-dessus — le membre qui n'est pas soi.
   */
  const estDansListeActive = useCallback(
    (c: ConversationMock) => {
      if (!membresDuFiltre || c.isGroup) return false
      const moi = getMyUserId()
      const pair = c.membersInfo?.find((m) => m.id !== moi)
      if (!pair) return false
      if (membresDuFiltre.identifiants.has(pair.id.toLowerCase())) return true
      const numero = (pair.publicNumber ?? "").replace(/\D/g, "")
      return numero !== "" && membresDuFiltre.numeros.has(numero)
    },
    [membresDuFiltre]
  )

  const [conversations, setConversations] = useState<ConversationListItem[]>([])
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  /*
   * ══════════════ LES ARCHIVES ══════════════
   *
   * 🔴 LE MOBILE LES A DEPUIS LE 18/10/2026, LE WEB NON. Le serveur les porte
   * depuis longtemps (`isArchived`, « F9 ») : la liste ordinaire les écarte
   * déjà d'office, il ne manquait que de pouvoir y ranger et d'aller les voir.
   *
   * ⚠️ DEUX LISTES, PAS UN FILTRE. Les archivées n'arrivent jamais dans
   * `conversations` : le serveur ne les envoie pas. Les mélanger ici
   * obligerait à les filtrer partout ailleurs — recherche, listes, épinglés.
   */
  const [archivees, setArchivees] = useState<ConversationListItem[]>([])
  const [archivesOuvertes, setArchivesOuvertes] = useState(false)
  /** La discussion dont on a ouvert le menu d'actions (clic droit, appui long). */
  const [actionsPour, setActionsPour] = useState<ConversationListItem | null>(null)

  const rafraichirArchives = useCallback(() => {
    void fetchConversationsArchivees()
      .then(setArchivees)
      .catch(() => {
        // Hors ligne : on garde la dernière liste connue plutôt que de la vider.
      })
  }, [])

  useEffect(() => {
    rafraichirArchives()
  }, [rafraichirArchives])

  const basculerArchive = useCallback(
    (conv: ConversationListItem, archiver: boolean) => {
      setActionsPour(null)
      /*
       * ⚠️ L'ÉCRAN BOUGE AVANT LE SERVEUR, et revient si le serveur refuse.
       * Ranger une discussion doit être instantané : attendre l'aller-retour
       * sur la connexion d'ici donnerait l'impression que le clic a raté.
       */
      if (archiver) {
        setConversations((prev) => prev.filter((c) => c.id !== conv.id))
        setArchivees((prev) => [{ ...conv, isArchived: true }, ...prev])
      } else {
        setArchivees((prev) => prev.filter((c) => c.id !== conv.id))
        setConversations((prev) => [{ ...conv, isArchived: false }, ...prev])
      }
      void archiverConversation(conv.id, archiver).catch(() => {
        if (archiver) {
          setArchivees((prev) => prev.filter((c) => c.id !== conv.id))
          setConversations((prev) => [conv, ...prev])
        } else {
          setConversations((prev) => prev.filter((c) => c.id !== conv.id))
          setArchivees((prev) => [conv, ...prev])
        }
      })
    },
    []
  )

  /**
   * TOUTES LES LISTES DU COMPTE, dans l'ordre de priorite choisi.
   *
   * 🔴 ELLES ETAIENT FILTREES SUR « a-t-elle une conversation en cours ? »,
   * et une liste vide n'apparaissait pas. La raison etait defendable — quatre
   * listes existent des la creation du compte, et quatre boutons qui ne filtrent
   * rien poussaient les filtres systeme hors de vue.
   *
   * Le user a tranche l'inverse le 15/09/2026 : toutes les listes se montrent,
   * vides comprises, celles creees d'office comprises. Une liste qu'on vient de
   * creer est vide par construction : la faire disparaitre au moment meme ou on
   * la cree est ce qui se comprend le moins.
   *
   * ⚠️ MEME DECISION QUE LE MOBILE, et c'est le point : les deux clients
   * affichaient deja la meme rangee, ils doivent continuer.
   *
   * ⚠️ L'ORDRE EST CELUI DE LA PRIORITE, pas celui du miroir. Le GET rend
   * deja cet ordre, mais le miroir local n'est pas fait que de reponses du GET —
   * une creation ajoute en queue. C'est le meme tri que `sonneriePourAppelant`,
   * donc la rangee et la sonnerie ne peuvent pas se contredire.
   */
  const listesPourFiltres = useMemo(
    () => listes.slice().sort(parPriorite),
    [listes]
  )

  /*
   * Le filtre actif suit ce que la rangee AFFICHE.
   *
   * Une liste dont la derniere conversation vient de disparaitre quitte la
   * rangee. Si c'est elle qui filtrait, on revient a « Tous » : sinon l'ecran
   * resterait vide, sans plus aucun bouton allume pour dire pourquoi.
   */
  useEffect(() => {
    if (!idListeActive) return
    if (listesPourFiltres.some((liste) => liste.id === idListeActive)) return
    setFilter("all")
  }, [listesPourFiltres, idListeActive])

  useEffect(() => {
    let cancelled = false

    // Chargement initial : cache-first (IndexedDB → affichage instantané, puis réseau)
    void fetchChatConversationsCacheFirst(
      (cached) => {
        if (!cancelled) setConversations(cached)
      },
      (fresh) => {
        if (!cancelled) setConversations(fresh)
      }
    )

    // Refresh réseau pur pour les mises à jour temps réel
    // (le cache est déjà alimenté par le service sous-jacent)
    const refresh = () => {
      void fetchChatConversations().then((list) => {
        if (!cancelled) setConversations(list)
      })
    }

    // Temps reel : un nouveau message (n'importe quelle conversation) rafraichit
    // la liste (dernier message, tri, compteur non-lus). Debounce leger pour
    // eviter une rafale de requetes si plusieurs messages arrivent d'un coup.
    const scheduleRefresh = () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current)
      refreshTimer.current = setTimeout(refresh, 400)
    }
    const unsubscribeMessages = subscribeToAllMessages(scheduleRefresh)
    /*
     * 🔴 UN MESSAGE CHIFFRÉ N’ÉMET PAS `message`, seulement cette sonnette.
     * On relève — le texte est déchiffré et rangé dans le cache de son fil, où
     * la liste ira le chercher (`dernier-message-local.ts`) — puis on recharge
     * la liste, qui ramène le compteur de non-lus du serveur. Demande du user,
     * 28/09/2026.
     *
     * ⚠️ SANS CONFLIT AVEC LE FIL OUVERT : les relèves passent une par une
     * (`e2ee-releve.ts`), et le fil ouvert recharge ses messages en relisant
     * le cache APRÈS sa propre relève — il trouve le texte rangé ici.
     */
    const unsubscribeE2ee = subscribeToToutesArriveesE2ee(() => {
      void releverEtRanger()
        .catch(() => undefined)
        .finally(scheduleRefresh)
    })
    // Et on se resynchronise apres chaque (re)connexion du WebSocket.
    const unsubscribeConnected = subscribeToWsConnected(scheduleRefresh)

    // Presence : le pastille verte suit les connexions/deconnexions sans
    // recharger toute la liste.
    const unsubscribePresence = subscribeToPresence((event) => {
      if (cancelled) return
      setConversations((prev) =>
        prev.map((conversation) =>
          !conversation.isGroup &&
          conversation.membersInfo?.some((member) => member.id === event.userId)
            ? { ...conversation, online: event.isOnline }
            : conversation
        )
      )
    })

    // Filet de securite : un expediteur au WebSocket degrade (4G) envoie en
    // REST sans diffusion -> on resynchronise la liste toutes les 20 s.
    const pollId = setInterval(() => {
      if (!cancelled && !document.hidden) scheduleRefresh()
    }, 20_000)

    return () => {
      cancelled = true
      unsubscribeMessages()
      unsubscribeE2ee()
      unsubscribeConnected()
      unsubscribePresence()
      clearInterval(pollId)
      if (refreshTimer.current) clearTimeout(refreshTimer.current)
    }
  }, [])

  const filtered = useMemo(() => {
    return conversations
      .filter((c) => {
        // Une liste choisie tient lieu de filtre a elle seule : l'etat n'en
        // porte qu'un a la fois, et aucun filtre du systeme n'est actif alors.
        if (idListeActive) return estDansListeActive(c)
        if (filter === "unread") return c.unread > 0
        if (filter === "groups") return c.isGroup
        if (filter === "blocked") return estConversationBloquee(c)
        // Toutes les conversations reservees du compte, sans distinguer quel
        // appareil a pose le verrou : c'est la vue « ce qui est en cours de
        // traitement chez nous », l'interet d'un numero partage.
        if (filter === "locked") return c.lock != null
        return true
      })
      // Sur le nom AFFICHE, pas sur celui du serveur : sinon chercher « Moi »
      // ne trouverait pas mes notes dans une langue autre que le francais.
      .filter((c) => nomConversation(c).toLowerCase().includes(query.toLowerCase()))
  }, [conversations, query, filter, idListeActive, estDansListeActive, estConversationBloquee])

  const pinned = filtered.filter((c) => c.isPinned)
  const regular = filtered.filter((c) => !c.isPinned)

  return (
    <div className="chats-root">
      <div className="ch-header">
        {/* Carte profil compacte (nom + ID) et, sur la même ligne, le bouton
            « Nouvelle discussion » réduit à son « + » (20/11/2026). */}
        <div className="ch-moi-ligne">
        <div
          className="ch-moi-carte"
          onClick={() => navigate("/settings")}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            flex: 1,
            minWidth: 0,
            background: "var(--bg-surface)",
            border: "1px solid var(--border-subtle)",
            borderRadius: 12,
            padding: "7px 10px",
            cursor: "pointer",
          }}
        >
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: "50%",
              background: "var(--brand)",
              color: "var(--brand-text)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: "'Bricolage Grotesque', sans-serif",
              fontWeight: 800,
              fontSize: "0.9375rem",
              flexShrink: 0,
              overflow: "hidden",
            }}
          >
            {avatarDisplaySrc(sessionUser?.avatar) ? (
              <img
                src={avatarDisplaySrc(sessionUser?.avatar)!}
                alt=""
                style={{ width: "100%", height: "100%", objectFit: "cover", cursor: "zoom-in" }}
                // Ma photo s'affiche ; le reste de la carte mene aux reglages.
                onClick={(e) => {
                  e.stopPropagation()
                  setPhotoOuverte({
                    nom: sessionUser?.name ?? t("l2_me"),
                    src: avatarDisplaySrc(sessionUser?.avatar),
                  })
                }}
              />
            ) : (
              toInitials(sessionUser?.name ?? t("l2_me"))
            )}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontWeight: 700,
                fontSize: "0.875rem",
                color: "var(--text-primary)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {sessionUser?.name ?? t("my_profile")}
            </div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
              Alanya ID :{" "}
              <strong style={{ color: "var(--accent)" }}>
                {sessionUser?.phone ? formatAlanyaNumber(sessionUser.phone) : "—"}
              </strong>
            </div>
          </div>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--text-faint)"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </div>
          <button
            className="new-chat-btn ch-nouvelle"
            onClick={() => navigate("/chats/new")}
            aria-label={t("new_chat")}
            title={t("new_chat")}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              aria-hidden
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>
        </div>

        <div className="ch-title-row page-title-row">
          <h1 className="ch-title">{t("chats")}</h1>
        </div>

        {/* Recherche */}
        <div className="search-wrap">
          <svg
            className="search-icon"
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
          <input
            className="search-input"
            type="search"
            placeholder={t("search_conversation")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
          />
        </div>

        {/* Filtres : ceux du systeme, puis les listes de contacts. La rangee
            defile lateralement (voir .filter-row), elle encaisse donc autant de
            listes que le compte en porte sans changer de hauteur. */}
        <div className="filter-row">
          {FILTRES_SYSTEME.map((f) => (
            <button
              key={f}
              className={`filter-btn ${filter === f ? "active" : ""}`}
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
            >
              {f === "all"
                ? t("filter_all")
                : f === "unread"
                  ? `${t("filter_unread")} (${conversations.reduce((a, c) => a + (c.unread > 0 ? 1 : 0), 0)})`
                  : f === "groups"
                    ? t("filter_groups")
                    : f === "blocked"
                      ? `${t("filter_blocked")} (${conversations.filter(estConversationBloquee).length})`
                      : `${t("filter_locked")} (${conversations.filter((c) => c.lock != null).length})`}
            </button>
          ))}

          {/* Trait de separation : les listes commencent ici. Sans lui, une
              liste nommee « Non lues » se lirait comme un filtre du systeme. */}
          {listesPourFiltres.length > 0 && (
            <span
              aria-hidden
              style={{
                flexShrink: 0,
                alignSelf: "center",
                width: 1,
                height: 16,
                margin: "0 5px",
                background: "var(--border-subtle)",
              }}
            />
          )}

          {listesPourFiltres.map((liste) => {
            const cible: Filtre = `${PREFIXE_LISTE}${liste.id}`
            return (
              <button
                key={liste.id}
                type="button"
                className={`filter-btn ${filter === cible ? "active" : ""}`}
                aria-pressed={filter === cible}
                onClick={() => setFilter(cible)}
                title={liste.nom}
                style={{ gap: 7 }}
              >
                <span aria-hidden style={stylePastille(teinteCss(liste.couleur))} />
                {/* Un nom va jusqu'a 60 caracteres : borne ici, sinon une seule
                    liste occuperait toute la rangee et cacherait les autres. */}
                <span style={{ maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis" }}>
                  {liste.nom}
                </span>
              </button>
            )
          })}

          {/*
            « + » FERME LA RANGEE : creer une liste sans quitter les
            discussions, comme sur le mobile et sur WhatsApp (demande du user,
            03/10/2026). Il fallait jusqu'ici passer par la page Contacts.

            Ce n'est PAS un filtre mais une action : un cercle borde, sans
            libelle, qui ne s'allume jamais — on ne doit pas le prendre pour
            une liste qu'on aurait ratee. Le mot est dans `title` et
            `aria-label`.
          */}
          <button
            type="button"
            className="filter-ajout"
            onClick={() => setCreationListe(true)}
            title={t("clist_new")}
            aria-label={t("clist_new")}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              aria-hidden
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Liste */}
      <div className="ch-list">
        {archivesOuvertes ? (
          <>
            <button
              type="button"
              className="section-label"
              onClick={() => setArchivesOuvertes(false)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                width: "100%",
                border: 0,
                background: "transparent",
                cursor: "pointer",
                font: "inherit",
                textAlign: "left",
              }}
            >
              ← {t("chats_archivees")}
            </button>
            {archivees.length === 0 ? (
              <div className="empty">
                <div className="empty-txt">{t("chats_archivees_vide")}</div>
              </div>
            ) : (
              archivees.map((conv) => (
                <ConvItem
                  key={conv.id}
                  conv={conv}
                  onAvatar={toucherAvatar}
                  onActions={setActionsPour}
                />
              ))
            )}
          </>
        ) : (
          <>
        {/* ⚠️ SEULEMENT S'IL Y EN A. Une rangée « Archivées (0) » en tête de
            liste occuperait la place la plus précieuse de l'écran pour ne rien
            dire — c'est le choix de WhatsApp, et il est bon. */}
        {archivees.length > 0 && query === "" && (
          <button
            type="button"
            className="conv-item"
            onClick={() => setArchivesOuvertes(true)}
            style={{ border: 0, background: "transparent", width: "100%", cursor: "pointer" }}
          >
            <div className="av" style={{ background: "var(--surface-2, #2a2a35)" }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="3" y="4" width="18" height="4" rx="1" />
                <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8" />
                <path d="M10 12h4" />
              </svg>
            </div>
            <div className="conv-meta">
              <div className="conv-name">{t("chats_archivees")}</div>
            </div>
            <div className="conv-side">
              <span className="badge">{archivees.length}</span>
            </div>
          </button>
        )}
        {filtered.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">...</div>
            <div className="empty-txt">
              {t("no_conversation_found")}
              {/* Le terme cherche seulement s'il y en a un : un filtre qui ne
                  ramene rien affichait jusqu'ici une paire de guillemets vides,
                  qui se lisait comme un defaut d'affichage. */}
              {query !== "" && (
                <>
                  <br />
                  {`"${query}"`}
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            {pinned.length > 0 && (
              <>
                <div className="section-label">{t("section_pinned")}</div>
                {pinned.map((conv) => (
                  <ConvItem
                    key={conv.id}
                    conv={conv}
                    onAvatar={toucherAvatar}
                    onActions={setActionsPour}
                  />
                ))}
              </>
            )}
            {regular.length > 0 && (
              <>
                {pinned.length > 0 && <div className="section-label">{t("section_recent")}</div>}
                {regular.map((conv) => (
                  <ConvItem
                    key={conv.id}
                    conv={conv}
                    onAvatar={toucherAvatar}
                    onActions={setActionsPour}
                  />
                ))}
              </>
            )}
          </>
        )}
          </>
        )}
      </div>

      {/* Bouton flottant -> repertoire des contacts (comme sur mobile).
          position en CSS (chats-split.css) pour rester dans la colonne de gauche.
          Sa couleur suit le theme (`--fab-*`, globals.css) : orange dans les
          themes par defaut, l'accent du theme — celui de « Nouvelle
          discussion » — dans les themes doux. */}
      {/* L'assistant, AU-DESSUS du bouton des contacts, en petit (27/11/2026) :
          comme sur le mobile. Petit écran seulement — l'ordinateur a déjà
          l'assistant dans la barre de gauche. */}
      <button
        className="chats-fab-ia"
        onClick={() => navigate("/ai")}
        aria-label={t("assistant")}
        title={t("assistant")}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
          <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" />
        </svg>
      </button>
      <button
        className="chats-fab"
        onClick={() => navigate("/contacts")}
        aria-label={t("open_contacts")}
        title={t("contacts")}
        style={{
          position: "absolute",
          right: 20,
          bottom: 20,
          width: 56,
          height: 56,
          borderRadius: "50%",
          border: "none",
          background: "var(--fab-bg)",
          color: "var(--fab-texte)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          boxShadow: "0 10px 28px var(--fab-ombre)",
          zIndex: 100,
        }}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
        </svg>
      </button>

      {photoOuverte && (
        <VisionneusePhotoProfil
          nom={photoOuverte.nom}
          src={photoOuverte.src}
          onFermer={() => setPhotoOuverte(null)}
        />
      )}
      {choixPour && (
        <ChoixActions
          titre={choixPour.nom}
          actions={[
            {
              libelle: t("avatar_view_status"),
              onChoisir: () =>
                navigate(`/status?u=${encodeURIComponent(choixPour.statuts.userId)}`),
            },
            {
              libelle: t("avatar_view_profile_photo"),
              onChoisir: () => setPhotoOuverte({ nom: choixPour.nom, src: choixPour.src }),
            },
          ]}
          onFermer={() => setChoixPour(null)}
        />
      )}

      {actionsPour && (
        <ChoixActions
          titre={nomConversation(actionsPour)}
          actions={[
            {
              libelle: actionsPour.isArchived ? t("chat_desarchiver") : t("chat_archiver"),
              onChoisir: () => basculerArchive(actionsPour, !actionsPour.isArchived),
            },
          ]}
          onFermer={() => setActionsPour(null)}
        />
      )}

      {creationListe && (
        <FenetreNouvelleListe onFermer={() => setCreationListe(false)} onEnregistre={surListeCreee} />
      )}
    </div>
  )
}

function ConvItem({
  conv,
  onAvatar,
  onActions,
}: {
  conv: ConversationListItem
  onAvatar: (nom: string, src: string | null, statuts: StatusGroup | null) => void
  /** Clic droit, ou appui long sur un écran tactile : le menu de la ligne. */
  onActions?: (conv: ConversationListItem) => void
}) {
  /*
   * ⚠️ DEUX GESTES POUR UNE SEULE ACTION, parce qu'il n'y a pas de geste
   * commun : le clic droit n'existe pas au doigt, et l'appui long n'existe pas
   * à la souris. Le minuteur est annulé dès que le doigt bouge ou se lève,
   * sans quoi un simple défilement de la liste ouvrirait le menu.
   */
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null)
  const arreter = () => {
    if (minuteur.current) {
      clearTimeout(minuteur.current)
      minuteur.current = null
    }
  }
  useEffect(() => arreter, [])
  const { t } = useTranslation()
  const color = conv.isGroup ? CHAT_COLOR_GROUPE : CHAT_COLORS[conv.colorIdx % CHAT_COLORS.length]
  const nom = nomConversation(conv)
  const quiEcrit = useQuiEcrit(conv.id)
  const ecrivain = quiEcrit ? conv.membersInfo?.find((m) => m.id === quiEcrit) : undefined
  const nomEcrivain = (ecrivain?.pseudo ?? ecrivain?.publicNumber ?? "").trim()
  const libelleFrappe =
    conv.isGroup && nomEcrivain ? t("f2_typing_nom", { nom: nomEcrivain }) : t("f2_typing")
  /*
   * 🔴 L'ANNEAU DE STATUT (01/11/2026, repris d'Alanya). Un contact qui a des
   * statuts en ligne porte un anneau — accent ce qui reste a voir, discret ce
   * qui est vu — et un clic sur sa photo les ouvre, au lieu de la discussion.
   */
  useStatutsEnDirect()
  const pairId =
    conv.isGroup || conv.isSelf
      ? null
      : (conv.membersInfo?.find((m) => m.id !== getMyUserId())?.id ?? null)
  const statuts = groupeDe(pairId)
  return (
    <NavLink
      to={`/chats/${conv.id}`}
      className={({ isActive }) => `conv-item ${isActive ? "active" : ""}`}
      onContextMenu={
        onActions
          ? (e) => {
              e.preventDefault()
              onActions(conv)
            }
          : undefined
      }
      onPointerDown={
        onActions
          ? (e) => {
              if (e.pointerType === "mouse") return
              arreter()
              minuteur.current = setTimeout(() => onActions(conv), 500)
            }
          : undefined
      }
      onPointerUp={arreter}
      onPointerCancel={arreter}
      onPointerMove={arreter}
    >
      <div
        className={`av${statuts ? ` av-statut${statuts.hasUnviewed ? "" : " vu"}` : pairId ? " av-cliquable" : ""}`}
        style={{ background: color.bg, color: color.text }}
        title={statuts ? t("status_open_statuses") : pairId ? t("avatar_view_photo") : undefined}
        onClick={
          // Tete-a-tete seulement : la photo d'un groupe ouvre la discussion.
          pairId
            ? (e) => {
                // Le lien de la ligne ouvrirait la discussion : on l'arrete.
                e.preventDefault()
                e.stopPropagation()
                onAvatar(nom, avatarDisplaySrc(conv.avatar), statuts)
              }
            : undefined
        }
      >
        {avatarDisplaySrc(conv.avatar) ? (
          <img
            src={avatarDisplaySrc(conv.avatar)!}
            alt=""
            style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }}
          />
        ) : (
          // Les initiales suivent le nom affiche : sinon le « M » de « Moi »
          // resterait apres un passage au chinois, ou l'inverse.
          conv.isSelf ? toInitials(nom) : conv.initials
        )}
        {/* Pas de pastille de presence sur mes propres notes : je suis
            forcement la, l'annoncer n'apprendrait rien. Le service met deja
            `online` a faux pour cette conversation ; la condition ici garde
            l'affichage juste meme si une donnee de cache ancienne dit autrement. */}
        {conv.online && !conv.isGroup && !conv.isSelf && <div className="av-dot" />}
        {conv.isGroup && <div className="group-stack">{conv.members?.length ?? "+"}</div>}
      </div>
      <div className="conv-meta">
        <div className="conv-name">
          {/* Sa propre balise, et non un texte nu : `text-overflow` ne
              s'applique pas a un element anonyme de conteneur flex, et le nom
              etait donc rogne net, sans les points qui disent qu'il manque
              quelque chose. Le titre donne le nom entier au survol. */}
          <span className="conv-name-texte" title={nom}>
            {nom}
          </span>
          {conv.isPinned && <span className="pin-icon">{t("l2_pinned_badge")}</span>}
          {conv.isGroup && (
            <span
              style={{
                fontSize: "0.5625rem",
                background: "var(--border-subtle)",
                color: "var(--text-muted)",
                padding: "1px 5px",
                borderRadius: 3,
                fontWeight: 500,
              }}
            >
              {t("set_about_group")}
            </span>
          )}
          {/* Reservee par un appareil du compte. Visible AVANT d'ouvrir : c'est
              tout l'interet, savoir qu'un collegue s'en occupe deja plutot que
              de le decouvrir devant une zone de saisie absente. */}
          {conv.lock != null && (
            <span
              className="conv-lock"
              title={
                conv.lock.detenteur
                  ? t("has_the_hand", { name: conv.lock.detenteur })
                  : t("locked_by_device")
              }
            >
              <svg
                width="9"
                height="9"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <rect x="4" y="11" width="16" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 018 0v4" />
              </svg>
              {conv.lock.detenteur ?? t("l2_reserved_badge")}
            </span>
          )}
        </div>
        <div className={`conv-preview ${conv.unread > 0 ? "unread" : ""}`}>
          {/* MIS EN FORME, comme le mobile (`home_screen.dart`) : un dernier
              message en gras s'affiche en gras, et non avec ses asterisques. */}
          {/* Quelqu'un ecrit (14/11/2026) : l'apercu cede la place aux trois
              points et au nom, comme l'application de reference. */}
          {quiEcrit ? (
            <span className="conv-frappe">
              <span className="conv-frappe-points" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              {libelleFrappe}
            </span>
          ) : (
            <TexteForme texte={apercuDernierMessage(conv)} />
          )}
        </div>
      </div>
      <div className="conv-right">
        <div className={`conv-time ${conv.unread > 0 ? "unread" : ""}`}>{conv.time}</div>
        {conv.unread > 0 && <div className="unread-badge">{conv.unread}</div>}
      </div>
    </NavLink>
  )
}
