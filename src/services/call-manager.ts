import { getMyUserId, loadSessionUser } from "../data/session-user"
import { nomPour } from "./noms-donnes"
import { loadSessionToken } from "../data/session-auth"
import { ApiError } from "../lib/api-client"
import { isCustomRingtone, RINGTONES, ringtoneSource, ringtoneUrl } from "./ringtones"
import { sonneriePourAppelant } from "./contact-lists-service"
import { accueilDeLAppel } from "./repondeur-service"
import {
  annulerPrechargement,
  attendreAccueil,
  demarrerPrechargement,
  libererAccueilAdopte,
} from "./prechargement-accueil"
import { resolveMediaUrl, urlSonStandard } from "./media-service"
import {
  defaultAudioOutput,
  retenirSortie,
  sortieRetenue,
  type AudioOutputMode,
} from "./audio-output"
import {
  demarrerEnregistrement,
  attacherVoixDistante,
  arreterEtDeposer,
  enregistrementEnCours,
} from "./enregistrement-appel"
import {
  brancherAnnonce,
  demanderAnnonce,
  oublierAnnonce,
  prevoirEnregistrement,
  surAnnonceEnregistrement,
} from "./annonce-enregistrement"
import {
  acceptCallRest,
  callbackCallRest,
  endCallRest,
  fetchIceServers,
  leaveCallRest,
  listActiveCallIds,
  rejectCallRest,
  startCallRest,
  type CallType,
} from "./calls-service"
import {
  sendCallInvite,
  sendCallRing,
  sendCallSignal,
  sendCallState,
  sendIvrDtmf,
  sendIvrBack,
  subscribeToCallEvents,
  sendCallRejoin,
  subscribeToMeetingEvents,
  sendMeetingSignal,
  subscribeToWsConnected,
  sendMeetingJoin,
  sendMeetingLeave,
  sendMeetingScreen,
  sendMeetingCamera,
  sendMeetingMuteAll,
  sendMeetingSync,
  getRealtimeState,
  type CallServerEvent,
} from "./websocket-service"
import { isValidAlanyaNumber, normalizeAlanyaNumber } from "../lib/alanya-number"
import { langueInitiale, traduire, type Cle } from "../i18n"
import { qualitePourAppel, type Preset } from "./qualite-video"
import { MoteurSfuWeb, PairSfu, moteurDeLaReunion } from "./sfu-web"
import { garderEcranAllume } from "./ecran-allume"

/**
 * Traduction dans un service : la langue est relue a chaque appel, jamais
 * capturee a l'import — sinon un changement de langue en cours de session
 * laisserait les messages d'appel dans l'ancienne.
 */
const tr = (cle: Cle, variables?: Record<string, string | number>) =>
  traduire(langueInitiale(), cle, variables)

/**
 * Gestion des appels WebRTC — miroir du CallController de l'app mobile Flutter
 * pour rester interoperable :
 * - mesh : une RTCPeerConnection par participant distant ;
 * - offreur = celui qui est DEJA dans l'appel, envers celui qui arrive. Regle
 *   POSITIONNELLE, et non une comparaison d'UUID : voir `connectToPeer` ;
 * - signaux { kind: "offer" | "answer" | "ice" } relayes via le WebSocket ;
 * - etats via call_state ("joined", "left", "rejected", "ended", "declined").
 */

/* ----------------- Types ----------------- */

export interface IncomingCallInfo {
  callId: string
  convId: string | null
  callType: CallType
  callerId: string
  callerName: string
  /** Photo de profil de l'appelant, diffusee avec l'evenement incoming_call. */
  callerAvatarUrl: string | null
  isGroup: boolean
  groupName: string | null
  memberCount: number
  /** Alanya ID du centre qui a route cet appel vers moi (agent) — voir CallManagerState.activeIvrFromId. */
  ivrFromId: string | null
  /** `sfu` pour un appel de groupe que le serveur a place en SFU (07/11/2026). */
  moteur?: "mesh" | "sfu"
}

/**
 * Etape d'un appel passe a un standard (centre d'appels). Deux seulement : des
 * que l'agent decroche, la session disparait et l'appel redevient ordinaire.
 */
/**
 * Les etapes d'un standard, les deux sortes confondues.
 *
 * `attente` n'existe que pour un centre d'APPELS (on attend un agent),
 * `lecture` que pour un centre VOCAL (un son tourne en boucle).
 */
export type IvrStep = "menu" | "attente" | "lecture" | "enregistrement"

/**
 * Une touche du menu. `disponible` vient du serveur : un service peut etre
 * ANNONCE par l'invite vocale sans qu'aucun agent ne le desserve encore.
 */
export interface IvrOption {
  digit: number
  /** `center.libelle` — nom interne de la ligne. Repli d'affichage seulement. */
  label: string
  disponible: boolean
  /**
   * `center.nom_service` — le nom du service tel qu'il doit etre MONTRE.
   *
   * Nul quand la colonne est vide ; le serveur normalise deja, mais on renormalise
   * a la lecture. Les deux regles d'affichage n'en font pas le meme usage : sur le
   * pave on retombe sur `label`, sous le nom du centre on n'affiche RIEN.
   */
  nomService: string | null
}

/**
 * Ce que le client sait d'un appel vers un standard.
 *
 * On n'y trouvera JAMAIS l'identite d'un agent : le serveur n'en envoie aucune,
 * et c'est la seule garantie qui tienne — un identifiant qui arrive jusqu'au
 * client est un identifiant public, meme s'il n'est pas affiche.
 */
export interface IvrSession {
  callId: string
  centerId: string
  centerName: string
  centerNumber: string | null
  /** Les deux peuvent etre nuls : l'ecran reste utilisable en silence. */
  promptUrl: string | null
  holdUrl: string | null
  options: IvrOption[]
  /**
   * Ce standard est-il un CENTRE VOCAL ? (`mode: "vocal"` sur `ivr_menu`.)
   *
   * ⚠️ Faux par defaut : un serveur plus ancien n'envoie pas ce champ, et le
   * seul standard qu'il sache ouvrir est un centre d'appels. Le defaut inverse
   * transformerait tous les standards existants en centres vocaux le jour d'un
   * retour en arriere du serveur.
   */
  vocal: boolean
  step: IvrStep
  /**
   * Ce qui joue en ce moment, pendant `step: "lecture"` — nul hors de cet etat.
   *
   * Vient d'`ivr_play` et non d'une recherche dans `options` par la touche : un
   * retour a l'accueil peut avoir remplace la liste entre-temps.
   */
  titreEnLecture: string | null
  /** La touche dont le son joue, pour la mettre en evidence sur le pave. */
  toucheEnLecture: number | null
  /**
   * Le bip a jouer AVANT de demarrer l'enregistrement d'une plainte, ou nul.
   *
   * ⚠️ Nul est un cas NORMAL, pas une panne : la variable d'environnement du
   * serveur peut ne pas etre renseignee, ou designer un dossier. On demarre
   * alors sans annonce plutot que de ne pas demarrer.
   */
  bipEnregistrementUrl: string | null
  /**
   * Plafond de duree d'une plainte, donne par le serveur avec `ivr_record`.
   *
   * Recu et non code en dur : la borne pourra changer sans redeployer le web,
   * comme la regle de boucle d'`ivr_play`. Le defaut ne sert qu'au cas ou un
   * serveur plus ancien l'omettrait.
   */
  plainteMaxMs: number
  /** Libelle du service choisi, pendant que l'agent sonne. */
  serviceChoisi: string | null
  /**
   * `nom_service` du service choisi, ou nul si la colonne est vide.
   *
   * Affiche sous le nom du centre pendant la mise en relation, et RIEN quand il
   * est nul. Distinct de `serviceChoisi` : replier sur le libelle mettrait un nom
   * interne sous les yeux de l'appelant.
   */
  nomServiceChoisi: string | null
  /** Dernier message du serveur (« … n'est pas encore disponible »). */
  message: string | null
  /** Touche envoyee, reponse pas encore arrivee -> clavier verrouille. */
  envoiEnCours: boolean
  /**
   * Musiques a jouer quand tous les agents d'un service sont occupes.
   *
   * Arrivent des `ivr_menu`, donc bien avant d'etre utiles : le navigateur a
   * toute la duree de l'invite pour les mettre en cache, et la musique demarre
   * a l'instant du refus au lieu d'ouvrir sur un silence.
   */
  queueUrls: string[]
}

export type CallRole = "outgoing" | "ongoing" | null
export type CallProgress = "ringtone" | "ringing" | "ongoing" | null

/** Les trois tailles de fenetre d'appel, commutables depuis chacune d'elles. */
export type CallDisplayMode = "small" | "medium" | "full"

export interface CallManagerState {
  incoming: IncomingCallInfo | null
  /**
   * Standard en cours, ou nul. Non nul ⇒ l'appel sortant a ete intercepte par
   * un centre d'appels et l'ecran d'appel affiche le menu a la place.
   */
  ivr: IvrSession | null
  activeCallId: string | null
  activeConvId: string | null
  /**
   * Centre qui a route l'appel EN COURS vers moi (agent) — voir
   * `IncomingCallInfo.ivrFromId`. Nul pour un appel ordinaire. Sert au
   * bouton "Liste d'attente" de l'ecran d'appel (demande user 15/08/2026).
   */
  activeIvrFromId: string | null
  peerName: string
  /** Photo du correspondant : affichee a la place des initiales quand elle existe. */
  peerAvatarUrl: string | null
  /**
   * Ce qui manque au media local dans une reunion : rien, la camera seule, ou
   * tout. On entre desormais dans une salle meme sans micro ni camera ; ce champ
   * permet a l'ecran de le DIRE, ce qui est la contrepartie de ne plus refuser
   * l'entree. Vaut toujours « aucun » hors reunion.
   */
  mediaManquant: "aucun" | "camera" | "tout"
  callType: CallType
  role: CallRole
  /**
   * L'ecran d'appel est ouvert mais le serveur n'a pas encore cree l'appel
   * (06/11/2026) : voir `preparerAppelSortant`.
   */
  preparation: boolean
  /**
   * Le correspondant vient de passer l'appel en video et nous n'avons pas
   * encore repondu : son nom, pour « X est passe en video » (06/11/2026).
   */
  passageVideoPar: string | null
  /** Etat affichable sans modifier l'interface : Sonnerie, En train de sonner, Appel en cours. */
  progress: CallProgress
  /**
   * Au moins un correspondant est en cours de reprise.
   *
   * Deux sources l'alimentent, et elles ne voient pas la meme chose : le MEDIA
   * (la session WebRTC repare son chemin) et le SERVEUR (`call_state:
   * "reconnecting"`, quand c'est la socket du pair qui est tombee). L'une peut
   * survenir sans l'autre.
   */
  reconnexion: boolean
  /**
   * Le répondeur du correspondant, quand la sonnerie a expiré sans réponse et
   * qu'il en a un.
   *
   * 🔴 SURVIT AU NETTOYAGE DE FIN D'APPEL, comme `endedAt`. L'appel DOIT se
   * terminer proprement — sinon le téléphone d'en face continuerait de sonner
   * pendant qu'on enregistre — mais l'écran, lui, doit rester pour laisser
   * parler. Les deux besoins sont contradictoires tant qu'on ne sépare pas la
   * fin de l'APPEL de la fin de l'ÉCRAN.
   */
  repondeur: {
    callId: string
    accueilUrl: string
    nom: string
    /** Vrai quand l'accueil répond À LA PLACE de la sonnerie (mode absence). */
    absence: boolean
    /** Type de l'appel : un appel vidéo se répond en vidéo. */
    type: "audio" | "video"
  } | null
  isGroup: boolean
  isInitiator: boolean
  /** userId -> nom affichable des participants connus. */
  participantNames: Record<string, string>
  localStream: MediaStream | null
  /** userId -> flux distant recu. */
  remoteStreams: Record<string, MediaStream>
  micOn: boolean
  camOn: boolean
  /**
   * Sortie audio de l'appel en cours : haut-parleur ou ecoute a l'oreille
   * (etape 3.5.5). Vit ici et non dans l'ecran d'appel : reduire l'appel
   * demonte l'ecran et confie les elements <audio> a la fenetre flottante —
   * le mode choisi doit survivre a cet aller-retour et s'appliquer aux deux
   * rendus. Toujours « speaker » sur un appel video.
   */
  audioOutput: AudioOutputMode
  /**
   * L'appareil de sortie choisi (casque, Bluetooth...), la ou le navigateur sait
   * en choisir un — voir `SORTIE_CHOISISSABLE`. Nul = celui du systeme.
   */
  sortieAudioId: string | null
  /** Qui parle, en appel de groupe (06/11/2026) : identifiants, « moi » compris. */
  parlent: string[]
  /** Rempli quand l'appel se termine (par nous ou a distance). */
  endedAt: number | null
  error: string | null
  /**
   * Taille de la fenetre d'appel. « small » est l'ancien « compact » : une
   * vignette deplacable. « medium » est une fenetre flottante plus large, et
   * « full » l'ecran d'appel entier.
   */
  displayMode: CallDisplayMode
  /**
   * Transfert supervise en attente : la cible a ete invitee, on attend qu'elle
   * decroche pour partir. L'ecran d'appel le montre — sinon, entre le clic sur
   * « Transferer » et le depart, rien ne bouge et l'action parait sans effet.
   */
  transferPending: boolean
  /**
   * `idHist` recu via `queue_rating_available`, en attente d'etre montre.
   *
   * Arrive quasi toujours APRES la remise a `initialState()` par `hangUp` :
   * notre propre raccrochage nettoie l'etat local avant que le serveur ait
   * fini de traiter l'`ended` qu'on vient de lui envoyer — c'est pour ca que
   * ce champ SURVIT a la remise a zero (voir la fonction de nettoyage), comme
   * `error`. Consomme une seule fois via `consumePendingRating`.
   */
  pendingRatingIdHist: string | null
  /**
   * MA piste video sortante est-elle un ecran, et non ma camera ?
   *
   * Verite LOCALE, posee par `demarrerPartageEcran` / `arreterPartageEcran` et
   * jamais deduite de `partageParPeerId` : a deux presentateurs simultanes, ce
   * dernier ne designe qu'une seule personne, alors que mon propre ecran, lui,
   * continue de partir chez les pairs. Deduire l'un de l'autre afficherait « vous
   * ne presentez plus » a quelqu'un qui presente encore.
   */
  partageParMoi: boolean
  /**
   * QUI a coupe son micro, parmi les pairs de la salle.
   *
   * Rien dans WebRTC ne dit qu'un correspondant s'est coupe : `track.muted`
   * decrit une piste qui n'arrive PAS (reseau, source absente), pas une piste
   * volontairement fermee — couper son micro met `enabled` a faux chez
   * l'emetteur, ce qui laisse partir des trames de silence et ne change RIEN
   * chez le recepteur. L'information ne peut donc que se DIRE.
   *
   * Le mobile la dit deja, par un `meeting_signal` portant `kind:
   * "meeting_state"`. Le web ne l'emettait ni ne la lisait : chaque camp
   * affichait l'autre micro ouvert en permanence.
   *
   * Absent d'une entree = jamais annonce = suppose ouvert. C'est le bon defaut :
   * afficher « coupe » sur un silence reseau ferait taire quelqu'un qui parle.
   */
  peersMuted: Record<string, boolean>
  /**
   * QUI presente, moi ou un autre, ou personne — l'ecran que la salle met en
   * grand.
   *
   * Vient du serveur (`meeting_screen`), y compris pour mon propre partage : une
   * piste d'ecran emprunte le meme tuyau qu'une camera, et rien dans WebRTC ne
   * dit ce qu'elle montre. Sans ce verbe, un ecran partage arriverait chez les
   * autres comme une vignette de visage.
   *
   * Un seul nom alors que le serveur accepte DEUX presentateurs : c'est au client
   * de trancher ce qu'il met en grand, et la regle retenue est « le dernier
   * annonce ». Le serveur diffusant une seule sequence d'evenements, tous les
   * participants designent la meme personne.
   */
  partageParPeerId: string | null
  /** « Cet appel est enregistre » : montre aux deux personnes (12/12/2026). */
  appelEnregistre: boolean
  /** Une liaison au moins est degradee : « Connexion faible » (31/10/2026). */
  connexionFaible: boolean
  /** Les pairs qui ont coupe leur camera : leur avatar a la place de l'image. */
  camerasCoupees: string[]
  /**
   * TROIS PERSONNES AU PLUS dans un appel ordinaire (23/12/2026, demande du
   * user), `null` pour un groupe ou une reunion. Dit par le serveur.
   */
  placesMax: number | null
  /**
   * Le bouton « Inviter » est-il actif ? Recalcule a chaque `setState` : faux
   * des que l'appel compte trois personnes, invitations qui sonnent comprises
   * — chez TOUS les participants.
   */
  peutInviter: boolean
  /**
   * REUNION : qui est dans la salle, moi exclu, dans l'ordre d'arrivee
   * (23/12/2026). Chacun a sa vignette, meme avant que son flux arrive — la
   * grille ne montrait que ceux dont le flux etait deja la, donc ceux qui
   * etaient entres APRES moi.
   */
  presentsReunion: string[]
  /**
   * Les cameras ouvertes dans la salle, moi compris, d'apres le serveur — quatre
   * au plus. `null` : le serveur ne l'a pas dit (serveur plus ancien), on ne
   * filtre rien.
   */
  camerasReunion: string[] | null
  camerasMax: number
  /** J'ai demande une place de camera et j'attends la reponse du serveur. */
  demandeCamera: boolean
  /**
   * Un avis a montrer dans la salle (camera refusee…), avec un numero qui
   * change a chaque avis pour que la page le montre meme s'il se repete.
   */
  avisReunion: { texte: string; numero: number } | null
}

interface WebrtcSignal {
  kind?: string
  sdp?: string
  type?: string
  /** `camera_state` : la camera du pair est-elle allumee ? (31/10/2026) */
  enabled?: boolean
  candidate?: { candidate?: string; sdpMid?: string; sdpMLineIndex?: number }
}

/*
 * ON REPARE LE CHEMIN, ON N'ABANDONNE PLUS (chantier du 23/09/2026).
 *
 * `failed` n'affichait qu'un message d'erreur, `disconnected` n'etait meme pas
 * regarde : aucune tentative de reparation nulle part — alors que c'est
 * precisement ce que WebRTC sait faire. Une offre marquee « ice restart »
 * refait la collecte de candidats et retrouve un chemin, sans toucher aux
 * pistes ni au son deja negocies.
 *
 * Memes valeurs que le mobile, et ce n'est pas un hasard : les deux bouts d'un
 * meme appel doivent renoncer ensemble, sinon l'un tient un ecran d'appel
 * devant quelqu'un qui a deja raccroche. Le plafond est celui du sursis du
 * serveur (45 s) : au-dela, il cloture de son cote.
 */
/*
 * ⚠️ ETALES SUR TOUTE LA FENETRE DU SERVEUR (31/10/2026, comme le mobile). Ils
 * etaient trois, a 2, 4 et 8 s : environ 15 s quand le serveur en accorde 45.
 * Un passage Wi-Fi → 4G dure souvent plus, et l'appel etait perdu pour rien.
 */
const ESSAIS_REPRISE_MS = [1000, 2000, 3000, 4000, 5000, 6000, 8000, 8000, 8000]
/** Une offre de reprise sans reponse au-dela est retiree (rollback). */
const OFFRE_SANS_REPONSE_MAX_MS = 8000
/** En reunion : au-dela, celui qui attendait l'offre du pair envoie la sienne. */
const OFFRE_ATTENDUE_MS = 6000

/*
 * 🔴 L'EMISSION, REGLEE UNE FOIS — PUIS WEBRTC FAIT LE RESTE (procedure du
 * patron, 01/11/2026 ; memes regles que le mobile). On pose le debit maximal
 * de la qualite choisie, le son en priorite, une degradation equilibree ; on ne
 * touche plus a la video pendant l'appel.
 *
 * « CONNEXION FAIBLE » EXPLIQUE CE QUE L'ON VOIT ET ENTEND : toutes les 3 s,
 * l'avis s'affiche quand le reseau faiblit (pertes au-dela de 5 %, aller-retour
 * au-dela de 600 ms), en audio comme en video ; en video, aussi quand l'image
 * l'est reellement — l'image recue a perdu plus de 30 % de sa definition ou
 * passe sous 12 images/s, ou WebRTC a reduit l'image envoyee faute de debit.
 * Deux mesures mauvaises de suite pour l'afficher, trois bonnes pour l'effacer.
 */
const PERTE_MAX = 0.05
const ALLER_RETOUR_MAX_S = 0.6
const PART_DEFINITION_MIN = 0.7
const CADENCE_MIN = 12

/** La qualite de l'appel en cours : choix de l'utilisateur, plafonne en groupe et en reunion. */
function qualiteAppel(): Preset {
  return qualitePourAppel(state.isGroup || salleReunion !== null)
}
const PLAFOND_REPRISE_MS = 45000
/** Ce qu'on laisse a un `disconnected` pour se reparer tout seul. */
const SURSIS_DISCONNECTED_MS = 3000

/* ----------------- Session WebRTC vers UN pair ----------------- */

class PeerSession {
  private pc: RTCPeerConnection | null = null
  private started = false
  private remoteReady = false
  /** Une renegociation a ete demandee pendant une negociation en vol. */
  private renegociationDemandee = false
  /** Qui cede en cas de collision d'offres. Voir le commentaire a la creation. */
  private poli = false
  private pendingSignals: WebrtcSignal[] = []
  private iceQueue: RTCIceCandidateInit[] = []
  /** Minuteurs et compteurs de la reprise du chemin reseau. */
  private sursisTimer: ReturnType<typeof setTimeout> | null = null
  private repriseTimer: ReturnType<typeof setTimeout> | null = null
  private guetTimer: ReturnType<typeof setTimeout> | null = null
  private enReprise = false
  private tentativesReprise = 0
  private repriseDepuis = 0
  remoteStream: MediaStream | null = null
  private emissionReglee = false
  /**
   * L'offre qui ajoute la video attend sa reponse : le debit de la nouvelle
   * piste se regle a son arrivee — la liaison, deja « connected », ne repasse
   * pas par le changement d'etat ICE qui le fait d'ordinaire.
   */
  private reglageApresReponse = false
  private mesureTimer: ReturnType<typeof setInterval> | null = null
  private mauvaisesDeSuite = 0
  private bonnesDeSuite = 0
  private recusAvant = 0
  private perdusAvant = 0
  private offreEnvoyeeLe = 0
  /** « Reconnexion… » n'est affiche que si NOTRE liaison a vacille. */
  private repriseAnnoncee = false
  /** La liaison avec ce pair est degradee : l'ecran dit « Connexion faible ». */
  connexionFaible = false
  /** La plus grande definition recue (petit cote) : la reference de ce correspondant. */
  private definitionRecueMax = 0
  /** Le pair a coupe sa camera (bouton, ou application en arriere-plan). */
  cameraDistanteActive = true

  constructor(
    private readonly peerId: string,
    /** Non `readonly` : un appel audio peut passer en video (06/11/2026). */
    private isVideo: boolean,
    private readonly isOfferer: boolean,
    /**
     * Le flux local, ou NUL — l'ecoute seule.
     *
     * Nul est une valeur legitime et non un oubli : on entre dans une reunion
     * sans micro ni camera, et une connexion sans rien a emettre RECOIT
     * parfaitement. Voir `declarerLesMedias`.
     *
     * Non `readonly` : le media peut revenir en cours de session — l'utilisateur
     * finit par accorder son micro — et la connexion existe alors deja. Voir
     * `ajouterPisteLocale`.
     */
    private localStream: MediaStream | null,
    private readonly iceServers: RTCIceServer[],
    private readonly onSendSignal: (signal: WebrtcSignal) => void,
    private readonly onUpdated: () => void,
    /** Le chemin vacille et la reprise commence : de quoi afficher l'etat. */
    private readonly onReconnecting: () => void = () => {},
    /** Le media est revenu, ou la reprise a renonce. */
    private readonly onReconnected: () => void = () => {}
  ) {}

  async start() {
    if (this.started) return
    this.started = true

    const pc = new RTCPeerConnection({
      iceServers: this.iceServers,
      // Un seul port pour tous les medias, et quelques candidats collectes
      // d'avance : la negociation et chaque reprise demarrent plus vite.
      bundlePolicy: "max-bundle",
      iceCandidatePoolSize: 2,
    })
    // COLLISION D'OFFRES. Deux pairs qui renegocient dans le meme tour — deux
    // partages d'ecran lances ensemble — s'envoyaient chacun une offre, et
    // chacun rejetait celle de l'autre : les deux connexions restaient en
    // « have-local-offer » DEFINITIVEMENT, video morte pour le reste de la
    // reunion, sans qu'aucun geste ne puisse en sortir.
    //
    // La regle est celle du canevas standard : l'un des deux est POLI et cede,
    // l'autre tient. La politesse se decide par comparaison d'identifiants, donc
    // a l'identique des deux cotes et sans se concerter — et par une comparaison
    // qui les DEPARTAGE forcement, contrairement a un tirage au sort.
    this.poli = (myUserId() ?? "") > this.peerId
    pc.addEventListener("signalingstatechange", () => {
      if (pc.signalingState !== "stable" || !this.renegociationDemandee) return
      this.renegociationDemandee = false
      void this.renegocier()
    })
    this.pc = pc

    pc.onicecandidate = (event) => {
      if (!event.candidate) return
      const c = event.candidate
      this.onSendSignal({
        kind: "ice",
        candidate: {
          candidate: c.candidate,
          sdpMid: c.sdpMid ?? undefined,
          sdpMLineIndex: c.sdpMLineIndex ?? undefined,
        },
      })
    }

    /*
     * UNE PISTE QUI ARRIVE SANS FLUX NE DOIT PLUS ETRE JETEE.
     *
     * `event.streams` est VIDE des que la ligne media d'en face n'annonce aucun
     * `msid`. Ce n'est pas un cas theorique : c'est celui d'un emetteur declare
     * par `addTransceiver` — donc sans flux associe — puis rempli par
     * `replaceTrack`. Autrement dit le partage d'ecran d'un poste entre SANS
     * webcam, exactement ce que l'ecoute seule a rendu possible.
     *
     * Le `if` d'avant faisait sortir sans rien poser. La piste d'ecran passait
     * alors bel et bien sur le fil — direction et codecs negocies — mais
     * n'atteignait jamais `remoteStreams`, donc jamais l'element <video> de la
     * salle. Chacun mettait le presentateur en vedette devant un cadre NOIR, et
     * comme la vedette prend toute la scene, le spectateur ne voyait plus rien
     * du tout : ni l'ecran annonce, ni la vignette d'avant. Le presentateur,
     * lui, voyait son propre ecran et se croyait suivi.
     *
     * On reprend donc le flux deja constitue pour ce pair et on y AJOUTE la
     * piste. Reprendre le MEME objet est ce qui compte : l'element <video> de la
     * salle pointe deja dessus, et une piste ajoutee a un flux vivant s'affiche
     * sans qu'il faille rebrancher quoi que ce soit.
     *
     * Cette garde vaut aussi pour l'interoperabilite : rien n'oblige un pair —
     * l'application mobile, un client plus ancien — a annoncer un `msid`, et le
     * seul fait qu'il n'en annonce pas ne doit pas rendre son image invisible.
     */
    pc.ontrack = (event) => {
      const flux = event.streams[0] ?? this.remoteStream ?? new MediaStream()
      if (!flux.getTracks().includes(event.track)) flux.addTrack(event.track)
      this.remoteStream = flux
      this.onUpdated()
    }

    // Diagnostic : visible dans la console (F12) si le media ne passe pas.
    pc.oniceconnectionstatechange = () => {
      // eslint-disable-next-line no-console
      console.info(`[webrtc] ICE ${this.peerId.slice(0, 8)}… : ${pc.iceConnectionState}`)
      if (pc.iceConnectionState === "disconnected") {
        // Peut se reparer tout seul — un Wi-Fi qui bascule vers la 4G repasse
        // souvent par la. On laisse un court sursis avant de payer une
        // negociation.
        if (this.sursisTimer) clearTimeout(this.sursisTimer)
        this.sursisTimer = setTimeout(() => this.demarreLaReprise(), SURSIS_DISCONNECTED_MS)
        return
      }
      if (pc.iceConnectionState === "failed") {
        // `failed` ne revient jamais seul : on tente sans attendre.
        if (this.sursisTimer) clearTimeout(this.sursisTimer)
        this.sursisTimer = null
        this.demarreLaReprise(true)
        return
      }
      if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
        if (this.sursisTimer) clearTimeout(this.sursisTimer)
        this.sursisTimer = null
        this.finDeReprise()
        void this.reglerEmission()
        this.demarrerMesure()
        // Camera coupee AVANT que la connexion n'existe (decroche « video
        // desactivee », 06/11/2026) : le message de `toggleCamera` n'avait
        // personne a qui partir. Le pair l'apprend ici, et montre notre avatar
        // au lieu d'une image noire. Redit sans dommage apres une reprise.
        if (this.isVideo && salleReunion === null && !state.camOn && !state.partageParMoi) {
          this.envoyerEtatCamera(false)
        }
      }
    }

    this.declarerLesMedias(pc)
    // Avant toute offre ou reponse : l'ordre des codecs s'ecrit dans le SDP.
    this.preferH264(pc)

