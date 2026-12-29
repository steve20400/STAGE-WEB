import type { DescripteurMedia } from "../services/e2ee-media"

/** Un fichier attache a un message, tel que le backend le decrit. */
export interface MediaJointe {
  id: string
  url: string
  filename: string
  mimeType: string
  sizeBytes: number
  durationMs: number | null
  /** Chiffré de bout en bout : à déchiffrer, JAMAIS à afficher tel quel. */
  chiffre?: boolean
}

// `failed` : l’envoi a échoué — la bulle garde son texte et propose « Réessayer ».
export type MessageStatus = "sending" | "sent" | "delivered" | "read" | "failed"
// `contact` et `location` : fiches de contact et positions partagées. Leur
// charge utile est du JSON dans `content` — voir `services/message-payload.ts`,
// miroir du format que le serveur impose aux trois clients.
export type MessageType =
  | "text"
  | "file"
  | "image"
  | "audio"
  | "video"
  | "system"
  | "contact"
  | "location"
  // Un sticker (24/10/2026) : sa charge JSON est dans `content`.
  | "sticker"

export interface ConversationMock {
  id: string
  name: string
  initials: string
  colorIdx: number
  lastMessage: string
  lastMessageType: MessageType
  time: string
  unread: number
  /**
   * Notifications coupees pour MOI dans cette conversation.
   *
   * Facultatif : absent d'un backend anterieur et des conversations de
   * demonstration. L'interrupteur part alors de « non ».
   */
  sourdine?: boolean
  /** Sourdine pour un temps : jusqu'a quand (01/11/2026). */
  sourdineJusqua?: string | null
  /** En groupe : notifie seulement quand on me mentionne. */
  mentionsSeulement?: boolean
  /** Ajoute par quelqu'un, pas encore « Rester ». */
  arriveeAConfirmer?: boolean
  online: boolean
  isGroup: boolean
  /**
   * Conversation avec SOI-MEME — le « Moi » ou l'on se garde des notes. Vient du
   * serveur, qui seul sait qu'une conversation non-groupe a UN participant est
   * la sienne ; le client ne le recalcule pas.
   */
  isSelf?: boolean
  /**
   * Fil avec le compte officiel « Alanya Work » : on n'y repond pas. Vient du
   * serveur ; absent = non. L'ecran remplace alors la saisie par un bandeau.
   */
  officiel?: boolean
  /** Le badge a cote du nom, decide par le serveur ; absent = aucun. */
  badge?: { type: string; image: string; libelle: string } | null
  members?: string[]
  membersInfo?: Array<{
    id: string
    pseudo?: string | null
    publicNumber?: string
    role?: string
    /** Photo de profil. Absente = on retombe sur les initiales. */
    avatarUrl?: string | null
    /** 0/1 — deja masque a 0 par le serveur si la personne cache sa presence. */
    isOnline?: number
    /**
     * Derniere activite du membre, ISO-8601, ou null.
     *
     * L'API l'envoie par membre depuis longtemps ; le web ne la DECLARAIT pas,
     * et ne pouvait donc pas ecrire « vu il y a 20 min » sous un nom. Ajoutee
     * le 13/12/2026, en meme temps que l'affichage.
     */
    lastSeen?: string | null
  }>
  isPinned?: boolean
  /**
   * Verrou pose par un appareil de MON compte, s'il y en a un.
   *
   * Present dans la liste pour que l'indice s'affiche sans ouvrir la
   * conversation : savoir qu'elle est deja prise en charge par un collegue est
   * precisement ce qu'on veut voir avant de cliquer.
   */
  lock?: { appareilId: number; detenteur: string | null; expiresAt: string } | null
  /**
   * Ce compte peut-il réserver une conversation ? Seulement s'il est rattaché
   * à une entreprise (14/12/2026). Absent chez un serveur plus ancien.
   */
  reservable?: boolean
  /** Photo de profil de l'interlocuteur (data-URL miniature ou URL). */
  avatar?: string | null
  /** Qui a envoye le dernier message : sert a nommer les avis systeme. */
  lastMessageSenderId?: string | null
}

