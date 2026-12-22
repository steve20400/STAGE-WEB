import { apiRequest } from "../../../../src/lib/api-client"
import { FenetreSignalement } from "../../../../src/components/signalement"
import { FenetreDemandesGroupe, FenetreLienGroupe } from "../../../../src/components/groupe-lien"
import { ChoixAccesGroupe } from "../../../../src/components/choix-acces-groupe"
import { Icone } from "../../../../src/components/icone"
import { useEffect, useState, type ReactNode } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { useToast } from "../../../../src/components/toast"
import { loadContacts } from "../../../../src/data/contacts"
import { loadLocalConversations } from "../../../../src/data/local-conversations"
import { findLocalGroup } from "../../../../src/data/local-groups"
import { fetchContacts } from "../../../../src/services/contacts-service"
import {
  definirAutoConversation,
  definirLangueSource,
  reglagesDe,
  traductionGlobaleActive,
  EVENEMENT_REGLAGES_TRADUCTION,
} from "../../../../src/services/traduction-conversation"
import {
  fetchConversationById,
  addMembersToGroup,
  deleteGroupConversation,
  leaveGroup as leaveGroupApi,
  removeGroupMember,
  setGroupMemberRole,
} from "../../../../src/services/chats-service"
import { lancerAppel } from "../../../../src/services/lancer-appel"
import { getMyUserId } from "../../../../src/data/session-user"
import { estChiffree } from "../../../../src/services/e2ee-fil"
import { changerCle } from "../../../../src/services/e2ee-groupe-admin"
import { E2eeVerification } from "./e2ee-verification"
import { FichiersPartages } from "./fichiers-partages"
import { GroupesCommuns } from "./groupes-communs"
import { formatAlanyaNumber } from "../../../../src/lib/alanya-number"
import { CartesContact } from "./cartes-contact"
import "./carte-groupe.css"
import {
  LANGUAGE_CODES,
  langueInitiale,
  libelleLangue,
  traduire,
  useTranslation,
} from "../../../../src/i18n"
import { avatarDisplaySrc } from "../../../../src/lib/avatar"
import EncartPublicite from "./encart-publicite"
import {
  bloquer,
  debloquer,
  listerBloques,
  type PersonneBloquee,
} from "../../../../src/services/blocked-service"
import { AvatarCircle } from "../../../../src/components/avatar-circle"
import { MenuContact } from "../../../../src/components/menu-contact"
import {
  FormulaireEnregistrerContact,
  IconeAjouterPersonne,
} from "../../../../src/components/enregistrer-inconnu"
import { useEstContact } from "../../../../src/hooks/use-est-contact"
import { ChoixActions } from "../../../../src/components/photo-profil"
import type { Cle } from "../../../../src/i18n"
import {
  changerAccesGroupe,
  changerReglagesGroupe,
  definirSourdineDetail,
  lireGroupe,
  modifierDescription,
  reglagesConnus,
  type CleReglage,
  type ReglagesGroupe,
} from "../../../../src/services/groupe-service"

/** Au-dela, la liste des membres se replie derriere « Voir plus » (01/11/2026). */
const MEMBRES_VISIBLES = 8

/** Les quatre reglages du groupe : cle, titre, explication. */
const REGLAGES_GROUPE: Array<[CleReglage, Cle, Cle]> = [
  ["adminsSeulsEcrivent", "grp_set_admins_send", "grp_set_admins_send_sub"],
  ["adminsSeulsModifient", "grp_set_admins_edit", "grp_set_admins_edit_sub"],
  ["adminsSeulsAjoutent", "grp_set_admins_add", "grp_set_admins_add_sub"],
  ["historiqueCacheNouveaux", "grp_set_hide_history", "grp_set_hide_history_sub"],
]

type BackendGroupMember =
  | string
  | { id?: string; pseudo?: string | null; publicNumber?: string | null; role?: string }

interface Member {
  id: string
  name: string
  initials: string
  color: string
  role: "admin" | "member"
  online: boolean
  avatar?: string | null
  /** Alanya ID, affiche sous le nom : c'est par lui qu'on ajoute un contact. */
  alanyaId?: string
}


interface ConvInfo {
  id: string
  /**
   * Notifications coupees pour MOI. Facultatif : le panneau part de « non »
   * quand l'appelant ne le renseigne pas.
   */
  sourdine?: boolean
  sourdineJusqua?: string | null
  mentionsSeulement?: boolean
  name: string
  initials: string
  /** Photo de profil de l'interlocuteur, ou du groupe. */
  avatar?: string | null
  color: string
  isGroup: boolean
  description?: string
  members: Member[]
  createdAt: string
  online?: boolean
  statusMsg?: string
  /** Alanya ID de l'interlocuteur, pour une conversation a deux. */
  alanyaId?: string
  /**
   * L'identifiant de COMPTE du correspondant, en tête-à-tête.
   *
   * ⚠️ IL NE SE DÉDUIT PAS DE `members`. Pour une conversation à deux, cette
   * liste porte UNE entrée dont l'`id` est celui de la CONVERSATION — pratique
   * pour l'affichage, faux pour la cryptographie : un code de sécurité calculé
   * là-dessus ne correspondrait à personne. On transporte donc l'identifiant du
   * compte à part, renseigné par chacun des deux constructeurs.
   */
  pairUserId?: string
  /** Fil avec le compte officiel « Alanya Work » : il ne s'enregistre pas. */
  officiel?: boolean
  /** Le nom que le correspondant s'est donné — proposé quand on l'enregistre. */
  pseudoPair?: string | null
}

interface PendingAction {
  title: string
  description: string
  confirmLabel: string
  tone: "warning" | "danger"
  onConfirm: () => void
}

const COLORS: Record<string, { bg: string; fg: string }> = {
  amber: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
  blue: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
  violet: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
  teal: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
  rose: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
}


interface ConvInfoPanelProps {
  convId?: string
  onClose?: () => void
  info: ConvInfo
}