    if (this.isOfferer) {
      // L'emission de l'offre ne doit JAMAIS remonter jusqu'a l'appelant.
      //
      // Depuis que l'offreur se decide par comparaison d'identifiants — pour
      // s'accorder au mobile — cette branche est atteinte par `acceptIncomingCall`
      // un decrochage sur deux, ce qui n'etait pas le cas quand on y passait
      // toujours `asOfferer: false`. Or l'unique site d'appel, dans le composant
      // de mise en page, lance `acceptIncomingCall()` sans `.catch` : une pile
      // WebRTC en etat invalide laissait l'utilisateur sur sa liste, sans ecran
      // d'appel ni bouton pour raccrocher, pendant que son correspondant l'entend
      // « connecte » — l'accuse de reception etant deja parti. Seul un
      // rechargement de page en sortait.
      //
      // On note l'echec et on continue : les pairs suivants doivent etre
      // connectes, et les signaux deja recus doivent etre appliques.
      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: this.isVideo,
        })
        await pc.setLocalDescription(offer)
        this.onSendSignal({ kind: "offer", sdp: offer.sdp, type: offer.type })
      } catch (err) {
        console.warn("[CallManager] offre impossible pour ce pair", err)
      }
    }

    const pending = this.pendingSignals.splice(0)
    for (const signal of pending) {
      await this.applySignal(signal)
    }
    this.guetterLOffre(pc)
  }

  /**
   * EN REUNION, L'OFFRE ATTENDUE N'ARRIVE PAS : ON OFFRE (29/12/2026).
   *
   * Une annonce perdue, ou deux entrees au meme instant, et chacun attendait
   * l'offre de l'autre pour toujours : un cadre noir jusqu'a ce qu'on sorte et
   * revienne. Les deux delais differents evitent deux offres croisees.
   */
  private guetterLOffre(pc: RTCPeerConnection) {
    if (this.isOfferer || salleReunion === null) return
    this.guetTimer = setTimeout(
      () => {
        if (this.pc === pc && !this.remoteReady && pc.signalingState === "stable") void this.renegocier()
      },
      this.poli ? OFFRE_ATTENDUE_MS * 1.5 : OFFRE_ATTENDUE_MS
    )
  }

  /**
   * Declare a cette connexion ce qu'elle EMET, et ce qu'elle ATTEND.
   *
   * L'ECOUTE SEULE TIENT TOUTE ENTIERE ICI. Cette methode ne se contente pas
   * d'ajouter les pistes locales : la ou il n'y en a pas, elle declare une ligne
   * media en RECEPTION SEULE. Une connexion sans rien a emettre reste
   * parfaitement capable de recevoir — encore faut-il que la negociation porte
   * la ligne correspondante.
   *
   * Sans cela, une session ouverte sans flux local negociait une connexion
   * VIDE : ni son ni image dans aucun sens. C'est ce qui rendait l'ecoute seule
   * impossible, et c'est pourquoi `connectToPeer` renoncait plutot que d'ouvrir
   * une session muette et aveugle.
   *
   * Une seule piste de chaque sorte, et l'audio d'abord : l'ordre des lignes
   * media est celui de leur declaration, et le mobile construit le meme. Le
   * `getTracks()` d'avant laissait cet ordre a la main du navigateur.
   *
   * La video n'est declaree que dans une session VIDEO : ouvrir une ligne video
   * dans une reunion audio la ferait negocier pour rien.
   */
  private declarerLesMedias(pc: RTCPeerConnection) {
    const flux = this.localStream
    const audio = flux?.getAudioTracks()[0]
    if (flux && audio) pc.addTrack(audio, flux)
    else pc.addTransceiver("audio", { direction: "recvonly" })

    if (!this.isVideo) return
    const video = flux?.getVideoTracks()[0]
    if (flux && video) pc.addTrack(video, flux)
    else pc.addTransceiver("video", { direction: "recvonly" })
  }

  /**
   * Ajoute une piste locale a une connexion DEJA OUVERTE — le retour du media.
   *
   * On est entre en ecoute seule, et le micro finit par etre accorde. La
   * mecanique de `replaceVideoTrack` ne convient pas ici : elle substitue une
   * piste a une autre sur un emetteur qui EMET deja, alors que la ligne a ete
   * negociee en reception seule. Il faut en changer le SENS, et ce changement
   * doit etre renegocie ; voir `renegocier`, que l'appelant enchaine.
   *
   * ⚠️ ON REPREND LA LIGNE EXISTANTE, ON N'EN OUVRE PAS UNE SECONDE.
   *
   * `addTrack` faisait ce travail tout seul — il reprend un transceiver en
   * reception seule et le passe en emission-reception — mais SEULEMENT tant que
   * ce transceiver n'a JAMAIS EMIS. La regle est dans la specification, et elle
   * mord ici : qui entre sans camera, partage son ecran, puis arrete ce partage,
   * laisse derriere lui une ligne video qui a deja emis. La camera reprise
   * ensuite n'y retournait pas — `addTrack` ouvrait une SECONDE ligne video.
   *
   * Ce qu'il en coutait, mesure au banc : le pair se retrouvait avec deux pistes
   * video dans le meme flux, la premiere morte et la seconde vivante. Un
   * element <video> n'affiche que la PREMIERE — le correspondant restait donc
   * noir pour toujours, camera reprise ou nouveau partage, sans que rien ne le
   * signale. Et `replaceVideoTrack`, cherchant « la » ligne video, n'avait plus
   * de reponse unique a donner.
   *
   * On substitue donc la piste sur la ligne qui existe, quitte a n'en ouvrir une
   * qu'a defaut. `setStreams` va avec : une ligne posee par `addTransceiver`
   * n'a aucun flux associe, et sans lui le pair recevrait la piste sans rien ou
   * l'accrocher — voir `replaceVideoTrack`, meme cause, meme remede.
   */
  async ajouterPisteLocale(piste: MediaStreamTrack, flux: MediaStream): Promise<boolean> {
    const pc = this.pc
    if (!pc) return false
    this.localStream = flux

    const ligne = pc
      .getTransceivers()
      .find(
        (item) =>
          item.receiver.track?.kind === piste.kind &&
          !item.sender.track &&
          item.currentDirection !== "stopped"
      )
    if (ligne) {
      try {
        await ligne.sender.replaceTrack(piste)
        if (typeof ligne.sender.setStreams === "function") ligne.sender.setStreams(flux)
        if (ligne.direction === "recvonly") ligne.direction = "sendrecv"
        else if (ligne.direction === "inactive") ligne.direction = "sendonly"
        return true
      } catch (err) {
        // La ligne existante s'est derobee : on retombe sur l'ouverture d'une
        // nouvelle, qui vaut mieux que de rester muet.
        console.warn(`[webrtc] reprise de la ligne ${piste.kind} impossible :`, err)
      }
    }

    try {
      pc.addTrack(piste, flux)
      return true
    } catch (err) {
      console.warn(`[webrtc] piste ${piste.kind} refusee par la connexion (${this.peerId}) :`, err)
      return false
    }
  }

  /**
   * Renvoie une offre sur une connexion etablie.
   *
   * Obligatoire des qu'une ligne change de sens : une piste ajoutee a une
   * connexion negociee en reception seule ne part nulle part tant que le pair
   * n'a pas accepte la nouvelle description. C'est la difference avec le
   * changement de camera et le partage d'ecran, qui substituent une piste a une
   * autre sans toucher a la negociation.
   *
   * ⚠️ Cette offre part meme quand c'est le PAIR qui avait offert le premier :
   * une renegociation n'a pas de role fixe, contrairement a l'etablissement. Si
   * les deux bouts retrouvent leur micro dans la meme fraction de seconde, les
   * deux offres se croisent et l'une des deux est refusee par le pair — il n'y a
   * pas de rattrapage ici. Le cas est rare, sans consequence sur l'existant, et
   * se repare en refaisant le geste.
   *
   * On n'offre que depuis un etat « stable » : une negociation deja en vol se
   * conclura d'elle-meme avec la piste, qui est deja attachee a la connexion.
   */
  /**
   * Ouvre la procedure de reprise, et ne previent qu'une fois.
   *
   * [immediat] saute l'attente du premier essai : sur `failed`, patienter ne
   * sert a rien puisque l'etat ne se repare pas de lui-meme.
   */
  private demarreLaReprise(immediat = false, annoncer = true) {
    if (!this.pc) return
    if (!this.enReprise) {
      this.enReprise = true
      this.tentativesReprise = 0
      this.repriseDepuis = Date.now()
    }
    if (annoncer && !this.repriseAnnoncee) {
      this.repriseAnnoncee = true
      this.onReconnecting()
    }
    this.planifieUnEssai(immediat)
  }

  /**
   * Le WebSocket vient de revenir pendant l'appel : le reseau a tres
   * probablement change. On relance la liaison tout de suite, sans rien
   * afficher — WebRTC peut mettre 10 a 30 s a voir que l'ancien chemin est
   * mort, l'image restant figee pendant ce temps (31/10/2026).
   */
  relancerApresChangementDeReseau() {
    if (!this.pc) return
    if (this.isOfferer) this.demarreLaReprise(true, false)
    else this.onSendSignal({ kind: "ice_restart_request" })
  }

  private planifieUnEssai(immediat = false) {
    if (this.repriseTimer) clearTimeout(this.repriseTimer)
    if (Date.now() - this.repriseDepuis >= PLAFOND_REPRISE_MS) {
      this.abandonneLaReprise()
      return
    }
    if (this.tentativesReprise >= ESSAIS_REPRISE_MS.length) {
      this.abandonneLaReprise()
      return
    }
    const attente = immediat ? 0 : ESSAIS_REPRISE_MS[this.tentativesReprise]
    this.tentativesReprise++
    this.repriseTimer = setTimeout(() => void this.tenteUneReprise(), attente)
  }

  private async tenteUneReprise() {
    const pc = this.pc
    if (!pc || !this.enReprise) return

    // Celui qui n'offre pas ne relance pas : il le DEMANDE. Deux offres
    // croisees se disputeraient, et le rattrapage « poli » coute une
    // renegociation de plus pour rien.
    if (!this.isOfferer) {
      this.onSendSignal({ kind: "ice_restart_request" })
      this.planifieUnEssai()
      return
    }

    // Une offre partie depuis longtemps, sans reponse (perdue avec le reseau) :
    // on la retire, sinon toutes les tentatives suivantes l'attendraient.
    if (
      pc.signalingState === "have-local-offer" &&
      this.offreEnvoyeeLe > 0 &&
      Date.now() - this.offreEnvoyeeLe > OFFRE_SANS_REPONSE_MAX_MS
    ) {
      try {
        await pc.setLocalDescription({ type: "rollback" })
        this.offreEnvoyeeLe = 0
      } catch {
        /* le prochain essai retentera */
      }
    }

    try {
      // `restartIce()` marque la connexion : la PROCHAINE offre portera de
      // nouveaux `ice-ufrag`/`ice-pwd`, donc une collecte de candidats neuve.
      // `renegocier()` s'occupe du reste, y compris de differer proprement si
      // une negociation est deja en vol.
      pc.restartIce()
      await this.renegocier()
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn(`[webrtc] reprise impossible avec ${this.peerId}`, err)
    }
    this.planifieUnEssai()
  }

  /** Le media est revenu : on efface tout et on le dit. */
  private finDeReprise() {
    if (this.repriseTimer) clearTimeout(this.repriseTimer)
    this.repriseTimer = null
    if (!this.enReprise) return
    this.enReprise = false
    this.tentativesReprise = 0
    this.repriseDepuis = 0
    if (this.repriseAnnoncee) {
      this.repriseAnnoncee = false
      this.onReconnected()
    }
  }

  /**
   * Toutes les tentatives ont echoue.
   *
   * On retrouve ici le message d'origine — c'est le moment ou il devient vrai :
   * aucun chemin n'a ete trouve, meme apres reprise. L'appel n'est PAS
   * raccroche pour autant : cette decision appartient au serveur, qui tient son
   * propre sursis, et le laisser trancher evite que les deux bouts se ferment
   * sur des minuteurs qui ne tombent pas ensemble.
   */
  private abandonneLaReprise() {
    if (this.repriseTimer) clearTimeout(this.repriseTimer)
    this.repriseTimer = null
    this.enReprise = false
    this.repriseAnnoncee = false
    this.repriseDepuis = 0
    this.onReconnected()
    const hasTurn = this.iceServers.some((server) => {
      const urls = Array.isArray(server.urls) ? server.urls : [server.urls]
      return urls.some((url) => typeof url === "string" && url.startsWith("turn"))
    })
    setState({ error: hasTurn ? tr("call_turn_blocked") : tr("call_turn_missing") })
  }

  async renegocier() {
    const pc = this.pc
    if (!pc) return
    if (pc.signalingState !== "stable") {
      // ON DIFFERE AU LIEU D'ABANDONNER. Renoncer en silence laissait la piste
      // posee sans jamais partir : la direction avait bien bascule, mais aucune
      // offre ne la portait. Le drapeau est rejoue des le retour a « stable ».
      this.renegociationDemandee = true
      return
    }
    try {
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      this.offreEnvoyeeLe = Date.now()
      this.onSendSignal({ kind: "offer", sdp: offer.sdp, type: offer.type })
    } catch (err) {
      // L'offre du pair est arrivee pendant qu'on preparait la notre : la notre
      // repart au retour a « stable ».
      if (pc.signalingState !== "stable") this.renegociationDemandee = true
      console.warn(`[webrtc] renegociation impossible avec ${this.peerId}`, err)
    }
  }

  async handleSignal(signal: WebrtcSignal) {
    if (!this.started) {
      this.pendingSignals.push(signal)
      return
    }
    await this.applySignal(signal)
  }

  private async applySignal(signal: WebrtcSignal) {
    const pc = this.pc
    if (!pc) return

    try {
      if (signal.kind === "offer" && signal.sdp) {
        if (pc.signalingState !== "stable") {
          if (!this.poli) {
            // L'impoli garde la sienne : l'autre cedera, et sa renegociation
            // differee repartira toute seule au retour a « stable ».
            return
          }
          // Le poli remballe son offre pour accepter celle d'en face. Sans ce
          // retour en arriere, `setRemoteDescription` jetterait et la connexion
          // resterait bloquee.
          await pc.setLocalDescription({ type: "rollback" })
          this.renegociationDemandee = true
        }
        await pc.setRemoteDescription({ type: "offer", sdp: signal.sdp })
        this.remoteReady = true
        await this.flushIceQueue()
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        this.onSendSignal({ kind: "answer", sdp: answer.sdp, type: answer.type })
      } else if (signal.kind === "answer" && signal.sdp) {
        await pc.setRemoteDescription({ type: "answer", sdp: signal.sdp })
        this.remoteReady = true
        this.offreEnvoyeeLe = 0
        await this.flushIceQueue()
        if (this.reglageApresReponse) {
          this.reglageApresReponse = false
          this.emissionReglee = false
          void this.reglerEmission()
        }
        /*
         * ⚠️ UNE REPRISE SUR UNE LIAISON QUI ALLAIT BIEN n'emet pas toujours
         * de nouvel etat ICE : sans ce controle, elle ne se concluait jamais,
         * les essais s'epuisaient et l'ecran annoncait un echec alors que le
         * media passait (31/10/2026).
         */
        if (this.enReprise) {
          setTimeout(() => {
            const etat = this.pc?.iceConnectionState
            if (etat === "connected" || etat === "completed") this.finDeReprise()
          }, 2000)
        }
      } else if (signal.kind === "ice_restart_request") {
        // Le pair ne peut pas relancer lui-meme — il n'est pas offreur. On le
        // fait pour lui, meme si de notre cote l'etat ICE n'a rien signale :
        // une coupure n'est pas toujours vue des deux bouts en meme temps.
        // Sans annonce : notre liaison, elle, n'a peut-etre rien eu.
        if (this.isOfferer) this.demarreLaReprise(true, false)
      } else if (signal.kind === "video_upgrade") {
        // Le pair passe l'appel en video (06/11/2026) : son offre suit.
        this.isVideo = true
        surPassageVideoDistant(this.peerId)
      } else if (signal.kind === "camera_state") {
        // Camera du pair coupee ou rallumee (31/10/2026) : son avatar plutot
        // qu'une image figee.
        this.cameraDistanteActive = signal.enabled !== false
        majCamerasCoupees()
      } else if (signal.kind === "ice" && signal.candidate?.candidate) {
        const candidate: RTCIceCandidateInit = {
          candidate: signal.candidate.candidate,
          sdpMid: signal.candidate.sdpMid,
          sdpMLineIndex: signal.candidate.sdpMLineIndex,
        }
        if (this.remoteReady) {
          await pc.addIceCandidate(candidate)
        } else {
          this.iceQueue.push(candidate)
        }
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn(`[webrtc] signal ${signal.kind} vers ${this.peerId} a echoue`, err)
    }
  }

  private async flushIceQueue() {
    const pc = this.pc
    if (!pc) return
    for (const candidate of this.iceQueue.splice(0)) {
      try {
        await pc.addIceCandidate(candidate)
      } catch {
        // candidat obsolete : ignore
      }
    }
  }

  /**
   * Substitue la piste video sortante chez ce pair, SANS renegocier.
   *
   * `null` est une valeur legitime et non un oubli : c'est ainsi qu'on cesse
   * d'emettre de la video sans fermer la connexion — le cas d'un partage d'ecran
   * arrete dans une reunion AUDIO, ou il n'y avait aucune camera a rendre.
   * Sans elle, le dernier cadre de l'ecran resterait fige chez les autres.
   */
  /**
   * Rend VRAI quand la connexion doit etre renegociee pour que la piste parte.
   *
   * `replaceTrack` reussit meme sur un transceiver en RECEPTION SEULE, et ne
   * transmet alors rien. C'est le cas de qui rejoint une reunion video sans
   * camera : la ligne video a ete negociee en `recvonly`, et un partage d'ecran
   * lance depuis ce poste s'annoncait a toute la salle sans jamais y arriver —
   * chacun mettait le presentateur en vedette devant une vignette vide pendant
   * que lui voyait son propre ecran et se croyait en presentation.
   *
   * Changer la direction ne suffit pas : elle ne prend effet qu'a la
   * renegociation, que l'appelant declenche une fois toutes les pistes posees.
   */
  async replaceVideoTrack(track: MediaStreamTrack | null): Promise<boolean> {
    const pc = this.pc
    if (!pc) return false
    /*
     * UNE SEULE LIGNE, CHOISIE UNE SEULE FOIS — l'emetteur et le transceiver
     * doivent etre les DEUX BOUTS DU MEME m-line.
     *
     * Ils etaient cherches separement : le transceiver par la premiere ligne
     * qui touche a la video dans un sens OU DANS L'AUTRE, l'emetteur par la
     * premiere piste video posee. Tant qu'il n'y a qu'une ligne video, les deux
     * recherches tombent sur la meme et rien ne se voit. Des qu'il y en a DEUX,
     * elles divergent en silence : la piste est substituee sur une ligne
     * pendant que la direction est corrigee sur une AUTRE. Mesure au banc — la
     * piste d'ecran partait sur la ligne 2, la direction etait relue sur la
     * ligne 1, et personne ne renegociait ce qu'il fallait.
     *
     * Deux lignes video sur une meme connexion ne sont pas une vue de l'esprit :
     * `addTrack` ne REUTILISE jamais un transceiver qui a deja emis, si bien
     * qu'une camera reprise en cours de reunion — apres un partage termine — en
     * ouvre une seconde. Voir `ajouterPisteLocale`.
     *
     * On prend donc le transceiver EN PREMIER, et l'emetteur est le sien. Meme
     * ordre de preference qu'avant : une ligne qui emet deja de la video
     * l'emporte, a defaut celle qui en recoit — `sender.track` peut etre nul,
     * piste retiree ou emetteur pas encore associe, et sans ce repli le
     * correspondant resterait sur l'ancienne image apres un changement de
     * camera.
     */
    const lignes = pc.getTransceivers()
    const transceiver =
      lignes.find((item) => item.sender.track?.kind === "video") ??
      lignes.find((item) => item.receiver.track?.kind === "video")
    const sender = transceiver?.sender
    if (!sender) return false
    try {
      await sender.replaceTrack(track)
    } catch (err) {
      console.warn(`[webrtc] remplacement de la piste video refuse (${this.peerId}) :`, err)
      return false
    }
    if (!track || !transceiver) return false
    if (transceiver.direction === "recvonly" || transceiver.direction === "inactive") {
      transceiver.direction = "sendrecv"
      /*
       * ET IL FAUT AUSSI LUI DONNER UN FLUX — sans quoi la piste part et
       * n'arrive nulle part.
       *
       * Cette ligne a ete declaree par `addTransceiver` : son emetteur n'a
       * AUCUN flux associe, et `replaceTrack` ne lui en donne pas. L'offre
       * annonce alors `a=msid:-`, le pair recoit bien la piste, mais son
       * evenement `track` arrive avec `streams` VIDE — et une piste sans flux
       * n'a rien ou s'afficher. Basculer la direction faisait passer les
       * paquets ; il manquait de quoi les rattacher a l'arrivee.
       *
       * `this.localStream` est le meme objet que le flux local du module :
       * `appliquerPisteVideo` remplace les PISTES qu'il contient sans jamais
       * changer le flux lui-meme, si bien que son identifiant — le `msid` que
       * porte le SDP — reste celui deja annonce pour l'audio. Les deux pistes
       * arrivent donc dans le meme flux chez le pair, comme pour un poste qui
       * avait sa camera des l'entree.
       *
       * `setStreams` est verifiee avant d'etre appelee : elle manque aux
       * navigateurs les plus anciens, et son absence ne doit pas faire echouer
       * la bascule de direction, qui elle vaut toujours mieux que rien. Le
       * `ontrack` du pair sait desormais recoudre une piste sans flux.
       */
      if (this.localStream && typeof sender.setStreams === "function") {
        sender.setStreams(this.localStream)
      }
      return true
    }
    return false
  }

  close() {
    this.remoteStream = null
    if (this.mesureTimer) clearInterval(this.mesureTimer)
    this.mesureTimer = null
    this.connexionFaible = false
    if (this.sursisTimer) clearTimeout(this.sursisTimer)
    if (this.repriseTimer) clearTimeout(this.repriseTimer)
    if (this.guetTimer) clearTimeout(this.guetTimer)
    this.guetTimer = null
    this.sursisTimer = null
    this.repriseTimer = null
    this.enReprise = false
    this.pc?.close()
    this.pc = null
    this.started = false
    this.remoteReady = false
    this.pendingSignals = []
    this.iceQueue = []
  }

  /**
   * PASSAGE EN VIDEO (06/11/2026) : la camera rejoint une liaison ouverte en
   * audio, et une nouvelle offre la porte jusqu'au pair. Meme mecanique que le
   * retour du micro (`ajouterPisteLocale` puis `renegocier`).
   */
  async ajouterVideo(piste: MediaStreamTrack, flux: MediaStream): Promise<void> {
    this.isVideo = true
    if (!(await this.ajouterPisteLocale(piste, flux))) return
    this.reglageApresReponse = true
    await this.renegocier()
  }

  /** Previent le pair que l'appel passe en video : son ecran bascule. */
  annoncerPassageVideo() {
    if (!this.pc) return
    this.onSendSignal({ kind: "video_upgrade" })
  }

  /** La connexion elle-meme, pour lire qui parle. */
  get connexion(): RTCPeerConnection | null {
    return this.pc
  }

  /** Previent le pair que notre camera est coupee ou rallumee. */
  envoyerEtatCamera(active: boolean) {
    if (!this.pc) return
    this.onSendSignal({ kind: "camera_state", enabled: active })
  }

  /**
   * H.264 en tete : souvent accelere par le materiel, donc moins de charge et
   * moins de saccades. Les autres codecs suivent dans leur ordre : un pair qui
   * ne parle pas H.264 retombe sur VP8.
   */
  private preferH264(pc: RTCPeerConnection) {
    if (!this.isVideo || typeof RTCRtpSender.getCapabilities !== "function") return
    try {
      const codecs = RTCRtpSender.getCapabilities("video")?.codecs ?? []
      const h264 = (c: { mimeType: string }) => c.mimeType.toLowerCase() === "video/h264"
      if (!codecs.some(h264)) return
      const ordonnes = [...codecs.filter(h264), ...codecs.filter((c) => !h264(c))]
      for (const t of pc.getTransceivers()) {
        const nature = t.sender.track?.kind ?? t.receiver.track?.kind
        if (nature === "video" && typeof t.setCodecPreferences === "function") {
          t.setCodecPreferences(ordonnes)
        }
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn("[webrtc] preference H.264 impossible", err)
    }
  }

  /** Son prioritaire, video plafonnee, degradation equilibree. Une fois. */
  private async reglerEmission() {
    const pc = this.pc
    if (!pc || this.emissionReglee) return
    this.emissionReglee = true
    try {
      for (const emetteur of pc.getSenders()) {
        const nature = emetteur.track?.kind
        if (!nature) continue
        const p = emetteur.getParameters() as RTCRtpSendParameters & {
          degradationPreference?: string
        }
        if (!p.encodings || p.encodings.length === 0) p.encodings = [{}]
        for (const e of p.encodings as (RTCRtpEncodingParameters & {
          priority?: string
          networkPriority?: string
        })[]) {
          if (nature === "audio") {
            e.priority = "high"
            e.networkPriority = "high"
          } else {
            e.maxBitrate = qualiteAppel().debitMax
            e.maxFramerate = qualiteAppel().cadence
            e.priority = "low"
            e.networkPriority = "low"
          }
        }
        if (nature === "video") p.degradationPreference = "balanced"
        await emetteur.setParameters(p)
      }
    } catch (err) {
      this.emissionReglee = false
      // eslint-disable-next-line no-console
      console.warn("[webrtc] reglage de l'emission impossible", err)
    }
  }

  private demarrerMesure() {
    if (this.mesureTimer) return
    this.mesureTimer = setInterval(() => void this.mesurer(), 3000)
  }

  private async mesurer() {
    const pc = this.pc
    if (!pc || this.enReprise) return
    let rapports: RTCStatsReport
    try {
      rapports = await pc.getStats()
    } catch {
      return
    }
    let perteEmise = 0
    let allerRetour = 0
    let recus = 0
    let perdus = 0
    let definitionRecue: number | null = null
    let cadenceRecue: number | null = null
    let definitionEnvoyee: number | null = null
    let limiteParLeDebit = false
    const n = (x: unknown) => (typeof x === "number" ? x : 0)
    // Le petit cote de l'image : stable que l'on tienne l'ecran droit ou couche.
    const petitCote = (v: Record<string, unknown>) =>
      typeof v.frameWidth === "number" && typeof v.frameHeight === "number"
        ? Math.min(v.frameWidth, v.frameHeight)
        : null
    rapports.forEach((r) => {
      const v = r as Record<string, unknown>
      const video = v.kind === "video"
      if (r.type === "remote-inbound-rtp") {
        perteEmise = Math.max(perteEmise, n(v.fractionLost))
        allerRetour = Math.max(allerRetour, n(v.roundTripTime))
      } else if (r.type === "candidate-pair" && v.state === "succeeded" && v.nominated) {
        allerRetour = Math.max(allerRetour, n(v.currentRoundTripTime))
      } else if (r.type === "inbound-rtp") {
        recus += n(v.packetsReceived)
        perdus += n(v.packetsLost)
        if (video) {
          definitionRecue = petitCote(v) ?? definitionRecue
          if (typeof v.framesPerSecond === "number") cadenceRecue = v.framesPerSecond
        }
      } else if (r.type === "outbound-rtp" && video) {
        definitionEnvoyee = petitCote(v) ?? definitionEnvoyee
        if (v.qualityLimitationReason === "bandwidth") limiteParLeDebit = true
      }
    })
    const dRecus = recus - this.recusAvant
    const dPerdus = perdus - this.perdusAvant
    this.recusAvant = recus
    this.perdusAvant = perdus
    const perteRecue = dRecus + dPerdus > 20 ? dPerdus / (dRecus + dPerdus) : 0

    // L'etat du reseau : il compte dans tout appel, video comme audio.
    const reseauMauvais = perteEmise > PERTE_MAX || perteRecue > PERTE_MAX || allerRetour > ALLER_RETOUR_MAX_S
    let degrade: boolean
    if (this.isVideo) {
      const dRecue = definitionRecue as number | null
      const fRecue = cadenceRecue as number | null
      const dEnvoyee = definitionEnvoyee as number | null
      if (dRecue !== null && dRecue > this.definitionRecueMax) this.definitionRecueMax = dRecue
      // L'image que JE vois : moins nette, ou saccadee.
      const recueFloue =
        dRecue !== null && this.definitionRecueMax >= 240 && dRecue < this.definitionRecueMax * PART_DEFINITION_MIN
      const recueSaccadee = fRecue !== null && fRecue > 0 && fRecue < CADENCE_MIN
      // L'image que L'AUTRE voit : reduite par WebRTC faute de debit.
      const q = qualiteAppel()
      const envoyeeFloue =
        limiteParLeDebit && dEnvoyee !== null && dEnvoyee < Math.min(q.largeur, q.hauteur) * PART_DEFINITION_MIN
      degrade = recueFloue || recueSaccadee || envoyeeFloue || reseauMauvais
    } else {
      degrade = reseauMauvais
    }
    if (degrade) {
      this.bonnesDeSuite = 0
      this.mauvaisesDeSuite++
      if (this.mauvaisesDeSuite >= 2 && !this.connexionFaible) {
        this.connexionFaible = true
        majConnexionFaible()
      }
    } else {
      this.mauvaisesDeSuite = 0
      this.bonnesDeSuite++
      if (this.bonnesDeSuite >= 3 && this.connexionFaible) {
        this.connexionFaible = false
        majConnexionFaible()
      }
    }
  }
}

/* ----------------- Etat global ----------------- */

/**
 * Duree de sonnerie d'un appel sortant avant abandon.
 *
 * 🔴 DOIT RESTER EGALE A `DELAI_SANS_REPONSE_MS` DU SERVEUR (30 s). Elle valait
 * 60 s quand le serveur attendait 90 : le web renoncait donc trente secondes
 * AVANT tout le monde, et l'ecran cessait de sonner pendant que le telephone
 * d'en face sonnait encore.
 *
 * ⚠️ C'EST AUSSI L'INSTANT OU LE REPONDEUR PREND LA MAIN. Les faire diverger ne
 * decalerait donc plus seulement un affichage : le message d'accueil partirait
 * avant que le serveur ne considere l'appel termine, ou apres qu'il l'a deja
 * clos.
 */
const RING_TIMEOUT_MS = 30_000

/**
 * Photo du correspondant retrouvee cote client, a partir de la conversation
 * liee a l'appel.
 *
 * Le backend ne joint l'avatar aux evenements d'appel (callerAvatarUrl,
 * callees[].avatarUrl) que depuis son dernier commit : tant que le serveur
 * deploye est anterieur, ces champs arrivent vides. GET /api/conversations
 * porte en revanche l'avatar de l'interlocuteur d'une conversation directe
 * depuis longtemps — on s'en sert comme source de secours pour que la photo
 * s'affiche dans tous les cas.
 */
async function conversationAvatar(convId: string | null): Promise<string | null> {
  if (!convId) return null
  try {
    const { fetchChatConversations } = await import("./chats-service")
    const conversations = await fetchChatConversations()
    const conversation = conversations.find((c) => c.id === convId)
    return conversation && !conversation.isGroup ? (conversation.avatar ?? null) : null
  } catch {
    return null
  }
}

/** Complete peerAvatarUrl si l'appel courant n'en a pas recu du backend. */
async function backfillPeerAvatar(callId: string, convId: string | null) {
  if (state.peerAvatarUrl) return
  const avatar = await conversationAvatar(convId)
  if (avatar && state.activeCallId === callId && !state.peerAvatarUrl) {
    setState({ peerAvatarUrl: avatar })
  }
}

function initialState(): CallManagerState {
  return {
    incoming: null,
    ivr: null,
    activeCallId: null,
    activeConvId: null,
    activeIvrFromId: null,
    peerName: "",
    peerAvatarUrl: null,
    mediaManquant: "aucun",
    callType: "audio",
    role: null,
    preparation: false,
    passageVideoPar: null,
    progress: null,
    reconnexion: false,
    isGroup: false,
    isInitiator: false,
    participantNames: {},
    localStream: null,
    remoteStreams: {},
    micOn: true,
    camOn: true,
    audioOutput: defaultAudioOutput(),
    sortieAudioId: sortieRetenue(),
    parlent: [],
    endedAt: null,
    error: null,
    repondeur: null,
    displayMode: "full",
    transferPending: false,
    pendingRatingIdHist: null,
    partageParMoi: false,
    peersMuted: {},
    partageParPeerId: null,
    appelEnregistre: false,
    connexionFaible: false,
    camerasCoupees: [],
    placesMax: null,
    peutInviter: false,
    presentsReunion: [],
    camerasReunion: null,
    camerasMax: 4,
    demandeCamera: false,
    avisReunion: null,
  }
}

let state: CallManagerState = initialState()
const stateListeners = new Set<() => void>()

/**
 * Cible d'un transfert supervise. Elle n'est connue qu'apres le `call_state`
 * "inviting" du serveur, qui nous apprend l'identifiant de l'invite : le numero
 * compose ne suffit pas a le reconnaitre parmi les participants qui arrivent.
 * L'attente elle-meme vit dans l'etat (`transferPending`), car l'ecran d'appel
 * doit la montrer.
 */
let cibleDuTransfert: string | null = null

let outgoingRingtoneAudio: HTMLAudioElement | null = null
let incomingRingtoneAudio: HTMLAudioElement | null = null

function startOutgoingRingtone() {
  if (typeof window === "undefined") return
  // Lecture GARDEE, et ce n'est pas une precaution de principe : un navigateur
  // qui refuse le stockage au site leve `SecurityError` a la simple lecture, et
  // cette fonction est appelee depuis `setState()` AVANT que les abonnes soient
  // prevenus. L'exception traversait donc `setState`, la boucle des abonnes
  // n'etait jamais atteinte, et l'appel entrant restait dans l'etat interne sans
  // que rien ne s'affiche ni ne sonne : un appel perdu en silence. Le doute
  // profite a l'appel — sans reglage lisible, on sonne.
  let callsEnabled = true
  try {
    callsEnabled = localStorage.getItem("notif_calls") !== "false"
  } catch {
    callsEnabled = true
  }
  if (!callsEnabled) return

  const url = ringtoneUrl("outgoing")
  // L'element est conserve d'un appel a l'autre : on le recree si le choix de
  // sonnerie a change entre-temps, sinon il rejouerait l'ancienne.
  if (!outgoingRingtoneAudio || outgoingRingtoneAudio.dataset.source !== url) {
    outgoingRingtoneAudio = new Audio(url)
    outgoingRingtoneAudio.dataset.source = url
    outgoingRingtoneAudio.loop = true
  }
  outgoingRingtoneAudio.play().catch((err) => {
    console.warn("[CallManager] tonalite d'appel sortant injouable :", err)
  })
}

/* ----------------- L'accueil du repondeur ----------------- */

/**
 * L'ELEMENT QUI JOUERA L'ACCUEIL, DEBLOQUE A L'AVANCE.
 *
 * 🐛 « L'ACCUEIL NE SE LIT PAS TOUT SEUL, IL FAUT APPUYER SUR UN BOUTON. »
 *
 * Le navigateur refuse de jouer un son sans geste recent de l'utilisateur. En
 * mode par defaut, l'accueil part TRENTE SECONDES apres le dernier geste : un
 * element audio cree a cet instant-la est refuse, et l'echec est silencieux.
 *
 * On ne peut pas creer l'element au bon moment. On le cree donc AU DEPART DE
 * L'APPEL — c'est-a-dire dans la foulee du clic sur « appeler » — et on le fait
 * jouer aussitot un silence de quarante-quatre octets. Cette lecture-la, elle,
 * est autorisee : elle suit le geste. L'element garde ensuite sa permission, et
 * lui changer sa source trente secondes plus tard ne la redemande pas.
 *
 * ⚠️ UN ELEMENT A PART, ET NON CELUI DE LA TONALITE. Celui de la tonalite est
 * recree des que le choix de sonnerie change, et il porte sa source dans un
 * `dataset` que le prochain appel relit : lui emprunter sa source ferait jouer
 * l'accueil EN GUISE DE SONNERIE a l'appel suivant.
 */
let accueilAudio: HTMLAudioElement | null = null
/** Celui qui joue l'accueil en ce moment — tonalité reprise, ou élément amorcé. */
let elementAccueil: HTMLAudioElement | null = null

/** Un WAV valide de durée nulle — de quoi obtenir la permission, et rien d'autre. */
const SILENCE =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA="

/** Prend la permission de jouer, pendant qu'un geste vient d'avoir lieu. */
function amorcerAccueil(): void {
  if (typeof window === "undefined") return
  if (!accueilAudio) accueilAudio = new Audio()
  accueilAudio.src = SILENCE
  void accueilAudio
    .play()
    .then(() => accueilAudio?.pause())
    .catch(() => undefined)
}

/**
 * Joue l'accueil du répondeur. Rend `false` si le navigateur a refusé.
 *
 * ⚠️ LE REFUS EST RENDU, PAS AVALÉ : c'est lui qui fait dire à l'écran que
 * l'accueil n'a pas pu être lu, au lieu d'annoncer « Message d'accueil… »
 * devant un haut-parleur muet.
 */
export async function jouerAccueil(url: string): Promise<boolean> {
  if (typeof window === "undefined") return false

  /*
   * 🔴 ON REPREND L'ÉLÉMENT QUI JOUE LA TONALITÉ D'APPEL, quand il existe.
   *
   * C'est LUI qui a la permission la plus solide : il n'a pas seulement joué
   * après un geste, il est en train de jouer À CET INSTANT. Changer la source
   * d'un élément dont la lecture est en cours ne redemande aucune permission —
   * là où un élément amorcé trente secondes plus tôt peut se voir refuser, la
   * « sticky activation » de la page ayant expiré entre-temps.
   *
   * Et c'est aussi ce qui doit arriver : l'accueil REMPLACE la tonalité. Au lieu
   * de couper un son pour en démarrer un autre — deux occasions d'être refusé —
   * on n'en joue jamais qu'un seul, dont on change ce qu'il dit.
   *
   * ⚠️ `dataset.source` EST INVALIDÉ. `startOutgoingRingtone` recrée l'élément
   * quand cette marque ne correspond plus à la sonnerie choisie. Sans cette
   * ligne, l'appel SUIVANT rejouerait l'accueil du précédent en guise de
   * tonalité.
   */
  const el = outgoingRingtoneAudio ?? accueilAudio ?? (accueilAudio = new Audio())
  if (el === outgoingRingtoneAudio) el.dataset.source = "accueil-repondeur"
  elementAccueil = el

  /*
   * 🐛 « RIEN NE SE JOUE TANT QU'ON N'A PAS MIS EN PAUSE PUIS RELANCÉ. »
   *
   * On posait la nouvelle source sur un élément EN TRAIN DE JOUER — c'est même
   * tout l'intérêt de le reprendre, voir plus haut. Mais changer `src` pendant
   * la lecture interrompt la sélection de ressource en cours : l'élément retombe
   * en `readyState` 0 pendant que l'ancienne lecture s'annule, et le `play()`
   * qui suit immédiatement se pose sur cet entre-deux. Le navigateur dit alors
   * que l'élément joue — `paused` vaut faux, la promesse est tenue — et AUCUN
   * son ne sort. Une pause suivie d'une relance repart d'un état propre, d'où
   * le geste que les utilisateurs avaient trouvé tout seuls.
   *
   * ⚠️ METTRE EN PAUSE NE FAIT PAS PERDRE LA PERMISSION, et c'est la crainte qui
   * avait fait écrire ce code ainsi. L'autorisation de jouer est attachée à
   * l'ÉLÉMENT une fois qu'il a démarré sur un geste, pas à son état de lecture
   * à l'instant T — c'est exactement ce qui fait marcher le déverrouillage par
   * un silence, que ce fichier pratique déjà. On garde donc l'élément, on le
   * met simplement dans un état où il peut repartir.
   *
   * `load()` est explicite plutôt que laissé au navigateur : il abandonne
   * proprement l'ancienne ressource au lieu de laisser deux sélections se
   * chevaucher.
   */
  el.pause()
  el.loop = false
  el.src = url
  el.load()
  try {
    await el.play()
    return true
  } catch {
    return false
  }
}

/** Coupe l'accueil — on clique « enregistrer », il ne doit plus parler dessus. */
export function arreterAccueil(): void {
  elementAccueil?.pause()
}

function stopOutgoingRingtone() {
  if (outgoingRingtoneAudio) {
    outgoingRingtoneAudio.pause()
    outgoingRingtoneAudio.currentTime = 0
  }
}

/* ----------------- Audio du standard (centre d'appels) ----------------- */

// Element DISTINCT des sonneries : l'invite vocale remplace le bip d'attente,
// mais partager le meme element reviendrait a couper l'un en arretant l'autre.
let ivrAudio: HTMLAudioElement | null = null

function playIvrAudio(url: string, loop: boolean) {
  stopIvrAudio()
  if (typeof window === "undefined") return
  // Les sons du standard viennent d'un autre serveur : voir `urlSonStandard`.
  const audio = new Audio(urlSonStandard(url) ?? url)
  audio.loop = loop
  ivrAudio = audio
  // Echec silencieux, et deux raisons de s'y attendre : le fichier peut ne pas
  // exister, et un navigateur refuse la lecture automatique tant que
  // l'utilisateur n'a rien clique dans l'onglet. L'ecran du standard affiche les
  // options : il reste parfaitement utilisable sans le son.
  audio.play().catch((err) => {
    console.warn("[CallManager] audio du standard injouable :", err)
  })
}

/**
 * Generation de lecture. Chaque `stopIvrAudio` l'incremente.
 *
 * Sans ce compteur, l'enchainement d'une liste survit a son arret : la piste en
 * cours finit, son `ended` se declenche, et il lance la suivante — la musique
 * d'attente repartirait ALORS QUE L'AGENT A DECROCHE, par-dessus la
 * conversation. Le mobile prend la meme precaution.
 */
let generationIvr = 0

function stopIvrAudio() {
  generationIvr += 1
  if (!ivrAudio) return
  ivrAudio.pause()
  ivrAudio.currentTime = 0
  // Sans cela, l'enchainement pose plus bas rappellerait la suite apres l'arret.
  ivrAudio.onended = null
  ivrAudio = null
}

/**
 * LA MUSIQUE D'ATTENTE, quand tous les agents d'un service sont occupes.
 *
 * Le web restait MUET pendant que le mobile jouait la liste `vocal_attente` :
 * meme serveur, meme charge, deux experiences opposees — un silence que rien
 * n'explique a l'ecran, et qu'on prend pour un appel coupe.
 *
 * MEME ELEMENT que le reste du standard, via `playIvrAudio` : Safari
 * n'autorise la lecture que sur un element deja debloque par un geste, et en
 * ouvrir un second la ferait refuser.
 *
 * Les pistes s'enchainent sur `ended` plutot que par `loop`, qui ne sait
 * reboucler que sur un seul fichier.
 */
function playIvrQueueList(urls: string[], boucler: boolean) {
  if (urls.length === 0) return
  if (urls.length === 1) {
    playIvrAudio(urls[0], boucler)
    return
  }
  const jouer = (index: number) => {
    const i = index % urls.length
    playIvrAudio(urls[i], false)
    // `playIvrAudio` a incremente la generation en coupant : on capture APRES.
    const mienne = generationIvr
    const element = ivrAudio
    if (!element) return
    element.onended = () => {
      // Un arret — agent qui decroche, retour au menu — a change la generation :
      // cette liste-ci n'a plus rien a jouer.
      if (mienne !== generationIvr) return
      const suivant = i + 1
      if (suivant >= urls.length && !boucler) return
      jouer(suivant)
    }
  }
  jouer(0)
}

/** Une chaine vide vaut absence : elle afficherait une ligne blanche. */
function texteOuNull(brut: unknown): string | null {
  const s = typeof brut === "string" ? brut.trim() : ""
  return s.length > 0 ? s : null
}

function parseIvrOptions(brut: unknown): IvrOption[] {
  if (!Array.isArray(brut)) return []
  const options: IvrOption[] = []
  for (const item of brut) {
    if (!item || typeof item !== "object") continue
    const o = item as Record<string, unknown>
    const digit = Number(o.digit)
    if (!Number.isFinite(digit)) continue
    options.push({
      digit,
      // Le libelle vient du centre d'appels ; le repli, lui, est a nous, donc
      // il se traduit — c'est un bouton du menu, en toutes lettres a l'ecran.
      label: typeof o.label === "string" ? o.label : tr("v2_ivr_service", { digit }),
      // Absent = disponible : un serveur anterieur ne connait pas ce champ, et
      // tout griser serait pire que de laisser essayer.
      disponible: o.disponible !== false,
      nomService: texteOuNull(o.nomService),
    })
  }
  return options
}

/**
 * Vrai si la sonnerie designee peut donner un son jouable.
 *
 * C'est le controle que le chemin ORDINAIRE fait par `isKnownFile()` dans
 * `ringtoneFile()`, et que celui-ci n'avait pas : la chaine vient du serveur, via
 * le miroir des listes, et partait telle quelle dans `ringtoneSource()`.
 * `isKnownFile()` n'est pas exporte, et il ne conviendrait pas tel quel — la
 * distinction ci-dessous n'a de sens que pour une sonnerie de LISTE :
 *
 *  - sonnerie FOURNIE (un nom de fichier) : `RINGTONES` est le catalogue complet,
 *    fige a la compilation, identique sur tous les appareils. Un nom absent ne
 *    designe rien, ni ici ni ailleurs, ni aujourd'hui ni demain — on l'ecarte ;
 *  - sonnerie IMPORTEE (une URL `/api/media/...`) : `customRingtones()` est une
 *    liste LOCALE a cet appareil, alors que la sonnerie d'une liste appartient au
 *    COMPTE. Une sonnerie importee depuis le mobile ou depuis un autre navigateur
 *    est parfaitement jouable ici — le media vit sur le serveur, seul l'inventaire
 *    de ce qui a ete importe est local. Exiger qu'elle figure au catalogue local
 *    rendrait muettes des sonneries valides, c'est-a-dire creerait le defaut qu'on
 *    repare. On ne verifie donc que la forme, et c'est le repli du `catch` qui
 *    rattrape le media efface ou refuse.
 */
function sonnerieResoluble(sonnerie: string): boolean {
  if (isCustomRingtone(sonnerie)) return true
  return RINGTONES.some((entree) => entree.file === sonnerie)
}

/**
 * URL de la sonnerie que la liste de contacts de l'appelant impose, ou `null`
 * pour laisser le choix ordinaire de l'appareil s'appliquer.
 *
 * Tout est enveloppe, sans exception qui puisse en sortir : cette recherche est
 * un CONFORT pose sur le trajet d'un appel entrant, et `setState()` n'a pas de
 * filet. Une exception qui remonterait — miroir de listes abime, stockage refuse
 * par le navigateur, jeton de session absent au moment de resoudre un media —
 * empecherait l'ecran d'appel de s'afficher, c'est-a-dire ferait rater l'appel
 * pour une histoire de son. Au moindre doute, la sonnerie ordinaire.
 */
function sonnerieDeListe(callerId: string): string | null {
  try {
    const sonnerie = sonneriePourAppelant(callerId)
    if (!sonnerie) return null
    // Ecarte AVANT de retenir, comme `ringtoneFile()` : une sonnerie qui ne
    // designe plus rien ne doit pas meme etre tentee.
    if (!sonnerieResoluble(sonnerie)) return null
    // Une URL vide est ce que rend le resolveur de medias quand il n'a rien a
    // resoudre : injouable, donc autant garder la sonnerie ordinaire.
    return ringtoneSource(sonnerie) || null
  } catch (err) {
    console.warn("[CallManager] sonnerie de liste ignoree :", err)
    return null
  }
}

/**
 * Jeton de la sonnerie entrante en cours.
 *
 * Le repli ci-dessous s'arme dans le `catch` de `play()`, donc APRES coup : entre
 * le lancement et le rejet de la promesse, l'appel a pu etre decroche, refuse,
 * abandonne par l'appelant, ou pris sur un autre appareil. Sans ce jeton, le
 * repli rallumerait la sonnerie d'un appel deja termine — un telephone qui sonne
 * dans le vide, sans plus rien pour l'arreter. `stopIncomingRingtone()`
 * l'incremente pour cette seule raison.
 */
let jetonSonnerieEntrante = 0

/**
 * Joue `url` en boucle, et retombe sur `repli` si elle se revele injouable.
 *
 * Ce repli EST le correctif : le controle prealable ne voit ni un media efface
 * (404) ni un jeton de session perime (401), qui ne se manifestent qu'ICI, au
 * rejet de la promesse. Sans lui, une sonnerie de liste devenue inaccessible rend
 * l'appel entrant TOTALEMENT silencieux — et un appel qu'on n'entend pas est un
 * appel rate, ce qui est pire que n'importe quelle mauvaise sonnerie.
 *
 * Un seul repli, jamais en chaine : `repli` vaut `null` au second tour. La
 * sonnerie ordinaire echoue elle aussi quand le navigateur refuse la lecture
 * automatique — l'onglet n'a jamais ete clique — et il n'y a alors plus rien a
 * tenter, seulement une boucle a ne pas ouvrir.
 */
function jouerSonnerieEntrante(url: string, repli: string | null, jeton: number) {
  // L'element est conserve d'un appel a l'autre. La comparaison porte sur l'URL
  // DEJA resolue, celle qu'on va jouer : deux appelants de listes differentes
  // donnent deux URLs differentes, donc l'element est bien reconstruit au lieu
  // de rejouer la sonnerie de l'appel precedent.
  if (!incomingRingtoneAudio || incomingRingtoneAudio.dataset.source !== url) {
    incomingRingtoneAudio = new Audio(url)
    incomingRingtoneAudio.dataset.source = url
    incomingRingtoneAudio.loop = true
  }
  incomingRingtoneAudio.play().catch((err) => {
    console.warn("[CallManager] sonnerie d'appel entrant injouable :", err)
    if (repli === null) return
    // La sonnerie annoncee n'est plus celle qu'on attend : ne rien rallumer.
    if (jeton !== jetonSonnerieEntrante) return
    jouerSonnerieEntrante(repli, null, jeton)
  })
}

function startIncomingRingtone(callerId: string) {
  if (typeof window === "undefined") return
  // Lecture GARDEE, et ce n'est pas une precaution de principe : un navigateur
  // qui refuse le stockage au site leve `SecurityError` a la simple lecture, et
  // cette fonction est appelee depuis `setState()` AVANT que les abonnes soient
  // prevenus. L'exception traversait donc `setState`, la boucle des abonnes
  // n'etait jamais atteinte, et l'appel entrant restait dans l'etat interne sans
  // que rien ne s'affiche ni ne sonne : un appel perdu en silence. Le doute
  // profite a l'appel — sans reglage lisible, on sonne.
  let callsEnabled = true
  try {
    callsEnabled = localStorage.getItem("notif_calls") !== "false"
  } catch {
    callsEnabled = true
  }
  // Coupe tout AVANT meme de chercher une sonnerie de liste : le reglage general
  // prime, une liste ne rend pas la voix a des appels rendus muets.
  if (!callsEnabled) return

  // Un appel de groupe ne demande aucune regle a part : `callerId` y designe
  // toujours celui qui appelle, pas le groupe.
  const ordinaire = ringtoneUrl("incoming")
  const url = sonnerieDeListe(callerId) ?? ordinaire
  // Pas de repli quand c'est deja la sonnerie ordinaire qui joue : il n'y aurait
  // rien de plus sur en dessous.
  jouerSonnerieEntrante(url, url === ordinaire ? null : ordinaire, ++jetonSonnerieEntrante)
}

function stopIncomingRingtone() {
  // Invalide un repli encore en vol : voir `jetonSonnerieEntrante`.
  jetonSonnerieEntrante++
  if (incomingRingtoneAudio) {
    incomingRingtoneAudio.pause()
    incomingRingtoneAudio.currentTime = 0
  }
}

function setState(patch: Partial<CallManagerState>) {
  const prevIncoming = state.incoming
  const prevRole = state.role
  state = { ...state, ...patch }
  state.peutInviter = calculerPeutInviter(state)

  if (state.incoming && !prevIncoming) {
    startIncomingRingtone(state.incoming.callerId)
  } else if (!state.incoming && prevIncoming) {
    stopIncomingRingtone()
  }

  if (state.role === "outgoing" && prevRole !== "outgoing") {
    startOutgoingRingtone()
  } else if (state.role !== "outgoing" && prevRole === "outgoing") {
    stopOutgoingRingtone()
  }

  for (const listener of stateListeners) listener()
}

export function getCallState(): CallManagerState {
  return state
}

/** Lit puis efface l'evaluation en attente — a appeler au plus une fois par appel. */
export function consumePendingRating(): string | null {
  const v = state.pendingRatingIdHist
  if (v) setState({ pendingRatingIdHist: null })
  return v
}

export function subscribeToCallState(listener: () => void): () => void {
  ensureEventSubscription()
  stateListeners.add(listener)
  return () => {
    stateListeners.delete(listener)
  }
}

/**
 * Envoie une touche au standard.
 *
 * Le clavier se verrouille jusqu'a la reponse du serveur : sur un reseau lent
 * l'utilisateur insiste, et deux appuis feraient sonner deux agents pour une
 * seule intention. Le serveur tient la meme garde de son cote — celle-ci n'est
 * que le confort qui evite d'en arriver la.
 *
 * On envoie meme une touche marquee indisponible : c'est le serveur qui dit
 * pourquoi, et son message est plus juste que tout ce qu'on devinerait ici.
 */
export function sendIvrChoice(digit: number) {
  const session = state.ivr
  if (!session || session.envoiEnCours) return
  /*
   * ⚠️ UN CENTRE VOCAL ACCEPTE UNE TOUCHE PENDANT LA LECTURE (demande du user,
   * 18/08/2026) : on passe d'un son a l'autre sans repasser par l'accueil. Un
   * centre d'appels, lui, n'accepte rien pendant qu'un agent sonne.
   */
  const peutTaper =
    session.step === "menu" || (session.vocal && session.step === "lecture")
  if (!peutTaper) return
  setState({ ivr: { ...session, envoiEnCours: true, message: null } })
  /*
   * GARDE-FOU : le pave se REVERROUILLAIT DEFINITIVEMENT si aucune reponse
   * n'arrivait.
   *
   * `envoiEnCours` ne retombe que sur une trame du serveur — sept endroits, tous
   * declenches par une reponse. Une socket qui tombe entre l'appui et la reponse,
   * une trame perdue, un serveur qui ne repond pas a cette touche-la : le
   * drapeau reste vrai POUR TOUJOURS, et le premier `return` ci-dessus refuse en
   * silence toutes les touches suivantes. L'appelant tape, retape, et le menu ne
   * bouge plus — sans message, sans indice.
   *
   * Huit secondes : au-dela, une reponse n'arrivera plus, et rendre le pave vaut
   * mieux que le garder ferme sur une promesse perdue. Si la reponse arrive
   * quand meme, elle repose le drapeau elle-meme et ce minuteur ne trouve plus
   * rien a liberer.
   */
  const idAppel = state.activeCallId
  window.setTimeout(() => {
    const courante = state.ivr
    if (!courante || !courante.envoiEnCours) return
    // Ne pas deverrouiller la session d'un AUTRE appel entre-temps.
    if (state.activeCallId !== idAppel) return
    setState({ ivr: { ...courante, envoiEnCours: false } })
  }, 8000)
  /*
   * ⚠️ ON NE COUPE RIEN SUR UN CENTRE VOCAL, et c'est ce qui rend le refus
   * indolore : si la touche est acceptee, `ivr_play` rappelle `playIvrAudio`,
   * qui coupe lui-meme ce qui jouait ; si elle est refusee, l'accueil ou le son
   * en cours n'a jamais ete interrompu. Couper d'abord laisserait un silence
   * definitif derriere un simple appui a cote.
   *
   * Sur un centre d'appels le geste reste necessaire : l'invite tournerait
   * sinon sous la musique d'attente, deux sons superposes.
   */
  if (!session.vocal) stopIvrAudio()
  sendIvrDtmf(session.callId, digit)
}

/**
 * « Retour a l'accueil » d'un centre vocal.
 *
 * Ne change RIEN localement : le serveur repond par un `ivr_menu` complet, qui
 * rebatit la session et relance l'invite. Anticiper l'etat ici ferait diverger
 * les deux si le message se perdait, et laisserait surtout un ecran sans son.
 */
export function sendIvrBackToMenu() {
  const session = state.ivr
  if (!session || !session.vocal) return
  // ⚠️ `enregistrement` DOIT passer ici aussi. La garde ne laissait entrer que
  // `lecture` : pendant qu'un appelant dicte une plainte, le bouton « Accueil »
  // etait donc INERTE, et il ne lui restait que le raccrochage pour sortir.
  //
  // Le mobile portait le MEME defaut, corrige le 20/08/2026, et le serveur
  // aussi avant lui. Une regle partagee entre TROIS bouts se corrige aux trois
  // — c'est la quatrieme fois que ce projet paie cet oubli.
  if (session.step !== "lecture" && session.step !== "enregistrement") return
  sendIvrBack(session.callId)
}

/* ----------------- Mesh + signalisation ----------------- */

/**
 * Les liaisons avec chaque pair. En SFU (07/11/2026), des pairs VIRTUELS
 * (`PairSfu`) adosses au meme moteur : la meme surface, une seule connexion.
 */
const peers = new Map<string, PeerSession | PairSfu>()

/**
 * LE MOTEUR DE L'APPEL OU DE LA REUNION EN COURS (07/11/2026) : `mesh`, le
 * systeme d'origine, ou `sfu`, le SFU de Cloudflare — fixe par le serveur
 * selon le reglage de la console. Le tete-a-tete est toujours en mesh.
 */
let moteurCourant: "mesh" | "sfu" = "mesh"
let moteurSfu: MoteurSfuWeb | null = null

/*
 * Un ensemble et non un booleen : en groupe, un pair qui vacille ne doit pas
 * effacer l'etat d'un autre qui vacille encore.
 */
const pairsEnReconnexion = new Set<string>()

/** Recalcule « Connexion faible » a partir des sessions. */
function majConnexionFaible() {
  const faible = [...peers.values()].some((p) => p.connexionFaible)
  if (faible !== state.connexionFaible) setState({ connexionFaible: faible })
}

/*
 * 🔴 PASSER EN VIDEO PENDANT UN APPEL AUDIO (06/11/2026), comme WhatsApp et
 * comme l'application de reference — jumeau de `passerEnVideo` du mobile.
 *
 * Celui qui clique ouvre sa camera, l'ajoute a la liaison et envoie une
 * nouvelle offre, precedee d'un signal `video_upgrade`. Le correspondant
 * bascule en video CAMERA COUPEE — il voit l'autre sans etre vu — et l'ecran
 * lui propose « Activer ma camera ». Rien ne s'allume chez lui sans son accord.
 *
 * ⚠️ EN TETE-A-TETE SEULEMENT : ni en groupe, ni en reunion, ni avec un
 * standard.
 */
export function peutPasserEnVideo(): boolean {
  return (
    state.activeCallId !== null &&
    state.role === "ongoing" &&
    state.callType !== "video" &&
    !state.isGroup &&
    state.ivr === null &&
    salleReunion === null &&
    peers.size === 1 &&
    localStream !== null
  )
}

/** Allume notre camera : passe l'appel en video, ou repond a celui qui l'a fait. */
export async function passerEnVideo(): Promise<void> {
  const flux = localStream
  if (!flux || state.activeCallId === null || salleReunion !== null) return
  const annoncer = state.callType !== "video"
  let piste = flux.getVideoTracks()[0]
  if (!piste) {
    let camera: MediaStream
    try {
      // La capture de la qualite choisie : `qualiteAppel` lit l'etat, la
      // video est donc annoncee d'abord.
      camera = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: contraintesVideo(qualitePourAppel(false)),
      })
    } catch {
      setState({ error: tr("call_need_mic_cam") })
      return
    }
    piste = camera.getVideoTracks()[0]
    if (!piste) return
    flux.addTrack(piste)
    for (const p of peers.values()) {
      if (annoncer) p.annoncerPassageVideo()
      await p.ajouterVideo(piste, flux)
    }
  }
  piste.enabled = true
  setState({
    callType: "video",
    camOn: true,
    passageVideoPar: null,
    audioOutput: "speaker",
    localStream: flux,
    mediaManquant: "aucun",
    error: null,
  })
  for (const p of peers.values()) p.envoyerEtatCamera(true)
}