export interface ChatInfoMock {
  id: string
  name: string
  initials: string
  colorIdx: number
  online: boolean
  isGroup: boolean
  members?: string[]
  membersInfo?: Array<{
    id: string
    pseudo?: string | null
    publicNumber?: string
    role?: string
    /** Photo de profil. Absente = on retombe sur les initiales. */
    avatarUrl?: string | null
    /** 0/1 — deja masque a 0 par le serveur si la personne cache sa presence. */
    isOnline?: number
    /**
     * Derniere activite du membre, ISO-8601, ou null.
     *
     * L'API l'envoie par membre depuis longtemps ; le web ne la DECLARAIT pas,
     * et ne pouvait donc pas ecrire « vu il y a 20 min » sous un nom. Ajoutee
     * le 13/12/2026, en meme temps que l'affichage.
     */
    lastSeen?: string | null
  }>
  typing?: boolean
  /** Verrou pose par un appareil de mon compte, ou null. Voir ConversationMock. */
  lock?: { appareilId: number; detenteur: string | null; expiresAt: string } | null
  /** Voir ConversationMock. */
  reservable?: boolean
}

/**
 * Une mention `@` : le compte vise, et le texte ecrit dans le message.
 *
 * ⚠️ `libelle` N'EST PAS LE PSEUDO COURANT, c'est ce qui a ete insere a
 * l'envoi, fige par le serveur. C'est ce texte qu'il faut retrouver dans le
 * message pour le mettre en evidence — un pseudo change depuis ne s'y
 * trouverait plus — et il garde lisible la mention de quelqu'un qui a quitte le
 * groupe.
 */
export interface MentionMessage {
  userId: string
  libelle: string
}

/** Un bouton d'action sous un message officiel : un lien, ou un écran. */
export interface BoutonMessage {
  label: string
  action: "url" | "route"
  target: string
}