export function ConvInfoPanel({ convId, onClose, info: propInfo }: ConvInfoPanelProps) {
  const navigate = useNavigate()
  const { success, warning, info, error } = useToast()
  const conv = propInfo

  /*
   * ENREGISTRER LE CORRESPONDANT, d'ici aussi (retour des testeurs, 14/11/2026 :
   * il fallait recopier son ID dans « nouveau contact »). Le bandeau de la
   * discussion propose le même geste ; celui-ci reste quand on l'a masqué.
   *
   * `pairUserId` n'existe qu'avec un VRAI correspondant : il manque dans mes
   * notes, où il n'y a que moi.
   */
  const numeroAEnregistrer =
    !conv.isGroup && conv.pairUserId && !conv.officiel && conv.alanyaId ? conv.alanyaId : null
  const estContact = useEstContact(numeroAEnregistrer)
  const [enregistrementOuvert, setEnregistrementOuvert] = useState(false)

  const [tab, setTab] = useState<"membres" | "fichiers">("membres")
  // Nombre de fichiers partagés, connu quand le panneau a fini de les relever.
  const [nbFichiers, setNbFichiers] = useState<number | null>(null)

  /*
   * ARRIVEE PAR UNE MENTION COLLECTIVE : « #membres » dans l'adresse.
   *
   * Cliquer « @tous » ouvre ces parametres A LA HAUTEUR de la liste des
   * membres. On selectionne donc l'onglet ET on y fait defiler — arriver en
   * haut d'une page de reglages quand on a demande la liste des membres
   * obligerait a la chercher.
   *
   * L'onglet est deja « membres » par defaut ; l'ancre sert surtout au
   * DEFILEMENT, et couvre le cas ou l'on revient sur « fichiers ».
   */
  useEffect(() => {
    if (typeof window === "undefined") return
    if (window.location.hash !== "#membres") return
    setTab("membres")
    // Apres la peinture : la liste n'existe pas encore au moment ou l'effet
    // s'execute, et un defilement vers un element absent ne fait rien.
    const id = window.requestAnimationFrame(() => {
      document.querySelector("[data-section-membres]")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      })
    })
    return () => window.cancelAnimationFrame(id)
  }, [])
  /**
   * Notifications coupees pour cette conversation.
   *
   * ⚠️ SEMEE PAR LE SERVEUR, et non partie de `false`. Cet interrupteur ne
   * commandait rien : un etat local, un message « Conversation mise en
   * sourdine », et aucune trace nulle part. Le panneau etant demonte a sa
   * fermeture, l'etat ne survivait meme pas a l'ecran — on rouvrait et
   * l'interrupteur etait revenu tout seul.
   */
  const [muteNotifs, setMute] = useState(Boolean(propInfo?.sourdine))
  const [sourdineEnCours, setSourdineEnCours] = useState(false)
  // La conversation peut arriver APRES le premier rendu : sans ceci,
  // l'interrupteur resterait sur son etat de depart.
  useEffect(() => {
    if (propInfo?.sourdine !== undefined) setMute(propInfo.sourdine)
  }, [propInfo?.sourdine])
  /**
   * Traduction de cette conversation, en TROIS etats.
   *
   * 🔴 `null` N'EST PAS `false`. Il veut dire « suit le reglage general », et
   * c'est le troisieme etat sans lequel tout le mecanisme s'effondre : avec un
   * simple interrupteur, l'application confondrait « jamais touche » et
   * « eteint volontairement », et activer le general rallumerait des
   * conversations qu'on avait expressement eteintes.
   *
   * Lecture paresseuse : la fonction touche `localStorage`, et ce panneau se
   * remonte a chaque ouverture.
   */
  const [autoTrad, setAutoTrad] = useState<boolean | null>(
    () => reglagesDe(conv.id).auto
  )
  /** Langue declaree du correspondant, ou `null` pour la detection. */
  const [langueSource, setLangueSource] = useState<string | null>(
    () => reglagesDe(conv.id).langueSource
  )
  /**
   * Ce que l'interrupteur MONTRE : l'etat reellement applique.
   *
   * `null` veut dire « suit le general » — il faut donc aller le lire pour
   * savoir ce qui se passe vraiment dans cette discussion.
   */
  const tradEffective = autoTrad ?? traductionGlobaleActive()

  useEffect(() => {
    const relire = () => {
      const r = reglagesDe(conv.id)
      setAutoTrad(r.auto)
      setLangueSource(r.langueSource)
    }
    relire()
    // Le service corrige sa copie quand le serveur repond : on relit plutot que
    // de croire ce qu'on vient d'envoyer, pour afficher ce qui est REELLEMENT
    // enregistre.
    window.addEventListener(EVENEMENT_REGLAGES_TRADUCTION, relire)
    return () => window.removeEventListener(EVENEMENT_REGLAGES_TRADUCTION, relire)
  }, [conv.id])
  /**
   * Ligne de blocage visant ce correspondant, ou null. On garde la ligne et non
   * un simple booleen : c'est son identifiant qui sert a debloquer.
   *
   * Bloquer n'est PAS verrouiller : ici on empeche les messages de cette
   * personne d'arriver chez soi ; le verrou, lui, empechera les autres
   * appareils de son propre compte d'ecrire. Deux fonctions, deux emplacements.
   */
  const [blocage, setBlocage] = useState<PersonneBloquee | null>(null)
  const [blocageEnCours, setBlocageEnCours] = useState(false)
  /** La fenêtre « Signaler » (18/11/2026). */
  const [signalement, setSignalement] = useState(false)
  const { t, language: langueLecture } = useTranslation()
  const [members, setMembers] = useState<Member[]>(conv.members)
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  /*
   * VÉRIFIER UN MEMBRE D'UN GROUPE CHIFFRÉ (lot 7) : le même écran qu'en
   * tête-à-tête, avec ce membre. C'est la seule parade contre un appareil
   * glissé par le serveur dans le compte d'un membre (chapitre 31).
   */
  const [membreAVerifier, setMembreAVerifier] = useState<{ id: string; name: string } | null>(null)

  /*
   * L'IDENTIFIANT DU CORRESPONDANT, en tête-à-tête — celui dont on compare la
   * clé. `null` en groupe, et `null` aussi tant que la liste des membres n'est
   * pas connue : la rangée du code de sécurité ne paraît qu'une fois qu'on sait
   * à qui elle s'adresse, plutôt que d'ouvrir un écran sans destinataire.
   */
  const pairId = conv.isGroup ? null : (conv.pairUserId ?? null)
  const [showAddMember, setShowAddMember] = useState(false)

  // Groupe sans photo : la couleur des groupes du mobile (05/12/2026).
  const color = conv.isGroup
    ? { bg: "var(--av-groupe-bg)", fg: "var(--av-groupe-fg)" }
    : COLORS[conv.color]
  /**
   * Mon identifiant de compte, lu une fois : il sert a la fois a savoir si
   * j'administre le groupe et a reconnaitre MA ligne dans la liste des membres.
   */
  const monId = getMyUserId()
  const isAdmin = members.find((member) => member.id === monId)?.role === "admin"

  /*
   * LE GROUPE LUI-MEME (01/11/2026, repris d'Alanya2026) : description,
   * proprietaire, reglages. Les gestes suivent les droits : seul le
   * proprietaire change les roles et retire un admin, personne ne retire le
   * proprietaire, et le groupe peut ouvrir l'edition ou l'ajout a tous.
   */
  const [reglages, setReglages] = useState<ReglagesGroupe | null>(() =>
    conv.isGroup ? reglagesConnus(conv.id) : null,
  )
  useEffect(() => {
    if (!conv.isGroup) return
    let actif = true
    lireGroupe(conv.id)
      .then((r) => {
        if (actif) setReglages(r)
      })
      .catch(() => {})
    return () => {
      actif = false
    }
  }, [conv.id, conv.isGroup])
  const proprietaireId = reglages?.proprietaireId ?? null
  const suisProprietaire = proprietaireId !== null && proprietaireId === monId
  const peutModifier = isAdmin || reglages?.adminsSeulsModifient === false
  const peutAjouter = isAdmin || reglages?.adminsSeulsAjoutent === false
  const peutChangerRole = (m: Member) =>
    m.id !== proprietaireId && (proprietaireId ? suisProprietaire : isAdmin)
  const peutRetirer = (m: Member) =>
    isAdmin && m.id !== proprietaireId && (m.role !== "admin" || !proprietaireId || suisProprietaire)

  // « Voir plus » : une longue liste de membres repoussait tout le reste.
  const [tousLesMembres, setTousLesMembres] = useState(false)
  // Le proprietaire d'abord, puis les admins, puis les autres.
  const membresTries = [...members].sort((a, b) => {
    const rang = (m: Member) => (m.id === proprietaireId ? 0 : m.role === "admin" ? 1 : 2)
    return rang(a) - rang(b)
  })
  const membresAffiches = tousLesMembres ? membresTries : membresTries.slice(0, MEMBRES_VISIBLES)

  const [descriptionEnCours, setDescriptionEnCours] = useState<string | null>(null)
  const enregistrerDescription = () => {
    const texte = (descriptionEnCours ?? "").trim()
    setDescriptionEnCours(null)
    if (texte === (reglages?.description ?? "")) return
    void modifierDescription(conv.id, texte)
      .then(setReglages)
      .catch(() => error(t("server_unreachable")))
  }
  const changerReglage = (cle: CleReglage, valeur: boolean) => {
    void changerReglagesGroupe(conv.id, { [cle]: valeur })
      .then(setReglages)
      .catch(() => error(t("grp_settings_failed")))
  }

  /*
   * PRIVÉ OU PUBLIC, LIEN, LISTE D'ATTENTE (18/11/2026). Le lien : ceux qui
   * peuvent ajouter ; la liste d'attente et le type : les admins.
   */
  const [fenetreLien, setFenetreLien] = useState(false)
  const [fenetreDemandes, setFenetreDemandes] = useState(false)
  const changerAcces = (acces: "prive" | "public") => {
    if (reglages?.acces === acces) return
    void changerAccesGroupe(conv.id, acces)
      .then(setReglages)
      .catch(() => error(t("grp_settings_failed")))
  }
  const relireGroupe = () => {
    void lireGroupe(conv.id)
      .then(setReglages)
      .catch(() => {})
  }

  // Sourdine pour un temps, et « mentions seulement » (01/11/2026).
  const [choixSourdine, setChoixSourdine] = useState(false)
  const [mentionsSeulement, setMentionsSeulement] = useState(Boolean(propInfo?.mentionsSeulement))
  const [sourdineJusqua, setSourdineJusqua] = useState<string | null>(propInfo?.sourdineJusqua ?? null)
  const appliquerSourdine = (choix: { sourdine?: boolean; jusqua?: Date; mentionsSeulement?: boolean }) => {
    setSourdineEnCours(true)
    void definirSourdineDetail(convId ?? conv.id, choix)
      .then((e) => {
        setMute(e.sourdine)
        setSourdineJusqua(e.sourdineJusqua)
        setMentionsSeulement(e.mentionsSeulement)
        if (choix.mentionsSeulement === undefined) {
          info(e.sourdine ? t("cinfo_muted_toast") : t("cinfo_unmuted_toast"))
        }
      })
      .catch(() => error(t("server_unreachable")))
      .finally(() => setSourdineEnCours(false))
  }

  const removeMember = (id: string) => {
    const member = members.find((entry) => entry.id === id)
    if (!member) return

    setPendingAction({
      title: t("cinfo_remove_member_title"),
      description: t("cinfo_remove_member_detail", { name: member.name }),
      confirmLabel: t("cinfo_remove"),
      tone: "danger",
      onConfirm: () => {
        void removeGroupMember(conv.id, id)
          .then(() => {
            setMembers((prev) => prev.filter((entry) => entry.id !== id))
            warning(t("cinfo_member_removed", { name: member.name }))
          })
          .catch(() => warning(t("cinfo_remove_failed")))
      },
    })
  }

  /*
   * CHANGER LA CLÉ DU GROUPE (lot 5, chapitre 35) — administrateur d'un groupe
   * chiffré. Pour une clé qu'on soupçonne volée, ou pour rattraper une
   * distribution manquée : une nouvelle version, envoyée aux membres actuels.
   */
  const changerLaCle = () => {
    setPendingAction({
      title: t("e2ee_changer_cle"),
      description: t("e2ee_changer_cle_detail"),
      confirmLabel: t("e2ee_changer_cle"),
      tone: "warning",
      onConfirm: () => {
        void changerCle(conv.id, "MANUEL")
          .then(() => success(t("e2ee_cle_groupe_changee")))
          .catch(() => warning(t("e2ee_cle_changee_echec")))
      },
    })
  }

  const numeroDuPair = conv?.alanyaId ?? null

  /*
   * LE STATUT (« bio ») DU CORRESPONDANT (15/11/2026, user). La liste des
   * conversations ne le porte pas : la fiche le lit elle-même, comme le mobile
   * (`GET /api/users/:id/fiche`).
   */
  const [statutPair, setStatutPair] = useState<string | null>(null)
  /**
   * SON PAYS (22/12/2026, demande du user : « dans le profil d'une personne on
   * ne voit pas son pays »). Il arrive par la même fiche que le statut — une
   * requête de plus pour un champ de plus n'aurait rien apporté.
   */
  const [paysPair, setPaysPair] = useState<{ libelle: string; iso2: string | null } | null>(null)
  useEffect(() => {
    if (!pairId) return
    let annule = false
    void apiRequest<{
      statusMsg: string | null
      pays: { libelle: string; iso2: string | null } | null
    }>(`/api/users/${encodeURIComponent(pairId)}/fiche`)
      .then((f) => {
        if (annule) return
        setStatutPair(f?.statusMsg?.trim() || null)
        setPaysPair(f?.pays ?? null)
      })
      .catch(() => undefined)
    return () => {
      annule = true
    }
  }, [pairId])
  useEffect(() => {
    if (!numeroDuPair) return
    let annule = false
    const chiffres = (valeur: string) => valeur.replace(/\D/g, "")
    void listerBloques().then((liste) => {
      if (annule) return
      setBlocage(
        liste.find((b) => chiffres(b.publicNumber ?? "") === chiffres(numeroDuPair)) ?? null
      )
    })
    return () => {
      annule = true
    }
  }, [numeroDuPair])

  const basculerBlocage = async () => {
    if (!numeroDuPair || blocageEnCours) return
    setBlocageEnCours(true)
    try {
      if (blocage) {
        await debloquer(blocage.idBlock)
        setBlocage(null)
        info(
          t("unblocked_toast"),
          t("cinfo_unblocked_detail", { name: conv?.name ?? t("cinfo_this_contact") })
        )
      } else {
        setBlocage(await bloquer(numeroDuPair))
        info(
          t("blocked_toast"),
          t("cinfo_blocked_detail", { name: conv?.name ?? t("cinfo_this_contact") })
        )
      }
    } catch (err) {
      warning(
        blocage ? t("cinfo_unblock_failed") : t("cinfo_block_failed"),
        err instanceof Error ? err.message : undefined
      )
    } finally {
      setBlocageEnCours(false)
    }
  }

  const leaveGroup = () => {
    setPendingAction({
      title: t("cinfo_leave_group_title"),
      description: t("cinfo_leave_group_detail"),
      confirmLabel: t("cinfo_leave"),
      tone: "warning",
      onConfirm: () => {
        void leaveGroupApi(conv.id)
          .then(() => {
            success(t("cinfo_left_group"))
            navigate("/chats")
          })
          .catch(() => warning(t("cinfo_leave_failed")))
      },
    })
  }

  const deleteConv = () => {
    setPendingAction({
      title: conv.isGroup ? t("cinfo_delete_group_title") : t("cinfo_delete_conversation_title"),
      // Pour moi seul depuis le 27/11/2026 (voir la route du serveur).
      description: t("suppr_pour_vous_d"),
      confirmLabel: conv.isGroup ? t("cinfo_delete_group") : t("delete"),
      tone: "danger",
      onConfirm: () => {
        void deleteGroupConversation(conv.id)
          .then(() => {
            warning(t("cinfo_group_deleted"))
            navigate("/chats")
          })
          .catch(() => warning(t("cinfo_delete_failed")))
      },
    })
  }

  const promoteAdmin = (id: string) => {
    const member = members.find((entry) => entry.id === id)
    // L'annonce attend la reponse du serveur. Elle partait avant, donc aussi
    // quand la promotion echouait : on lisait « X est maintenant
    // administrateur » suivi de « Promotion impossible ».
    void setGroupMemberRole(conv.id, id, "ADMIN")
      .then(() => {
        setMembers((prev) =>
          prev.map((entry) => (entry.id === id ? { ...entry, role: "admin" } : entry))
        )
        if (member) info(t("cinfo_now_admin", { name: member.name }))
      })
      .catch(() => warning(t("cinfo_promote_failed")))
  }

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700;12..96,800&family=DM+Sans:wght@300;400;500&display=swap');
        *, *::before, *::after { box-sizing:border-box; margin:0; padding:0; }

        .cip-root {
          font-family: 'DM Sans', sans-serif;
          width: 320px;
          height: 100vh;
          height: 100dvh;
          background: var(--bg-surface);
          border-left: 1px solid var(--border-subtle);
          display: flex;
          flex-direction: column;
          color: var(--text-primary);
          flex-shrink: 0;
        }

        .cip-head {
          padding: 16px 18px;
          border-bottom: 1px solid var(--border-subtle);
          display: flex;
          align-items: center;
          gap: 10px;
          flex-shrink: 0;
        }
        .cip-back {
          background: none;
          border: none;
          cursor: pointer;
          color: var(--text-muted);
          padding: 5px;
          border-radius: 7px;
          display: flex;
          transition: all .15s;
        }
        .cip-back:hover { background: var(--bg-elevated); color: var(--text-primary); }
        .cip-head-title { font-family: 'Bricolage Grotesque', sans-serif; font-size: 0.9375rem; font-weight: 700; letter-spacing: -.3px; }

        .cip-hero { padding: 24px 18px 16px; text-align: center; flex-shrink: 0; }
        .cip-av {
          width: 68px;
          height: 68px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          font-family: 'Bricolage Grotesque', sans-serif;
          font-size: 1.375rem;
          font-weight: 800;
          margin: 0 auto 14px;
          position: relative;
        }
        .cip-av-dot {
          position: absolute;
          bottom: 2px;
          right: 2px;
          width: 13px;
          height: 13px;
          border-radius: 50%;
          background: var(--success);
          border: 3px solid var(--bg-surface);
        }
        .cip-name { font-family: 'Bricolage Grotesque', sans-serif; font-size: 1.125rem; font-weight: 800; letter-spacing: -.5px; margin-bottom: 5px; }
        .cip-sub { font-size: 0.75rem; color: var(--text-muted); line-height: 1.5; margin-bottom: 16px; }
        /* Alanya ID sous le pseudo. Selectionnable au doigt comme a la souris :
           on le communique, donc on doit pouvoir le copier. */
        .cip-alanya-id {
          font-size: 0.75rem; color: var(--text-muted); margin-bottom: 10px;
          user-select: all; -webkit-user-select: all;
        }
        .cip-alanya-id strong { color: var(--text-secondary); font-weight: 600; letter-spacing: 0.4px; }
        /* Les boutons gardent leur largeur naturelle et la rangee passe a la
           ligne plutot que de les comprimer. Sans cela, quatre libelles dans
           une colonne etroite etaient serres sous la largeur de leur texte :
           le mot debordait de sa boite et se retrouvait coupe — « Message »
           le premier, parce qu'il est le plus long. */
        .cip-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 16px 12px; }
        .ca-btn { display: flex; flex-direction: column; align-items: center; gap: 5px; background: none; border: none; cursor: pointer; font-family: 'DM Sans', sans-serif; flex: 0 0 auto; }
        .ca-icon {
          width: 42px;
          height: 42px;
          border-radius: 50%;
          background: var(--bg-elevated);
          border: 1px solid var(--border-subtle);
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all .15s;
          color: var(--accent);
        }
        .ca-btn:hover .ca-icon { background: var(--accent-dim); border-color: var(--accent-border); }
        /* Le libelle ne se coupe jamais : il impose sa largeur au bouton, et
           c'est la rangee qui s'adapte. */
        .ca-label { font-size: 0.625rem; color: var(--text-muted); white-space: nowrap; }

        .cip-body { flex: 1; overflow-y: auto; }
        .cip-body::-webkit-scrollbar { width: 3px; }
        .cip-body::-webkit-scrollbar-thumb { background: var(--border-subtle); border-radius: 3px; }

        .cip-section { padding: 14px 18px; border-bottom: 1px solid var(--border-subtle); }
        .cip-section-title { font-size: 0.625rem; color: var(--text-muted); letter-spacing: 1px; text-transform: uppercase; font-weight: 500; margin-bottom: 10px; }

        .notif-row { display: flex; align-items: center; justify-content: space-between; }
        .notif-label { font-size: 0.8125rem; color: var(--text-primary); }
        /* Groupes (01/11/2026) : explication sous un reglage, description,
           « Voir plus », reglages du groupe. */
        .notif-label small { display: block; font-size: 0.6875rem; color: var(--text-muted); margin-top: 2px; }
        .notif-row + .notif-row { margin-top: 12px; }
        .cip-statut { margin: -6px 0 14px; color: var(--text-secondary); font-size: 0.8125rem; line-height: 1.45; text-align: center; white-space: pre-wrap; word-break: break-word; }
        .cip-description { display: block; width: 100%; margin: -8px 0 16px; padding: 8px 10px; border: 1px dashed transparent; border-radius: 8px; background: none; color: var(--text-secondary); font: inherit; font-size: 0.8125rem; line-height: 1.5; text-align: center; white-space: pre-wrap; word-break: break-word; cursor: pointer; }
        .cip-description:hover:not(:disabled) { border-color: var(--border-default); }
        .cip-description:disabled { cursor: default; }
        .cip-description.vide { color: var(--accent); font-weight: 600; }
        .cip-description-edition { margin: -8px 0 16px; display: flex; flex-direction: column; gap: 8px; }
        .cip-description-edition textarea { width: 100%; padding: 8px 10px; border: 1px solid var(--border-default); border-radius: 8px; background: var(--bg-elevated); color: var(--text-primary); font: inherit; font-size: 0.8125rem; resize: vertical; }
        .cip-description-edition div { display: flex; justify-content: flex-end; gap: 8px; }
        .cip-description-edition button { border: 1px solid var(--border-subtle); border-radius: 8px; padding: 6px 12px; background: var(--bg-elevated); color: var(--text-primary); font: inherit; font-size: 0.75rem; cursor: pointer; }
        .cip-description-edition button.principal { border: 0; background: var(--accent); color: var(--accent-text); font-weight: 600; }
        .cip-voir-plus { width: 100%; margin-top: 8px; padding: 8px; border: 0; border-radius: 8px; background: var(--bg-elevated); color: var(--accent); font: inherit; font-size: 0.8125rem; font-weight: 600; cursor: pointer; }
        .cip-reglages { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--border-subtle); }
        .cip-reglages-titre { font-size: 0.75rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 10px; }
        .tgl { width: 38px; height: 21px; border-radius: 20px; border: none; cursor: pointer; position: relative; transition: background .2s; }
        .tgl-knob { position: absolute; top: 2.5px; width: 16px; height: 16px; border-radius: 50%; transition: left .2s; }

        .cip-tabs { display: flex; background: var(--bg-elevated); border-radius: 8px; padding: 2px; margin: 0 18px 12px; }
        .cip-tab { flex: 1; padding: 6px; border-radius: 6px; border: none; cursor: pointer; font-size: 0.6875rem; font-weight: 500; font-family: 'DM Sans', sans-serif; transition: all .2s; background: transparent; color: var(--text-muted); }
        .cip-tab.on { background: var(--bg-surface); color: var(--text-primary); }

        .member-item { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px solid var(--border-subtle); }
        .member-item:last-child { border-bottom: none; }
        .m-av { width: 34px; height: 34px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 0.6875rem; font-weight: 700; flex-shrink: 0; position: relative; }
        .m-dot { position: absolute; bottom: 0; right: 0; width: 8px; height: 8px; border-radius: 50%; background: var(--success); border: 2px solid var(--bg-surface); }
        .m-info { flex: 1; min-width: 0; }
        .m-name { font-size: 0.75rem; font-weight: 500; color: var(--text-primary); display: flex; align-items: center; gap: 5px; }
        /* Sous le nom du membre, discret : le nom reste l'information premiere. */
        .m-alanya-id {
          font-size: 0.6562rem; color: var(--text-faint); margin-top: 2px;
          letter-spacing: 0.3px; user-select: all; -webkit-user-select: all;
        }
        .m-role { font-size: 0.5625rem; background: var(--accent-dim); color: var(--accent); padding: 1px 6px; border-radius: 4px; font-weight: 600; }
        .m-role.me-badge { background: var(--info-dim); color: var(--info); }
        .m-actions { display: flex; gap: 3px; }
        .m-action { background: none; border: none; cursor: pointer; color: var(--text-muted); padding: 4px; border-radius: 5px; display: flex; transition: all .15s; }
        .m-action:hover { background: var(--bg-elevated); color: var(--text-primary); }
        .m-action.danger:hover { color: var(--danger); background: var(--danger-dim); }

        .file-item { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px solid var(--border-subtle); cursor: pointer; transition: opacity .15s; }
        .file-item:last-child { border-bottom: none; }
        .file-item:hover { opacity: .8; }
        .f-icon { width: 34px; height: 34px; border-radius: 8px; background: var(--bg-elevated); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .f-info { flex: 1; min-width: 0; }
        .f-name { font-size: 0.75rem; font-weight: 500; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-bottom: 2px; }
        .f-meta { font-size: 0.625rem; color: var(--text-muted); }
        .f-dl { background: none; border: none; cursor: pointer; color: var(--text-muted); padding: 4px; border-radius: 5px; display: flex; transition: color .15s; flex-shrink: 0; }
        .f-dl:hover { color: var(--accent); }

        .danger-item { display: flex; align-items: center; gap: 10px; padding: 11px 0; border-bottom: 1px solid var(--border-subtle); cursor: pointer; transition: opacity .15s; }
        .danger-item:last-child { border-bottom: none; padding-bottom: 0; }
        .danger-item:hover { opacity: .75; }
        .di-icon { width: 30px; height: 30px; border-radius: 7px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .danger-label { font-size: 0.8125rem; font-weight: 500; }
        .danger-sub { font-size: 0.625rem; margin-top: 1px; color: var(--text-muted); }

        .cip-confirm-overlay {
          position: fixed;
          inset: 0;
          background: color-mix(in srgb, var(--overlay, #00000080) 84%, transparent);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
          z-index: 9000;
        }
        .cip-confirm-card {
          width: min(360px, 100%);
          border-radius: 16px;
          border: 1px solid var(--border-subtle);
          background: var(--bg-surface);
          box-shadow: 0 24px 64px #00000080;
          padding: 18px;
        }
        .cip-confirm-title { font-family: 'Bricolage Grotesque', sans-serif; font-size: 1.125rem; font-weight: 800; color: var(--text-primary); margin-bottom: 8px; }
        .cip-confirm-text { font-size: 0.8125rem; line-height: 1.6; color: var(--text-muted); }
        .cip-confirm-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px; }
        .cip-confirm-btn { border-radius: 9px; padding: 10px 13px; font-size: 0.75rem; font-weight: 600; font-family: 'DM Sans', sans-serif; cursor: pointer; transition: all .15s; }
        .cip-confirm-btn.cancel { border: 1px solid var(--border-subtle); background: var(--bg-elevated); color: var(--text-secondary); }
        .cip-confirm-btn.cancel:hover { border-color: var(--border-default); color: var(--text-primary); }
        .cip-confirm-btn.confirm { border: 1px solid transparent; color: var(--bg-base); }
        .cip-confirm-btn.confirm.warning { background: var(--warning, #fbbf24); }
        .cip-confirm-btn.confirm.danger { background: var(--danger); }

        /* Route plein ecran /chats/:id/info : la page vit dans .layout-main
           (hauteur d'ecran figee, en-tete mobile au-dessus) et prend l'espace
           RESTANT. Le panneau s'etire dans ce cadre : sa hauteur en dvh, prevue
           pour le panneau lateral du grand ecran, deborderait de la hauteur de
           l'en-tete et couperait le bas — meme famille de bugs que
           .layout-main > .calls-root. */
        .cip-standalone .cip-root { height: auto; min-height: 0; }
      `}</style>

      {/* La fiche d'un CONTACT a l'allure du mobile (27/11/2026) : en-tete en
          degrade, boutons ronds, cartes. Un groupe garde la sienne. */}
      <div
        className={`cip-root${!conv.isGroup && conv.pairUserId && !conv.officiel ? " cip-contact" : ""}${conv.isGroup ? " cip-groupe" : ""}`}
      >
        <div className="cip-head">
          {onClose && (
            <button className="cip-back" onClick={onClose} aria-label={t("close")}>
              <svg
                width="15"
                height="15"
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
          )}
          <span className="cip-head-title">{t("cinfo_title")}</span>
        </div>

        <div className="cip-body">
          {/*
            LA PUBLICITÉ, EN PREMIER (18/12/2026, demande du user). Elle prend
            les deux tiers de la hauteur ; les informations restent dessous et
            se rejoignent en faisant défiler. Au bout de la durée fixée par la
            console, elle s'en va et elles reprennent toute la place.

            ⚠️ ELLE NE DOIT RIEN POUVOIR CASSER ICI : sans publicité à montrer,
            sans réseau, ou avec un média illisible, le composant ne rend rien
            du tout et ce panneau est exactement celui d'avant.
          */}
          {/*
            ⚠️ LA CLÉ N'EST PAS DÉCORATIVE. Passer d'une conversation à l'autre
            ne démonte pas ce panneau : React garde le même composant et ne
            fait que changer ses données. L'encart, lui, lit sa file UNE FOIS
            au montage — sans cette clé il gardait donc la file de la première
            conversation ouverte, pour toute la session.

            Deux conséquences, toutes deux constatées par le user le
            22/12/2026 : une publicité ajoutée ou repriorisée depuis la console
            n'apparaissait qu'après avoir rechargé l'application, et la
            fréquence « à chaque conversation » ne valait en réalité que pour
            la première.
          */}
          <EncartPublicite key={conv.id} />
          <div className="cip-hero">
            <div className="cip-hero-fond">
            <AvatarCircle
              className="cip-av"
              style={{ background: color.bg, color: color.fg }}
              avatar={conv.avatar}
              initials={conv.initials}
            >
              {!conv.isGroup && conv.online && <div className="cip-av-dot" />}
            </AvatarCircle>
            <div className="cip-name">{conv.name}</div>
            {/* L'Alanya ID vient juste sous le pseudo : c'est l'identifiant par
                lequel on ajoute quelqu'un, et il n'etait visible que dans les
                contacts. */}
            {!conv.isGroup && conv.alanyaId && (
              <div className="cip-alanya-id">
                {t("alanya_number_label")}
                <strong>{formatAlanyaNumber(conv.alanyaId)}</strong>
              </div>
            )}
            {conv.isGroup && (
              <div className="cip-sub">
                {t("cinfo_members_count", { count: members.length })}
              </div>
            )}
            {/* La description du groupe : ajoutee ou modifiee selon les droits. */}
            {conv.isGroup && descriptionEnCours !== null && (
              <div className="cip-description-edition">
                <textarea
                  value={descriptionEnCours}
                  maxLength={512}
                  rows={3}
                  autoFocus
                  onChange={(e) => setDescriptionEnCours(e.target.value)}
                  aria-label={t("grp_description")}
                />
                <div>
                  <button type="button" onClick={() => setDescriptionEnCours(null)}>
                    {t("cancel")}
                  </button>
                  <button type="button" className="principal" onClick={enregistrerDescription}>
                    {t("save")}
                  </button>
                </div>
              </div>
            )}
            {conv.isGroup && descriptionEnCours === null && (reglages?.description || peutModifier) && (
              <button
                type="button"
                className={`cip-description${reglages?.description ? "" : " vide"}`}
                disabled={!peutModifier}
                onClick={() => setDescriptionEnCours(reglages?.description ?? "")}
              >
                {reglages?.description || t("grp_add_description")}
              </button>
            )}
            {/* Le statut derive de la presence : on le compose au rendu, pour
                qu'il suive un changement de langue sans recharger la page. */}
            {!conv.isGroup && (
              <div className="cip-sub">
                {conv.statusMsg ?? (conv.online ? t("online") : t("cinfo_status_unknown"))}
              </div>
            )}
            {!conv.isGroup && statutPair && <div className="cip-statut">{statutPair}</div>}
            </div>

            <div className="cip-actions">
              <button
                className="ca-btn ca-message"
                onClick={() => navigate(`/chats/${conv.id}`)}
                aria-label={t("cinfo_message")}
              >
                <div className="ca-icon">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  >
                    <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
                  </svg>
                </div>
                <span className="ca-label">{t("cinfo_message")}</span>
              </button>
              {estContact === false && (
                <button
                  className="ca-btn ca-ajouter"
                  onClick={() => setEnregistrementOuvert((v) => !v)}
                  aria-label={t("inc_save")}
                  aria-expanded={enregistrementOuvert}
                >
                  <div className="ca-icon">
                    <IconeAjouterPersonne />
                  </div>
                  <span className="ca-label">{t("fc_add")}</span>
                </button>
              )}
              {/* Les appels de groupe sont caches pour l'instant (06/11/2026) :
                  un groupe se retrouve en REUNION, pas en appel. */}
              {!conv.isGroup && (
              <>
              <button
                className="ca-btn ca-appel"
                onClick={() => {
                  void lancerAppel(navigate, {
                    conversation: async () => conv.id,
                    type: "audio",
                    titre: conv.name,
                    returnTo: `/chats/${conv.id}/info`,
                  })
                    .catch((err) =>
                      warning(
                        t("call_failed"),
                        err instanceof Error ? err.message : t("cinfo_try_later")
                      )
                    )
                }}
                aria-label={t("audio_call")}
              >
                <div className="ca-icon">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  >
                    <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
                  </svg>
                </div>
                <span className="ca-label">{t("call_action")}</span>
              </button>
              <button
                className="ca-btn ca-video"
                onClick={() => {
                  void lancerAppel(navigate, {
                    conversation: async () => conv.id,
                    type: "video",
                    titre: conv.name,
                    returnTo: `/chats/${conv.id}/info`,
                  })
                    .catch((err) =>
                      warning(
                        t("call_failed"),
                        err instanceof Error ? err.message : t("cinfo_try_later")
                      )
                    )
                }}
                aria-label={t("video_call")}
              >
                <div className="ca-icon">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  >
                    <polygon points="23 7 16 12 23 17 23 7" />
                    <rect x="1" y="5" width="15" height="14" rx="2" />
                  </svg>
                </div>
                <span className="ca-label">{t("video_label")}</span>
              </button>
              </>
              )}
              <button className="ca-btn ca-recherche" aria-label={t("cinfo_search")}>
                <div className="ca-icon">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <path d="M21 21l-4.35-4.35" />
                  </svg>
                </div>
                <span className="ca-label">{t("cinfo_search")}</span>
              </button>
            </div>
            {estContact === false && enregistrementOuvert && numeroAEnregistrer && (
              <div style={{ marginTop: 14, width: "100%" }}>
                <FormulaireEnregistrerContact
                  numero={numeroAEnregistrer}
                  nomProfil={conv.pseudoPair ?? conv.name}
                  onTermine={() => setEnregistrementOuvert(false)}
                />
              </div>
            )}
          </div>

          {/* « Votre nom pour ce contact », le numero, « A propos » — comme le
              mobile (27/11/2026). */}
          {!conv.isGroup && conv.pairUserId && !conv.officiel && (
            <CartesContact
              pairUserId={conv.pairUserId}
              alanyaId={conv.alanyaId ?? null}
              nomProfil={conv.pseudoPair ?? conv.name}
              aPropos={conv.statusMsg ?? null}
              pays={paysPair}
              estContact={estContact}
            />
          )}

          <div className="cip-section cip-s-reglages">
            {/* Traduction automatique de cette conversation. Elle vivait dans
                l'en-tete du fil, ou un globe la rendait disponible en un clic —
                trop pour un reglage qu'on pose une fois et qu'on oublie, et
                l'en-tete doit porter des gestes, pas des preferences. Elle
                rejoint donc la sourdine et le blocage : le meme interrupteur,
                dont l'etat se lit d'un coup d'oeil. */}
            {/* 🔴 UN SEUL INTERRUPTEUR, MAIS TROIS ETATS DERRIERE.

                L'ecran ne propose que « oui » ou « non » — c'est ce qu'on
                attend d'un reglage de discussion, et trois boutons demandaient
                de comprendre une regle avant de pouvoir choisir.

                ⚠️ LE MODELE, LUI, GARDE SES TROIS ETATS, et ce n'est pas une
                complication gratuite : une discussion JAMAIS REGLEE doit suivre
                le reglage general quand il change, alors qu'une discussion
                eteinte doit lui RESISTER. Sans cette distinction, activer la
                traduction generale rallumerait des conversations qu'on avait
                expressement eteintes.

                L'interrupteur montre donc l'etat EFFECTIF — le local s'il
                existe, le general sinon — et le toucher fige un choix
                explicite. C'est exactement ce qu'on attend : tant qu'on n'y
                touche pas, on suit ; des qu'on y touche, on decide. */}
            <div className="notif-row" style={{ marginBottom: 12 }}>
              <span className="notif-label">{t("thr_trad_auto_title")}</span>
              <button
                className="tgl"
                role="switch"
                aria-checked={tradEffective}
                title={
                  tradEffective ? t("thr_trad_auto_hint_on") : t("thr_trad_auto_hint_off")
                }
                style={{
                  background: tradEffective ? "var(--accent)" : "var(--border-default)",
                }}
                onClick={() => {
                  const voulu = !tradEffective
                  setAutoTrad(voulu)
                  void definirAutoConversation(conv.id, voulu).catch(() => {
                    error(t("server_unreachable"))
                  })
                }}
              >
                <div
                  className="tgl-knob"
                  style={{
                    left: tradEffective ? "20px" : "2.5px",
                    background: tradEffective
                      ? "var(--accent-text)"
                      : "var(--text-muted)",
                  }}
                />
              </button>
            </div>

            <div className="notif-row">
              <span className="notif-label">
                {t("cinfo_mute")}
                {muteNotifs && sourdineJusqua && (
                  <small>
                    {t("muted_until", {
                      quand: new Date(sourdineJusqua).toLocaleString(undefined, {
                        dateStyle: "short",
                        timeStyle: "short",
                      }),
                    })}
                  </small>
                )}
              </span>
              <button
                className="tgl"
                style={{ background: muteNotifs ? "var(--accent)" : "var(--border-default)" }}
                disabled={sourdineEnCours}
                onClick={() => {
                  if (sourdineEnCours) return
                  /*
                   * COUPER DEMANDE POUR COMBIEN DE TEMPS (01/11/2026) : 8 heures,
                   * une semaine ou toujours. Retablir est immediat. L'etat
                   * affiche est celui que rend le serveur.
                   */
                  if (muteNotifs) appliquerSourdine({ sourdine: false })
                  else setChoixSourdine(true)
                }}
                aria-checked={muteNotifs}
                role="switch"
              >
                <div
                  className="tgl-knob"
                  style={{
                    left: muteNotifs ? "20px" : "2.5px",
                    background: muteNotifs ? "var(--accent-text)" : "var(--text-muted)",
                  }}
                />
              </button>
            </div>

            {conv.isGroup && (
              <div className="notif-row">
                <span className="notif-label">
                  {t("mute_mentions_only")}
                  <small>{t("mute_mentions_only_sub")}</small>
                </span>
                <button
                  className="tgl"
                  style={{ background: mentionsSeulement ? "var(--accent)" : "var(--border-default)" }}
                  disabled={sourdineEnCours}
                  onClick={() => appliquerSourdine({ mentionsSeulement: !mentionsSeulement })}
                  aria-checked={mentionsSeulement}
                  role="switch"
                >
                  <div
                    className="tgl-knob"
                    style={{
                      left: mentionsSeulement ? "20px" : "2.5px",
                      background: mentionsSeulement ? "var(--accent-text)" : "var(--text-muted)",
                    }}
                  />
                </button>
              </div>
            )}
            {choixSourdine && (
              <ChoixActions
                titre={t("cinfo_mute")}
                actions={[
                  {
                    libelle: t("mute_8h"),
                    onChoisir: () => appliquerSourdine({ jusqua: new Date(Date.now() + 8 * 3600_000) }),
                  },
                  {
                    libelle: t("mute_1w"),
                    onChoisir: () => appliquerSourdine({ jusqua: new Date(Date.now() + 7 * 86400_000) }),
                  },
                  { libelle: t("mute_always"), onChoisir: () => appliquerSourdine({ sourdine: true }) },
                ]}
                onFermer={() => setChoixSourdine(false)}
              />
            )}

            {/* Bloquer : meme interrupteur que la sourdine — l'etat se lit d'un
                coup d'oeil, ce qu'une entree de menu ne montre pas. Teinte
                d'alerte pour qu'il ne passe pas pour un reglage anodin. */}
            {!conv.isGroup && conv.alanyaId && (
              <div className="notif-row" style={{ marginTop: 14, alignItems: "flex-start" }}>
                <span className="notif-label">
                  {t("cinfo_block_contact")}
                  <span
                    style={{
                      display: "block",
                      fontSize: "0.6875rem",
                      color: "var(--text-muted)",
                      marginTop: 2,
                    }}
                  >
                    {t("cinfo_block_contact_sub")}
                  </span>
                </span>
                <button
                  className="tgl"
                  style={{
                    flexShrink: 0,
                    background: blocage ? "var(--danger)" : "var(--border-default)",
                    opacity: blocageEnCours ? 0.6 : 1,
                  }}
                  onClick={() => void basculerBlocage()}
                  disabled={blocageEnCours}
                  aria-checked={blocage !== null}
                  role="switch"
                  aria-label={t("cinfo_block_contact")}
                >
                  <div
                    className="tgl-knob"
                    style={{
                      left: blocage ? "20px" : "2.5px",
                      background: blocage ? "#fff" : "var(--text-muted)",
                    }}
                  />
                </button>
              </div>
            )}
          </div>

          {conv.isGroup && (
            <div className="cip-tabs" style={{ marginTop: 14 }}>
              <button
                className={`cip-tab ${tab === "membres" ? "on" : ""}`}
                onClick={() => setTab("membres")}
              >
                {t("cinfo_tab_members", { count: members.length })}
              </button>
              <button
                className={`cip-tab ${tab === "fichiers" ? "on" : ""}`}
                onClick={() => setTab("fichiers")}
              >
                {t("cinfo_tab_files", { count: nbFichiers ?? "…" })}
              </button>
            </div>
          )}

          {/* Groupe seulement : en tête-à-tête, cette section ne portait que le
              titre « Fichiers partagés », en double avec la vraie liste. */}
          {/* Groupe : les membres et les fichiers ensemble, en cartes, comme sur
              le mobile (27/11/2026) — plus d'onglets. */}
          {conv.isGroup && (
            <div className="cip-section" data-section-membres>
              <div className="cip-section-title">
                {t("cinfo_tab_members", { count: members.length })}
              </div>
              {conv.isGroup &&
                membresAffiches.map((member) => {
                  const memberColor = COLORS[member.color]
                  /**
                   * « Moi » se reconnait a l'identifiant de compte, jamais a la
                   * chaine "me" : aucun des deux constructeurs de cette page
                   * n'a jamais pose cet identifiant-la. La comparaison etait
                   * donc toujours fausse — la mention « Vous » ne s'affichait
                   * pas, et un administrateur voyait sur sa propre ligne les
                   * boutons pour se promouvoir et se retirer lui-meme.
                   */
                  const isMe = monId !== null && member.id === monId

                  return (
                    <div className="member-item" key={member.id}>
                      <div
                        className="m-av"
                        style={{
                          background: memberColor.bg,
                          color: memberColor.fg,
                          overflow: "hidden",
                        }}
                      >
                        <AvatarCircle avatar={member.avatar} initials={member.initials}>
                          {member.online && <div className="m-dot" />}
                        </AvatarCircle>
                      </div>
                      <div className="m-info">
                        <div className="m-name">
                          {member.name}
                          {member.role === "admin" && (
                            <span className={`m-role ${isMe ? "me-badge" : ""}`}>
                              {member.id === proprietaireId
                                ? isMe
                                  ? `${t("you")} · ${t("grp_owner")}`
                                  : t("grp_owner")
                                : isMe
                                  ? t("cinfo_you_admin")
                                  : t("cinfo_admin")}
                            </span>
                          )}
                          {isMe && member.role !== "admin" && (
                            <span className="m-role me-badge">{t("you")}</span>
                          )}
                        </div>
                        {/* Sous le nom, pas a cote : c'est la disposition
                            demandee, et elle reste lisible quand le nom est long. */}
                        {member.alanyaId && (
                          <div className="m-alanya-id">{formatAlanyaNumber(member.alanyaId)}</div>
                        )}
                      </div>
                      {/* Ecrire, appeler en audio, appeler en video : le meme
                          menu que dans le repertoire, sur le meme membre. Il ne
                          reprend PAS les deux boutons voisins — promouvoir et
                          retirer ne visent pas la personne mais son role dans
                          ce groupe, et ils n'appartiennent qu'a l'administrateur
                          tandis que le menu vaut pour tout le monde. */}
                      {member.alanyaId && (
                        <MenuContact
                          userId={member.id}
                          numero={member.alanyaId}
                          nom={member.name}
                          // Session illisible : on ne repond pas « non » a sa
                          // place, le menu reconnait aussi le titulaire au numero.
                          estMoi={monId !== null ? isMe : undefined}
                          compact
                        />
                      )}
                      {!isMe && conv.isGroup && estChiffree(conv.id) && (
                        <div className="m-actions">
                          <button
                            className="m-action"
                            title={t("e2ee_verifier_membre")}
                            aria-label={t("e2ee_verifier_membre")}
                            onClick={() => setMembreAVerifier({ id: member.id, name: member.name })}
                          >
                            <svg
                              width="13"
                              height="13"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                              <path d="M9 12l2 2 4-4" />
                            </svg>
                          </button>
                        </div>
                      )}
                      {!isMe && (peutChangerRole(member) || peutRetirer(member)) && (
                        <div className="m-actions">
                          {member.role !== "admin" && peutChangerRole(member) && (
                            <button
                              className="m-action"
                              title={t("cinfo_make_admin")}
                              onClick={() => promoteAdmin(member.id)}
                            >
                              <svg
                                width="13"
                                height="13"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                              >
                                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                              </svg>
                            </button>
                          )}
                          {peutRetirer(member) && (
                          <button
                            className="m-action danger"
                            title={t("cinfo_remove_from_group")}
                            onClick={() => removeMember(member.id)}
                          >
                            <svg
                              width="13"
                              height="13"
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
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              {conv.isGroup && members.length > MEMBRES_VISIBLES && (
                <button
                  type="button"
                  className="cip-voir-plus"
                  onClick={() => setTousLesMembres((v) => !v)}
                >
                  {tousLesMembres
                    ? t("grp_see_less")
                    : t("grp_see_more", { n: members.length - MEMBRES_VISIBLES })}
                </button>
              )}
              {conv.isGroup && peutAjouter && (
                <button
                  style={{
                    width: "100%",
                    marginTop: 10,
                    background: "var(--accent)",
                    border: "none",
                    borderRadius: 9,
                    padding: "10px",
                    fontSize: "0.8125rem",
                    fontWeight: 700,
                    color: "var(--accent-text)",
                    cursor: "pointer",
                    fontFamily: "'DM Sans', sans-serif",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    boxShadow: "0 2px 8px rgba(0,0,0,0.12)",
                    transition: "all .15s",
                  }}
                  onMouseEnter={(event) => {
                    event.currentTarget.style.opacity = "0.92"
                    event.currentTarget.style.transform = "translateY(-1px)"
                  }}
                  onMouseLeave={(event) => {
                    event.currentTarget.style.opacity = "1"
                    event.currentTarget.style.transform = "translateY(0)"
                  }}
                  onClick={() => setShowAddMember(true)}
                  aria-label={t("cinfo_add_members_cta")}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  >
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                  {t("cinfo_add_members_cta")}
                </button>
              )}
              {conv.isGroup && peutAjouter && (
                <button type="button" className="gl-ligne" onClick={() => setFenetreLien(true)}>
                  <Icone nom="lien" taille={18} />
                  <span>
                    {t("grp_link_title")}
                    <small>{t(reglages?.acces === "public" ? "grp_link_sub_public" : "grp_link_sub_private")}</small>
                  </span>
                </button>
              )}
              {conv.isGroup && isAdmin && reglages && (reglages.acces !== "public" || reglages.demandesEnAttente > 0) && (
                <button type="button" className="gl-ligne" onClick={() => setFenetreDemandes(true)}>
                  <Icone nom="personne" taille={18} />
                  <span>{t("grp_requests_title")}</span>
                  {reglages.demandesEnAttente > 0 && <b className="gl-pastille">{reglages.demandesEnAttente}</b>}
                </button>
              )}
              {fenetreLien && (
                <FenetreLienGroupe
                  convId={conv.id}
                  nom={conv.name}
                  estAdmin={isAdmin}
                  onFermer={() => setFenetreLien(false)}
                />
              )}
              {fenetreDemandes && (
                <FenetreDemandesGroupe
                  convId={conv.id}
                  onFermer={() => {
                    setFenetreDemandes(false)
                    relireGroupe()
                  }}
                  onChange={relireGroupe}
                />
              )}
              {conv.isGroup && isAdmin && reglages && (
                <div className="cip-reglages">
                  <div className="cip-reglages-titre">{t("grp_settings")}</div>
                  <div className="notif-row" style={{ display: "block" }}>
                    <span className="notif-label">{t("grp_type_title")}</span>
                    <ChoixAccesGroupe valeur={reglages.acces} onChange={changerAcces} />
                  </div>
                  {REGLAGES_GROUPE.map(([cle, titre, sous]) => (
                    <div className="notif-row" key={cle}>
                      <span className="notif-label">
                        {t(titre)}
                        <small>{t(sous)}</small>
                      </span>
                      <button
                        className="tgl"
                        style={{ background: reglages[cle] ? "var(--accent)" : "var(--border-default)" }}
                        onClick={() => changerReglage(cle, !reglages[cle])}
                        aria-checked={reglages[cle]}
                        role="switch"
                        aria-label={t(titre)}
                      >
                        <div
                          className="tgl-knob"
                          style={{
                            left: reglages[cle] ? "20px" : "2.5px",
                            background: reglages[cle] ? "var(--accent-text)" : "var(--text-muted)",
                          }}
                        />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {conv.isGroup && isAdmin && estChiffree(conv.id) && (
                <button
                  style={{
                    width: "100%",
                    marginTop: 8,
                    background: "transparent",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: 9,
                    padding: "9px",
                    fontSize: "0.8125rem",
                    fontWeight: 600,
                    color: "var(--text-primary)",
                    cursor: "pointer",
                    fontFamily: "'DM Sans', sans-serif",
                  }}
                  onClick={changerLaCle}
                  aria-label={t("e2ee_changer_cle")}
                >
                  {t("e2ee_changer_cle")}
                </button>
              )}
            </div>
          )}

          {/* ══════════════════════ Chiffrement ═══════════════════════════
              🔴 C'EST ICI QU'ON VA CHERCHER LE CODE DE SÉCURITÉ, comme sur le
              mobile et comme chez WhatsApp (demande du user, 16/10/2026).

              🐛 L'ÉCRAN EXISTAIT MAIS N'ÉTAIT PLUS ATTEIGNABLE. Le bouclier de
              l'en-tête l'ouvrait ; il a été retiré le 12/10 pour rendre le
              chiffrement invisible, et plus rien n'appelait `E2eeVerification`
              en tête-à-tête. Le code de sécurité est pourtant la seule chose
              que l'utilisateur doive pouvoir vérifier lui-même.

              ⚠️ AUCUNE ACTIVATION ICI, ET C'EST TOUTE LA DIFFÉRENCE AVEC
              L'ANCIEN BOUTON. Le chiffrement s'active en UN SEUL endroit, les
              réglages de l'application. Cette rangée ne fait que MONTRER le
              code — elle ne demande pas de mot de passe et ne change rien.

              ⚠️ TÊTE-À-TÊTE SEULEMENT : en groupe, il n'y a pas une identité à
              comparer mais une par membre, et elles se vérifient une à une
              depuis la liste des membres, plus haut.
          */}
          {!conv.isGroup && pairId !== null && (
            <div className="cip-section cip-s-securite">
              <div className="cip-section-title">{t("e2ee_reglage_titre")}</div>
              <div
                className="danger-item"
                role="button"
                tabIndex={0}
                onClick={() => setMembreAVerifier({ id: pairId, name: conv.name })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    setMembreAVerifier({ id: pairId, name: conv.name })
                  }
                }}
              >
                <div className="di-icon" style={{ background: "var(--accent-dim,#10b98115)" }}>
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="var(--accent,#10b981)"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    <path d="M9 12l2 2 4-4" />
                  </svg>
                </div>
                <div>
                  <div className="danger-label">{t("e2ee_verif_ouvrir")}</div>
                  <div className="danger-sub">{t("e2ee_verif_limite")}</div>
                </div>
              </div>
            </div>
          )}

          {/* Les groupes que je partage avec cette personne (14/11/2026). */}
          {!conv.isGroup && conv.pairUserId && <GroupesCommuns userId={conv.pairUserId} />}

          {(
            <div className="cip-section" data-section-fichiers>
              <div className="cip-section-title">{t("cinfo_shared_files")}</div>
              {/* 🐛 La liste était initialisée à vide, en dur, et jamais remplie
                  (user, 10/10/2026). Voir `fichiers-partages.tsx`. */}
              <FichiersPartages
                convId={conv.id}
                nomDe={(id) =>
                  id === "me" || id === getMyUserId()
                    ? t("you")
                    : (members.find((m) => m.id === id)?.name ?? conv.name)
                }
                onCompte={setNbFichiers}
              />
            </div>
          )}

          {conv.isGroup && (
            <div className="cip-section">
              <div className="cip-section-title">{t("cinfo_information")}</div>
              <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", lineHeight: 1.6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
                  <span style={{ color: "var(--text-ghost)" }}>{t("cinfo_created_on")}</span>
                  <span>{conv.createdAt}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
                  <span style={{ color: "var(--text-ghost)" }}>{t("cinfo_members")}</span>
                  <span>{members.length} / 256</span>
                </div>
              </div>
            </div>
          )}

          <div className="cip-section cip-s-actions">
            <div className="cip-section-title">{t("cinfo_actions")}</div>
            {/* SIGNALER (18/11/2026, exigence du Play Store) : le groupe, ou
                le correspondant d'une discussion à deux. */}
            {(conv.isGroup || pairId !== null) && (
              <div
                className="danger-item"
                role="button"
                tabIndex={0}
                onClick={() => setSignalement(true)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    setSignalement(true)
                  }
                }}
              >
                <div className="di-icon" style={{ background: "var(--danger-dim)" }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--danger)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 22V4" />
                    <path d="M4 4h12l-2 4 2 4H4" />
                  </svg>
                </div>
                <div>
                  <div className="danger-label" style={{ color: "var(--danger)" }}>
                    {conv.isGroup ? t("sig_titre_groupe") : t("sig_titre_compte")}
                  </div>
                </div>
              </div>
            )}
            {signalement && (
              <FenetreSignalement
                cible={
                  conv.isGroup
                    ? { type: "group", convId: conv.id }
                    : { type: "user", userId: pairId as string, numero: blocage ? null : numeroDuPair }
                }
                onFermer={() => setSignalement(false)}
              />
            )}
            {conv.isGroup && (
              <div className="danger-item" onClick={leaveGroup}>
                <div className="di-icon" style={{ background: "var(--warning-dim,#fbbf2415)" }}>
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="var(--warning,#fbbf24)"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  >
                    <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" />
                  </svg>
                </div>
                <div>
                  <div className="danger-label" style={{ color: "var(--warning,#fbbf24)" }}>
                    {t("cinfo_leave_group")}
                  </div>
                  <div className="danger-sub">{t("cinfo_leave_group_sub")}</div>
                </div>
              </div>
            )}
            <div className="danger-item" onClick={deleteConv}>
              <div className="di-icon" style={{ background: "var(--danger-dim)" }}>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="var(--danger)"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                >
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6l-1 14H6L5 6" />
                  <path d="M10 11v6M14 11v6" />
                  <path d="M9 6V4h6v2" />
                </svg>
              </div>
              <div>
                <div className="danger-label" style={{ color: "var(--danger)" }}>
                  {conv.isGroup ? t("cinfo_delete_group") : t("cinfo_delete_conversation")}
                </div>
                <div className="danger-sub">{t("cinfo_irreversible")}</div>
              </div>
            </div>
          </div>

          {/* ══════════════════════ Langue du correspondant ══════════════════
              🔴 SEULEMENT EN TETE-A-TETE, et c'est un choix.

              Une seule langue source suppose que TOUT LE MONDE ecrit pareil, ce
              qui est faux dans un groupe. Et un reglage faux est pire qu'une
              detection imparfaite : la detection se trompe message par message,
              un reglage se trompe pour toujours et ne se corrige jamais tout
              seul. Les groupes gardent donc la detection automatique.

              En bas de l'ecran : c'est un reglage qu'on pose une fois et qu'on
              oublie, pas un geste. */}
          {!conv.isGroup && (
            <div className="cip-section cip-s-langue">
              <div className="cip-section-title">{t("trad_langue_titre")}</div>
              <div
                className="s-hint"
                style={{ margin: "0 0 10px", fontSize: "0.75rem", color: "var(--text-muted)" }}
              >
                {t("trad_langue_aide")}
              </div>
              <select
                value={langueSource ?? ""}
                aria-label={t("trad_langue_titre")}
                onChange={(evenement) => {
                  const choix = evenement.target.value || null
                  setLangueSource(choix)
                  void definirLangueSource(conv.id, choix).catch(() => {
                    error(t("server_unreachable"))
                  })
                }}
                style={{
                  width: "100%",
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 10,
                  padding: "11px 13px",
                  fontSize: "0.8125rem",
                  color: "var(--text-primary)",
                  fontFamily: "'DM Sans', sans-serif",
                  outline: "none",
                }}
              >
                {/* La valeur vide EST « detection automatique » : c'est le
                    comportement d'avant ce reglage, et le retour y reste
                    possible a tout moment. */}
                <option value="">{t("trad_langue_auto")}</option>
                {LANGUAGE_CODES.map((code) => (
                  <option key={code} value={code}>
                    {libelleLangue(code, langueLecture)}
                  </option>
                ))}
              </select>

              {/* ⚠️ DECLARER SA PROPRE LANGUE ETEINT LA TRADUCTION ICI, et il
                  faut le DIRE : sans cette ligne, l'utilisateur choisirait sa
                  langue puis se demanderait pourquoi plus rien ne se traduit. */}
              {langueSource !== null && langueSource === langueLecture && (
                <div
                  style={{
                    marginTop: 8,
                    fontSize: "0.75rem",
                    color: "var(--text-muted)",
                    lineHeight: 1.5,
                  }}
                >
                  {t("trad_langue_meme")}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {membreAVerifier && (
        <E2eeVerification
          peerUserId={membreAVerifier.id}
          peerName={membreAVerifier.name}
          onClose={() => setMembreAVerifier(null)}
        />
      )}
      {pendingAction && (
        <div className="cip-confirm-overlay" onClick={() => setPendingAction(null)}>
          <div
            className="cip-confirm-card"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="cip-confirm-title">{pendingAction.title}</div>
            <div className="cip-confirm-text">{pendingAction.description}</div>
            <div className="cip-confirm-actions">
              <button className="cip-confirm-btn cancel" onClick={() => setPendingAction(null)}>
                {t("cancel")}
              </button>
              <button
                className={`cip-confirm-btn confirm ${pendingAction.tone}`}
                onClick={() => {
                  pendingAction.onConfirm()
                  setPendingAction(null)
                }}
              >
                {pendingAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal d'ajout de membre */}
      {showAddMember && conv.isGroup && (
        <AddMemberDialog
          convId={convId ?? conv.id}
          existingMemberIds={members.map((m) => m.id)}
          onClose={() => setShowAddMember(false)}
          onAdded={(newMembers) => {
            setMembers((prev) => [...prev, ...newMembers])
            setShowAddMember(false)
            success(t("cinfo_members_added", { count: newMembers.length }))
          }}
        />
      )}
    </>
  )
}

const COLOR_NAMES = ["amber", "blue", "violet", "teal", "rose"] as const

/**
 * Construit le ConvInfo a partir de la conversation backend + de la liste de contacts.
 * Pour un groupe : map chaque memberId vers un contact pour avoir les vrais noms.
 * Pour un 1-to-1 : l'unique "membre" affiche est l'autre user.
 */
async function buildConvInfoFromBackend(chatId: string): Promise<ConvInfo | null> {
  const conv = await fetchConversationById(chatId)
  if (!conv) return null

  const contacts = await fetchContacts()
  const colorName = COLOR_NAMES[(conv.colorIdx ?? 0) % COLOR_NAMES.length]

  if (conv.isGroup) {
    // Utilise membersInfo (backend) pour avoir les vrais IDs + pseudo, puis fetchContacts pour avatar
    const backendMembers =
      conv.membersInfo ??
      (conv.members ?? []).map((m: string) => ({ id: m, pseudo: null, publicNumber: "" }))
    const members: Member[] = (
      (Array.isArray(backendMembers) ? backendMembers : []) as BackendGroupMember[]
    ).map((m, index: number) => {
      const memberId = typeof m === "string" ? m : (m.id ?? "")
      const pseudoName = typeof m === "string" ? null : m.pseudo || m.publicNumber || null
      const publicNumber = typeof m === "string" ? "" : (m.publicNumber ?? "")
      const contact = contacts.find((c) => c.id === memberId || c.phone === publicNumber)
      return {
        id: memberId,
        name:
          contact?.name ??
          pseudoName ??
          traduire(langueInitiale(), "cinfo_member_n", { n: index + 1 }),
        initials:
          contact?.initials ??
          (pseudoName
            ? pseudoName.slice(0, 2).toUpperCase()
            : typeof memberId === "string"
              ? memberId.slice(0, 2).toUpperCase()
              : "??"),
        color: contact?.color ?? COLOR_NAMES[index % COLOR_NAMES.length],
        // Le role vient du serveur, jamais de la position dans la liste : rien
        // ne garantit un ordre stable, et deviner faisait designer a chaque
        // membre un administrateur different — dont aucun n'etait le createur.
        role: typeof m !== "string" && m.role?.toUpperCase() === "ADMIN" ? "admin" : "member",
        online: contact?.online ?? false,
        avatar: contact?.avatar ?? null,
        // Le backend fournit publicNumber ; le repertoire local sert de repli
        // quand la conversation ne porte que des identifiants.
        alanyaId: publicNumber || contact?.phone || "",
      }
    })

    return {
      id: conv.id,
      name: conv.name,
      initials: conv.initials,
      avatar: conv.avatar,
      color: colorName,
      isGroup: true,
      members,
      createdAt: "",
      // L'etat REEL de la sourdine, celui du serveur. L'interrupteur partait de
      // « non » a chaque ouverture, quel que soit le reglage enregistre.
      sourdine: conv.sourdine,
      sourdineJusqua: conv.sourdineJusqua ?? null,
      mentionsSeulement: conv.mentionsSeulement === true,
      // Pas de description ici : le nombre de membres se compose au rendu, donc
      // il suit la langue choisie meme apres coup.
    }
  }

  // L'Alanya ID de l'interlocuteur : celui des participants qui n'est pas moi.
  // A defaut, le repertoire local, retrouve par le nom de la conversation.
  const moi = getMyUserId()
  const autre = (conv.membersInfo ?? []).find((membre) => membre.id !== moi)
  const alanyaIdPair =
    autre?.publicNumber || contacts.find((contact) => contact.name === conv.name)?.phone || ""

  return {
    id: conv.id,
    name: conv.name,
    initials: conv.initials,
    avatar: conv.avatar,
    color: colorName,
    isGroup: false,
    online: conv.online,
    alanyaId: alanyaIdPair,
    pairUserId: autre?.id,
    officiel: conv.officiel === true,
    pseudoPair: autre?.pseudo ?? null,
    // statusMsg reste vide : la mention de presence se compose au rendu, donc
    // elle suit la langue choisie.
    members: [
      {
        id: conv.id,
        name: conv.name,
        initials: conv.initials,
        avatar: conv.avatar,
        color: colorName,
        role: "member",
        online: conv.online,
        alanyaId: alanyaIdPair,
      },
    ],
    createdAt: "",
  }
}

function buildConvInfoFromLocalData(chatId: string): ConvInfo | null {
  const contacts = loadContacts()
  const localConversation = loadLocalConversations().find(
    (conversation) => conversation.id === chatId
  )
  const group = findLocalGroup(chatId)

  if (group) {
    const colorNames = ["amber", "blue", "violet", "teal", "rose"] as const

    return {
      id: group.id,
      name: localConversation?.name ?? group.name,
      initials: localConversation?.initials ?? group.initials,
      avatar: localConversation?.avatar ?? null,
      color: colorNames[(localConversation?.colorIdx ?? group.name.length) % colorNames.length],
      isGroup: true,
      members: group.memberIds.map((memberId, index) => {
        const contact = contacts.find((entry) => entry.id === memberId)

        return {
          id: memberId,
          name: contact?.name ?? traduire(langueInitiale(), "cinfo_member_n", { n: index + 1 }),
          initials: contact?.initials ?? memberId.slice(0, 2).toUpperCase(),
          color: contact?.color ?? colorNames[index % colorNames.length],
          // Groupe purement local, sans serveur pour trancher : son createur est
          // le seul dont on soit sur, et c'est lui qui l'administre.
          role: memberId === getMyUserId() ? "admin" : "member",
          online: contact?.online ?? false,
          avatar: contact?.avatar ?? null,
          alanyaId: contact?.phone ?? "",
        }
      }),
      // La date se lit : le mois s'ecrit en toutes lettres, donc dans la langue
      // choisie et non en francais fige.
      createdAt: new Date(group.createdAt).toLocaleDateString(langueInitiale(), {
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    }
  }

  const contact = contacts.find((entry) => entry.id === chatId)
  if (!contact) return null

  return {
    id: contact.id,
    name: localConversation?.name ?? contact.name,
    initials: localConversation?.initials ?? contact.initials,
    avatar: contact.avatar ?? localConversation?.avatar ?? null,
    color: contact.color,
    isGroup: false,
    online: contact.online,
    alanyaId: contact.phone,
    // Dans les données locales, une conversation à deux EST son contact.
    pairUserId: contact.id,
    // statusMsg reste vide : voir plus haut, la presence se compose au rendu.
    members: [
      {
        id: contact.id,
        name: contact.name,
        initials: contact.initials,
        avatar: contact.avatar ?? null,
        color: contact.color,
        role: "member",
        online: contact.online,
        alanyaId: contact.phone,
      },
    ],
    createdAt: traduire(langueInitiale(), "cinfo_unknown_date"),
  }
}

/** Modal de selection des contacts pour ajouter des membres au groupe. */
function AddMemberDialog({
  convId,
  existingMemberIds,
  onClose,
  onAdded,
}: {
  convId: string
  existingMemberIds: string[]
  onClose: () => void
  onAdded: (newMembers: Member[]) => void
}) {
  const [allContacts, setAllContacts] = useState<
    Array<{
      id: string
      name: string
      initials: string
      color: string
      avatar?: string | null
      phone?: string
    }>
  >([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const { error } = useToast()
  const { t } = useTranslation()

  useEffect(() => {
    let cancelled = false
    void fetchContacts().then((contacts) => {
      if (cancelled) return
      setAllContacts(
        contacts
          .filter((c) => !existingMemberIds.includes(c.id))
          .map((c) => ({
            id: c.id,
            name: c.name,
            initials: c.initials,
            color: c.color,
            avatar: c.avatar,
            phone: c.phone,
          }))
      )
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [existingMemberIds])

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleAdd = async () => {
    if (selected.size === 0) return
    setSending(true)
    try {
      const phones = allContacts
        .filter((c) => selected.has(c.id))
        .map((c) => c.phone)
        .filter(Boolean) as string[]
      await addMembersToGroup(convId, phones)
      const newMembers: Member[] = allContacts
        .filter((c) => selected.has(c.id))
        .map((c) => ({
          id: c.id,
          name: c.name,
          initials: c.initials,
          color: c.color,
          role: "member" as const,
          online: false,
          avatar: c.avatar ?? null,
        }))
      onAdded(newMembers)
    } catch (err) {
      const message = err instanceof Error ? err.message : t("cinfo_add_members_failed")
      error(t("error"), message)
    } finally {
      setSending(false)
    }
  }

  const colorMap: Record<string, { bg: string; fg: string }> = {
    amber: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
    blue: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
    violet: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
    teal: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
    rose: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
  }

  return (
    <div className="cip-confirm-overlay" onClick={onClose}>
      <div
        className="cip-confirm-card"
        style={{ maxHeight: "80vh", display: "flex", flexDirection: "column", padding: 0 }}
        onClick={(e) => e.stopPropagation()}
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
          {t("cinfo_add_members_title")}
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: 8 }}>
          {loading && (
            <div style={{ padding: 16, color: "var(--text-muted)", fontSize: "0.8125rem" }}>
              {t("cinfo_loading_contacts")}
            </div>
          )}
          {!loading && allContacts.length === 0 && (
            <div style={{ padding: 16, color: "var(--text-muted)", fontSize: "0.8125rem" }}>
              {t("cinfo_no_contact_to_add")}
            </div>
          )}
          {allContacts.map((contact) => {
            const cc = colorMap[contact.color] ?? colorMap.amber
            return (
              <label
                key={contact.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "9px 10px",
                  borderRadius: 10,
                  cursor: "pointer",
                  background: selected.has(contact.id) ? "var(--accent-dim)" : "transparent",
                }}
              >
                <input
                  type="checkbox"
                  checked={selected.has(contact.id)}
                  onChange={() => toggle(contact.id)}
                />
                <span
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: "50%",
                    background: cc.bg,
                    color: cc.fg,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "0.6875rem",
                    fontWeight: 700,
                    flexShrink: 0,
                    overflow: "hidden",
                  }}
                >
                  {avatarDisplaySrc(contact.avatar) ? (
                    <img
                      src={avatarDisplaySrc(contact.avatar)!}
                      alt=""
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        borderRadius: "50%",
                      }}
                    />
                  ) : (
                    contact.initials
                  )}
                </span>
                <span style={{ color: "var(--text-primary)", fontSize: "0.8125rem" }}>{contact.name}</span>
              </label>
            )
          })}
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
              fontFamily: "'DM Sans', sans-serif",
            }}
          >
            {t("cancel")}
          </button>
          <button
            disabled={selected.size === 0 || sending}
            onClick={() => void handleAdd()}
            style={{
              background: "var(--accent)",
              border: "none",
              borderRadius: 8,
              padding: "8px 16px",
              color: "var(--accent-text)",
              fontSize: "0.75rem",
              fontWeight: 600,
              fontFamily: "'DM Sans', sans-serif",
              cursor: selected.size === 0 || sending ? "not-allowed" : "pointer",
              opacity: selected.size === 0 || sending ? 0.6 : 1,
            }}
          >
            {sending ? t("cinfo_adding") : t("cinfo_add_count", { count: selected.size })}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function ConvInfoPage({
  embedded = false,
  onEmbeddedClose,
}: { embedded?: boolean; onEmbeddedClose?: () => void } = {}) {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { chatId } = useParams<{ chatId: string }>()
  const [convInfo, setConvInfo] = useState<ConvInfo | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!chatId) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    void buildConvInfoFromBackend(chatId)
      .then((info) => {
        if (cancelled) return
        // Fallback local : groupe cree en local ou cache contacts
        setConvInfo(info ?? buildConvInfoFromLocalData(chatId))
      })
      .catch(() => {
        if (cancelled) return
        setConvInfo(buildConvInfoFromLocalData(chatId))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [chatId])

  if (loading) {
    return (
      <div
        style={{
          display: "flex",
          flex: "1 1 auto",
          minHeight: 0,
          background: "var(--bg-base)",
          justifyContent: "center",
          alignItems: "center",
          color: "var(--text-muted)",
        }}
      >
        {t("loading")}
      </div>
    )
  }

  if (!convInfo) {
    return (
      <div
        style={{
          display: "flex",
          flex: "1 1 auto",
          minHeight: 0,
          background: "var(--bg-base)",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: "2rem", marginBottom: 12 }}>?</div>
          <div>{t("cinfo_conversation_not_found")}</div>
          <button onClick={() => navigate("/chats")} style={{ marginTop: 16, padding: "8px 16px" }}>
            {t("cinfo_back_to_chats")}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div
      className={embedded ? undefined : "cip-standalone"}
      style={{
        display: "flex",
        ...(embedded ? { minHeight: "100%" } : { flex: "1 1 auto", minHeight: 0 }),
        background: "var(--bg-base)",
        justifyContent: "center",
        width: "100%",
      }}
    >
      <ConvInfoPanel
        info={convInfo}
        onClose={() => (embedded ? onEmbeddedClose?.() : navigate(-1))}
      />
    </div>
  )
}