function surPassageVideoDistant(peerId: string) {
  if (state.callType === "video" || salleReunion !== null) return
  setState({
    callType: "video",
    camOn: false,
    passageVideoPar: state.participantNames[peerId] ?? state.peerName,
    audioOutput: "speaker",
  })
  // Notre camera n'est pas ouverte : le pair voit notre avatar.
  peers.get(peerId)?.envoyerEtatCamera(false)
}

/** « Plus tard » : on regarde sans etre vu, la camera reste coupee. */
export function ignorerPassageVideo(): void {
  setState({ passageVideoPar: null })
}

/*
 * QUI PARLE, EN GROUPE ET EN REUNION (06/11/2026), comme WhatsApp — jumeau
 * de `detecteur_parole.dart` du mobile.
 *
 * Toutes les 350 ms, `audioLevel` est lu dans les statistiques : `inbound-rtp`
 * pour la voix de chaque participant, `media-source` pour notre micro. Deux
 * mesures au-dessus du seuil allument, quatre en dessous eteignent : sans ce
 * delai, l'indicateur clignoterait a chaque bruit.
 */
const SEUIL_PAROLE = 0.04
const MESURES_POUR_ALLUMER = 2
const MESURES_POUR_ETEINDRE = 4
export const ID_MOI = "moi"
let sondeParole: ReturnType<typeof setInterval> | null = null
let sondageEnCours = false
const audessus = new Map<string, number>()
const endessous = new Map<string, number>()

function demarrerSondeParole() {
  if (sondeParole !== null) return
  sondeParole = setInterval(() => void sonderParole(), 350)
}

function arreterSondeParole() {
  if (sondeParole !== null) clearInterval(sondeParole)
  sondeParole = null
  audessus.clear()
  endessous.clear()
}

function mesurerParole(id: string, niveau: number, parlent: Set<string>) {
  if (niveau >= SEUIL_PAROLE) {
    endessous.set(id, 0)
    const n = (audessus.get(id) ?? 0) + 1
    audessus.set(id, n)
    if (n >= MESURES_POUR_ALLUMER) parlent.add(id)
  } else {
    audessus.set(id, 0)
    const n = (endessous.get(id) ?? 0) + 1
    endessous.set(id, n)
    if (n >= MESURES_POUR_ETEINDRE) parlent.delete(id)
  }
}