export interface ChatMessageMock {
  /**
   * Avancement de l'ENVOI d'un média, de 0 à 1, tant que le message est
   * « sending » (chapitre 46). Absent une fois le message parti.
   */
  progressionEnvoi?: number
  /**
   * Cet envoi peut-il être mis en pause ? (25/11/2026)
   *
   * ⚠️ PAS TOUS : seul un fichier envoyé EN MORCEAUX s'interrompt. Sous le
   * seuil, le fichier part d'un seul bloc et un bouton « pause » mentirait.
   */
  envoiPausable?: boolean
  /** Cet envoi est-il en pause ? Suit le contrôle, qui seul fait foi. */
  envoiEnPause?: boolean
  /**
   * Ce message est-il chiffre de bout en bout ?
   *
   * ⚠️ IL VIENT DU SERVEUR, qui le deduit de l existence d une enveloppe — pas
   * de l absence de contenu. Un message en clair peut legitimement n avoir
   * aucun texte, comme un media sans legende.
   */
  chiffre?: boolean
  /**
   * Appel que ce message prolonge — une messagerie vocale laissee apres un
   * appel sans reponse. `null` pour un message ordinaire.
   */
  callId?: string | null
  id: string
  senderId: string
  content: string
  type: MessageType
  status: MessageStatus
  /**
   * Les mentions `@` du message — groupes seulement.
   *
   * 🔴 LE TEXTE PORTE « @Dominique » EN CLAIR ; cette liste dit QUEL compte est
   * vise. Sans elle, mettre en evidence reviendrait a chercher un pseudo dans
   * une phrase, et notifier reviendrait a le deviner — ce qui echoue des que
   * deux membres portent le meme nom.
   */
  mentions?: MentionMessage[]
  /**
   * Le texte tape apres le « @ » quand le message mentionne TOUT le groupe.
   *
   * Un libelle et non un booleen : c'est lui qui permet de retrouver la mention
   * dans le texte pour la surligner, et il depend de la langue de l'AUTEUR —
   * « all », « tous », « alle ». Absent = pas de mention collective.
   */
  mentionTousLibelle?: string | null
  /**
   * Les boutons d'action d'un message officiel (bienvenue de la console,
   * 24/10/2026), dans la langue du lecteur. Ils remplacent le texte de repli.
   */
  boutons?: BoutonMessage[]
  /**
   * Photo, video ou vocal A VUE UNIQUE (02/10/2026). Le web ne l'ouvre pas :
   * il affiche une pastille invitant a l'ouvrir sur le telephone, ou le
   * visionneur bloque la capture d'ecran. Le serveur refuse d'ailleurs le
   * media a quiconque ne l'a pas ouvert.
   */
  vueUnique?: boolean
  /**
   * Le média CHIFFRÉ de bout en bout, tel que l'enveloppe l'a livré : sa clé,
   * son empreinte, son aperçu (chapitre 23). Présent = le fichier du serveur
   * est illisible, et c'est ce descripteur qui permet de l'ouvrir.
   */
  mediaChiffre?: DescripteurMedia
  /**
   * Message de GROUPE chiffré dont la clé (cette version) n'est pas encore sur
   * cet appareil (lot 7) : la bulle dit « en attente de la clé du groupe »
   * plutôt que « indisponible ». Elle arrivera par la relève.
   */
  attenteCle?: boolean
  /** Expediteur : quelqu'un l'a ouverte. Destinataire : je l'ai ouverte. */
  vueUniqueOuverte?: boolean
  /** Le fichier a ete efface du stockage. */
  vueUniqueEffacee?: boolean
  /**
   * Le statut auquel ce message repond.
   *
   * RECOPIE par le serveur, jamais reference : un statut est purge au bout de
   * 24 h, et une citation qui pointerait vers lui disparaitrait avec. Ce qui est
   * ici reste donc lisible meme apres l'expiration du statut d'origine.
   */
  statutCite?: {
    statusId: string
    authorId: string
    type: string
    text: string | null
    mediaUrl: string | null
    bgColor: string | null
  } | null
  /**
   * Pseudo de l'appareil qui a envoye le message.
   *
   * Present UNIQUEMENT si le lecteur appartient au meme compte que
   * l'expediteur : le serveur ne met pas ce champ dans la charge des autres
   * comptes. Le client n'a donc rien a filtrer, il affiche ce qu'il recoit.
   */
  nomAgent?: string | null
  /**
   * Appareil qui a envoye le message. Present seulement avec `nomAgent`, donc
   * uniquement pour les appareils du compte emetteur. Sert a se reconnaitre :
   * un poste n'affiche pas son propre nom au-dessus de ses propres messages.
   */
  appareilId?: number | null
  timestamp: Date
  fileName?: string
  fileSize?: string
  /** Id du message cite (reponse). */
  replyTo?: string
  /** Apercu du message cite, fourni par le backend meme si le message n'est pas charge. */
  replySnapshot?: {
    senderId: string
    content: string | null
    type: MessageType
    isDeleted: boolean
  }
  /** URL relative backend du media attache (/api/media/{id}). */
  mediaUrl?: string
  mediaMime?: string
  durationMs?: number
  /**
   * TOUS les medias du message, quand il en porte plusieurs.
   *
   * Le mobile envoie un lot de fichiers comme UN SEUL message portant N medias,
   * la ou le web en envoie N messages d'un media chacun. Les champs `mediaUrl` /
   * `mediaMime` ci-dessus ne decrivent que le PREMIER : tant qu'on s'en tenait a
   * eux, un envoi de trois videos depuis un telephone s'affichait ici comme une
   * seule video, et les deux autres etaient perdues sans le moindre signe.
   *
   * Absent ou de longueur 1 quand le message ne porte qu'un media : les champs
   * simples suffisent alors, et tout le rendu existant continue de les lire.
   */
  medias?: MediaJointe[]
  /** Message supprime "pour tous" : on affiche un placeholder. */
  isDeleted?: boolean
  /**
   * Renseigne = le message a ete modifie apres coup ; on affiche « modifie »
   * a cote de l'heure, comme le mobile. Absent = jamais modifie.
   *
   * La DATE elle-meme n'est pas affichee aujourd'hui — seule sa presence
   * compte. Elle est conservee plutot qu'un simple booleen parce que le
   * serveur la fournit deja (REST et WebSocket) et qu'un « modifie a 14h03 »
   * ne demanderait alors aucun aller-retour supplementaire.
   */
  editedAt?: Date
  /** Les réactions, une par personne au plus. `userId` BRUT, le mien compris. */
  reactions?: ReactionMessage[]
}

/** La réaction d'une personne à un message. */
export interface ReactionMessage {
  userId: string
  emoji: string
}

// Sans photo, comme sur le mobile (05/12/2026, demande du user) : une
// personne a son initiale blanche sur l'or (#D4A574), un groupe sur le vert
// forêt (#2D6A4F) en clair, l'indigo (#3B3B7A) en sombre. Les cinq entrées
// restent pour les appelants qui indexent par `colorIdx`.
const COULEUR_PERSONNE = { bg: "var(--av-personne-bg)", text: "var(--av-personne-fg)" }
export const CHAT_COLORS = [COULEUR_PERSONNE, COULEUR_PERSONNE, COULEUR_PERSONNE, COULEUR_PERSONNE, COULEUR_PERSONNE]
export const CHAT_COLOR_GROUPE = { bg: "var(--av-groupe-bg)", text: "var(--av-groupe-fg)" }