async function sonderParole() {
  const suivi = state.isGroup || salleReunion !== null
  if (!suivi || state.activeCallId === null || peers.size === 0) {
    arreterSondeParole()
    if (state.parlent.length > 0) setState({ parlent: [] })
    return
  }
  // Plusieurs `getStats` de suite peuvent depasser l'intervalle.
  if (sondageEnCours) return
  sondageEnCours = true
  try {
    const parlent = new Set(state.parlent)
    // En SFU, une seule connexion porte la voix de tous : c'est le moteur qui
    // sait a qui appartient chaque piste recue.
    if (moteurSfu) {
      try {
        const niveaux = await moteurSfu.niveauxAudio(ID_MOI, state.micOn)
        for (const [id, niveau] of niveaux ?? []) mesurerParole(id, niveau, parlent)
      } catch {
        // Connexion en cours de fermeture.
      }
    }
    let moiLu = false
    for (const [id, session] of peers) {
      const pc = session.connexion
      if (!pc) continue
      try {
        const rapports = await pc.getStats()
        rapports.forEach((r: RTCStats & { kind?: string; audioLevel?: number }) => {
          if (r.kind !== "audio" || typeof r.audioLevel !== "number") return
          if (r.type === "inbound-rtp") mesurerParole(id, r.audioLevel, parlent)
          else if (!moiLu && r.type === "media-source") {
            // Le meme micro pour toutes les liaisons : une lecture suffit.
            mesurerParole(ID_MOI, state.micOn ? r.audioLevel : 0, parlent)
            moiLu = true
          }
        })
      } catch {
        // Liaison en cours de fermeture : absente au tour suivant.
      }
    }
    for (const id of [...parlent]) {
      if (id !== ID_MOI && !peers.has(id)) parlent.delete(id)
    }
    const liste = [...parlent].sort()
    if (liste.join() !== [...state.parlent].sort().join()) setState({ parlent: liste })
  } finally {
    sondageEnCours = false
  }
}

/** Recalcule la liste des pairs dont la camera est coupee. */
function majCamerasCoupees() {
  const coupees = [...peers.entries()]
    .filter(([, p]) => !p.cameraDistanteActive)
    .map(([id]) => id)
  setState({ camerasCoupees: coupees })
}

function marquerReconnexion(peerId: string, actif: boolean) {
  // Les reunions ont leur propre affichage : cet etat ne decrit que les appels.
  if (salleReunion !== null) return
  const avant = pairsEnReconnexion.size
  if (actif) pairsEnReconnexion.add(peerId)
  else pairsEnReconnexion.delete(peerId)
  if (pairsEnReconnexion.size === avant) return
  setState({ reconnexion: pairsEnReconnexion.size > 0 })
}

/**
 * Occupation de la salle, au-dela des connexions WebRTC.
 *
 * `peers` ne connait que les gens DEJA connectes. Pour decider si l'on est
 * seul, il faut aussi savoir qui sonne encore : sinon, inviter quelqu'un puis
 * voir partir le dernier participant raccrocherait avant meme que l'invite ait
 * eu le temps de decrocher.
 */
/** Participants dont on attend la reponse, connus par leur identifiant. */
const attendus = new Set<string>()
/**
 * Invitations lancees par NUMERO : le serveur ne nous renvoie pas d'identifiant
 * avant que la personne rejoigne, on ne peut donc que les compter. Chacune se
 * perime d'elle-meme au bout du temps de sonnerie, faute de quoi une invitation
 * restee sans reponse maintiendrait la salle ouverte indefiniment.
 */
let invitationsEnVol = 0
/**
 * Les invitations qui sonnent encore, par invite, apprises par `call_state
 * "inviting"` — chez tous les participants, pas seulement chez celui qui
 * invite (23/12/2026). Chacune s'oublie quand l'invite arrive, refuse, ou au
 * bout de 45 s, le meme delai que le serveur.
 */
const invitesSonnent = new Map<string, ReturnType<typeof setTimeout>>()
const INVITATION_SONNE_MS = 45_000

function marquerInvitation(userId: string) {
  if (!userId || userId === myUserId() || peers.has(userId)) return
  const avant = invitesSonnent.get(userId)
  if (avant) clearTimeout(avant)
  invitesSonnent.set(
    userId,
    setTimeout(() => {
      invitesSonnent.delete(userId)
      setState({})
    }, INVITATION_SONNE_MS)
  )
}

function oublierInvitation(userId: string) {
  const minuteur = invitesSonnent.get(userId)
  if (minuteur) clearTimeout(minuteur)
  invitesSonnent.delete(userId)
}

/** Reste-t-il une place ? Compte les presents et ceux qu'on fait sonner, moi compris. */
function calculerPeutInviter(s: CallManagerState): boolean {
  if (!s.activeCallId) return false
  if (s.placesMax == null) return true
  const ids = new Set<string>([...peers.keys(), ...attendus, ...invitesSonnent.keys()])
  const moi = myUserId()
  if (moi) ids.delete(moi)
  return ids.size + 1 + invitationsEnVol < s.placesMax
}
/**
 * Quelqu'un a-t-il rejoint depuis le debut de cet appel ?
 *
 * Sans cette memoire, un appel sortant serait raccroche des la premiere
 * verification : au moment ou il part, personne n'est encore connecte. La regle
 * « on raccroche quand il ne reste personne » ne vaut qu'une fois la salle
 * peuplee au moins une fois.
 */
let salleAEteHabitee = false
/** Un depart peut en preceder une arrivee de quelques centaines de millisecondes. */
/**
 * LA SONNERIE A EXPIRÉ : le répondeur prend la main, s'il y en a un.
 *
 * 🔴 L'APPEL EST TERMINÉ DANS TOUS LES CAS, et d'abord. Le laisser vivre pendant
 * qu'on enregistre ferait sonner le téléphone d'en face une minute de plus, et
 * le destinataire décrocherait sur un appelant qui parle à un répondeur.
 *
 * ⚠️ L'ACCUEIL EST DEMANDÉ AVANT DE RACCROCHER. Le serveur ne le sert qu'à
 * quelqu'un qui a un appel EN COURS ou récent vers cette personne ; demander
 * après aurait marché aussi — la fenêtre est de dix minutes — mais l'ordre
 * inverse évite d'avoir à s'en remettre à cette tolérance.
 *
 * ⚠️ PAS DE RÉPONDEUR, PAS D'ÉCRAN. On raccroche comme avant, sans rien
 * annoncer : ajouter « votre correspondant n'a pas de répondeur » allongerait un
 * appel déjà manqué d'une étape qui n'apprend rien.
 */
async function basculerVersRepondeur(callId: string): Promise<void> {
  if (repondeurTente === callId) return
  repondeurTente = callId

  /*
   * ⚠️ LE NOM EST LU MAINTENANT, avant toute attente : `hangUp` remet l'état à
   * neuf, et la feuille du répondeur porte le nom de la personne appelée.
   */
  const nom = state.peerName

  /*
   * 🔴 L'ACCUEIL EST DÉJÀ LÀ — il s'est téléchargé pendant les trente secondes
   * de sonnerie. On récupère une adresse LOCALE (`blob:`), ce qui change tout au
   * moment de jouer : aucune requête, aucune latence, aucun jeton, donc aucun
   * refus possible. C'est ce qui permet à l'accueil de se lancer TOUT SEUL au
   * lieu d'attendre un clic sur « Écouter l'accueil ».
   *
   * ⚠️ ON N'ATTEND QUE TRÈS PEU ICI : le fichier est normalement arrivé depuis
   * longtemps. Ce court délai ne couvre que le cas où le serveur a répondu au
   * ralenti — au-delà, on retombe sur l'adresse réseau, comme avant.
   */
  let accueil: { url: string } | null = null
  const precharge = await attendreAccueil(callId, ATTENTE_ACCUEIL_COURTE_MS)
  if (precharge) {
    accueil = { url: precharge }
  } else {
    try {
      accueil = await accueilDeLAppel(callId)
    } catch {
      // Réseau ou serveur muet : on raccroche simplement, comme avant.
    }
  }

  /*
   * 🐛 ON ABANDONNAIT DÈS QUE L'APPEL N'ÉTAIT PLUS « LE NÔTRE », et c'est ce qui
   * faisait que le répondeur ne paraissait PARFOIS PAS.
   *
   * Le serveur coupe lui aussi les appels sans réponse — même seuil de 30 s,
   * balayé toutes les 10 s. Il lui arrive donc de terminer l'appel pendant que
   * l'on demande l'accueil, et l'état local était alors déjà nettoyé :
   * `activeCallId` valait `null`, la condition tombait, et l'on repartait sans
   * rien dire. Le répondeur se perdait pour une poignée de millisecondes.
   *
   * ⚠️ RIEN N'EST PERDU À NE PLUS VÉRIFIER : c'est le SERVEUR qui décide, et il
   * refuse déjà de servir l'accueil d'un appel qui a été décroché. Le seul cas
   * qui reste à écarter est un AUTRE appel entre-temps — on ne pose pas une
   * feuille de répondeur par-dessus une conversation en cours.
   */
  if (state.activeCallId !== null && state.activeCallId !== callId) return

  if (accueil) {
    /*
     * 🔴 LE REPONDEUR VIT DANS L'ECRAN D'APPEL, ET RAMENE A LUI.
     *
     * Quand on ecrit pendant un appel, la fenetre se reduit en vignette. Si la
     * sonnerie expire a ce moment-la, il n'y a dans cette vignette la place ni
     * pour la barre ni pour ses boutons — et un panneau flottant pose sur la
     * discussion, essaye avant celui-ci, ne ressemblait a rien : on ne savait
     * plus qu'on etait dans un appel.
     *
     * C'est donc l'ECRAN D'APPEL qui revient, et le repondeur s'affiche dedans.
     * C'est la seule fois ou l'application s'autorise a agrandir sa fenetre sans
     * qu'on le lui demande, et c'est justifie : il y a quelque chose a FAIRE —
     * ecouter, puis parler — et une vignette ne le permet pas.
     *
     * ⚠️ `displayMode` NE SUFFIT PAS A REVENIR : le mode dit comment l'appel
     * s'affiche, pas ou l'on se trouve. Si l'on a quitte l'ecran d'appel, c'est
     * `RepondeurRetour` qui refait la navigation — un service ne navigue pas.
     */
    setState({
      repondeur: {
        // ⚠️ UNE ADRESSE `blob:` NE PASSE PAS PAR `resolveMediaUrl` : elle est
        // déjà absolue et locale, et lui accoler un jeton la rendrait illisible.
        callId,
        accueilUrl: accueil.url.startsWith("blob:")
          ? accueil.url
          : resolveMediaUrl(accueil.url),
        nom,
        absence: false,
        type: state.callType,
      },
      displayMode: "full",
    })
  }
  // L'appel peut avoir déjà été terminé par le serveur pendant la requête :
  // raccrocher à vide enverrait un second « fin d'appel » pour rien.
  if (state.activeCallId === callId) await hangUp()
}

/** Ferme l'écran du répondeur sans rien envoyer. */
export function quitterRepondeur(): void {
  // Quelques mégaoctets par appel manqué, sinon retenus pour la vie de l'onglet.
  libererAccueilAdopte()
  setState({ repondeur: null })
}

const SOLITUDE_MS = 2000
let solitudeTimer: ReturnType<typeof setTimeout> | null = null

/**
 * Reunion en cours, ou null pour un appel ordinaire.
 *
 * Le maillage WebRTC est le meme dans les deux cas — memes sessions, meme
 * negociation — mais les trames de signalisation NE LE SONT PAS : le serveur
 * tient un salon separe pour les reunions, avec son propre vocabulaire. Router
 * les offres d'une reunion dans les trames d'appel les envoyait dans un salon
 * que personne n'habitait : web et mobile pouvaient rejoindre la meme reunion
 * sans jamais se voir.
 */
let salleReunion: number | null = null

/**
 * Qui partage son ecran dans la salle, dans l'ordre ou les annonces sont
 * arrivees. La vedette revient au DERNIER encore actif ; retirer quelqu'un rend
 * donc automatiquement la vedette au precedent, au lieu de la laisser vide.
 *
 * Videe en meme temps que `salleReunion` : un reste d'une reunion precedente
 * mettrait un absent en grand des l'entree dans la suivante.
 */
let presentateurs: string[] = []
let desabonnementSalle: (() => void) | null = null
/**
 * Reinscription dans la salle apres une coupure de la socket.
 *
 * L'appartenance a une salle est portee par la SOCKET, pas par la base : le
 * serveur range les membres dans `meetingRooms`, une carte en memoire indexee
 * par connexion. Quand la socket tombe et se rouvre, la nouvelle n'est
 * inscrite NULLE PART — le client croit etre en reunion, le serveur ne le sert
 * plus, et il ne recoit plus ni signal WebRTC, ni arrivee, ni depart, ni fin.
 * La salle se fige, sans le moindre message.
 */
let desabonnementReconnexion: (() => void) | null = null
// callId -> (userId -> signaux recus avant que la session soit prete)
const signalBuffer = new Map<string, Map<string, WebrtcSignal[]>>()
let localStream: MediaStream | null = null
let iceServersCache: RTCIceServer[] | null = null
let ringTimeoutId: ReturnType<typeof setTimeout> | null = null
/**
 * Appel pour lequel le répondeur a déjà été tenté.
 *
 * ⚠️ DEUX CHEMINS Y MÈNENT — notre minuteur de sonnerie, et la fin d'appel
 * annoncée par le serveur — et ils se déclenchent à quelques millisecondes
 * l'un de l'autre. Sans ce verrou, on demanderait deux fois l'accueil et l'on
 * ouvrirait deux fois la feuille.
 */
let repondeurTente: string | null = null

/**
 * Combien de temps on accepte d'attendre l'accueil préchargé.
 *
 * ⚠️ DEUX VALEURS, POUR DEUX SITUATIONS QUI N'ONT RIEN À VOIR.
 *
 * Après trente secondes de sonnerie, le fichier est arrivé depuis longtemps :
 * ce court délai ne couvre qu'un serveur qui a répondu au ralenti.
 *
 * En mode absence, on vient de lancer l'appel : le téléchargement commence à
 * l'instant, et c'est la tonalité qui fait patienter. On accepte d'attendre
 * plus — mais pas indéfiniment, sinon un réseau lent ferait sonner une minute
 * dans le vide.
 */
const ATTENTE_ACCUEIL_COURTE_MS = 1_500
const ATTENTE_ACCUEIL_LONGUE_MS = 9_000

/**
 * Le temps minimal de tonalité avant que le répondeur ne prenne, en absence.
 *
 * 🔴 SANS LUI, L'APPEL PARAÎT CASSÉ. En mode absence le serveur répond
 * instantanément : on appuie sur « appeler » et la feuille du répondeur
 * surgit dans la seconde, sans qu'aucune sonnerie n'ait eu lieu. On ne
 * comprend pas qu'un appel a été lancé — on croit à un bug. Une seconde et
 * demie de tonalité suffit à dire « on a essayé de joindre quelqu'un ».
 */
const TONALITE_MINIMALE_MS = 1_500
let eventsUnsubscribe: (() => void) | null = null

function myUserId(): string | null {
  return getMyUserId()
}

/**
 * Nom que l'on annonce aux autres participants.
 *
 * Le repli s'affiche sur LEUR ecran, pas sur le notre : il part donc dans la
 * langue de celui qui appelle, faute de savoir celle d'en face. C'est deja
 * mieux qu'un « Utilisateur Alanya » francais pour tout le monde — dans le cas
 * courant, les deux bouts lisent la meme langue.
 */
function myDisplayName(): string {
  return loadSessionUser()?.name ?? tr("v2_alanya_user")
}

/**
 * 🔴 CETTE FONCTION A ETE RETIREE — ET IL NE FAUT PAS LA REECRIRE.
 *
 * Elle comparait les identifiants (`me < peerId`) au motif que le mobile ferait
 * de meme, en citant `webrtc_group_mesh.dart` :
 *
 *     static bool shouldOffer(String myId, String peerId) => myId.compareTo(peerId) < 0;
 *
 * ⚠️ CETTE FONCTION N'EXISTE PAS dans le depot Flutter, et n'y a jamais existe
 * sous cette forme. `webrtc_group_mesh.dart` ne DECIDE rien : il RECOIT le role
 * en parametre — `connectToPeer(String peerId, {required bool asOfferer})` — et
 * ce sont ses appelants qui tranchent, POSITIONNELLEMENT :
 *
 *  - `call_controller.dart:662` et `:760` (j'accepte, j'arrive) → asOfferer: false
 *  - `call_controller.dart:1342`  (quelqu'un arrive, j'etais la) → asOfferer: true
 *  - `meeting_controller.dart:646` (les presents, j'arrive)      → asOfferer: false
 *  - `meeting_controller.dart:671` (il entre apres moi)          → asOfferer: true
 *
 * Le raisonnement etait juste, la premisse fausse : aligner le web sur une regle
 * que le mobile n'applique pas a produit exactement la panne que ce commentaire
 * decrivait. Avec W l'identifiant du web et M celui du mobile, sur un appel
 * web → mobile (le web est deja la, le mobile arrive en decrochant) :
 *
 *  - W < M : le web offre, le mobile recoit — l'appel passe ;
 *  - W > M : le web n'offre pas (il n'est pas le plus petit) et le mobile non
 *    plus (il arrive) — AUCUNE offre, « connexion en cours » indefiniment.
 *
 * ⚠️ Le resultat est DETERMINISTE PAR PAIRE DE COMPTES : pour deux comptes
 * donnes, l'appel echoue toujours, ou reussit toujours. C'est ce qui le fait
 * passer pour un probleme de reseau. Le defaut avait deja frappe a l'identique
 * le 06/08/2026, dans l'autre sens.
 *
 * REGLE, DEFINITIVE : celui qui est DEJA dans l'appel offre a celui qui arrive.
 * Elle ne se decide pas ici mais chez l'appelant, qui SEUL sait lequel des deux
 * il est — c'est une information d'evenement, pas une propriete des identifiants.
 *
 * ⚠️ Les REUNIONS suivaient la comparaison d'UUID depuis toujours
 * (`offreReunionPour`), alors que `meeting_controller.dart` est POSITIONNEL lui
 * aussi. Elles avaient donc le meme defaut, jamais remarque faute d'avoir teste
 * la bonne paire de comptes. Elles passent a la regle positionnelle ici meme.
 *
 * On aligne le web sur le mobile et non l'inverse : le web se deploie en une
 * poussee, le parc mobile installe ne se met pas a jour sur commande.
 */

function ensureEventSubscription() {
  if (eventsUnsubscribe) return
  eventsUnsubscribe = subscribeToCallEvents(handleServerEvent)
  /*
   * LA SOCKET REVENUE SE REANNONCE DANS L'APPEL.
   *
   * Le serveur tient l'appel ouvert 45 s apres la chute d'une socket, mais il
   * ne saura qu'on est revenu que si on le dit — et c'est cette trame qui leve
   * son sursis et previent le correspondant. Sans elle, l'appel mourrait a
   * l'echeance alors que le reseau est deja de retour.
   *
   * Le meme modele que les reunions, et pour la meme raison : c'est
   * idempotent, donc l'envoyer sur une socket qui n'etait pas tombee ne coute
   * rien.
   */
  subscribeToWsConnected(() => {
    if (!state.activeCallId) return
    // Une REUNION a sa propre reprise (`meeting_join`, plus bas) : son
    // identifiant `meeting_<n>` n'est pas un appel, et le serveur le rejetait
    // a chaque reconnexion (erreur de base dans son journal, 23/12/2026).
    if (salleReunion !== null) return
    sendCallRejoin(state.activeCallId)
    // 🔴 31/10/2026 : la socket revient presque toujours parce que le reseau a
    // change. Les liaisons se relancent sans attendre que leur propre etat
    // s'en apercoive — 10 a 30 s d'image figee evitees.
    for (const p of peers.values()) p.relancerApresChangementDeReseau()
  })
  registerPageHideCleanup()
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "")
let pageHideRegistered = false

/**
 * Si l'onglet est ferme/recharge en plein appel, on previent quand meme le
 * backend (fetch keepalive survit au dechargement de la page). Sans cela,
 * l'appel reste RINGING/ONGOING en base et bloque tous les appels suivants.
 */
function registerPageHideCleanup() {
  if (pageHideRegistered || typeof window === "undefined") return
  pageHideRegistered = true
  window.addEventListener("pagehide", () => {
    const callId = state.activeCallId
    if (!callId) return
    // Une reunion n'est pas un appel : son identifiant n'existe pas dans
    // /api/calls, et la terminer n'aurait de toute facon pas de sens — on la
    // QUITTE, par le salon. La salle s'en charge en partant.
    if (salleReunion !== null) return
    const token = loadSessionToken()
    if (!token) return
    void fetch(`${API_BASE_URL}/api/calls/${callId}/end`, {
      method: "POST",
      keepalive: true,
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => undefined)
  })
}

function publishRemoteStreams() {
  const streams: Record<string, MediaStream> = {}
  for (const [peerId, session] of peers) {
    if (session.remoteStream) streams[peerId] = session.remoteStream
  }
  setState({ remoteStreams: streams })
  // Le flux distant apparait ICI, apres le decrochage : seul moment fiable pour
  // brancher la voix du correspondant sur un enregistrement deja demarre.
  brancherVoixDistanteSiPossible()
  // La conversation est etablie : le moment d'annoncer l'enregistrement.
  if (Object.keys(streams).length > 0) demanderAnnonce()
}

brancherAnnonce({
  afficher: (visible) => setState({ appelEnregistre: visible }),
  appelActif: () => state.activeCallId,
  sortie: () => state.sortieAudioId,
  demarrer: (callId, companyId) => {
    if (!state.localStream || !demarrerEnregistrement(callId, companyId, state.localStream)) return false
    brancherVoixDistanteSiPossible()
    return true
  },
})

/**
 * Branche la voix du correspondant sur l'enregistrement en cours, si sa piste
 * distante est deja la. Idempotent (la facade garde l'etat) : sans effet s'il
 * n'y a rien a enregistrer ou si c'est deja fait.
 */
function brancherVoixDistanteSiPossible() {
  if (!enregistrementEnCours()) return
  for (const session of peers.values()) {
    if (session.remoteStream && session.remoteStream.getAudioTracks().length > 0) {
      attacherVoixDistante(session.remoteStream)
      return
    }
  }
}

/**
 * Ce qu'on demande a la camera, et pourquoi ce n'est pas « true ».
 *
 * Demander `video: true` laisse le navigateur choisir, et il choisit du PAYSAGE
 * — 16/9, typiquement 1280 x 720. Or les vignettes sont en `object-fit: cover`,
 * qui agrandit l'image jusqu'a remplir le cadre et coupe ce qui depasse. Sur un
 * telephone tenu droit, un cadre presque carre recevait donc une image deux fois
 * plus large que haute : elle etait agrandie du double, et l'on ne voyait plus
 * qu'un visage en gros plan. Ce n'etait pas un zoom, c'etait du RECADRAGE.
 *
 * On demande donc une image dont la forme SUIT CELLE DE L'ECRAN. En portrait,
 * l'image arrive portrait, le recadrage devient marginal, et le cadrage retrouve
 * les epaules et l'arriere-plan. En paysage, rien ne change.
 *
 * `ideal` et non `exact` : une camera qui ne sait pas produire cette forme
 * repond au mieux plutot que d'echouer. Un `exact` refuse ferait retomber toute
 * l'entree en reunion sur la cascade « pas de camera », pour une question de
 * cadrage.
 *
 * 960 sur le grand cote, pas 1280 : dans un maillage, chacun encode son image
 * autant de fois qu'il a d'interlocuteurs. Les pixels qu'on economise ici sont
 * economises cinq fois a six participants — et personne ne regarde une vignette
 * de reunion en haute definition.
 */
function contraintesVideo(q: Preset = qualiteAppel()): MediaTrackConstraints {
  const portrait =
    typeof window !== "undefined" && window.matchMedia?.("(orientation: portrait)")?.matches
  /*
   * 🔴 LA CAPTURE DE LA QUALITE CHOISIE, ET RIEN AU-DELA (procedure du patron,
   * 01/11/2026, revue le 06/11) : 1920×1080, 1280×720 ou 854×480 a 30 images/s,
   * 640×360 a 20 images/s — voir `qualite-video.ts`. La
   * camera ne filme pas plus que ce qu'on enverra ; WebRTC baisse ensuite la
   * qualite lui-meme si le reseau faiblit. Pas de minimum : une webcam qui ne
   * sait pas faire repond au mieux plutot que d'echouer.
   */
  const largeur = portrait ? q.hauteur : q.largeur
  const hauteur = portrait ? q.largeur : q.hauteur
  return {
    facingMode: "user",
    width: { ideal: largeur, max: largeur },
    height: { ideal: hauteur, max: hauteur },
    frameRate: { ideal: q.cadence, max: q.cadence },
  }
}

/*
 * L'APERCU DE L'APPEL VIDEO ENTRANT (06/11/2026), comme WhatsApp : pendant la
 * sonnerie, on se voit deja, et l'on peut couper sa camera avant de decrocher.
 *
 * La camera ne s'ouvre QUE si ce site l'a deja obtenue : une demande
 * d'autorisation pendant que ca sonne masquerait les boutons, et un refus ici
 * n'apprendrait rien. Sans autorisation, l'ecran montre l'avatar et la camera
 * est demandee au decroche, comme avant.
 *
 * En decrochant, l'apercu DEVIENT la camera de l'appel (`acceptIncomingCall`) :
 * on n'y ajoute que le micro, sans rouvrir la camera — ce qui ferait clignoter
 * l'image et, sur certaines webcams, echouerait (deja occupee).
 *
 * `jetonApercu` ecarte une ouverture devenue inutile pendant qu'elle se faisait
 * (ecran ferme, appel refuse, double montage de React en developpement).
 */
let apercuEntrant: MediaStream | null = null
let jetonApercu = 0
let cameraEntranteActive = true

function arreterApercu(): void {
  apercuEntrant?.getTracks().forEach((t) => t.stop())
  apercuEntrant = null
}

async function cameraDejaAutorisee(): Promise<boolean> {
  try {
    const r = await navigator.permissions?.query({ name: "camera" as PermissionName })
    return r?.state === "granted"
  } catch {
    // Navigateur qui ne sait pas repondre pour la camera : pas d'apercu.
    return false
  }
}

/** Ouvre l'apercu de l'appel video qui sonne. `null` si rien a montrer. */
export async function ouvrirApercuEntrant(): Promise<MediaStream | null> {
  const jeton = ++jetonApercu
  arreterApercu()
  cameraEntranteActive = true
  const appel = state.incoming
  if (!appel || appel.callType !== "video" || !navigator.mediaDevices?.getUserMedia) return null
  if (!(await cameraDejaAutorisee())) return null
  try {
    const flux = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: contraintesVideo(qualitePourAppel(appel.isGroup)),
    })
    if (jeton !== jetonApercu || state.incoming?.callId !== appel.callId) {
      flux.getTracks().forEach((t) => t.stop())
      return null
    }
    flux.getVideoTracks().forEach((t) => {
      t.enabled = cameraEntranteActive
    })
    apercuEntrant = flux
    return flux
  } catch {
    return null
  }
}

/** Ferme l'apercu (ecran d'appel entrant ferme). Sans effet apres un decroche. */
export function fermerApercuEntrant(): void {
  jetonApercu++
  arreterApercu()
}

/** « Desactiver la video » avant de decrocher. Renvoie le nouvel etat. */
export function basculerCameraEntrante(): boolean {
  cameraEntranteActive = !cameraEntranteActive
  apercuEntrant?.getVideoTracks().forEach((t) => {
    t.enabled = cameraEntranteActive
  })
  return cameraEntranteActive
}

/** L'apercu, complete du micro. `null` (apercu arrete) si le micro est refuse. */
async function ajouterLeMicro(apercu: MediaStream): Promise<MediaStream | null> {
  try {
    const micro = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
    micro.getAudioTracks().forEach((t) => apercu.addTrack(t))
    return apercu
  } catch {
    apercu.getTracks().forEach((t) => t.stop())
    return null
  }
}

async function ensureLocalStream(
  isVideo: boolean,
  apercu: MediaStream | null = null
): Promise<MediaStream> {
  if (localStream) {
    apercu?.getTracks().forEach((t) => t.stop())
    return localStream
  }
  localStream =
    (apercu && (await ajouterLeMicro(apercu))) ||
    (await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: isVideo ? contraintesVideo() : false,
    }))
  // `mediaManquant` est remis a jour ICI, et pas seulement a l'entree en salle.
  //
  // Cette fonction est rappelee a CHAQUE pair : entre en ecoute seule, puis
  // autorise le micro depuis le cadenas du navigateur sans toucher au bouton
  // « Reessayer », l'appel suivant reussissait — les pistes partaient, la
  // moitie de la salle nous entendait — mais le drapeau restait fige sur
  // « tout ». Le bandeau continuait d'affirmer « personne ne vous entend » a
  // quelqu'un qui parlait, et le bouton du micro restait inerte puisque l'ecran
  // se regle sur ce drapeau : impossible de se couper.
  //
  // Ce qui manque se lit sur les PISTES obtenues, jamais sur ce qu'on esperait.
  const aVideo = localStream.getVideoTracks().length > 0
  setState({
    localStream,
    micOn: localStream.getAudioTracks().length > 0,
    camOn: aVideo,
    mediaManquant: isVideo && !aVideo ? "camera" : "aucun",
  })
  return localStream
}

async function loadIceServers(): Promise<RTCIceServer[]> {
  if (!iceServersCache) iceServersCache = await fetchIceServers()
  return iceServersCache
}

/**
 * Ouvre la connexion WebRTC avec un pair.
 *
 * `asOfferer` : celui qui est DEJA dans l'appel emet l'offre a celui qui arrive.
 * Regle POSITIONNELLE, identique a `webrtc_group_mesh.dart` du mobile, qui la
 * recoit lui aussi en parametre.
 *
 * ⚠️ CE PARAMETRE NE PEUT PAS ETRE REMPLACE PAR UN CALCUL LOCAL. « Suis-je
 * arrive avant lui ? » ne se lit ni dans mon identifiant ni dans le sien : c'est
 * l'EVENEMENT qui le dit, et lui seul. Le supprimer au nom d'un point de
 * decision unique a casse les appels web → mobile — voir le pave au-dessus de
 * `connectToPeer`.
 */
async function connectToPeer(peerId: string, asOfferer: boolean) {
  const cle = `${state.activeCallId}/${peerId}`
  const enCours = liaisonsEnCours.get(cle)
  if (enCours) return enCours
  if (peers.has(peerId)) return
  const liaison = ouvrirLaLiaison(peerId, asOfferer).finally(() => liaisonsEnCours.delete(cle))
  liaisonsEnCours.set(cle, liaison)
  await liaison
}

/**
 * Les liaisons en preparation (29/12/2026). Le micro et l'adresse du relais se
 * demandent AVANT d'inscrire la session dans `peers` : deux annonces du meme
 * participant dans l'intervalle ouvraient deux connexions, et la premiere,
 * oubliee, n'etait jamais fermee.
 *
 * ⚠️ LE SECOND APPELANT ATTEND LA MEME LIAISON, il ne repart pas les mains
 * vides : il tient souvent l'offre du pair, qui serait perdue sans session a qui
 * la remettre — et chacun attendrait l'autre pour toujours.
 */
const liaisonsEnCours = new Map<string, Promise<void>>()

async function ouvrirLaLiaison(peerId: string, asOfferer: boolean) {
  const me = myUserId()
  const callId = state.activeCallId
  if (!me || !callId || peerId === me) return

  // Quelqu'un entre : la salle a ete habitee, il ne l'attend plus, et le
  // minuteur de solitude n'a plus lieu d'etre. Ce point de passage est unique —
  // qu'on rejoigne un appel en cours ou qu'on voie arriver un nouveau venu.
  salleAEteHabitee = true
  nePlusAttendre(peerId)
  annulerSolitude()

  const isVideo = state.callType === "video"
  const enReunion = salleReunion !== null

  /*
   * SANS FLUX LOCAL, ON POURSUIT — DANS UNE REUNION.
   *
   * L'ECOUTE SEULE SE JOUE ICI, ET NULLE PART AILLEURS. Cette fonction posait
   * `error` et RETOURNAIT des que `getUserMedia` echouait : aucune session
   * n'etait construite, donc aucune offre, aucune reponse, et rien de recu. Le
   * participant sans micro etait pourtant inscrit dans le salon — les autres le
   * voyaient entrer — et restait dans le noir et le silence pendant que le
   * bandeau lui affirmait qu'il voyait et entendait tout le monde. Avoir leve le
   * refus d'entree sans lever ce renoncement-ci n'avait donc rien repare : ca
   * avait remplace une porte fermee par un mensonge a l'ecran.
   *
   * Une connexion sans piste a emettre RECOIT parfaitement — voir
   * `declarerLesMedias`. On construit donc la session quand meme.
   *
   * LES APPELS ORDINAIRES GARDENT L'ANCIEN COMPORTEMENT, deliberement. Leur
   * ecran ne lit pas `mediaManquant` — le champ vaut toujours « aucun » hors
   * reunion — et n'a aucun bandeau pour dire qu'on n'est pas entendu. Y ouvrir
   * l'ecoute seule installerait, dans un appel a deux ou l'autre parlerait seul
   * dans le vide, exactement le mensonge qu'on retire de la reunion. Le jour ou
   * l'ecran d'appel saura le dire, il n'y aura que cette garde a retirer.
   *
   * `error` n'est pas le signal de l'ecoute seule : c'est `mediaManquant`, pose
   * par `joinMeetingRoom`, qui le porte jusqu'a l'ecran.
   */
  let stream: MediaStream | null = null
  try {
    stream = await ensureLocalStream(isVideo)
  } catch {
    if (!enReunion) {
      setState({
        error: isVideo ? tr("call_need_mic_cam") : tr("call_need_mic"),
      })
      return
    }
  }
  const iceServers = await loadIceServers()
  // Raccroche entre-temps : la session n'aurait plus personne pour la fermer.
  if (state.activeCallId !== callId) return
  const envoyer = (signal: WebrtcSignal) =>
    salleReunion !== null
      ? sendMeetingSignal(salleReunion, peerId, signal)
      : sendCallSignal(callId, peerId, signal)

  let session: PeerSession | PairSfu
  if (moteurCourant === "sfu") {
    // SFU (07/11/2026) : un moteur pour tout l'appel, un pair virtuel par
    // participant. Le moteur se connecte au premier pair.
    if (!moteurSfu) {
      moteurSfu = new MoteurSfuWeb(
        salleReunion !== null ? `meeting:${salleReunion}` : `call:${callId}`,
        me,
        iceServers,
        () => {
          majConnexionFaible()
          publishRemoteStreams()
        },
        (actif) => {
          for (const id of peers.keys()) marquerReconnexion(id, actif)
        },
        qualiteAppel().debitMax
      )
      if (salleReunion !== null) majImagesAttendues()
    }
    session = new PairSfu(
      peerId,
      moteurSfu,
      () => stream,
      envoyer,
      surPassageVideoDistant,
      majCamerasCoupees
    )
  } else {
    session = new PeerSession(
      peerId,
      isVideo,
      asOfferer,
      stream,
      iceServers,
      envoyer,
      publishRemoteStreams,
      () => marquerReconnexion(peerId, true),
      () => marquerReconnexion(peerId, false)
    )
  }
  peers.set(peerId, session)
  // Groupe ou reunion : qui parle (06/11/2026). La sonde s'arrete d'elle-meme.
  if (state.isGroup || salleReunion !== null) demarrerSondeParole()
  await session.start()

  // Rejoue les signaux arrives avant que la session existe.
  const buffered = signalBuffer.get(callId)?.get(peerId)
  if (buffered) {
    signalBuffer.get(callId)?.delete(peerId)
    for (const signal of buffered) {
      await session.handleSignal(signal)
    }
  }
}

function annulerSolitude() {
  if (solitudeTimer) {
    clearTimeout(solitudeTimer)
    solitudeTimer = null
  }
}

/** Plus personne d'autre : ni connecte, ni en train de sonner. */
function suisJeSeul(): boolean {
  return peers.size === 0 && attendus.size === 0 && invitationsEnVol === 0
}

/**
 * Raccroche des qu'il ne reste plus qu'une personne dans la salle.
 *
 * Un appel a deux se terminait deja ainsi, mais pas un appel devenu multiple
 * par invitation : les autres partis, le dernier restait seul dans un appel
 * qui continuait de tourner, micro ouvert, sans plus personne au bout.
 *
 * Le raccrochage est differe de deux secondes, et annule si quelqu'un arrive
 * entre-temps. Ce delai couvre le transfert supervise : le correspondant
 * d'origine voit parfois partir celui qui transfere avant de voir arriver la
 * cible, et raccrocherait sur cette fraction de seconde ou la salle parait
 * vide. Il laisse aussi au serveur — qui termine l'appel des qu'il reste moins
 * de deux personnes — le temps de le faire lui-meme : dans le cas normal, son
 * `ended` arrive le premier et ce minuteur ne sert jamais.
 */
function verifierSolitude() {
  annulerSolitude()
  // Une REUNION ne se ferme pas parce qu'on y reste seul : elle a une heure, un
  // objet, et des gens qui arrivent en retard. Un appel n'a que ses deux bouts —
  // sans personne en face, il n'a plus d'objet. La regle ne vaut donc que pour
  // les appels, et la salle attend son monde.
  if (salleReunion !== null) return
  if (!salleAEteHabitee || state.activeCallId === null || !suisJeSeul()) return
  solitudeTimer = setTimeout(() => {
    solitudeTimer = null
    if (state.activeCallId !== null && suisJeSeul()) void hangUp()
  }, SOLITUDE_MS)
}

/** Une personne cesse d'etre attendue : elle a rejoint, refuse, ou disparu. */
function nePlusAttendre(userId: string) {
  if (attendus.delete(userId)) return
  // Arrivee non nominative : c'est une invitation lancee par numero qui aboutit.
  if (invitationsEnVol > 0) invitationsEnVol -= 1
}

function removePeer(peerId: string) {
  peers.get(peerId)?.close()
  peers.delete(peerId)
  majConnexionFaible()
  if (state.camerasCoupees.includes(peerId)) majCamerasCoupees()
  /*
   * Le presentateur s'en va : le serveur annonce lui-meme la fin de son partage
   * avant son depart, mais on referme aussi ici. Un serveur anterieur a ce
   * verbe, ou une trame perdue, laisserait sinon la salle en plein ecran sur un
   * flux qui n'appartient plus a personne.
   *
   * On le retire de la LISTE des presentateurs et pas seulement de la vedette.
   * L'y laisser le faisait revenir en grand cadre — absent, et sur son dernier
   * cadre fige — des que le presentateur SUIVANT s'arretait : la vedette est
   * « le dernier encore actif » de cette liste, et son depart ne l'en effacait
   * pas. Recalculer la vedette rend du meme coup le grand cadre a celui qui
   * presente encore, au lieu de le refermer sur tout le monde.
   */
  const rang = presentateurs.indexOf(peerId)
  if (rang !== -1) {
    presentateurs.splice(rang, 1)
    setState({ partageParPeerId: presentateurs[presentateurs.length - 1] ?? null })
  } else if (state.partageParPeerId === peerId) {
    setState({ partageParPeerId: null })
  }
  publishRemoteStreams()
}

function stopMesh() {
  for (const session of peers.values()) session.close()
  peers.clear()
  moteurSfu?.fermer()
  moteurSfu = null
  localStream?.getTracks().forEach((track) => track.stop())
  localStream = null
  // La piste d'ecran vit dans `localStream` et vient donc d'etre arretee ; ce
  // qu'on oublie ici, c'est la memoire du partage. Sans cette remise, la camera
  // notee avant la presentation serait rouverte au beau milieu de l'appel
  // SUIVANT, et `partageParMoi` — remis a faux par `initialState` — ne
  // correspondrait plus a ces variables restees pleines.
  pisteEcran = null
  cameraAvantPartage = null
  // Une demande d'arret mise en attente n'a plus d'objet : la laisser vraie
  // ferait avorter le PROCHAIN partage des la fin de son installation.
  arretEcranDemandePendantInstallation = false
}

function clearCall(markEnded: boolean) {
  arreterSondeParole()
  /*
   * ⚠️ LE PRÉCHARGEMENT S'ARRÊTE ICI, et c'est sans danger pour la feuille du
   * répondeur : `attendreAccueil` lui a déjà transféré l'adresse, qui ne dépend
   * plus de ce téléchargement. Ce qu'on annule, c'est un fichier que plus
   * personne n'entendra — on décroche, on raccroche — et qu'on paierait pour
   * rien sur un forfait mobile.
   */
  annulerPrechargement()
  if (ringTimeoutId) {
    clearTimeout(ringTimeoutId)
    ringTimeoutId = null
  }
  // Un transfert ne survit pas a l'appel qu'il concernait : sans cette remise,
  // l'appel suivant partirait des l'arrivee du premier participant.
  // (transferPending repart a faux avec initialState.)
  cibleDuTransfert = null
  moteurCourant = "mesh"
  if (desabonnementSalle) {
    desabonnementSalle()
    desabonnementSalle = null
  }
  if (desabonnementReconnexion) {
    desabonnementReconnexion()
    desabonnementReconnexion = null
  }
  salleReunion = null
  garderEcranAllume(false)
  arreterControleSalle()
  presentateurs = []
  annulerSolitude()
  attendus.clear()
  invitationsEnVol = 0
  for (const minuteur of invitesSonnent.values()) clearTimeout(minuteur)
  invitesSonnent.clear()
  salleAEteHabitee = false
  // ⚠️ AVANT `stopMesh()` : l'arret des `MediaRecorder` doit etre declenche
  // pendant que les pistes sont encore vivantes, sinon le dernier morceau se
  // perd. `arreterEtDeposer` appelle `.stop()` de facon synchrone avant son
  // premier `await`, donc avant que `stopMesh` ne coupe les pistes juste apres.
  // Volontairement NON attendu : le depot se poursuit seul, l'appel est fini.
  void arreterEtDeposer()
  oublierAnnonce()
  stopMesh()
  stopOutgoingRingtone()
  stopIncomingRingtone()
  // Le standard meurt avec l'appel. Ce nettoyage etant le point de passage de
  // TOUTES les fins d'appel, c'est le seul endroit ou l'oubli est impossible.
  stopIvrAudio()
  const ended = markEnded && (state.activeCallId !== null || state.role !== null)
  state = {
    ...initialState(),
    endedAt: ended ? Date.now() : null,
    error: state.error,
    pendingRatingIdHist: state.pendingRatingIdHist,
    // ⚠️ PRÉSERVÉ, comme `endedAt` : l'appel est fini, l'écran ne l'est pas.
    // C'est ce qui permet de raccrocher proprement — donc de faire taire le
    // téléphone d'en face — tout en laissant l'appelant enregistrer.
    repondeur: state.repondeur,
  }
  for (const listener of stateListeners) listener()
}

function bufferSignal(callId: string, from: string, signal: WebrtcSignal) {
  if (!signalBuffer.has(callId)) signalBuffer.set(callId, new Map())
  const byPeer = signalBuffer.get(callId)!
  if (!byPeer.has(from)) byPeer.set(from, [])
  byPeer.get(from)!.push(signal)
}

async function flushBufferedSignals(callId: string) {
  const byPeer = signalBuffer.get(callId)
  if (!byPeer) return
  signalBuffer.delete(callId)
  for (const [from, signals] of byPeer) {
    const session = peers.get(from)
    if (!session) {
      // Le pair n'est pas encore connecte : re-bufferise.
      for (const signal of signals) bufferSignal(callId, from, signal)
      continue
    }
    for (const signal of signals) await session.handleSignal(signal)
  }
}

/* ----------------- Evenements serveur ----------------- */

async function onPeerJoined(userId: string, displayName: string | null) {
  const me = myUserId()
  if (!userId || userId === me) return

  setState({
    participantNames: {
      ...state.participantNames,
      [userId]: displayName?.trim() || state.participantNames[userId] || tr("participant"),
    },
    role: state.role === "outgoing" ? "ongoing" : state.role,
    progress: "ongoing",
  })
  if (ringTimeoutId) {
    clearTimeout(ringTimeoutId)
    ringTimeoutId = null
  }
  // Nous sommes DEJA dans l'appel, ce pair vient d'arriver : nous offrons.
  // En 1-a-1 cet evenement est le decrochage de l'appele, et c'est donc
  // l'appelant qui offre — le chemin direct, celui qui a toujours marche.
  await connectToPeer(userId, true)
  oublierInvitation(userId)
  // Le pair compte desormais parmi les presents : le bouton « Inviter » suit.
  setState({})
  demanderAnnonce(true)
  if (state.activeCallId) await flushBufferedSignals(state.activeCallId)
}

async function handleServerEvent(event: CallServerEvent) {
  // Groupe ou reunion en SFU (07/11/2026) : un participant vient de publier
  // ses pistes, on va les chercher. Le moteur ignore une autre salle.
  if (event.type === "sfu_pistes") {
    await moteurSfu?.surPistes(event as Record<string, unknown>)
    return
  }
  if (event.type === "incoming_call") {
    const callId = String(event.callId ?? "")
    if (!callId) return
    // Deja en appel : on laisse sonner cote serveur sans interrompre l'appel courant.
    if (state.activeCallId || state.incoming) return

    const convId = (event.convId as string | null) ?? null
    const callerAvatarUrl = (event.callerAvatarUrl as string | null) ?? null

    setState({
      incoming: {
        callId,
        convId,
        callType: event.callType === "VIDEO" ? "video" : "audio",
        callerId: String(event.callerId ?? ""),
        /*
         * 🔴 LE NOM QUE J'AI DONNÉ À CET APPELANT L'EMPORTE (18/10/2026) :
         * « quand tu m'appelles, c'est ce nom-là ». Le serveur envoie le nom du
         * profil ; le registre local le remplace s'il connaît mieux.
         */
        callerName: nomPour(
          String(event.callerId ?? "") || null,
          String(event.callerName ?? tr("call")),
        ),
        callerAvatarUrl,
        isGroup: Boolean(event.isGroup),
        groupName: (event.groupName as string | null) ?? null,
        memberCount: Number(event.memberCount ?? 2),
        ivrFromId: (event.ivrFromId as string | null) ?? null,
        moteur: event.moteur === "sfu" ? "sfu" : "mesh",
      },
      endedAt: null,
      // 🐛 SANS CETTE REMISE A ZERO, L'ECRAN DU REPONDEUR DE L'APPEL
      // PRECEDENT REPARAISSAIT PAR-DESSUS LE NOUVEL APPEL. Il survit
      // volontairement au nettoyage de fin — c'est ce qui permet
      // d'enregistrer apres avoir raccroche — mais rien ne l'effacait
      // ensuite : il attendait le prochain appel pour se montrer.
      repondeur: null,
      error: null,
    })
    // Le destinataire a effectivement l'application ouverte : l'appelant peut
    // passer de « Sonnerie » à « En train de sonner ».
    sendCallState(callId, "ringing", myUserId() ?? undefined, myDisplayName())

    // Photo de l'appelant absente de l'evenement (backend anterieur au commit
    // qui la propage) : on la retrouve via la conversation liee.
    if (!callerAvatarUrl) {
      void conversationAvatar(convId).then((avatar) => {
        if (!avatar) return
        const current: IncomingCallInfo | null = state.incoming
        if (!current || current.callId !== callId || current.callerAvatarUrl) return
        setState({ incoming: { ...current, callerAvatarUrl: avatar } })
      })
    }
    return
  }

  /*
   * MODE ABSENCE — le serveur répond l'accueil À LA PLACE de la sonnerie.
   *
   * 🔴 PERSONNE N'A SONNÉ, ET PERSONNE NE SONNERA. Le destinataire a posé une
   * absence ; le serveur ne lui a pas envoyé l'appel et nous renvoie son message
   * d'accueil. Il n'y a donc rien à attendre, rien à raccrocher : on passe
   * directement au répondeur.
   *
   * Jumeau exact d'`ivr_menu` juste en dessous — même forme, même raison d'être :
   * le serveur répond quelque chose au lieu de faire sonner.
   */
  if (event.type === "repondeur_direct") {
    const callId = String(event.callId ?? "")
    if (!callId || callId !== state.activeCallId) return

    // ⚠️ COUPER LE MINUTEUR DE SONNERIE : armé pour trente secondes d'attente
    // qui n'auront pas lieu, il raccrocherait en plein milieu de l'accueil.
    if (ringTimeoutId) {
      clearTimeout(ringTimeoutId)
      ringTimeoutId = null
    }
    /*
     * ⚠️ ON NE COUPE PAS LA TONALITÉ ICI — c'est `jouerAccueil` qui la remplace
     * en changeant sa source. La couper d'abord rendrait la main au navigateur
     * entre deux sons, et c'est précisément dans cet intervalle qu'une
     * permission de lecture se perd.
     */
    // Ce chemin-ci a déjà servi le répondeur : le minuteur, s'il repartait,
    // n'aurait plus rien à faire.
    repondeurTente = callId

    const accueil = (event.accueil ?? null) as {
      url?: string
      /** L'adresse fixe du bucket ouvert, quand l'accueil y est. Voir `prechargement-accueil`. */
      urlPublique?: string | null
    } | null
    if (!accueil?.url) {
      // Sans accueil il n'y a rien à jouer ni à proposer. On termine l'appel
      // comme un appel manqué ordinaire plutôt que d'ouvrir une feuille vide.
      void hangUp()
      return
    }

    /*
     * 🔴 LA TONALITÉ JOUE D'ABORD, ET LE RÉPONDEUR PREND ENSUITE.
     *
     * En mode absence — durée fixe ou plage programmée — le serveur répond
     * INSTANTANÉMENT : sans ce délai, on appuyait sur « appeler » et la feuille
     * du répondeur surgissait dans la seconde, sans qu'aucune sonnerie n'ait eu
     * lieu. On ne comprenait pas qu'un appel avait été lancé ; on croyait à un
     * défaut de l'application.
     *
     * Le téléphone d'en face reste silencieux — c'est ce que la personne a
     * demandé — mais l'APPELANT, lui, entend ce qu'il entend toujours quand il
     * appelle. Et pendant qu'il l'entend, L'ACCUEIL SE TÉLÉCHARGE : quand la
     * tonalité s'arrête, le fichier est là, et il se joue TOUT SEUL.
     *
     * ⚠️ DEUX BORNES, ET CHACUNE A SA RAISON. Un plancher, sinon la tonalité
     * clignote et l'on n'a rien entendu. Un plafond, sinon un réseau lent
     * ferait sonner une minute dans le vide pour un appel qui n'aboutira pas.
     */
    demarrerPrechargement(callId, accueil.url, accueil.urlPublique)

    const nomAffiche = String(event.peerName ?? state.peerName ?? tr("call"))
    const typeAppel = event.callType === "VIDEO" ? "video" : "audio"
    const urlReseau = accueil.url
    const depart = Date.now()

    void (async () => {
      const local = await attendreAccueil(callId, ATTENTE_ACCUEIL_LONGUE_MS)
      const reste = TONALITE_MINIMALE_MS - (Date.now() - depart)
      if (reste > 0) await new Promise((r) => setTimeout(r, reste))

      // L'appel a pu être raccroché pendant la tonalité : on ne pose pas une
      // feuille de répondeur sur un écran qu'on vient de quitter.
      if (state.activeCallId !== null && state.activeCallId !== callId) return

      setState({
        repondeur: {
          callId,
          // ⚠️ UNE ADRESSE `blob:` EST DÉJÀ ABSOLUE ET LOCALE : lui accoler un
          // jeton la rendrait illisible. Sans préchargement, on retombe sur
          // l'adresse réseau, exactement comme avant.
          accueilUrl: local ?? resolveMediaUrl(urlReseau),
          nom: nomAffiche,
          absence: true,
          type: typeAppel,
        },
        displayMode: "full",
      })
      /*
       * 🐛 L'APPEL RESTAIT « EN TRAIN DE SONNER » POUR TOUJOURS.
       *
       * Personne n'a sonné et personne ne décrochera : il n'y a plus d'appel.
       * Mais l'état local continuait de dire le contraire — et le minuteur
       * venant d'être coupé, plus rien ne devait y mettre fin. Fermer la feuille
       * laissait devant un écran qui sonnait dans le vide, sans aucune sortie.
       *
       * ⚠️ `hangUp` NE FERME PAS LA FEUILLE : `clearCall` reporte `repondeur`
       * tel quel, pour qu'on puisse enregistrer APRÈS la fin de l'appel.
       */
      void hangUp()
    })()
    return
  }

  if (event.type === "ivr_menu") {
    // Le serveur repond « voici le menu » au lieu de faire sonner : ce numero
    // etait un centre d'appels. Le client ne l'avait pas demande et n'a aucun
    // controle a faire avant d'appeler — c'est le serveur qui decide.
    const callId = String(event.callId ?? "")
    if (!callId || callId !== state.activeCallId) return
    // ⚠️ COUPER LE MINUTEUR DE SONNERIE. Il est arme pour un appel que personne
    // ne decroche ; laisse en place, il raccroche l'appelant en plein milieu de
    // son choix.
    if (ringTimeoutId) {
      clearTimeout(ringTimeoutId)
      ringTimeoutId = null
    }
    // Le bip d'attente sortant n'a plus lieu d'etre : personne ne sonne.
    stopOutgoingRingtone()

    const session: IvrSession = {
      callId,
      centerId: String(event.centerId ?? ""),
      centerName: String(event.centerName ?? state.peerName ?? tr("v2_call_center")),
      centerNumber: (event.centerNumber as string | null) ?? null,
      promptUrl: (event.promptUrl as string | null) ?? null,
      // Retenues des maintenant : elles ne serviront qu'en cas de service
      // occupe, mais les recevoir tot laisse le navigateur les mettre en cache.
      queueUrls: Array.isArray(event.queueUrls) ? event.queueUrls.map(String) : [],
      holdUrl: (event.holdUrl as string | null) ?? null,
      options: parseIvrOptions(event.options),
      // ⚠️ CE MESSAGE ARRIVE AUSSI AU RETOUR A L'ACCUEIL d'un centre vocal : le
      // serveur y repond en renvoyant `ivr_menu` plutot qu'en inventant un
      // message dedie. Session neuve et invite relancee sont exactement ce
      // qu'on veut alors.
      vocal: event.mode === "vocal",
      step: "menu",
      titreEnLecture: null,
      toucheEnLecture: null,
      bipEnregistrementUrl: null,
      plainteMaxMs: 3 * 60 * 1000,
      serviceChoisi: null,
      nomServiceChoisi: null,
      message: null,
      envoiEnCours: false,
    }
    setState({
      ivr: session,
      peerName: session.centerName,
      peerAvatarUrl: (event.centerAvatarUrl as string | null) ?? state.peerAvatarUrl,
    })
    // ⚠️ `promptLoop` VIENT DU SERVEUR, il n'est plus decide ici. Il valait
    // `true` depuis toujours cote serveur, et le mobile le respectait : le web
    // etait le seul a jouer l'invite une fois. Divergence sans consequence
    // visible jusqu'ici (aucune interface web n'affiche de standard), mais un
    // centre vocal dont l'accueil s'arrete au bout d'un tour laisserait un
    // ecran muet sans rien pour l'expliquer.
    if (session.promptUrl) playIvrAudio(session.promptUrl, event.promptLoop !== false)
    return
  }

  if (event.type === "ivr_record") {
    /*
     * Touche 0 d'un centre vocal : l'appelant va dicter une plainte.
     *
     * ⚠️ ON NE DEMARRE PAS LE MICRO ICI. Le serveur donne le depart ; c'est le
     * composant d'enregistrement qui enchaine, bip d'abord et micro ensuite,
     * parce que lui seul sait quand la lecture se termine. Le serveur ne
     * connait ni la duree du fichier ni le temps de mise en cache.
     *
     * Meme decoupage que sur mobile, volontairement : les deux clients doivent
     * se comporter pareil devant le meme evenement.
     */
    const session = state.ivr
    if (!session || String(event.callId ?? "") !== session.callId) return
    const borne = typeof event.maxMs === "number" ? event.maxMs : 0
    setState({
      ivr: {
        ...session,
        step: "enregistrement",
        toucheEnLecture: null,
        titreEnLecture: null,
        bipEnregistrementUrl: (event.bipUrl as string | null) ?? null,
        plainteMaxMs: borne > 0 ? borne : session.plainteMaxMs,
        message: null,
        envoiEnCours: false,
      },
    })
    // Coupe l'invite d'accueil, qui tourne en boucle : sans cela elle
    // couvrirait le bip puis la voix de l'appelant.
    stopIvrAudio()
    return
  }

  if (event.type === "ivr_play") {
    // Centre vocal : la touche ne fait sonner personne, elle joue un son.
    const session = state.ivr
    if (!session || String(event.callId ?? "") !== session.callId) return
    const url = (event.audioUrl as string | null) ?? null
    if (!url) return
    const digit = typeof event.digit === "number" ? event.digit : null
    setState({
      ivr: {
        ...session,
        step: "lecture",
        toucheEnLecture: digit,
        // `nomService` d'abord, `label` en repli — le second est le nom du
        // centre vocal, que le serveur envoie pour les touches sans titre.
        titreEnLecture: texteOuNull(event.nomService) ?? ((event.label as string | null) ?? null),
        message: null,
        envoiEnCours: false,
      },
    })
    // EN BOUCLE, et la regle vient du SERVEUR (`loop`) plutot que d'etre ecrite
    // ici : la changer ne demandera aucun deploiement du client.
    playIvrAudio(url, event.loop !== false)
    return
  }

  if (event.type === "ivr_hold") {
    const session = state.ivr
    if (!session || String(event.callId ?? "") !== session.callId) return
    setState({
      ivr: {
        ...session,
        step: "attente",
        serviceChoisi: (event.label as string | null) ?? null,
        nomServiceChoisi: texteOuNull(event.nomService),
        message: null,
        envoiEnCours: false,
      },
    })
    // L'URL est arrivee des `ivr_menu` : le navigateur a eu toute la duree de
    // l'invite pour la mettre en cache, la musique demarre donc a l'instant de
    // l'appui au lieu de laisser trois secondes de silence.
    const hold = (event.holdUrl as string | null) ?? session.holdUrl
    if (hold) playIvrAudio(hold, true)
    return
  }

  if (event.type === "ivr_error") {
    const callId = String(event.callId ?? "")
    const retry = event.retry === true
    const message = String(event.message ?? tr("ivr_failed"))

    /*
     * ⚠️ UN REFUS QUI NE CHANGE RIEN NE DOIT RIEN COUPER (centre vocal).
     *
     * Une touche invalide ou indisponible laisse le serveur EXACTEMENT ou il
     * etait — au menu, ou en train de jouer un son. Couper l'audio et repasser
     * au menu comme pour un centre d'appels arreterait le son pour une touche
     * qui n'a rien lance, et afficherait une etape que le serveur ne partage
     * pas. `retry: false` reste une vraie fin, traitee comme partout ailleurs.
     */
    const enCours = state.ivr
    const refusSansEffet =
      enCours !== null && enCours.vocal && retry && callId === enCours.callId
    if (!refusSansEffet) stopIvrAudio()

    const session = state.ivr
    if (refusSansEffet && session) {
      const maj = parseIvrOptions(event.options)
      setState({
        ivr: {
          ...session,
          options: maj.length > 0 ? maj : session.options,
          message,
          envoiEnCours: false,
        },
      })
      return
    }
    if (!session || callId !== session.callId) {
      // Refus AVANT toute session : le centre n'a aucun service joignable.
      setState({ error: message })
      void hangUp()
      return
    }
    const options = parseIvrOptions(event.options)
    setState({
      ivr: {
        ...session,
        options: options.length > 0 ? options : session.options,
        message,
        envoiEnCours: false,
        // Un agent occupe, absent ou qui refuse ne raccroche PAS au nez de
        // l'appelant : il revient au menu et choisit un autre service.
        step: retry ? "menu" : session.step,
        serviceChoisi: retry ? null : session.serviceChoisi,
      },
    })
    if (retry) {
      /*
       * TOUS LES AGENTS SONT OCCUPES : on fait patienter au lieu de se taire.
       *
       * Le serveur renvoie ici la liste `vocal_attente`. Le mobile la joue
       * depuis toujours ; le web restait muet — meme serveur, meme charge, deux
       * experiences opposees, et un silence qu'on prend pour un appel coupe.
       *
       * `stopIvrAudio` a deja ete appele plus haut (le refus n'est pas « sans
       * effet » ici), la liste part donc sur un element libre. On ne joue PAS
       * en plus le `holdUrl` de la meme charge : ce serait deux sons
       * superposes.
       */
      const file = Array.isArray(event.queueUrls)
        ? event.queueUrls.map(String)
        : session.queueUrls
      if (String(event.code ?? "") === "busy" && file.length > 0) {
        playIvrQueueList(file, true)
      }
      return
    }
    // Fin sans retour possible. Le message reste affiche : le serveur n'envoie
    // volontairement AUCUN `call_ended` avec, sinon l'ecran se fermerait dans la
    // meme milliseconde et le texte serait illisible.
    setTimeout(() => {
      if (state.ivr?.callId === callId) void hangUp()
    }, 4000)
    return
  }

  if (event.type === "queue_rating_available") {
    // Envoye par le serveur a la cloture d'un appel passe par un centre (voir
    // `handleCallState` de ws-server.mjs), une fois que l'appel a reellement
    // atteint un agent. On le garde sans condition sur l'appel actif — voir
    // la doc du champ dans `CallManagerState`.
    const idHist = event.idHist ? String(event.idHist) : null
    if (idHist) setState({ pendingRatingIdHist: idHist })
    return
  }

  if (event.type === "call_signal") {
    const callId = String(event.callId ?? "")
    const from = String(event.from ?? "")
    const signal = event.signal as WebrtcSignal | undefined
    if (!callId || !from || !signal || typeof signal !== "object") return

    if (callId !== state.activeCallId) {
      bufferSignal(callId, from, signal)
      return
    }
    const session = peers.get(from)
    if (session) {
      await session.handleSignal(signal)
    } else {
      bufferSignal(callId, from, signal)
    }
    return
  }

  if (event.type === "call_invite_result") {
    // Invitation refusee par le serveur (appel complet, numero introuvable…) :
    // la place reservee se libere, et on le dit. Le transfert a son propre
    // suivi.
    if (event.ok !== true && !state.transferPending && state.activeCallId) {
      if (invitationsEnVol > 0) invitationsEnVol -= 1
      setState({
        error:
          event.reason === "CALL_FULL"
            ? tr("call_limit", { n: state.placesMax ?? 3 })
            : tr("a2_invite_failed"),
      })
    }
    return
  }

  if (event.type === "call_recording") {
    await surAnnonceEnregistrement(String(event.callId ?? ""), String(event.action ?? ""))
    return
  }

  if (event.type === "call_state") {
    const callId = String(event.callId ?? "")
    const callState = String(event.state ?? "")
    const fromUserId = event.from ? String(event.from) : null
    const userId = event.userId ? String(event.userId) : fromUserId
    const displayName = (event.displayName as string | null) ?? null
    const me = myUserId()
    if (!callId) return

    if (callState === "reconnecting" || callState === "resumed") {
      // Le pair a perdu (ou retrouve) sa socket. C'est le serveur qui le dit,
      // et lui seul peut le savoir : une socket tombee ne coupe pas forcement
      // le media tout de suite, l'ecran doit pourtant le montrer.
      const pair = String(event.userId ?? event.from ?? "")
      if (pair && pair !== myUserId() && callId === state.activeCallId) {
        marquerReconnexion(pair, callState === "reconnecting")
      }
      return
    }

    if (callState === "ringing") {
      if (userId !== me && callId === state.activeCallId && state.role === "outgoing") {
        setState({ progress: "ringing" })
      }
      return
    }

    if (callState === "inviting") {
      // Le serveur nous apprend QUI vient d'etre invite. Sans cela, un transfert
      // ne saurait pas reconnaitre sa cible parmi les arrivants.
      if (state.transferPending && userId && userId !== me) {
        cibleDuTransfert = userId
      }
      // Une place est prise, chez tout le monde (trois personnes au plus).
      if (userId && callId === state.activeCallId) {
        marquerInvitation(userId)
        setState({})
      }
      return
    }

    if (callState === "joined" || callState === "accepted") {
      // Un autre appareil connecté au même compte a décroché : il faut arrêter
      // la sonnerie locale, mais surtout ne jamais terminer l'appel serveur.
      if (userId === me) {
        if (callId === state.incoming?.callId) setState({ incoming: null })
        return
      }
      // Transfert supervise : la cible a rejoint, on peut partir. L'appel
      // continue entre le correspondant d'origine et elle.
      if (state.transferPending && userId && userId === cibleDuTransfert) {
        if (callId === state.activeCallId) {
          await acheverLeTransfert(callId)
          return
        }
      }
      // Standard : quelqu'un a decroche. La session n'a plus de raison d'etre,
      // l'ecran redevient un ecran d'appel ordinaire — au nom du CENTRE. Le
      // serveur a reecrit `userId` pour nous : le pair qu'on s'apprete a
      // connecter est le centre, jamais l'agent.
      if (state.ivr && callId === state.ivr.callId) {
        stopIvrAudio()
        setState({ ivr: null })
      }
      if (callId === state.activeCallId || callId === state.incoming?.callId) {
        await onPeerJoined(userId ?? "", displayName)
      }
      return
    }

    if (callState === "left" || callState === "declined") {
      // L'invite refuse ou part : sa place se libere.
      if (userId && userId !== me && invitesSonnent.has(userId)) {
        oublierInvitation(userId)
        setState({})
      }
      // Notre identifiant : soit notre propre depart, soit un autre appareil du
      // meme compte qui vient de refuser pendant que l'on sonne ici.
      if (userId === me) {
        if (callId === state.incoming?.callId) setState({ incoming: null })
        return
      }
      // La cible du transfert refuse : on annule et on reste dans l'appel,
      // plutot que de partir en laissant le correspondant seul.
      if (callState === "declined" && state.transferPending && userId === cibleDuTransfert) {
        cibleDuTransfert = null
        setState({ transferPending: false, error: tr("v2_transfer_declined") })
        return
      }
      if (callId === state.activeCallId && userId) {
        removePeer(userId)
        nePlusAttendre(userId)
        // Une place se libere : le bouton « Inviter » revient.
        setState({})
        // Meme regle a deux comme a dix : on ne reste pas seul dans une salle.
        verifierSolitude()
      }
      return
    }

    if (callState === "rejected" || callState === "ended") {
      if (fromUserId === me) {
        // Echo de notre propre raccrochage — sauf si un autre appareil du meme
        // compte a refuse l'appel qui sonne encore ici.
        if (callId === state.incoming?.callId && callId !== state.activeCallId) {
          setState({ incoming: null })
        }
        return
      }
      const isOurCall =
        callId === state.activeCallId ||
        callId === state.incoming?.callId ||
        (state.activeCallId === null && state.role !== null)
      if (isOurCall) {
        /*
         * 🔴 LE RÉPONDEUR PEUT ARRIVER PAR ICI, et pas seulement par notre
         * minuteur de sonnerie. Le serveur coupe les appels sans réponse au même
         * seuil que nous, et gagne parfois la course : l'écran se fermait alors
         * sans que rien ne soit proposé, une fois sur plusieurs et sans raison
         * visible. C'est le défaut « des fois ça ne s'affiche pas ».
         *
         * ⚠️ « ended » SEULEMENT, JAMAIS « rejected ». Refuser un appel est un
         * geste délibéré : proposer d'y laisser un message le contredirait.
         *
         * ⚠️ ET SEULEMENT SI ÇA SONNAIT ENCORE (`role === "outgoing"`) : une
         * conversation qui a eu lieu n'appelle aucun répondeur.
         */
        const sansReponse =
          callState === "ended" && state.role === "outgoing" && callId === state.activeCallId
        signalBuffer.delete(callId)
        clearCall(true)
        if (sansReponse) void basculerVersRepondeur(callId)
      }
    }
  }
}