export const MOCK_CONVERSATIONS: ConversationMock[] = [
  {
    id: "1",
    name: "Kevin Manga",
    initials: "KM",
    colorIdx: 0,
    lastMessage: "T'as envoyé le TP de BD ?",
    lastMessageType: "text",
    time: "10:43",
    unread: 2,
    online: true,
    isGroup: false,
    isPinned: true,
  },
  {
    id: "2",
    name: "Groupe Alanya II",
    initials: "GA",
    colorIdx: 1,
    lastMessage: "Réunion demain à 14h sur Teams",
    lastMessageType: "text",
    time: "09:12",
    unread: 5,
    online: false,
    isGroup: true,
    isPinned: true,
    members: ["KM", "LA", "PE", "NF"],
  },
  {
    id: "3",
    name: "Dr. NANA BINKEU",
    initials: "NB",
    colorIdx: 2,
    lastMessage: "Votre cahier des charges est reçu",
    lastMessageType: "text",
    time: "Hier",
    unread: 0,
    online: false,
    isGroup: false,
  },
  {
    id: "4",
    name: "Laure Ateba",
    initials: "LA",
    colorIdx: 3,
    lastMessage: "📎 rapport_final_v2.pdf",
    lastMessageType: "file",
    time: "Hier",
    unread: 0,
    online: true,
    isGroup: false,
  },
  {
    id: "5",
    name: "Paul Essomba",
    initials: "PE",
    colorIdx: 4,
    lastMessage: "La démo est prête pour vendredi",
    lastMessageType: "text",
    time: "Lun.",
    unread: 0,
    online: false,
    isGroup: false,
  },
  {
    id: "6",
    name: "Nina Fouda",
    initials: "NF",
    colorIdx: 0,
    lastMessage: "🎵 voice_message.mp3",
    lastMessageType: "audio",
    time: "Dim.",
    unread: 0,
    online: false,
    isGroup: false,
  },
  {
    id: "7",
    name: "Projet Réseau",
    initials: "PR",
    colorIdx: 1,
    lastMessage: "📷 photo_circuit.jpg",
    lastMessageType: "image",
    time: "Sam.",
    unread: 0,
    online: false,
    isGroup: true,
    members: ["KM", "PE", "NF"],
  },
]

export const MOCK_CHAT_INFOS: Record<string, ChatInfoMock> = {
  "1": { id: "1", name: "Kevin Manga", initials: "KM", colorIdx: 0, online: true, isGroup: false },
  "2": {
    id: "2",
    name: "Groupe Alanya II",
    initials: "GA",
    colorIdx: 1,
    online: false,
    isGroup: true,
    members: ["KM", "LA", "PE", "NF"],
  },
  "3": {
    id: "3",
    name: "Dr. NANA BINKEU",
    initials: "NB",
    colorIdx: 2,
    online: false,
    isGroup: false,
  },
  "4": { id: "4", name: "Laure Ateba", initials: "LA", colorIdx: 3, online: true, isGroup: false },
  "5": {
    id: "5",
    name: "Paul Essomba",
    initials: "PE",
    colorIdx: 4,
    online: false,
    isGroup: false,
  },
}

export const MOCK_CHAT_MESSAGES: ChatMessageMock[] = [
  {
    id: "m1",
    senderId: "km",
    content: "Salut ! T'as avancé sur la partie base de données ?",
    type: "text",
    status: "read",
    timestamp: new Date(Date.now() - 3600000 * 2),
  },
  {
    id: "m2",
    senderId: "me",
    content: "Oui ! J'ai fini les tables users et messages. Le schéma est propre.",
    type: "text",
    status: "read",
    timestamp: new Date(Date.now() - 3600000 * 2 + 60000),
  },
  {
    id: "m3",
    senderId: "km",
    content: "Respect. T'as pensé aux index sur sender_id et conv_id ?",
    type: "text",
    status: "read",
    timestamp: new Date(Date.now() - 3600000),
  },
  {
    id: "m4",
    senderId: "me",
    content: "Oui, et aussi sur email et sent_at pour les performances.",
    type: "text",
    status: "read",
    timestamp: new Date(Date.now() - 3600000 + 30000),
    replyTo: "m3",
  },
  {
    id: "m5",
    senderId: "km",
    content: "rapport_architecture.pdf",
    type: "file",
    status: "read",
    timestamp: new Date(Date.now() - 1800000),
    fileName: "rapport_architecture.pdf",
    fileSize: "1.2 Mo",
  },
  {
    id: "m6",
    senderId: "me",
    content: "Je regarde ça maintenant, merci !",
    type: "text",
    status: "delivered",
    timestamp: new Date(Date.now() - 900000),
  },
  {
    id: "m7",
    senderId: "km",
    content: "T'as envoyé le TP de BD ?",
    type: "text",
    status: "read",
    timestamp: new Date(Date.now() - 300000),
  },
]