/* ----------------- Actions publiques ----------------- */

export function isCallBusy(): boolean {
  return state.activeCallId !== null || state.incoming !== null || state.role !== null
}

/**
 * Termine cote serveur les appels fantomes (RINGING/ONGOING) laisses par un
 * onglet ferme ou recharge en plein appel : sans cela, le backend repond
 * "Vous etes deja en appel" (409 BUSY) indefiniment.
 */
async function endStaleServerCalls(): Promise<void> {
  let staleIds: string[] = []
  try {
    staleIds = await listActiveCallIds()
  } catch {
    return
  }
  for (const callId of staleIds) {
    try {
      await endCallRest(callId)
      sendCallState(callId, "ended", myUserId() ?? undefined, myDisplayName())
    } catch {
      // deja termine cote serveur : tant mieux
    }
  }
}

/**
 * Demarre un appel sortant dans une conversation.
 * Renvoie l'id de l'appel cree (RINGING cote backend).
 */
/*
 * 🔴 L'ECRAN D'APPEL S'OUVRE AVANT LA REPONSE DU SERVEUR (06/11/2026), comme
 * WhatsApp et comme l'application de reference — voir `lancerAppel`.
 *
 * Il s'ouvrait apres `createPrivateChat`, `startCallRest` puis l'acces au
 * micro et a la camera : plusieurs secondes sans rien a l'ecran apres le clic,
 * davantage quand le navigateur demandait l'autorisation.
 *
 * Raccrocher pendant la preparation ne peut rien terminer cote serveur —
 * l'appel n'existe pas encore : `preparationAbandonnee` le note, et
 * `startOutgoingCall` termine l'appel des sa creation, sans le faire sonner.
 */
let preparationAbandonnee = false

/** L'utilisateur a raccroche pendant la preparation : rien a afficher. */
export class AppelAbandonne extends Error {}

/** Ouvre l'appel cote ecran, avant toute requete. Faux si un appel occupe deja la page. */
export function preparerAppelSortant(
  type: CallType,
  titre: string,
  avatarUrl: string | null
): boolean {
  if (state.incoming || state.activeCallId !== null || state.role !== null) return false
  preparationAbandonnee = false
  setState({
    preparation: true,
    peerName: titre,
    peerAvatarUrl: avatarUrl,
    callType: type,
    role: "outgoing",
    progress: null,
    isInitiator: true,
    endedAt: null,
    error: null,
    repondeur: null,
    displayMode: "full",
  })
  return true
}

export function appelEnPreparation(): boolean {
  return state.preparation
}

/** La preparation a echoue (conversation ou appel refuses) : l'ecran se ferme. */
export function annulerPreparation(): void {
  if (!state.preparation) return
  preparationAbandonnee = false
  clearCall(true)
}

export async function startOutgoingCall(
  convId: string,
  type: CallType,
  title: string
): Promise<string> {
  ensureEventSubscription()

  // Un appel entrant sonne a l'ecran : l'utilisateur doit d'abord repondre.
  if (state.incoming) {
    throw new Error(tr("call_answer_incoming_first"))
  }
  // Ecran deja ouvert par `preparerAppelSortant` : c'est NOTRE preparation qui
  // occupe la page, elle ne doit pas se raccrocher elle-meme.
  if (!state.preparation && (state.activeCallId !== null || state.role !== null)) {
    await hangUp()
  }

  let started
  try {
    started = await startCallRest(convId, type)
  } catch (err) {
    // 409 BUSY = appel fantome cote serveur (onglet ferme en plein appel) :
    // on nettoie puis on retente une fois.
    if (err instanceof ApiError && err.status === 409) {
      await endStaleServerCalls()
      try {
        started = await startCallRest(convId, type)
      } catch (retryError) {
        if (retryError instanceof ApiError && retryError.status === 409) {
          throw new Error(tr("call_busy_detail"))
        }
        throw retryError
      }
    } else {
      throw err
    }
  }
  if (preparationAbandonnee) {
    // Raccroche pendant que le serveur creait l'appel : on le termine aussitot,
    // avant qu'il ne fasse sonner qui que ce soit.
    preparationAbandonnee = false
    void endCallRest(started.id).catch(() => undefined)
    throw new AppelAbandonne()
  }
  sendCallRing(started.id)
  // Le moteur fixe par le serveur (07/11/2026) : `sfu` pour un groupe en SFU.
  moteurCourant = started.moteur === "sfu" ? "sfu" : "mesh"

  const participantNames: Record<string, string> = {}
  attendus.clear()
  for (const callee of started.callees ?? []) {
    participantNames[callee.userId] = callee.pseudo ?? callee.publicNumber ?? tr("v2_member")
    attendus.add(callee.userId)
  }

  setState({
    activeCallId: started.id,
    activeConvId: convId,
    // Un appel sortant ordinaire n'est jamais routé par un centre.
    activeIvrFromId: null,
    peerName: started.isGroup ? (started.groupName ?? title) : title,
    // Appel direct : la photo de la personne appelee vient de POST /api/calls.
    peerAvatarUrl: started.isGroup ? null : (started.callees?.[0]?.avatarUrl ?? null),
    callType: type,
    role: "outgoing",
    preparation: false,
    progress: "ringtone",
    isGroup: started.isGroup,
    placesMax: started.placesMax ?? (started.isGroup ? null : 3),
    isInitiator: true,
    participantNames,
    // Chaque appel repart du reglage par defaut : sans cette remise, un
    // basculement fait pendant l'appel precedent collerait au suivant.
    audioOutput: type === "video" ? "speaker" : defaultAudioOutput(),
    endedAt: null,
    // 🐛 SANS CETTE REMISE A ZERO, L'ECRAN DU REPONDEUR DE L'APPEL
    // PRECEDENT REPARAISSAIT PAR-DESSUS LE NOUVEL APPEL. Il survit
    // volontairement au nettoyage de fin — c'est ce qui permet
    // d'enregistrer apres avoir raccroche — mais rien ne l'effacait
    // ensuite : il attendait le prochain appel pour se montrer.
    repondeur: null,
    error: null,
  })

  void backfillPeerAvatar(started.id, convId)

  // Nouvel appel, nouvelle chance : le verrou ne vaut que pour l'appel passe.
  repondeurTente = null
  // L'accueil du répondeur précédent n'a plus de raison d'occuper la mémoire.
  libererAccueilAdopte()
  // Le geste vient d'avoir lieu : c'est MAINTENANT que l'accueil prend sa
  // permission de jouer, pas dans trente secondes quand il en aura besoin.
  amorcerAccueil()

  /*
   * 🔴 L'ACCUEIL SE TÉLÉCHARGE PENDANT QUE ÇA SONNE.
   *
   * Trente secondes d'attente qu'on ne peut pas raccourcir, et un fichier qu'il
   * faudra jouer au bout : les faire l'un après l'autre était du temps perdu, et
   * c'est ce qui obligeait à cliquer sur « Écouter l'accueil ». Menés ensemble,
   * le fichier est là AVANT qu'on en ait besoin.
   *
   * ⚠️ IL S'ANNULE DÈS QUE L'APPEL ABOUTIT OU QU'ON RACCROCHE — voir
   * `annulerPrechargement`. Sans cela on paierait les données d'un accueil que
   * personne n'entendra, à chaque appel décroché.
   */
  demarrerPrechargement(started.id)

  ringTimeoutId = setTimeout(() => {
    if (state.role === "outgoing" && state.activeCallId === started.id) {
      // Le répondeur remplace le raccrochage sec — et raccroche lui-même.
      void basculerVersRepondeur(started.id)
    }
  }, RING_TIMEOUT_MS)

  // Le premier call_ring peut se perdre si le WebSocket etait en pleine
  // reconnexion : on le renvoie deux fois tant que ca sonne. Sans risque cote
  // destinataire (incoming_call est ignore si l'appel est deja connu).
  for (const delayMs of [4000, 10000]) {
    setTimeout(() => {
      if (state.role === "outgoing" && state.activeCallId === started.id) {
        sendCallRing(started.id)
      }
    }, delayMs)
  }

  // Prepare le flux local tout de suite pour etre pret des que l'autre accepte.
  try {
    await ensureLocalStream(type === "video")
  } catch {
    setState({
      error: type === "video" ? tr("call_need_mic_cam") : tr("call_need_mic"),
    })
  }

  return started.id
}

/**
 * Rappelle un client SOUS LE NOM DU CENTRE (demande user 15/08/2026), depuis
 * l'ecran "Clients abandonnes". Meme deroule que [startOutgoingCall] — seule
 * la creation differe (`/api/queue/callback` au lieu de `/api/calls`) : le
 * reste (flux local, minuteur de sonnerie, renvoi du call_ring) est
 * identique, l'agent est ici aussi l'appelant reel.
 */
export async function startCallbackCall(
  centerAlanyaID: string,
  customerId: string,
  title: string
): Promise<string> {
  ensureEventSubscription()

  if (state.incoming) {
    throw new Error(tr("call_answer_incoming_first"))
  }
  if (state.activeCallId !== null || state.role !== null) {
    await hangUp()
  }

  const started = await callbackCallRest(centerAlanyaID, customerId)
  sendCallRing(started.id)

  const participantNames: Record<string, string> = {}
  attendus.clear()
  for (const callee of started.callees ?? []) {
    participantNames[callee.userId] = callee.pseudo ?? callee.publicNumber ?? tr("v2_member")
    attendus.add(callee.userId)
  }

  setState({
    activeCallId: started.id,
    activeConvId: started.convId,
    activeIvrFromId: null,
    peerName: title,
    peerAvatarUrl: started.callees?.[0]?.avatarUrl ?? null,
    callType: "audio",
    role: "outgoing",
    progress: "ringtone",
    isGroup: false,
    placesMax: started.placesMax ?? 3,
    isInitiator: true,
    participantNames,
    audioOutput: defaultAudioOutput(),
    endedAt: null,
    // 🐛 SANS CETTE REMISE A ZERO, L'ECRAN DU REPONDEUR DE L'APPEL
    // PRECEDENT REPARAISSAIT PAR-DESSUS LE NOUVEL APPEL. Il survit
    // volontairement au nettoyage de fin — c'est ce qui permet
    // d'enregistrer apres avoir raccroche — mais rien ne l'effacait
    // ensuite : il attendait le prochain appel pour se montrer.
    repondeur: null,
    error: null,
  })

  void backfillPeerAvatar(started.id, started.convId)

  // Nouvel appel, nouvelle chance : le verrou ne vaut que pour l'appel passe.
  repondeurTente = null
  // L'accueil du répondeur précédent n'a plus de raison d'occuper la mémoire.
  libererAccueilAdopte()
  // Le geste vient d'avoir lieu : c'est MAINTENANT que l'accueil prend sa
  // permission de jouer, pas dans trente secondes quand il en aura besoin.
  amorcerAccueil()

  /*
   * 🔴 L'ACCUEIL SE TÉLÉCHARGE PENDANT QUE ÇA SONNE.
   *
   * Trente secondes d'attente qu'on ne peut pas raccourcir, et un fichier qu'il
   * faudra jouer au bout : les faire l'un après l'autre était du temps perdu, et
   * c'est ce qui obligeait à cliquer sur « Écouter l'accueil ». Menés ensemble,
   * le fichier est là AVANT qu'on en ait besoin.
   *
   * ⚠️ IL S'ANNULE DÈS QUE L'APPEL ABOUTIT OU QU'ON RACCROCHE — voir
   * `annulerPrechargement`. Sans cela on paierait les données d'un accueil que
   * personne n'entendra, à chaque appel décroché.
   */
  demarrerPrechargement(started.id)

  ringTimeoutId = setTimeout(() => {
    if (state.role === "outgoing" && state.activeCallId === started.id) {
      // Le répondeur remplace le raccrochage sec — et raccroche lui-même.
      void basculerVersRepondeur(started.id)
    }
  }, RING_TIMEOUT_MS)

  for (const delayMs of [4000, 10000]) {
    setTimeout(() => {
      if (state.role === "outgoing" && state.activeCallId === started.id) {
        sendCallRing(started.id)
      }
    }, delayMs)
  }

  try {
    await ensureLocalStream(false)
  } catch {
    setState({ error: tr("call_need_mic") })
  }

  return started.id
}

/** Démarre un appel de groupe pour une réunion. */
/**
 * Entre dans la salle d'une reunion.
 *
 * Passe par le salon du serveur — `meeting_join` — et non par la creation d'un
 * appel. C'est toute la difference : une reunion existe deja, on la REJOINT,
 * alors que l'ancienne version en creait un appel parallele portant son nom.
 * Le mobile, lui, a toujours parle au salon ; les deux clients pouvaient donc
 * rejoindre la meme reunion sans jamais se croiser.
 *
 * Qui offre a qui suit la meme regle que pour un appel : celui qui arrive
 * n'offre pas, ceux qui sont deja la offrent. Sans cette convention, deux
 * arrivees simultanees s'enverraient deux offres croisees.
 */
export async function joinMeetingRoom(
  meetingId: number,
  type: CallType,
  title: string
): Promise<void> {
  ensureEventSubscription()

  if (state.incoming) {
    throw new Error(tr("call_answer_incoming_first"))
  }
  if (state.activeCallId !== null || state.role !== null) {
    await hangUp()
  }

  // Le moteur de la reunion, demande AVANT d'entrer (07/11/2026) : les pairs
  // se construisent des l'arrivee de `meeting_joined`. Echec : le mesh.
  let moteur: "mesh" | "sfu" = "mesh"
  try {
    moteur = await moteurDeLaReunion(meetingId)
  } catch (e) {
    console.warn("[reunion] moteur inconnu, mesh", e)
  }

  salleReunion = meetingId
  moteurCourant = moteur
  garderEcranAllume(true)
  attendus.clear()

  setState({
    // La salle tient lieu d'appel actif : le reste de l'ecran d'appel — grille
    // des participants, micro, camera, raccrochage — fonctionne sans savoir
    // qu'il s'agit d'une reunion.
    activeCallId: `meeting_${meetingId}`,
    activeConvId: `meeting_${meetingId}`,
    activeIvrFromId: null,
    peerName: title,
    peerAvatarUrl: null,
    mediaManquant: "aucun",
    callType: type,
    role: "ongoing",
    progress: "ongoing",
    isGroup: true,
    // Une reunion n'a pas la limite des trois personnes.
    placesMax: null,
    presentsReunion: [],
    camerasReunion: null,
    demandeCamera: false,
    avisReunion: null,
    isInitiator: false,
    participantNames: {},
    micOn: true,
    camOn: type === "video",
    audioOutput: type === "video" ? "speaker" : defaultAudioOutput(),
    // Entrer dans une salle remet la taille a « plein » : la salle rend
    // elle-meme le media, et une taille reduite heritee d'un appel precedent y
    // superposerait la fenetre flottante — avec ses propres <audio>, donc
    // chaque voix jouee deux fois.
    displayMode: "full",
    localStream: null,
    remoteStreams: {},
    endedAt: null,
    // 🐛 SANS CETTE REMISE A ZERO, L'ECRAN DU REPONDEUR DE L'APPEL
    // PRECEDENT REPARAISSAIT PAR-DESSUS LE NOUVEL APPEL. Il survit
    // volontairement au nettoyage de fin — c'est ce qui permet
    // d'enregistrer apres avoir raccroche — mais rien ne l'effacait
    // ensuite : il attendait le prochain appel pour se montrer.
    repondeur: null,
    error: null,
  })

  // Le flux local AVANT d'annoncer son arrivee : les autres offrent des
  // reception de `meeting_user_joined`, et une offre negociee sans piste
  // etablit une connexion parfaitement muette.
  //
  // ON ENTRE TOUJOURS, meme sans micro ni camera — mais on le DIT.
  //
  // Cette entree refusait l'acces quand le media manquait. Le raisonnement de
  // l'epoque etait juste et sa conclusion fausse : entrer muet sans que rien a
  // l'ecran ne le signale est mauvais, mais on ne repare pas une interface
  // muette en interdisant la porte. Un poste fixe sans webcam ne pouvait pas
  // rejoindre une reunion video, alors qu'il aurait parfaitement pu y parler.
  //
  // CASCADE, comme le font les autres services de reunion : la camera et le
  // micro d'abord ; a defaut le micro seul ; a defaut on entre en simple
  // auditeur. `mediaManquant` porte le resultat jusqu'a l'ecran, qui affiche un
  // bandeau permanent et propose de reessayer l'autorisation — c'est lui qui
  // remplace le refus, et c'est ce qui manquait.
  let mediaManquant: "aucun" | "camera" | "tout" = "aucun"
  try {
    await ensureLocalStream(type === "video")
  } catch {
    if (type === "video") {
      try {
        await ensureLocalStream(false)
        mediaManquant = "camera"
      } catch {
        mediaManquant = "tout"
      }
    } else {
      mediaManquant = "tout"
    }
  }
  /*
   * LES BOUTONS DISENT LA VERITE DES PISTES.
   *
   * `micOn` et `camOn` sont poses plus haut, AVANT la cascade, alors que
   * personne ne sait encore ce que le navigateur accordera. La branche « tout »
   * ne les corrigeait jamais : la barre montrait un micro OUVERT a quelqu'un qui
   * n'a aucune piste audio — un bouton qui promet qu'on est entendu, et qui
   * invite meme a « se couper » d'un micro inexistant. Sans piste, ces drapeaux
   * sont faux, et `toggleMicrophone` / `toggleCamera` refusent desormais de les
   * relever.
   */
  /*
   * ON ENTRE CAMERA COUPEE (23/12/2026, demande du user) : quatre cameras au
   * plus dans une salle, et c'est au participant de demander la sienne. La
   * piste est ouverte mais eteinte : l'allumer ne demande aucune renegociation.
   */
  for (const piste of localStream?.getVideoTracks() ?? []) piste.enabled = false
  setState({
    mediaManquant,
    micOn: mediaManquant !== "tout",
    camOn: false,
  })
  desabonnementSalle?.()
  desabonnementSalle = subscribeToMeetingEvents((event) => {
    if (Number(event.meetingId) !== meetingId) return
    void traiterEvenementSalle(event)
  })

  desabonnementReconnexion?.()
  desabonnementReconnexion = subscribeToWsConnected(() => {
    // `meeting_join` est IDEMPOTENT cote serveur (`dejaDansLaSalle`) : le
    // renvoyer sur une socket qui n'etait pas tombee ne fait rien. On ne
    // cherche donc pas a distinguer la premiere ouverture d'une reprise, ce qui
    // demanderait un etat de plus pour aucun gain.
    if (salleReunion !== null) sendMeetingJoin(salleReunion, entreDansLaSalle)
  })

  arreterControleSalle()
  controleSalle = setInterval(controlerSalle, CONTROLE_SALLE_MS)

  entreDansLaSalle = false
  sendMeetingJoin(meetingId)
}

/** Le serveur m'a deja accueilli : un `meeting_join` de plus est une reprise. */
let entreDansLaSalle = false

/**
 * LE CONTROLE DE LA SALLE, toutes les dix secondes (23/12/2026).
 *
 * Presence, cameras et partages d'ecran n'arrivaient que par evenements : une
 * trame perdue sur un reseau qui coupe, et l'ecran restait faux jusqu'a ce
 * qu'on sorte et revienne. On redit ce qu'on fait, le serveur redonne tout.
 */
const CONTROLE_SALLE_MS = 10_000
let controleSalle: ReturnType<typeof setInterval> | null = null

function arreterControleSalle() {
  if (controleSalle) clearInterval(controleSalle)
  controleSalle = null
  if (relectureImage) clearTimeout(relectureImage)
  relectureImage = null
  imageMuette = 0
  diagImage = null
}

/** L'ecran part pour de bon — et non « je suis en train de choisir lequel ». */
function jePresenteVraiment(): boolean {
  return state.partageParMoi && pisteEcran !== null && !installationEcranEnCours
}

function controlerSalle() {
  if (salleReunion === null) return arreterControleSalle()
  // Refuse un instant (batterie faible) ou repris par le systeme : on le redemande.
  garderEcranAllume(true)
  // Une demande de camera restee sans reponse s'est perdue : on la redit, sans
  // quoi le bouton attendrait pour toujours.
  if (state.demandeCamera && getRealtimeState().connected) sendMeetingCamera(salleReunion, true)
  sendMeetingSync(salleReunion, {
    // Pendant un partage, la camera est mise de cote : on ne touche pas a sa place.
    ...(state.demandeCamera || state.partageParMoi ? {} : { camera: state.camOn }),
    partage: jePresenteVraiment(),
    ...(diagImage ? { diag: diagImage } : {}),
  })
  diagImage = null
  void controlerMonImage()
}

/** Ceux dont on attend une image, dits au moteur du relais. */
function majImagesAttendues() {
  moteurSfu?.definirImagesAttendues(
    state.camerasReunion === null ? null : [...state.camerasReunion, ...presentateurs]
  )
}

let imageMuette = 0
let diagImage: string | null = null
let relectureImage: ReturnType<typeof setTimeout> | null = null

/**
 * MON IMAGE PART-ELLE VRAIMENT ? (23/12/2026)
 *
 * 🐛 Constate en production : quelqu'un se croyait filme ou en presentation, et
 * plus rien ne partait — camera reprise par l'ordinateur ou par une autre
 * application, ligne restee vide. Ceux qui etaient deja la gardaient sa ligne,
 * mais le relais la refusait a tout nouveau venu, qui ne voyait que sa photo.
 *
 * Camera morte : on la rouvre. Ligne muette : on rouvre la camera, puis, si
 * rien ne part encore, toute la connexion. Camera introuvable : on la dit
 * coupee, plutot que d'annoncer une image qui n'existe pas.
 */
async function controlerMonImage(): Promise<void> {
  if (relectureImage) clearTimeout(relectureImage)
  relectureImage = null
  const moteur = moteurSfu
  if (!moteur || salleReunion === null) return
  const presente = jePresenteVraiment()
  const envoi = await moteur.envoiVideo().catch(() => null)
  if (moteur !== moteurSfu || !(presente || (state.camOn && !state.partageParMoi))) {
    imageMuette = 0
    return
  }
  const piste = localStream?.getVideoTracks()[0]
  const morte = piste?.readyState !== "live"
  if (!morte && (envoi === null || envoi.part)) {
    if (envoi) imageMuette = 0
    return
  }
  imageMuette += 1
  // Une seule lecture ne suffit pas pour une piste vivante : on relit vite.
  if (!morte && imageMuette < 2) {
    relectureImage = setTimeout(() => void controlerMonImage(), 3000)
    return
  }
  diagImage = `${presente ? "ecran" : "camera"} ${piste?.readyState ?? "absente"} muted=${piste?.muted ?? "?"} ${envoi?.raison ?? ""} n=${imageMuette}`
  console.warn("[reunion] mon image ne part plus :", diagImage)
  // Au-dela, on n'insiste qu'une fois sur six : une connexion trop faible ne se
  // repare pas en la rouvrant sans cesse.
  if (imageMuette > 6 && imageMuette % 6 !== 0) return
  if (!presente && (morte || imageMuette === 2)) await rouvrirCamera()
  else if (!morte) moteur.republier()
  relectureImage = setTimeout(() => void controlerMonImage(), 5000)
}

async function rouvrirCamera(): Promise<void> {
  let camera: MediaStreamTrack | undefined
  try {
    camera = (await navigator.mediaDevices.getUserMedia({ audio: false, video: contraintesVideo() }))
      .getVideoTracks()[0]
  } catch (e) {
    console.warn("[reunion] camera impossible a rouvrir", e)
  }
  if (salleReunion === null || !state.camOn || state.partageParMoi) return camera?.stop()
  if (camera) return appliquerPisteVideo(camera, true)
  eteindreCameraLocale()
  sendMeetingCamera(salleReunion, false)
  setState({
    avisReunion: {
      texte: tr("meet_media_camera_title"),
      numero: (state.avisReunion?.numero ?? 0) + 1,
    },
  })
}

const memeListe = (a: string[] | null, b: string[]) =>
  a !== null && a.length === b.length && a.every((x, i) => x === b[i])

/** L'etat complet rendu par le serveur : on s'y aligne. */
async function alignerSalle(event: Record<string, unknown>) {
  if (salleReunion === null) return
  if (event.dedans !== true) {
    // Il ne nous connait plus (socket tombee, serveur redemarre) : on rentre.
    sendMeetingJoin(salleReunion, true)
    return
  }
  const moi = myUserId()
  const liste = (v: unknown) => (Array.isArray(v) ? (v as string[]) : [])

  const presents = liste(event.presents).filter((id) => id && id !== moi)
  for (const id of state.presentsReunion) {
    if (presents.includes(id)) continue
    removePeer(id)
    nePlusAttendre(id)
  }
  const ordre = [
    ...state.presentsReunion.filter((id) => presents.includes(id)),
    ...presents.filter((id) => !state.presentsReunion.includes(id)),
  ]
  if (!memeListe(state.presentsReunion, ordre)) setState({ presentsReunion: ordre })

  if (event.cameraRefusee === true && state.camOn && !state.partageParMoi) {
    eteindreCameraLocale()
    const max = Number(event.max ?? 4) || 4
    setState({
      avisReunion: {
        texte: tr("meet_cams_full", { n: max }),
        numero: (state.avisReunion?.numero ?? 0) + 1,
      },
    })
  }
  const cameras = liste(event.cameras).filter((id) => id !== moi)
  if (moi && state.camOn) cameras.push(moi)
  if (!memeListe(state.camerasReunion, cameras)) setState({ camerasReunion: cameras })

  const partages = liste(event.partages)
  if (!memeListe(presentateurs, partages)) {
    presentateurs = partages
    setState({ partageParPeerId: partages[partages.length - 1] ?? null })
  }
  majImagesAttendues()

  await connecterPresents(presents)
}

/** Un participant injoignable ne doit pas empecher de rejoindre les suivants. */
async function connecterPresents(presents: string[]) {
  for (const id of presents) {
    if (salleReunion === null) return
    try {
      await connectToPeer(id, false)
    } catch (e) {
      console.warn("[reunion] connexion impossible, le controle reessaiera", e)
    }
  }
}

/** Suite des evenements du salon, une fois qu'on y est entre. */
async function traiterEvenementSalle(event: Record<string, unknown>) {
  if (salleReunion === null) return

  // SALLE PLEINE : on sort, et on le DIT.
  //
  // C'est la seule barriere qui protege reellement le maillage — la route HTTP,
  // elle, compte des lignes de base qu'une coupure brutale laisse perimees. Sans
  // ce traitement, le refuse restait indefiniment seul dans une salle fantome,
  // camera et micro ouverts, sans le moindre message : rien ne ferme l'ecran
  // d'une reunion, `verifierSolitude` ne s'y applique pas.
  //
  // Le message vient du serveur, mais l'ecran le traduit a partir du CODE et des
  // deux nombres : le texte du serveur n'est jamais traduit, et l'application
  // parle neuf langues.
  if (event.type === "error" && String(event.code ?? "") === "MEETING_FULL") {
    const plafond = Number(event.plafond ?? 0)
    const actuel = Number(event.actuel ?? 0)
    setState({
      error: tr("meet_full_room", { plafond: String(plafond), actuel: String(actuel) }),
    })
    await hangUp()
    return
  }

  /*
   * LA REUNION EST TERMINEE PAR L'ORGANISATEUR.
   *
   * Le maillage WebRTC vit entre les navigateurs : marquer la reunion close en
   * base ne coupe RIEN. Sans cette branche, tout le monde continuait de filmer
   * et de s'entendre sur une reunion officiellement finie, et ne l'apprenait
   * qu'en quittant de soi-meme.
   *
   * On raccroche pour de bon plutot que d'afficher un avis a valider : le
   * mobile fait deja ainsi, et laisser le choix reviendrait a laisser des
   * cameras allumees sur une salle que l'organisateur a fermee.
   */
  if (event.type === "meeting_ended") {
    // Une annonce venue d'une AUTRE reunion ne doit pas raccrocher celle-ci.
    if (Number(event.meetingId) !== salleReunion) return
    setState({ error: tr("meet_ended_by_host") })
    await hangUp()
    return
  }

  /*
   * JE VIENS D'ETRE EXCLU.
   *
   * Meme raison : l'exclusion s'ecrivait en base et s'annoncait a la salle, mais
   * l'exclu gardait ses connexions ouvertes — il continuait de parler et de
   * filmer parmi des gens qui le croyaient parti.
   */
  if (event.type === "meeting_kicked") {
    if (Number(event.meetingId) !== salleReunion) return
    // ⚠️ SANS CE TEST, TOUTE LA SALLE SORT : le verbe est diffuse a tous pour
    // que chacun relise la composition, mais un seul est concerne.
    if (String(event.toUserId ?? "") !== (myUserId() ?? "")) return
    setState({ error: tr("meet_kicked_toast") })
    await hangUp()
    return
  }

  if (event.type === "meeting_joined") {
    // Ceux qui etaient deja la : c'est a eux d'offrir, on se contente de tenir
    // la session prete a recevoir leur offre. Meme role que
    // `meeting_controller.dart:646` cote mobile.
    const premiereEntree = !entreDansLaSalle
    entreDansLaSalle = true
    const presents = Array.isArray(event.participants) ? (event.participants as string[]) : []
    const moi = myUserId()
    // Quelqu'un entre au meme instant peut avoir ete annonce AVANT cette liste,
    // qui ne le contient pas (29/12/2026) : on le garde.
    const dejaVus = premiereEntree ? state.presentsReunion.filter((id) => !presents.includes(id)) : []
    setState({ presentsReunion: [...presents.filter((id) => id && id !== moi), ...dejaVus] })
    // AVANT de se connecter a chacun : ces connexions passent par le reseau, et
    // un seul echec empechait de redire ma camera et mon partage (23/12/2026).
    //
    // Reconnexion avec la camera ouverte : la place s'est rendue quand la
    // socket est tombee, on la redemande.
    // Elle part a la reception de `meeting_cameras`, qui suit toujours.
    // 🐛 ET MON PARTAGE D'ECRAN, S'IL EST EN COURS (23/12/2026). Le serveur ne le
    // retient qu'en memoire : une socket qui tombe, ou le serveur qui redemarre,
    // l'efface — l'ecran continuait de partir, mais plus personne ne savait que
    // c'etait un ecran, et la salle le montrait comme une camera fermee.
    if (jePresenteVraiment() && salleReunion !== null) sendMeetingScreen(salleReunion, true, true)
    await connecterPresents(presents)
    return
  }

  /*
   * MON PARTAGE S'ARRETE (23/12/2026, demande du user) : un autre presente, ou
   * il n'y a plus de place. Ma camera reste coupee, a moi de la rallumer.
   */
  if (event.type === "meeting_screen_stop") {
    if (!jePresenteVraiment()) return
    if (cameraAvantPartage) cameraAvantPartage.camOn = false
    const par = event.fromUserId ? String(event.fromUserId) : null
    const max = Number(event.max ?? 4) || 4
    await arreterPartageEcran()
    setState({
      camOn: false,
      avisReunion: {
        texte: par
          ? tr("meet_share_replaced", { nom: state.participantNames[par] ?? tr("participant") })
          : tr("meet_cams_full", { n: max }),
        numero: (state.avisReunion?.numero ?? 0) + 1,
      },
    })
    return
  }

  if (event.type === "meeting_etat") {
    await alignerSalle(event)
    return
  }

  if (event.type === "meeting_cameras") {
    const ouvertes = Array.isArray(event.userIds) ? (event.userIds as string[]) : []
    const moi = myUserId()
    setState({
      camerasReunion: state.camOn && moi ? [...ouvertes, moi] : ouvertes,
      camerasMax: Number(event.max ?? 4) || 4,
    })
    majImagesAttendues()
    // 🐛 CAMERA OUVERTE AVANT CETTE LISTE (24/12/2026) : juste apres l'entree, le
    // bouton l'allumait sans que le serveur le sache, et les autres ne voyaient
    // que la photo jusqu'au controle suivant, dix secondes plus tard. Vaut aussi
    // au retour d'une coupure.
    if ((state.camOn || state.demandeCamera) && !state.partageParMoi && salleReunion !== null) {
      sendMeetingCamera(salleReunion, true)
    }
    return
  }

  if (event.type === "meeting_camera") {
    const id = String(event.userId ?? "")
    if (!id) return
    const allumee = event.allumee === true
    const avant = state.camerasReunion ?? []
    const liste = allumee ? (avant.includes(id) ? avant : [...avant, id]) : avant.filter((x) => x !== id)
    setState({ camerasReunion: liste })
    majImagesAttendues()
    if (id === myUserId()) {
      if (allumee && !state.camOn) allumerCameraReunion()
      // Le serveur m'a retire ma place (l'organisateur a coupe ma camera) :
      // la piste s'eteint aussi, pour ne pas filmer sans place.
      if (!allumee && state.camOn) eteindreCameraLocale()
      if (state.demandeCamera) setState({ demandeCamera: false })
    }
    return
  }

  if (event.type === "meeting_camera_refusee") {
    const max = Number(event.max ?? 4) || 4
    // Ouverte sans place accordee : on ne filme pas pour personne.
    if (state.camOn && !state.partageParMoi) eteindreCameraLocale()
    setState({
      demandeCamera: false,
      avisReunion: {
        texte: tr(event.organisateur === true ? "meet_cams_full_host" : "meet_cams_full", { n: max }),
        numero: (state.avisReunion?.numero ?? 0) + 1,
      },
    })
    return
  }

  if (event.type === "meeting_user_joined") {
    // L'arrivant n'etait pas la quand les autres se sont annonces : sans ce
    // rappel il verrait tous les micros ouverts, y compris les coupes.
    diffuserEtatMedia(String(event.userId ?? "") || undefined)
    const id = String(event.userId ?? "")
    if (!id) return
    const nom = String(event.displayName ?? "")
    if (nom) {
      setState({ participantNames: { ...state.participantNames, [id]: nom } })
    }
    if (!state.presentsReunion.includes(id) && id !== myUserId()) {
      setState({ presentsReunion: [...state.presentsReunion, id] })
    }
    // Il entre APRES moi : j'offre. Deux evenements distincts portent les deux
    // roles, donc deux pairs ne peuvent jamais s'offrir mutuellement.
    await connectToPeer(id, true)
    return
  }

  if (event.type === "meeting_user_left") {
    const id = String(event.userId ?? "")
    if (!id) return
    setState({
      presentsReunion: state.presentsReunion.filter((x) => x !== id),
      camerasReunion: state.camerasReunion?.filter((x) => x !== id) ?? null,
    })
    removePeer(id)
    nePlusAttendre(id)
    // Pas de fermeture automatique : rester seul dans une reunion est un cas
    // ordinaire — on arrive en avance, les autres partent avant la fin.
    return
  }

  if (event.type === "meeting_screen") {
    /*
     * QUI presente. Le serveur l'envoie a TOUT LE MONDE, l'auteur compris, et
     * le rejoue a celui qui entre au milieu d'une presentation — ce dernier
     * recoit bien la piste video, mais rien d'autre ne lui dirait que c'est un
     * ecran et non un visage.
     *
     * Mon propre partage passe par ici comme les autres, mais ne touche que
     * `partageParPeerId` : `partageParMoi` reste pose localement, sans quoi une
     * trame perdue au retour eteindrait mon bouton alors que mon ecran continue
     * de partir chez les pairs.
     *
     * Le serveur accepte DEUX presentateurs a la fois ; ce champ n'en nomme
     * qu'un, et la regle est « le dernier annonce ». Comme tout le monde recoit
     * la meme sequence d'evenements, tout le monde met le meme en grand.
     */
    const auteur = String(event.fromUserId ?? "")
    if (!auteur) return
    // On tient l'ENSEMBLE des presentateurs, pas seulement le dernier annonce.
    //
    // Le serveur accepte deliberement deux partages simultanes et relaie les
    // deux. Ne garder qu'un nom faisait disparaitre la vedette des que le SECOND
    // s'arretait : le premier presentait toujours, mais plus personne ne le
    // savait, et son ecran retombait en vignette de participant — recadre au
    // format visage et retourne en miroir. Aucun evenement ne serait venu
    // reconstruire l'information.
    //
    // La vedette revient au dernier ENCORE actif, ce que tous les participants
    // calculent a l'identique puisqu'ils recoivent la meme sequence.
    if (event.partage === true) {
      if (!presentateurs.includes(auteur)) presentateurs.push(auteur)
    } else {
      const rang = presentateurs.indexOf(auteur)
      if (rang !== -1) presentateurs.splice(rang, 1)
    }
    setState({ partageParPeerId: presentateurs[presentateurs.length - 1] ?? null })
    majImagesAttendues()
    return
  }

  if (event.type === "meeting_mute") {
    /*
     * L'ORGANISATEUR DEMANDE UNE COUPURE — et c'est ICI qu'elle a lieu.
     *
     * Personne ne coupe un micro a distance : le flux est sur MON appareil, et
     * la trame n'est qu'une demande a laquelle mon application obeit. Ce qui
     * s'eteint, ce sont mes propres pistes, exactement comme si j'avais appuye
     * sur le bouton de la barre.
     *
     * ET C'EST BIEN LE BOUTON QU'ON RAPPELLE, pas un drapeau d'affichage :
     * `toggleMicrophone` et `toggleCamera` portent chacun des cas que rien ici
     * ne saurait refaire — le refus de bouger quand il n'y a aucune piste (on
     * est entre en ecoute seule), et pour la camera l'intention mise de cote
     * pendant un partage d'ecran, ou la piste video n'est PAS la camera. Poser
     * `track.enabled = false` a la main aurait eteint la presentation chez tout
     * le monde, et fait diverger l'etat des boutons de la verite des pistes.
     *
     * COUPER, JAMAIS BASCULER : on ne rappelle le bouton que si l'on est
     * effectivement ouvert. Une trame rejouee apres une reconnexion, ou deux
     * clics de l'organisateur, rallumeraient sinon le micro qu'ils devaient
     * couper. Rien n'empeche en revanche de se rallumer soi-meme juste apres :
     * c'est une coupure, pas un verrou.
     *
     * On ne verifie pas que l'expediteur est l'organisateur : c'est au SERVEUR
     * de le faire, lui seul sait qui a cree la reunion et lui seul ne peut pas
     * etre contourne. Le refaire ici ne protegerait personne.
     */
    if (String(event.toUserId ?? "") !== myUserId()) return
    if (event.media === "audio") {
      if (state.micOn) toggleMicrophone()
    } else if (event.media === "video") {
      if (state.camOn) toggleCamera()
    }
    return
  }

  if (event.type === "meeting_signal") {
    const from = String(event.fromUserId ?? "")
    if (!from) return

    // ⚠️ AVANT TOUT TRAITEMENT WebRTC. Cette trame n'est PAS une negociation :
    // laissee passer, elle serait mise en attente dans les signaux differes, ou
    // pire, ouvrirait une session en repondeur sur ce qui n'est pas une offre.
    const charge = event.signal as { kind?: string; muted?: boolean } | null
    if (charge?.kind === "meeting_state") {
      const coupe = charge.muted === true
      if (state.peersMuted[from] !== coupe) {
        setState({ peersMuted: { ...state.peersMuted, [from]: coupe } })
      }
      return
    }

    const session = peers.get(from)
    if (session) await session.handleSignal(event.signal as WebrtcSignal)
    else {
      // Signal arrive avant que la session existe : on l'ouvre, puis on lui
      // remet la trame. Il nous PARLE, donc c'est lui l'offreur — ouvrir en
      // offreur ici produirait une seconde offre croisee.
      await connectToPeer(from, false)
      await peers.get(from)?.handleSignal(event.signal as WebrtcSignal)
    }
  }
}

/** Accepte l'appel entrant courant. Renvoie l'id de l'appel rejoint. */
export async function acceptIncomingCall(): Promise<string | null> {
  const incoming = state.incoming
  const me = myUserId()
  if (!incoming || !me) return null

  const result = await acceptCallRest(incoming.callId)
  // Le moteur de l'appel : la reponse du decroche fait foi (07/11/2026).
  moteurCourant = result.moteur === "sfu" ? "sfu" : (incoming.moteur ?? "mesh")

  const participantNames: Record<string, string> = { ...state.participantNames }
  attendus.clear()
  for (const participant of result.activeParticipants ?? []) {
    participantNames[participant.userId] = participant.displayName
  }

  // L'apercu de la sonnerie devient la camera de l'appel ; le retirer AVANT
  // que l'ecran d'appel entrant ne se ferme, sinon sa fermeture l'arreterait.
  const apercu = incoming.callType === "video" ? apercuEntrant : null
  const cameraCoupee = incoming.callType === "video" && !cameraEntranteActive
  apercuEntrant = null
  jetonApercu++
  cameraEntranteActive = true

  setState({
    activeCallId: incoming.callId,
    activeConvId: incoming.convId,
    activeIvrFromId: incoming.ivrFromId,
    peerName: incoming.isGroup ? (incoming.groupName ?? incoming.callerName) : incoming.callerName,
    // Cote destinataire : c'est la photo de l'appelant que l'on affiche.
    peerAvatarUrl: incoming.isGroup ? null : incoming.callerAvatarUrl,
    callType: incoming.callType,
    role: "ongoing",
    progress: "ongoing",
    isGroup: result.isGroup || incoming.isGroup,
    // D'apres la CONVERSATION (`result`), pas d'apres la sonnerie : un invite
    // recoit toujours `isGroup: true`, meme dans un appel en tete-a-tete.
    placesMax: result.placesMax ?? (result.isGroup ? null : 3),
    isInitiator: false,
    participantNames,
    incoming: null,
    audioOutput: incoming.callType === "video" ? "speaker" : defaultAudioOutput(),
    endedAt: null,
    // 🐛 SANS CETTE REMISE A ZERO, L'ECRAN DU REPONDEUR DE L'APPEL
    // PRECEDENT REPARAISSAIT PAR-DESSUS LE NOUVEL APPEL. Il survit
    // volontairement au nettoyage de fin — c'est ce qui permet
    // d'enregistrer apres avoir raccroche — mais rien ne l'effacait
    // ensuite : il attendait le prochain appel pour se montrer.
    repondeur: null,
    error: null,
  })

  void backfillPeerAvatar(incoming.callId, incoming.convId)

  sendCallState(incoming.callId, "joined", me, myDisplayName())

  try {
    await ensureLocalStream(incoming.callType === "video", apercu)
  } catch {
    setState({
      error: incoming.callType === "video" ? tr("call_need_mic_cam") : tr("call_need_mic"),
    })
  }
  // Decroche « video desactivee » : l'appel commence camera coupee. Le pair
  // en est prevenu a la connexion (voir `envoyerEtatCamera` plus haut).
  if (cameraCoupee && state.camOn) toggleCamera()

  // Appel a enregistrer si, et seulement si, le SERVEUR l'a autorise — et pas
  // avant d'avoir ete annonce aux deux personnes : `publishRemoteStreams`
  // demandera l'annonce des que la conversation sera etablie. Sans entreprise
  // de destination, le depot ne pourrait aboutir : on ne prevoit rien.
  if (result.enregistrementAAnnoncer && result.enregistrementCompanyId != null) {
    prevoirEnregistrement(incoming.callId, result.enregistrementCompanyId)
  }

  for (const participant of result.activeParticipants ?? []) {
    if (participant.userId !== me) {
      // Une offre du pair a pu arriver AVANT cette ligne — c'est meme le cas
      // ordinaire quand la regle nous designe receveur. Elle est bufferisee par
      // `call_signal` et rejouee par le `flushBufferedSignals` d'apres la boucle.
      //
      // J'ARRIVE dans l'appel : ceux qui y sont deja m'enverront leur offre.
      // Meme role que `call_controller.dart:662` cote mobile.
      await connectToPeer(participant.userId, false)
    }
  }
  await flushBufferedSignals(incoming.callId)

  return incoming.callId
}

/** Ferme seulement la sonnerie/overlay de CET appareil (timeout ou autre appareil a décroché).
    Aucun endpoint reject/end n'est appelé : l'appel déjà accepté reste vivant. */
/**
 * Ferme l'ecran d'appel entrant SANS rien dire au serveur.
 *
 * ⚠️ PLUS AUCUN APPELANT depuis que l'echeance de 30 s refuse pour de bon :
 * disparaitre en silence laissait le serveur faire sonner 95 s dans le vide,
 * et l'appelant patienter une minute de plus. Gardee pour le cas ou il
 * faudrait un jour fermer l'ecran sans decider a la place de l'utilisateur —
 * mais si ce cas ne vient pas, elle est a supprimer.
 */
export function dismissIncomingCallLocally(): void {
  if (!state.incoming) return
  signalBuffer.delete(state.incoming.callId)
  setState({ incoming: null })
}

/** Refuse l'appel entrant courant. */
export async function rejectIncomingCall(): Promise<void> {
  const incoming = state.incoming
  if (!incoming) return
  try {
    await rejectCallRest(incoming.callId)
  } catch {
    // meme si le REST echoue, on notifie et on nettoie localement
  }
  sendCallState(
    incoming.callId,
    incoming.isGroup ? "declined" : "rejected",
    myUserId() ?? undefined,
    myDisplayName()
  )
  signalBuffer.delete(incoming.callId)
  setState({ incoming: null })
}

/** Raccroche l'appel en cours (ou annule la sonnerie sortante). */
export async function hangUp(): Promise<void> {
  if (state.preparation && state.activeCallId === null) {
    // L'appel n'existe pas encore cote serveur : voir `preparationAbandonnee`.
    preparationAbandonnee = true
    clearCall(true)
    return
  }
  const callId = state.activeCallId ?? state.incoming?.callId
  const wasGroup = state.isGroup
  const wasInitiator = state.isInitiator
  const wasRole = state.role
  const jePresentais = state.partageParMoi

  // Neutralise tout de suite pour ignorer les echos pendant le nettoyage.
  setState({ activeCallId: null })

  try {
    if (callId) {
      // Dans un groupe, même l'initiateur quitte individuellement après décrochage.
      // Le backend ne termine globalement que lorsqu'il reste moins de deux personnes.
      if (salleReunion !== null) {
        /*
         * JE PRESENTAIS : LA SALLE DOIT L'APPRENDRE AVANT MON DEPART.
         *
         * La capture, elle, s'arrete toute seule — la piste d'ecran vit dans
         * `localStream`, que `stopMesh` coupe. Ce qui manquait, c'est le VERBE :
         * sans lui, les autres gardent en grand cadre l'ecran de quelqu'un qui
         * n'est plus la, sur son dernier cadre fige.
         *
         * On ne s'en remet pas au serveur, qui eteint pourtant le partage de
         * lui-meme quand un presentateur quitte le salon : ce verbe-la lui est
         * posterieur, et l'annonce explicite ne coute qu'une trame, deja
         * idempotente chez ceux qui la recoivent deux fois.
         *
         * Rien n'est restaure ici — ni camera, ni bouton : l'appel s'acheve, et
         * `clearCall` remet tout l'etat a neuf juste apres.
         */
        if (jePresentais) sendMeetingScreen(salleReunion, false)
        // Une reunion se quitte : elle continue sans nous. La terminer
        // reviendrait a la fermer pour tout le monde, ce que seul
        // l'organisateur peut faire, et depuis la liste des reunions.
        sendMeetingLeave(salleReunion)
      } else if (wasGroup && wasRole === "ongoing") {
        await leaveCallRest(callId)
        sendCallState(callId, "left", myUserId() ?? undefined, myDisplayName())
      } else {
        await endCallRest(callId)
        sendCallState(callId, "ended", myUserId() ?? undefined, myDisplayName())
      }
    }
  } catch {
    // l'etat serveur sera corrige par le prochain event ; on nettoie quand meme
  } finally {
    if (callId) signalBuffer.delete(callId)
    clearCall(true)
  }
}

/**
 * Annonce MON etat micro/camera aux pairs de la salle.
 *
 * Convention du mobile, reprise a l'identique : un `meeting_signal` de pair a
 * pair portant `kind: "meeting_state"`. Le serveur relaie sans inspecter, il
 * n'a donc rien a apprendre.
 *
 * ⚠️ La MAIN LEVEE n'entre pas ici. Elle a son propre verbe serveur
 * (`meeting_hand`) : la joindre a cette annonce donnerait DEUX sources pour un
 * meme booleen, celle du serveur et celle-ci posee sur ma seule foi, qui
 * finiraient par se contredire. Le mobile prend la meme precaution.
 *
 * `versUnSeul` sert a l'arrivant : il n'etait pas la quand les autres se sont
 * annonces, et sans ce rappel il verrait tous les micros ouverts.
 */
function diffuserEtatMedia(versUnSeul?: string): void {
  if (salleReunion === null) return
  const moi = myUserId() ?? ""
  const charge = { kind: "meeting_state", muted: !state.micOn, cameraOff: !state.camOn }
  const cibles = versUnSeul ? [versUnSeul] : [...peers.keys()]
  for (const peerId of cibles) {
    if (peerId && peerId !== moi) sendMeetingSignal(salleReunion, peerId, charge as never)
  }
}

/** Coupe/retablit le micro (pistes audio locales). */
export function toggleMicrophone(): boolean {
  const pistes = localStream?.getAudioTracks() ?? []
  /*
   * SANS PISTE, LE BOUTON NE COMMANDE RIEN — il ne doit donc pas bouger.
   *
   * En ecoute seule, la bascule affichait un micro coupe puis rouvert sur un
   * micro qui n'existe pas : le second clic laissait croire qu'on venait de se
   * rendre audible. On renvoie l'etat courant — faux — et le bandeau de la salle
   * reste la seule chose qui parle du micro, avec son bouton de reprise.
   */
  if (pistes.length === 0) return state.micOn
  const next = !state.micOn
  pistes.forEach((track) => {
    track.enabled = next
  })
  setState({ micOn: next })
  // Les autres ne peuvent pas le DEDUIRE : on le leur dit.
  diffuserEtatMedia()
  return next
}

/**
 * COUPE le micro sans le rallumer — pour la coupure demandee par l'organisateur.
 *
 * Une BASCULE ne convient pas ici : appliquee a un micro deja coupe, elle le
 * ROUVRIRAIT. L'organisateur coupe un micro parce qu'il fait du bruit ; le
 * rouvrir serait l'exact contraire du geste demande, et l'interesse verrait
 * « votre micro a ete coupe » au moment ou il se met a emettre.
 *
 * Renvoie `true` si quelque chose a reellement ete coupe. Sans piste, il n'y a
 * rien a couper et rien a promettre.
 */
export function couperMicrophone(): boolean {
  const pistes = localStream?.getAudioTracks() ?? []
  if (pistes.length === 0) return false
  pistes.forEach((track) => {
    track.enabled = false
  })
  setState({ micOn: false })
  diffuserEtatMedia()
  return true
}

/**
 * COUPE la camera sans la rallumer. Meme raisonnement que pour le micro.
 *
 * Pendant un partage d'ecran, la piste video locale est l'ECRAN et non la
 * camera : la couper eteindrait la presentation chez tout le monde. On
 * n'enregistre alors que l'intention, honoree au retour de la camera —
 * exactement ce que fait deja la bascule.
 */
export function couperCamera(): boolean {
  if (state.partageParMoi) {
    if (cameraAvantPartage) cameraAvantPartage.camOn = false
    setState({ camOn: false })
    diffuserEtatMedia()
    return true
  }
  const pistes = localStream?.getVideoTracks() ?? []
  if (pistes.length === 0) return false
  pistes.forEach((track) => {
    track.enabled = false
  })
  setState({ camOn: false })
  diffuserEtatMedia()
  return true
}

/**
 * Installe une nouvelle piste video locale, et la pousse a TOUS les pairs.
 *
 * Sans le `replaceTrack` sur chaque connexion, les correspondants gardent
 * l'ancienne camera — figee, puisqu'elle vient d'etre arretee.
 *
 * `activee` dit si la piste doit EMETTRE, et vaut par defaut l'etat du bouton
 * camera : une piste neuve arrive toujours activee, et sans cela la camera se
 * rallumerait toute seule en changeant d'objectif. Le partage d'ecran, lui,
 * passe `true` explicitement — un ecran se partage le plus souvent camera
 * coupee, et le defaut l'aurait rendu noir chez tout le monde.
 */
async function appliquerPisteVideo(piste: MediaStreamTrack, activee = state.camOn): Promise<void> {
  if (!localStream) return
  piste.enabled = activee

  for (const ancienne of localStream.getVideoTracks()) {
    ancienne.stop()
    localStream.removeTrack(ancienne)
  }
  localStream.addTrack(piste)

  // Les pairs dont la ligne video etait en reception seule ont vu leur direction
  // changer : elle ne prend effet qu'a la renegociation, et sans elle la piste
  // resterait posee sans jamais partir.
  const sessions = [...peers.values()]
  const aRenegocier = await Promise.all(sessions.map((peer) => peer.replaceVideoTrack(piste)))
  await Promise.all(
    sessions.filter((_, rang) => aRenegocier[rang]).map((peer) => peer.renegocier())
  )
  setState({ localStream })
}

/** Cesse d'emettre de la video chez tous les pairs, sans fermer les connexions. */
async function retirerLaPisteVideo(): Promise<void> {
  if (localStream) {
    for (const ancienne of localStream.getVideoTracks()) {
      ancienne.stop()
      localStream.removeTrack(ancienne)
    }
    setState({ localStream })
  }
  await Promise.all([...peers.values()].map((peer) => peer.replaceVideoTrack(null)))
}

/**
 * Reprend le media refuse a l'entree, SANS quitter la salle.
 *
 * Le pendant de l'ecoute seule : on est entre sans micro, l'autorisation est
 * accordee en cours de reunion, et les connexions existent deja — negociees en
 * reception seule. Il ne s'agit donc pas de remplacer une piste (le mecanisme du
 * changement de camera et du partage d'ecran) mais d'en AJOUTER une la ou il n'y
 * en avait pas, ce qui change le sens d'une ligne media et impose une
 * renegociation par pair. Voir `PeerSession.ajouterPisteLocale` et
 * `PeerSession.renegocier`.
 *
 * Ce que ca remplace : ressortir de la salle pour y rentrer. C'est ce que fait
 * encore le bouton « Reessayer » de l'ecran de reunion — il rappelle
 * `joinMeetingRoom`, qui raccroche tout et refait les connexions une a une. Ca
 * marche, mais tout le monde voit le revenant sortir et rentrer.
 *
 * Ce qui manque se lit sur les PISTES, jamais sur `mediaManquant` : le drapeau
 * dit ce qui manquait a l'entree, les pistes disent ce qu'on a maintenant.
 *
 * Renvoie ce qui manque ENCORE, « aucun » quand tout est revenu.
 */
export async function reprendreLeMediaLocal(): Promise<CallManagerState["mediaManquant"]> {
  if (!state.activeCallId) return state.mediaManquant
  const veutVideo = state.callType === "video"
  const aAudio = () => (localStream?.getAudioTracks().length ?? 0) > 0
  const aVideo = () => (localStream?.getVideoTracks().length ?? 0) > 0

  if (!aAudio() || (veutVideo && !aVideo())) {
    // Cascade identique a celle de l'entree : tout, puis le micro seul. On ne
    // redemande jamais ce qu'on a deja — rouvrir un objectif deja ouvert echoue
    // sur la plupart des telephones.
    const tentatives: MediaStreamConstraints[] = []
    if (!aAudio()) {
      if (veutVideo && !aVideo()) tentatives.push({ audio: true, video: contraintesVideo() })
      tentatives.push({ audio: true, video: false })
    } else {
      tentatives.push({ audio: false, video: contraintesVideo() })
    }
    for (const contraintes of tentatives) {
      try {
        await adopterLesPistes(await navigator.mediaDevices.getUserMedia(contraintes))
        break
      } catch {
        // Toujours refuse, ou peripherique absent : on tente moins, puis rien.
      }
    }
  }

  // ⚠️ DEUX QUESTIONS DIFFERENTES, ET C'EST TOUT LE DEFAUT CORRIGE ICI.
  //
  // « Ai-je une piste ? » decide de `mediaManquant` : sans piste, il n'y a rien
  // a reprendre et le bandeau doit le dire.
  //
  // « Ma piste EMET-elle ? » decide du BOUTON. `micOn` se deduisait de la
  // simple EXISTENCE de la piste : apres « Reessayer le media », un micro que
  // l'utilisateur avait lui-meme coupe rouvrait a l'ecran sans rouvrir en fait.
  // Le bouton annoncait un micro ouvert sur une piste `enabled: false` — il
  // fallait le couper puis le rouvrir pour reconcilier les deux, ce que
  // personne ne devine.
  const audioEmet = () => localStream?.getAudioTracks().some((p) => p.enabled) ?? false
  const videoEmet = () => localStream?.getVideoTracks().some((p) => p.enabled) ?? false

  const manquant = !aAudio() ? "tout" : veutVideo && !aVideo() ? "camera" : "aucun"
  const patch: Partial<CallManagerState> = { micOn: audioEmet() }
  // Pendant un partage, la piste video locale est l'ECRAN : `camOn` y note
  // l'intention de camera et ne se deduit pas des pistes. Voir `toggleCamera`.
  if (!state.partageParMoi) patch.camOn = videoEmet()
  // `mediaManquant` ne vaut que pour une reunion — hors salle il reste « aucun ».
  if (salleReunion !== null) patch.mediaManquant = manquant
  setState(patch)
  return manquant
}

/**
 * Installe des pistes fraiches dans le flux local et les pousse aux pairs.
 *
 * Le flux local peut ne pas exister du tout : en ecoute seule il n'y a jamais eu
 * de `getUserMedia` reussi, donc rien a completer — on le cree.
 *
 * Une piste dont la sorte est deja presente est ARRETEE et non ajoutee : deux
 * pistes audio dans le meme flux n'en feraient pas partir deux, et une camera
 * ouverte pour rien garderait son temoin allume.
 */
async function adopterLesPistes(flux: MediaStream): Promise<void> {
  const cible = localStream ?? new MediaStream()
  localStream = cible

  const ajoutees: MediaStreamTrack[] = []
  for (const piste of flux.getTracks()) {
    const dejaLa = piste.kind === "audio" ? cible.getAudioTracks() : cible.getVideoTracks()
    if (dejaLa.length > 0) {
      piste.stop()
      continue
    }
    cible.addTrack(piste)
    ajoutees.push(piste)
  }
  if (ajoutees.length === 0) return
  setState({ localStream: cible })

  for (const session of peers.values()) {
    let aChange = false
    for (const piste of ajoutees) {
      if (await session.ajouterPisteLocale(piste, cible)) aChange = true
    }
    if (aChange) await session.renegocier()
  }
}

/**
 * Bascule sur l'autre camera de l'appareil, et remplace la piste chez tous les
 * pairs WebRTC.
 *
 * La camera courante est liberee AVANT d'ouvrir l'autre : beaucoup d'appareils
 * — les telephones en particulier — n'autorisent qu'un seul objectif ouvert a
 * la fois. L'ancienne version demandait la seconde camera pendant que la
 * premiere tournait encore : `getUserMedia` echouait, l'echec etait avale, et
 * rien ne bougeait a l'ecran.
 *
 * En cas d'echec on revient a la camera d'origine : mieux vaut l'image de
 * depart qu'un appel video devenu aveugle.
 */
export async function switchCamera(): Promise<boolean> {
  if (!localStream) return false
  // Pendant un partage, la seule piste video du flux local est l'ECRAN. Sans
  // cette garde, changer d'objectif l'arreterait pour ouvrir une camera a sa
  // place : la presentation s'eteindrait chez tout le monde sur un bouton qui
  // ne la concerne pas.
  if (state.partageParMoi) return false
  const courante = localStream.getVideoTracks()[0]
  if (!courante) return false

  const reglages = courante.getSettings()
  const idCourant = reglages.deviceId
  const cibleFacing = reglages.facingMode === "environment" ? "user" : "environment"

  const cameras = (await navigator.mediaDevices.enumerateDevices()).filter(
    (appareil) => appareil.kind === "videoinput"
  )
  const suivante = cameras.find((appareil) => appareil.deviceId !== idCourant)
  if (!suivante && cameras.length <= 1) {
    setState({ error: tr("call_single_camera") })
    return false
  }

  // De quoi rouvrir l'objectif de depart si la bascule echoue.
  const repli: MediaStreamConstraints = {
    video: idCourant ? { deviceId: { exact: idCourant } } : true,
    audio: false,
  }
  courante.stop()
  localStream.removeTrack(courante)

  // Par identifiant d'abord — c'est le seul critere fiable sur ordinateur, ou
  // `facingMode` n'est generalement pas renseigne. La face opposee ensuite,
  // pour les mobiles qui masquent les identifiants.
  const tentatives: MediaStreamConstraints[] = []
  // La FORME est reprise ici aussi : sans elle, changer de camera ramenerait du
  // paysage sur un ecran tenu droit, et le recadrage rendrait le gros plan qu'on
  // vient de supprimer. `contraintesVideo()` porte l'orientation ; le choix de
  // l'objectif la complete sans l'annuler.
  const forme = contraintesVideo()
  if (suivante) {
    tentatives.push({
      video: { ...forme, deviceId: { exact: suivante.deviceId } },
      audio: false,
    })
  }
  tentatives.push({
    video: { ...forme, facingMode: { exact: cibleFacing } },
    audio: false,
  })

  for (const contraintes of tentatives) {
    try {
      const flux = await navigator.mediaDevices.getUserMedia(contraintes)
      const piste = flux.getVideoTracks()[0]
      if (!piste) continue
      if (piste.getSettings().deviceId === idCourant) {
        // Le navigateur a rendu la meme camera : inutile, on essaie autrement.
        flux.getTracks().forEach((t) => t.stop())
        continue
      }
      await appliquerPisteVideo(piste)
      return true
    } catch {
      // objectif indisponible : on tente le critere suivant
    }
  }

  try {
    const retour = await navigator.mediaDevices.getUserMedia(repli)
    const piste = retour.getVideoTracks()[0]
    if (piste) await appliquerPisteVideo(piste)
  } catch {
    // meme la camera de depart est perdue : l'erreur ci-dessous le dira
  }
  setState({ error: tr("call_switch_camera_failed") })
  return false
}

/** Coupe/retablit la camera (pistes video locales). */
export function toggleCamera(): boolean {
  const next = !state.camOn
  // Pendant un partage d'ecran, la piste video locale n'est PAS la camera :
  // c'est l'ecran. La couper eteindrait la presentation chez tout le monde. On
  // n'enregistre donc que l'intention — elle sera honoree telle quelle quand la
  // camera reviendra, a la fin du partage.
  if (state.partageParMoi) {
    if (cameraAvantPartage) cameraAvantPartage.camOn = next
    setState({ camOn: next })
    diffuserEtatMedia()
    return next
  }
  const pistes = localStream?.getVideoTracks() ?? []
  // Passe en video par le correspondant, sans camera encore ouverte : la
  // rallumer, c'est l'ouvrir (06/11/2026).
  if (pistes.length === 0 && salleReunion === null && state.callType === "video" && !state.camOn) {
    void passerEnVideo()
    return true
  }
  // Meme raison que pour le micro : sans piste video, il n'y a aucune camera a
  // rallumer, et un bouton qui s'allume promet une image qui ne partira jamais.
  // Cas courant depuis qu'on entre en reunion video sans webcam.
  //
  // Sauf en reunion quand la camera a deja marche ici : perdue apres un partage
  // d'ecran, elle se rouvre au moment ou la place est accordee.
  const aRouvrir =
    salleReunion !== null && state.callType === "video" && state.mediaManquant === "aucun"
  if (pistes.length === 0 && !aRouvrir) return state.camOn
  /*
   * REUNION : QUATRE CAMERAS AU PLUS (23/12/2026). Allumer DEMANDE une place
   * au serveur, et la camera ne s'ouvre qu'a sa reponse (`meeting_camera`) —
   * voir `allumerCameraReunion`. L'eteindre rend la place tout de suite.
   */
  if (salleReunion !== null && state.camerasReunion !== null) {
    if (next) {
      if (!state.demandeCamera) {
        setState({ demandeCamera: true })
        sendMeetingCamera(salleReunion, true)
      }
      return state.camOn
    }
    sendMeetingCamera(salleReunion, false)
  }
  pistes.forEach((track) => {
    track.enabled = next
  })
  setState({ camOn: next })
  diffuserEtatMedia()
  // En appel, le pair est prevenu (31/10/2026) : il voit notre avatar, et non
  // plus une image figee ou noire. La reunion a son propre message.
  if (salleReunion === null) {
    for (const p of peers.values()) p.envoyerEtatCamera(next)
  }
  return next
}

/** Le serveur a accorde une place de camera : on l'ouvre pour de bon. */
function allumerCameraReunion() {
  const pistes = localStream?.getVideoTracks() ?? []
  if (!state.partageParMoi) pistes.forEach((track) => (track.enabled = true))
  else if (cameraAvantPartage) cameraAvantPartage.camOn = true
  setState({ camOn: true, demandeCamera: false })
  diffuserEtatMedia()
  // Reprise par l'ordinateur ou une autre application, la piste est morte :
  // l'allumer n'affichait qu'un bouton, personne ne recevait rien.
  if (!state.partageParMoi && !pistes.some((p) => p.readyState === "live")) void rouvrirCamera()
}

/** Eteint ma camera sans rien demander au serveur (il l'a deja decide). */
function eteindreCameraLocale() {
  if (!state.partageParMoi) {
    for (const track of localStream?.getVideoTracks() ?? []) track.enabled = false
  } else if (cameraAvantPartage) cameraAvantPartage.camOn = false
  setState({ camOn: false })
  diffuserEtatMedia()
}

/**
 * L'ORGANISATEUR COUPE TOUS LES MICROS, OU TOUTES LES CAMERAS (23/12/2026,
 * demande du user). Chacun peut se rallumer ensuite. Le serveur verifie que
 * c'est bien l'organisateur.
 */
export function couperToutLeMonde(media: "audio" | "video"): void {
  if (salleReunion === null) return
  sendMeetingMuteAll(salleReunion, media)
}

/**
 * Les noms connus par la fiche de la reunion, pour ceux que la salle n'a pas
 * nommes (les presents a mon arrivee ne sont annonces que par leur
 * identifiant). Ce qui est deja connu n'est jamais ecrase.
 */
export function completerNomsParticipants(noms: Record<string, string>): void {
  const manquants = Object.entries(noms).filter(([id, nom]) => nom && !state.participantNames[id])
  if (manquants.length === 0) return
  setState({ participantNames: { ...Object.fromEntries(manquants), ...state.participantNames } })
}

/* ----------------- Partage d'ecran ----------------- */

/**
 * De quoi rendre EXACTEMENT l'etat d'avant le partage.
 *
 * `contraintes` nulle veut dire « il n'y avait aucune camera » — une reunion
 * audio, ou un appel audio. C'est une valeur legitime et non un oubli : a la
 * fin du partage il faut alors cesser d'emettre de la video, et surtout pas
 * ouvrir une camera que personne n'avait demandee.
 *
 * `camOn` est le bouton camera tel qu'il etait, pas l'etat de la piste : qui
 * presentait camera eteinte ne doit pas se retrouver a l'image en arretant.
 */
interface EtatCameraAvantPartage {
  contraintes: MediaStreamConstraints | null
  camOn: boolean
}

let pisteEcran: MediaStreamTrack | null = null
let cameraAvantPartage: EtatCameraAvantPartage | null = null

/**
 * L'installation de la piste d'ecran est-elle en cours ?
 *
 * Installer, c'est substituer la piste chez CHAQUE pair, donc autant d'allers-
 * retours qu'il y a de participants. Un arret demande pendant ce temps ferait
 * courir deux substitutions en parallele — l'ecran qui s'installe et la camera
 * qu'on rend — dont l'ordre d'arrivee chez les pairs n'est garanti par rien :
 * l'ecran mort peut gagner et rester fige chez tout le monde. On met donc
 * l'arret en attente, et `demarrerPartageEcran` l'honore des qu'il a fini.
 */
let installationEcranEnCours = false
let arretEcranDemandePendantInstallation = false

/**
 * Ce navigateur sait-il capturer un ecran ?
 *
 * Capacite du NAVIGATEUR seulement, et sans jamais jeter : les navigateurs
 * mobiles, et tout contexte non securise, n'ont pas `getDisplayMedia`, et une
 * simple lecture de propriete est la seule facon de le savoir sans ouvrir de
 * fenetre.
 *
 * ⚠️ Repondre vrai ne suffit PAS a decider d'afficher le bouton : encore
 * faut-il que la session sache porter de la video. Voir `demarrerPartageEcran`.
 */
export function partageEcranSupporte(): boolean {
  if (typeof navigator === "undefined") return false
  return typeof navigator.mediaDevices?.getDisplayMedia === "function"
}

/** Est-ce MOI qui presente en ce moment ? */
export function partageEcranActif(): boolean {
  return state.partageParMoi
}

/**
 * Commence a partager son ecran.
 *
 * MECANISME : aucun. C'est celui du changement de camera, mot pour mot —
 * `appliquerPisteVideo` substitue la piste chez tous les pairs par
 * `replaceTrack`, donc SANS renegocier une seule connexion. Un ecran n'est
 * qu'une autre source de video ; seule l'annonce `meeting_screen` dit aux
 * autres ce que cette piste montre.
 *
 * NE JETTE PAS QUAND L'UTILISATEUR REFUSE. Fermer la fenetre de choix du
 * navigateur est une decision, pas une panne : une exception remonterait en
 * toast d'erreur pour quelqu'un qui a simplement change d'avis. La verite est
 * dans `partageParMoi` — c'est lui, et non la resolution de cette promesse, qui
 * doit piloter le bouton de la salle.
 *
 * ⚠️ IL FAUT UNE SESSION VIDEO. Dans une reunion AUDIO, aucun m-line video n'a
 * ete negocie : il n'existe pas d'emetteur video a substituer, la piste d'ecran
 * n'irait nulle part et la salle se croirait en presentation devant des pairs
 * qui ne voient rien. Y remedier demanderait une renegociation complete, qui
 * n'est pas de ce lot. On refuse donc AVANT d'ouvrir la fenetre de choix, pour
 * ne pas faire choisir un ecran qui ne partirait pas.
 */
export async function demarrerPartageEcran(): Promise<void> {
  if (state.partageParMoi) return
  if (!partageEcranSupporte()) {
    console.warn("[CallManager] partage d'ecran indisponible dans ce navigateur")
    return
  }
  if (!state.activeCallId || !localStream) return
  if (state.callType !== "video") {
    console.warn("[CallManager] partage d'ecran refuse : la session ne porte pas de video")
    return
  }

  /*
   * L'INTENTION SE POSE AVANT LE TRAVAIL, PAS APRES.
   *
   * `partageParMoi` etait pose une fois les pistes substituees chez tous les
   * pairs. Entre le clic et cet instant — la fenetre de choix de l'ecran, puis
   * autant de `replaceTrack` qu'il y a de participants — les DEUX gardes qui
   * protegent le partage lisaient encore « faux », et laissaient passer :
   *
   *  - un second demarrage repassait la garde d'entree : deux fenetres de
   *    choix, et la seconde memorisation de camera photographiait la piste
   *    d'ECRAN installee par la premiere. La camera d'origine etait perdue, et
   *    le retour rouvrait potentiellement un autre objectif ;
   *  - un `ended` emis dans la fenetre etait AVALE : l'ecouteur appelait
   *    `arreterPartageEcran`, qui sortait aussitot, puis `partageParMoi`
   *    passait a vrai. Bouton enfonce sur une piste deja morte, annonce
   *    `partage:true` envoyee quand meme, camera jamais rendue, et les autres
   *    figes sur le dernier cadre.
   *
   * On pose donc l'intention en premier, et `annulerIntentionDePartage` la
   * retire a chaque sortie qui n'aboutit pas.
   */
  setState({ partageParMoi: true })

  /*
   * La camera est notee AVANT d'ouvrir la fenetre de choix : c'est le dernier
   * instant ou la piste video locale est a coup sur la camera. La noter apres
   * ne redeviendrait exact que parce que la garde ci-dessus interdit desormais
   * un second demarrage — mieux vaut ne pas dependre de cela.
   *
   * C'est aussi ce qui rend un arret demande PENDANT le choix inoffensif :
   * sans cette memoire, `arreterPartageEcran` conclurait « rien a rendre » et
   * couperait une camera qui n'avait jamais ete remplacee.
   */
  cameraAvantPartage = memoriserCamera()

  let flux: MediaStream
  try {
    // `audio: false` : le son d'un onglet partirait dans une piste separee que
    // personne ne negocie ici, et couperait la voix en la remplacant.
    flux = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })
  } catch (err) {
    // Refus, fenetre fermee, ou capture interdite par la politique du poste.
    // Rien n'est pose dans `error` : le cas de loin le plus frequent est le
    // refus, et faire surgir un toast alarmant a qui vient de changer d'avis
    // serait pire que le silence. La trace reste en console pour les autres cas.
    console.warn("[CallManager] capture d'ecran non obtenue :", err)
    annulerIntentionDePartage()
    return
  }

  const piste = flux.getVideoTracks()[0]
  if (!piste) {
    flux.getTracks().forEach((t) => t.stop())
    annulerIntentionDePartage()
    return
  }
  // Le choix a pu prendre plusieurs secondes : l'appel peut s'etre termine
  // entre-temps. Sans ce controle on installerait une piste dans un flux mort.
  if (!state.activeCallId || !localStream) {
    flux.getTracks().forEach((t) => t.stop())
    annulerIntentionDePartage()
    return
  }
  // L'intention n'est plus la notre : un arret est passe pendant que la fenetre
  // de choix etait ouverte, et il a deja tout remis en place. Installer cet
  // ecran maintenant le ferait revenir sans que personne ne l'ait redemande.
  if (!state.partageParMoi) {
    flux.getTracks().forEach((t) => t.stop())
    return
  }

  pisteEcran = piste

  /*
   * FIN DU PARTAGE DEPUIS LA BARRE DU NAVIGATEUR. Chrome et Firefox affichent
   * leur propre bandeau « Arreter le partage », qui ne passe evidemment pas par
   * notre bouton : la piste s'eteint toute seule et `ended` est le seul signal
   * qu'on en recoive. Sans cette ecoute, l'application resterait persuadee de
   * presenter, la camera ne reviendrait jamais, et les autres garderaient le
   * dernier cadre de l'ecran fige en plein ecran.
   *
   * `stop()` appele par nous ne declenche PAS `ended` — cette ecoute ne se
   * confond donc pas avec notre propre arret. La garde reste, pour un
   * navigateur qui en deciderait autrement.
   */
  piste.addEventListener("ended", () => {
    if (pisteEcran !== piste) return
    void arreterPartageEcran()
  })

  // `true` et non `state.camOn` : c'est l'ecran qui doit emettre, meme — et
  // surtout — quand la camera etait coupee.
  installationEcranEnCours = true
  arretEcranDemandePendantInstallation = false
  try {
    await appliquerPisteVideo(piste, true)
  } finally {
    installationEcranEnCours = false
  }

  /*
   * ARRET SURVENU PENDANT L'INSTALLATION.
   *
   * Le cas concret : le bandeau « Arreter le partage » du navigateur est
   * clique avant que la piste ait fini de s'installer chez tous les pairs.
   * `arreterPartageEcran` a alors mis sa demande en attente plutot que de
   * croiser deux substitutions de piste ; c'est ici qu'on l'honore.
   *
   * `readyState` est relu en plus du drapeau : une piste peut mourir sans que
   * `ended` soit encore parvenu jusqu'a nous, et l'annoncer serait promettre un
   * ecran deja eteint.
   *
   * Rien n'est annonce a la salle dans ce cas — ni `true`, qui n'a jamais ete
   * vrai, ni un `false` qui l'annulerait : `arreterPartageEcran` s'en charge, et
   * son annonce reste sans effet chez des participants a qui aucun partage
   * n'avait ete declare.
   */
  if (arretEcranDemandePendantInstallation || piste.readyState === "ended") {
    arretEcranDemandePendantInstallation = false
    await arreterPartageEcran()
    return
  }

  /*
   * L'annonce APRES la piste : elle allume le plein ecran chez les autres, et
   * l'y allumer avant montrerait un grand cadre encore vide.
   *
   * Seule une REUNION est annoncee : le serveur n'a de verbe de partage que
   * pour le salon des reunions. Dans un appel ordinaire, l'image passe quand
   * meme — c'est le meme tuyau — mais les autres l'affichent comme une camera.
   * Le jour ou un `call_screen` existera, il se branchera ici.
   */
  if (salleReunion !== null) sendMeetingScreen(salleReunion, true)
}

/**
 * Arrete le partage et remet l'etat d'AVANT — camera coupee comprise.
 *
 * Idempotent : l'arret peut venir du bouton, du bandeau du navigateur, ou du
 * raccrochage, parfois de deux a la fois.
 */
export async function arreterPartageEcran(): Promise<void> {
  if (!state.partageParMoi) return
  // Installation en cours : la demande attend son tour. Voir
  // `installationEcranEnCours` — deux substitutions de piste menees de front
  // peuvent se croiser, et l'ecran mort arriver en dernier chez les pairs.
  if (installationEcranEnCours) {
    arretEcranDemandePendantInstallation = true
    return
  }

  const avant = cameraAvantPartage
  const piste = pisteEcran
  cameraAvantPartage = null
  pisteEcran = null
  setState({ partageParMoi: false })

  // Aucune piste d'ecran n'a jamais ete installee : l'arret est arrive pendant
  // la fenetre de choix du navigateur, alors que l'intention etait deja posee.
  // Rien n'a donc ete annonce a la salle, et la camera n'a pas ete remplacee —
  // elle tourne toujours, la rouvrir la ferait clignoter pour rien. Reposer le
  // bouton, tel que `toggleCamera` a pu le noter entre-temps, suffit.
  if (!piste) {
    if (avant) reposerBoutonCamera(avant.camOn)
    return
  }

  // Prevenir la salle AVANT de rendre la camera : les autres referment le plein
  // ecran pendant que la piste change, au lieu d'afficher un visage en grand a
  // la place de l'ecran le temps de recevoir l'annonce.
  if (salleReunion !== null) sendMeetingScreen(salleReunion, false)

  // La capture est arretee des maintenant : le bandeau du navigateur doit
  // disparaitre au clic, pas a la fin de la reouverture de la camera.
  piste.stop()

  if (!localStream) return
  if (!avant?.contraintes) {
    // Rien a rendre : on cesse d'emettre. Laisser la piste morte en place
    // figerait le dernier cadre de l'ecran chez les autres.
    await retirerLaPisteVideo()
    return
  }

  try {
    const flux = await navigator.mediaDevices.getUserMedia(avant.contraintes)
    const camera = flux.getVideoTracks()[0]
    if (camera) {
      // `avant.camOn` et non l'etat courant : c'est le bouton tel qu'il etait,
      // ou tel que l'utilisateur l'a repose pendant la presentation.
      setState({ camOn: avant.camOn })
      await appliquerPisteVideo(camera, avant.camOn)
      return
    }
    flux.getTracks().forEach((t) => t.stop())
  } catch {
    // L'objectif a pu etre pris par une autre application pendant le partage.
  }
  // Camera irrecuperable : mieux vaut ne plus rien emettre qu'un ecran fige.
  await retirerLaPisteVideo()
}

/**
 * Repose le bouton camera sur les pistes locales.
 *
 * Necessaire des que l'intention de partage a ete posee sans qu'aucun ecran ne
 * soit finalement installe : pendant cette fenetre, `toggleCamera` se contente
 * de NOTER le bouton dans `cameraAvantPartage` — couper la piste video y
 * reviendrait a eteindre la presentation. Si le partage n'a pas lieu, la camera
 * tourne toujours et personne ne lui a transmis le dernier clic.
 */
function reposerBoutonCamera(camOn: boolean): void {
  localStream?.getVideoTracks().forEach((track) => {
    track.enabled = camOn
  })
  if (state.camOn !== camOn) setState({ camOn })
}

/**
 * Retire l'intention de partage posee avant le travail, sans rien annoncer.
 *
 * Sortie sans partage : refus de la fenetre de choix, appel termine pendant le
 * choix, ou capture rendue sans piste video. Rien n'a ete dit a la salle et
 * aucune piste n'a bouge — il n'y a donc que ce qu'on avait pose a defaire.
 */
function annulerIntentionDePartage(): void {
  const avant = cameraAvantPartage
  cameraAvantPartage = null
  pisteEcran = null
  arretEcranDemandePendantInstallation = false
  setState({ partageParMoi: false })
  if (avant) reposerBoutonCamera(avant.camOn)
}

/**
 * Note la camera en cours pour pouvoir la rouvrir a l'identique.
 *
 * On retient les CONTRAINTES et non la piste : `appliquerPisteVideo` arrete
 * l'ancienne en installant l'ecran, et c'est voulu — garder la camera ouverte
 * pendant toute une presentation laisserait son temoin allume, et sur mobile
 * empecherait la capture, un seul objectif pouvant etre ouvert a la fois.
 */
function memoriserCamera(): EtatCameraAvantPartage {
  const courante = localStream?.getVideoTracks()[0]
  if (!courante) return { contraintes: null, camOn: state.camOn }
  const deviceId = courante.getSettings().deviceId
  return {
    contraintes: {
      // Par identifiant quand on l'a : sur un poste a plusieurs cameras,
      // `video: true` en rendrait une autre que celle qu'on montrait.
      video: deviceId ? { deviceId: { exact: deviceId } } : true,
      audio: false,
    },
    camOn: state.camOn,
  }
}

/** Efface le marqueur "appel termine" (apres l'ecran de fin). */
/** Affichage persistant pendant navigation chat/application. Ne touche jamais aux flux WebRTC. */
/** Change la taille de la fenetre d'appel, depuis n'importe laquelle des trois. */
export function setCallDisplayMode(mode: CallDisplayMode): void {
  if (state.activeCallId) setState({ displayMode: mode })
}

/** Bascule haut-parleur / ecoute a l'oreille de l'appel en cours (appels audio). */
/** Dirige le son de l'appel vers cet appareil, et le retient pour les suivants. */
export function choisirSortieAudio(id: string | null): void {
  retenirSortie(id)
  setState({ sortieAudioId: id })
}

export function setCallAudioOutput(mode: AudioOutputMode): void {
  if (state.activeCallId) setState({ audioOutput: mode })
}

export function minimizeActiveCall(): void {
  setCallDisplayMode("small")
}
export function restoreActiveCall(): void {
  setCallDisplayMode("full")
}

export function acknowledgeCallEnded() {
  if (state.endedAt !== null || state.error !== null) {
    setState({ endedAt: null, error: null })
  }
}

/**
 * Verifie qu'une demande visant un tiers est realisable, et renvoie le numero
 * Alanya normalise. Inviter et transferer ont exactement les memes prerequis :
 * un appel en cours, et un numero valide qui n'est pas le sien.
 */
function cibleDeLaDemande(numeroSaisi: string, sansAppel: Cle): string {
  if (!state.activeCallId) {
    throw new Error(tr(sansAppel))
  }
  const numero = normalizeAlanyaNumber(numeroSaisi)
  if (!isValidAlanyaNumber(numero)) {
    throw new Error(tr("call_invalid_alanya_number"))
  }
  if (numero === normalizeAlanyaNumber(loadSessionUser()?.phone ?? "")) {
    throw new Error(tr("call_own_number"))
  }
  return numero
}

/**
 * Invite un tiers dans l'appel en cours, par son numero Alanya, SANS quitter.
 *
 * Seul le serveur peut faire sonner quelqu'un : `call_invite` lui demande de
 * sonner le numero et de l'ajouter aux participants. L'invite arrive ensuite
 * comme n'importe quel participant — le `call_state` "joined" qui suit monte
 * le flux WebRTC sans traitement particulier. L'appel devient multi-partie.
 */
export async function inviteToCall(publicNumber: string): Promise<void> {
  const numero = cibleDeLaDemande(publicNumber, "call_no_call_to_invite")
  // Trois personnes au plus (23/12/2026) : la place a pu etre prise pendant
  // que l'on choisissait, par un autre participant.
  if (!state.peutInviter) {
    throw new Error(tr("call_limit", { n: state.placesMax ?? 3 }))
  }
  setState({ isGroup: true })
  // L'invite sonne : la salle n'est plus consideree comme vide, meme si tous
  // les autres raccrochent avant qu'il decroche. La reservation se perime au
  // bout du temps de sonnerie, sans quoi une invitation sans reponse tiendrait
  // l'appel ouvert indefiniment.
  invitationsEnVol += 1
  annulerSolitude()
  const appel = state.activeCallId as string
  setTimeout(() => {
    if (state.activeCallId !== appel) return
    if (invitationsEnVol > 0) invitationsEnVol -= 1
    setState({})
    verifierSolitude()
  }, RING_TIMEOUT_MS)
  setState({})
  sendCallInvite(appel, numero)
}

/**
 * Transfert supervise : on invite la cible, et des qu'elle a REJOINT, on quitte
 * l'appel — qui continue entre le correspondant d'origine et elle.
 *
 * On ne raccroche donc pas tout de suite : partir avant que la cible ait
 * decroche couperait le correspondant, et un transfert refuse laisserait tout
 * le monde en plan. C'est le meme protocole que l'application mobile.
 */
export async function transferCall(publicNumber: string): Promise<void> {
  const numero = cibleDeLaDemande(publicNumber, "call_no_call_to_transfer")
  cibleDuTransfert = null
  setState({ transferPending: true, error: null })
  sendCallInvite(state.activeCallId as string, numero, true)
}

/** L'initiateur quitte SANS terminer l'appel pour les autres (transfert). */
async function acheverLeTransfert(callId: string): Promise<void> {
  cibleDuTransfert = null
  // Neutralise l'appel local avant le nettoyage, pour ignorer les echos.
  setState({ activeCallId: null, transferPending: false })
  try {
    await leaveCallRest(callId)
  } catch {
    // l'etat serveur sera corrige par le prochain evenement
  }
  sendCallState(callId, "left", myUserId() ?? undefined, myDisplayName())
  signalBuffer.delete(callId)
  clearCall(true)
}
