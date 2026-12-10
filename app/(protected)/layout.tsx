import { useCallback, useEffect, useState } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { useAuth } from "../../src/components/auth-provider"
import { lireSerrures } from "../../src/services/e2ee-sauvegarde"
import { conversationsChiffrees } from "../../src/services/e2ee-fil"
import { ThemeToggle } from "../../src/components/theme-toggle"
import { ActiveCallFloating } from "../../src/components/active-call-floating"
import { RepondeurRetour } from "../../src/components/repondeur-retour"
import { PseudoAppareilGate } from "../../src/components/pseudo-appareil-gate"
import { CodeRecuperationUnique } from "../../src/components/code-recuperation-unique"
import { FenetresDemarrage } from "../../src/components/fenetres-demarrage"
import { VeilleSauvegarde } from "../../src/components/veille-sauvegarde"
import IncomingCallOverlay from "../../src/components/incoming-call-overlay"
import { useCallState } from "../../src/hooks/use-call"
import {
  acceptIncomingCall,
  rejectIncomingCall,
} from "../../src/services/call-manager"
import { ouvrirConversationDirecte } from "../../src/services/chats-service"
import { sendChatMessage } from "../../src/services/messages-service"
import { useToast } from "../../src/components/toast"
import { toInitials } from "../../src/data/session-user"
import { isAgent as checkIsAgent } from "../../src/services/queue-service"
import { avatarDisplaySrc } from "../../src/lib/avatar"
import { useDrawerSwipe } from "../../src/hooks/use-drawer-swipe"
import { useTranslation, type Cle } from "../../src/i18n"
// Le logo du mobile (`assets/images/logo.png`), a fond transparent : l'ancien
// JPEG a fond blanc imposait une pastille blanche sur les fonds sombres.
// Le logo de fête programmé depuis la console (10/12/2026) : `useLogoAlanya`.
import "./layout.css"
import { BrandName } from "../../src/components/brand-name"
import { useLogoAlanya } from "../../src/services/logo-du-moment"

// TYPES

interface NavItem {
  href: string
  label: string
  icon: React.ReactNode
  /**
   * L'entrée est-elle celle de l'écran courant ?
   *
   * ⚠️ NÉCESSAIRE DÈS QU'UNE ENTRÉE POINTE VERS UN PARAMÈTRE D'URL. La règle par
   * défaut compare les CHEMINS ; « /settings?section=repondeur » a le même
   * chemin que tous les autres réglages, et ne s'allumerait donc jamais — ou
   * s'allumerait sur chacun d'eux.
   */
  match?: (pathname: string, search: string) => boolean
}

// ICONES SVG

const Icons = {
  Dashboard: () => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  ),
  Chat: () => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
    </svg>
  ),
  Call: () => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
    </svg>
  ),
  Contacts: () => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
    </svg>
  ),
  /*
   * 🐛 ENTREPRISES, COLLÈGUES ET CONTACTS PARTAGEAIENT LA MÊME ICÔNE (deux
   * silhouettes) : trois entrées du menu indiscernables (signalé le
   * 02/10/2026). Alignées sur le mobile : un immeuble pour les entreprises
   * (`Icons.domain`), un badge pour les collègues (`Icons.badge`, celui des
   * services de l'annuaire).
   */
  Entreprises: () => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 21h18" />
      <path d="M5 21V5a2 2 0 012-2h6a2 2 0 012 2v16" />
      <path d="M15 9h2a2 2 0 012 2v10" />
      <path d="M8 7h4M8 11h4M8 15h4" />
    </svg>
  ),
  Collegues: () => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="6" width="18" height="15" rx="2" />
      <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" />
      <circle cx="9" cy="13" r="2" />
      <path d="M6 18a3 3 0 016 0M14 12h4M14 15h3" />
    </svg>
  ),
  Status: () => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <circle cx="12" cy="12" r="10" strokeDasharray="4 3" />
      <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
    </svg>
  ),
  Repondeur: () => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      {/* Un combiné posé sur sa base : le dessin d'un répondeur, et non la
          cloche des notifications avec laquelle on le confondrait. */}
      <path d="M3 15v-2a9 9 0 0118 0v2" />
      <rect x="2" y="15" width="6" height="5" rx="1.5" />
      <rect x="16" y="15" width="6" height="5" rx="1.5" />
    </svg>
  ),
  Meeting: () => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
      <circle cx="8" cy="16" r="1" />
      <circle cx="12" cy="16" r="1" />
      <circle cx="16" cy="16" r="1" />
    </svg>
  ),
  Sparkle: () => (
    <svg
      width="18"
      height="18"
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
  ),
  Settings: () => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z" />
    </svg>
  ),
  AbandonedClients: () => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
      <path d="M16 8l4-4m0 0h-3m3 0v3" />
    </svg>
  ),
  Logout: () => (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" />
    </svg>
  ),
  Close: () => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  ),
  Code: () => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="16 18 22 12 16 6" />
      <polyline points="8 6 2 12 8 18" />
    </svg>
  ),
  Menu: () => (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <line x1="3" y1="6" x2="21" y2="6" />
      <line x1="3" y1="12" x2="21" y2="12" />
      <line x1="3" y1="18" x2="21" y2="18" />
    </svg>
  ),
}

// DONNEES DE NAVIGATION

// Les memes sections que la barre d'onglets du mobile :
// Discussions / Statuts / Appels / IA. Les contacts s'ouvrent via le
// bouton flottant orange de la liste des discussions (comme sur mobile).
/**
 * Les intitules sont des cles de traduction, resolues au rendu : la langue peut
 * changer sans recharger la page, la table ne peut donc pas contenir de texte.
 */
const NAV_ITEMS: Array<Omit<NavItem, "label"> & { labelKey: Cle }> = [
  { href: "/chats", labelKey: "chats", icon: <Icons.Chat /> },
  { href: "/status", labelKey: "status", icon: <Icons.Status /> },
  { href: "/calls", labelKey: "calls", icon: <Icons.Call /> },
  { href: "/meetings", labelKey: "meetings", icon: <Icons.Meeting /> },
  { href: "/ai", labelKey: "assistant", icon: <Icons.Sparkle /> },
  { href: "/contacts", labelKey: "contacts", icon: <Icons.Contacts /> },
  /*
   * LE RÉPONDEUR, À PORTÉE DE CLIC.
   *
   * Il vit dans les réglages — c'est sa place, on n'y touche pas dix fois par
   * jour — mais on l'allume et on l'éteint souvent, et passer par les réglages à
   * chaque fois pour poser une absence de vingt minutes coûtait plus cher que
   * l'absence elle-même. Cette entrée y mène en un geste.
   */
  {
    href: "/settings?section=repondeur",
    labelKey: "rep_titre",
    icon: <Icons.Repondeur />,
    match: (_chemin, recherche) => new URLSearchParams(recherche).get("section") === "repondeur",
  },
]

const UNREAD_COUNTS: Record<string, number> = {}

// COMPOSANT Sidebar

interface SidebarProps {
  onClose?: () => void
  collapsed?: boolean
  onToggleCollapse?: () => void
}

function Sidebar({ onClose, collapsed = false, onToggleCollapse }: SidebarProps) {
  const logo = useLogoAlanya()
  const location = useLocation()
  const navigate = useNavigate()
  const { logout, user: sessionUser } = useAuth()
  const { t } = useTranslation()
  const pathname = location.pathname

  // Décide seulement l'AFFICHAGE du lien "Clients abandonnés" — un
  // non-agent ne doit rien voir (demande user 15/08/2026), pas même un
  // message "réservé". La vraie garde reste le 403 serveur.
  const [isAgent, setIsAgent] = useState(false)
  useEffect(() => {
    let annule = false
    void checkIsAgent().then((v) => {
      if (!annule) setIsAgent(v)
    })
    return () => {
      annule = true
    }
  }, [])

  const user = {
    name: sessionUser?.name ?? t("default_user_name"),
    email: sessionUser?.email ?? "",
    initials: toInitials(sessionUser?.name ?? t("default_user_name")),
    status: t("online"),
  }

  /**
   * 🐛 SE DÉCONNECTER DÉTRUISAIT L'HISTORIQUE CHIFFRÉ, EN SILENCE.
   *
   * Signalé le 23/09/2026 : « je me déconnecte, je me reconnecte, tous les
   * messages sont vides ». Trois décisions correctes s'additionnaient — le
   * coffre est effacé, le cache est purgé, les enveloppes sont acquittées —
   * et personne ne prévenait.
   *
   * ⚠️ ON AVERTIT, ON N'EMPÊCHE PAS. La déconnexion est un geste de sécurité :
   * quelqu'un qui veut quitter un poste partagé doit pouvoir le faire tout de
   * suite. On donne l'information et le choix, pas un refus.
   *
   * ⚠️ SEULEMENT S'IL Y A QUELQUE CHOSE À PERDRE : pas de conversation
   * chiffrée, ou une sauvegarde déjà en place, et on ne dit rien. Un
   * avertissement qui s'affiche à tout le monde à chaque fois cesse d'être lu.
   */
  async function handleLogout() {
    const chiffrees = conversationsChiffrees()
    if (chiffrees > 0) {
      const serrures = await lireSerrures().catch(() => [])
      if (serrures.length === 0) {
        const continuer = window.confirm(t("e2ee_sauv_avert_deconnexion"))
        if (!continuer) return
      }
    }
    await logout()
    navigate("/login", { replace: true })
  }

  return (
    <aside className={`sidebar ${collapsed ? "collapsed" : ""}`}>
      {/* Logo + bouton fermeture (mobile) / repli (desktop) */}
      <div className="sb-logo">
        <img src={logo.src} alt={t("s2_logo_alt")} className={`sb-school-logo${logo.fete ? " logo-fete" : ""}`} />
        <div className="sb-brand-copy">
          <BrandName className="sb-logo-txt" />
        </div>
        {onToggleCollapse && (
          <button
            className="sb-collapse"
            onClick={onToggleCollapse}
            aria-label={collapsed ? t("sidebar_expand") : t("sidebar_collapse")}
            title={collapsed ? t("sidebar_expand") : t("sidebar_collapse")}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {/* Barre ouverte : « < » la replie ; barre repliée : les trois
                  traits la déplient (20/11/2026). */}
              {collapsed ? (
                <>
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </>
              ) : (
                <polyline points="15 18 9 12 15 6" />
              )}
            </svg>
          </button>
        )}
        {onClose && (
          <button className="sb-close" onClick={onClose} aria-label={t("s2_close_menu")}>
            <Icons.Close />
          </button>
        )}
      </div>

      {/* Navigation principale */}
      <nav className="sb-nav">
        <div className="sb-nav-section">{t("nav_section_navigation")}</div>

        {NAV_ITEMS.map(({ href, labelKey, icon, match }) => {
          const isActive = match
            ? match(pathname, location.search)
            : pathname.startsWith(href)
          const unreadCount = UNREAD_COUNTS[href]
          const label = t(labelKey)

          return (
            <Link
              key={href}
              to={href}
              className={`sb-link ${isActive ? "active" : ""}`}
              onClick={onClose}
              title={label}
            >
              {icon}
              <span className="sb-link-label">{label}</span>
              {unreadCount && <span className="sb-badge">{unreadCount}</span>}
            </Link>
          )
        })}

        <div className="sb-nav-section">{t("nav_section_account")}</div>

        {/* Un non-agent ne doit RIEN voir (demande user 15/08/2026) — pas un
            lien qui menerait a un message "reserve". isAgent n'est qu'un
            reflet d'affichage ; la vraie garde reste le 403 serveur. */}
        {/*
          Annuaire des collegues — RESERVE AUX AGENTS, comme « Clients
          abandonnes » juste apres, et pour la meme raison : il montre les
          services d une entreprise et les gens qui les tiennent, ce qui n a
          aucun sens pour un particulier.

          ⚠️ `isAgent` n'est qu'un reflet d'affichage ; la vraie garde reste le
          403 de `GET /api/collegues`. Un lien masqué ne protège rien.

          On REUTILISE le meme drapeau plutot que d en interroger un second :
          deux sources pour la meme question finiraient par ne plus repondre
          pareil, et l un des deux menus apparaitrait sans l autre.
        */}
        {/*
          Annuaire des entreprises — POUR TOUT LE MONDE, contrairement a
          « Collegues » juste apres. Ce sont des standards publics : un agent a
          le droit d appeler le service client d une autre societe comme
          n importe qui, et la route serveur l accepte deja explicitement.

          ⚠️ PAS DE GARDE  ICI, et surtout ne pas en ajouter une par
          symetrie avec le lien voisin : ce serait cacher a un agent un annuaire
          auquel il a droit.
        */}
        <Link
          to="/entreprises"
          className={`sb-link ${pathname === "/entreprises" ? "active" : ""}`}
          onClick={onClose}
          title={t("companies")}
        >
          <Icons.Entreprises />
          <span className="sb-link-label">{t("companies")}</span>
        </Link>

        {isAgent && (
          <Link
            to="/collegues"
            className={`sb-link ${pathname === "/collegues" ? "active" : ""}`}
            onClick={onClose}
            title={t("colleagues")}
          >
            <Icons.Collegues />
            <span className="sb-link-label">{t("colleagues")}</span>
          </Link>
        )}

        {isAgent && (
          <Link
            to="/abandoned-clients"
            className={`sb-link ${pathname === "/abandoned-clients" ? "active" : ""}`}
            onClick={onClose}
            title="Clients abandonnés"
          >
            <Icons.AbandonedClients />
            <span className="sb-link-label">Clients abandonnés</span>
          </Link>
        )}

        <Link
          to="/settings"
          className={`sb-link ${pathname === "/settings" ? "active" : ""}`}
          onClick={onClose}
          title={t("settings")}
        >
          <Icons.Settings />
          <span className="sb-link-label">{t("settings")}</span>
        </Link>
      </nav>

      {/* Profil + deconnexion */}
      <div className="sb-footer">
        {/* Le bouton seul, sans le mot « Thème » : la lune et le soleil se
            comprennent d'eux-mêmes, et l'infobulle les nomme (20/11/2026). */}
        <div className="sb-theme-row">
          <ThemeToggle />
        </div>
        {/* La bande de couleur de la marque ne porte que le profil : le bouton
            de thème reste sur le fond clair de la barre (20/11/2026). */}
        <div className="sb-pied-marque">
          <div className="sb-profile" onClick={() => navigate("/settings")}>
            {/* Sans overflow: hidden, qui rognait le point de presence ; la photo
                s'arrondit elle-meme (20/11/2026). */}
            <div className="sb-avatar">
              {avatarDisplaySrc(sessionUser?.avatar) ? (
                <img
                  src={avatarDisplaySrc(sessionUser?.avatar)!}
                  alt=""
                  style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }}
                />
              ) : (
                user.initials
              )}
              <div className="sb-avatar-dot" />
            </div>
            <div className="sb-user-info">
              <div className="sb-user-name">{user.name}</div>
              <div className="sb-user-status">{user.status}</div>
            </div>
            <button
              className="sb-logout"
              onClick={(e) => {
                e.stopPropagation()
                handleLogout()
              }}
              aria-label={t("logout")}
              title={t("logout")}
            >
              <Icons.Logout />
            </button>
          </div>
        </div>
      </div>
    </aside>
  )
}

// LAYOUT PROTEGE

/*
 * LA BARRE DE NAVIGATION DU BAS, SUR TÉLÉPHONE (20/11/2026) — copie de celle
 * du mobile (`alanya_nav_bar.dart`) : flottante, arrondie, quatre onglets
 * plus un cinquième selon le compte (Collègues pour un agent, Entreprises
 * sinon). Elle « plane » : fond translucide et flou, la liste défile dessous
 * et se voit à travers.
 *
 * Seulement sous 900 px (là où la barre latérale devient un tiroir) et
 * seulement sur les écrans d'onglet, comme sur le mobile : pas dans une
 * conversation, où elle couvrirait la zone de saisie.
 *
 * RETOUR : comme le bouton retour du téléphone sur le mobile, le retour du
 * navigateur depuis un onglet ramène aux Discussions. Quitter Discussions
 * pour un onglet AJOUTE une entrée à l'historique ; passer d'onglet en onglet
 * la REMPLACE ; revenir aux Discussions RECULE dans l'historique.
 */
const ONGLETS_BARRE = ["/chats", "/status", "/calls", "/meetings", "/collegues", "/entreprises"]
const CLE_ONGLET_DEPUIS_DISCUSSIONS = "alanya-onglet-depuis-discussions"

function BarreNavigation({ isAgent }: { isAgent: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  if (!ONGLETS_BARRE.includes(pathname)) return null

  const onglets: Array<{ href: string; label: string; icon: React.ReactNode }> = [
    { href: "/chats", label: t("chats"), icon: <Icons.Chat /> },
    { href: "/status", label: t("status"), icon: <Icons.Status /> },
    { href: "/calls", label: t("calls"), icon: <Icons.Call /> },
    { href: "/meetings", label: t("meetings"), icon: <Icons.Meeting /> },
    isAgent
      ? { href: "/collegues", label: t("colleagues"), icon: <Icons.Collegues /> }
      : { href: "/entreprises", label: t("companies"), icon: <Icons.Entreprises /> },
  ]

  const aller = (href: string) => {
    if (href === pathname) return
    let depuisDiscussions = false
    try {
      depuisDiscussions = sessionStorage.getItem(CLE_ONGLET_DEPUIS_DISCUSSIONS) === "1"
    } catch {
      /* stockage indisponible */
    }
    const ecrire = (v: string | null) => {
      try {
        if (v === null) sessionStorage.removeItem(CLE_ONGLET_DEPUIS_DISCUSSIONS)
        else sessionStorage.setItem(CLE_ONGLET_DEPUIS_DISCUSSIONS, v)
      } catch {
        /* stockage indisponible */
      }
    }
    if (href === "/chats") {
      ecrire(null)
      if (depuisDiscussions) navigate(-1)
      else navigate("/chats", { replace: true })
    } else if (pathname === "/chats") {
      ecrire("1")
      navigate(href)
    } else {
      navigate(href, { replace: true })
    }
  }

  return (
    <nav className="barre-nav" aria-label={t("nav_section_navigation")}>
      {onglets.map(({ href, label, icon }) => {
        const actif = pathname === href
        return (
          <button
            key={href}
            type="button"
            className={`barre-nav-onglet${actif ? " actif" : ""}`}
            aria-current={actif ? "page" : undefined}
            onClick={() => aller(href)}
          >
            <span className="barre-nav-icone" aria-hidden>
              {icon}
            </span>
            <span className="barre-nav-libelle">{label}</span>
          </button>
        )
      })}
    </nav>
  )
}

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation()
  const logo = useLogoAlanya()
  const [mobileOpen, setMobileOpen] = useState(false)
  // Navigation repliee par defaut (plus de place pour les discussions).
  const [collapsed, setCollapsed] = useState(() => {
    const stored =
      typeof window !== "undefined" ? localStorage.getItem("alanya-nav-collapsed") : null
    return stored === null ? true : stored === "1"
  })
  const toggleCollapsed = () => {
    setCollapsed((v) => {
      const next = !v
      try {
        localStorage.setItem("alanya-nav-collapsed", next ? "1" : "0")
      } catch {
        // stockage indisponible : pas grave
      }
      return next
    })
  }

  // Ouverture du tiroir au glissement, sauf dans une discussion : le fil de
  // messages capture deja le glissement gauche → droite pour repondre a un
  // message recu, et les deux gestes se disputeraient le meme mouvement. La
  // liste des discussions et l'ecran de nouvelle discussion, eux, n'ont pas ce
  // geste : le tiroir y reste accessible au doigt.
  const location = useLocation()
  const chatSegment = /^\/chats\/([^/]+)/.exec(location.pathname)?.[1]
  const inConversation = Boolean(chatSegment) && chatSegment !== "new"

  // Le cinquième onglet de la barre du bas dépend du compte (voir BarreNavigation).
  const [agent, setAgent] = useState(false)
  useEffect(() => {
    let annule = false
    void checkIsAgent().then((v) => {
      if (!annule) setAgent(v)
    })
    return () => {
      annule = true
    }
  }, [])
  const avecBarreNav = ONGLETS_BARRE.includes(location.pathname)

  const openDrawer = useCallback(() => setMobileOpen(true), [])
  const closeDrawer = useCallback(() => setMobileOpen(false), [])
  useDrawerSwipe({
    open: mobileOpen,
    canOpen: !inConversation,
    onOpen: openDrawer,
    onClose: closeDrawer,
  })

  return (
    <div
      className={`layout-root ${collapsed ? "nav-collapsed" : ""}${avecBarreNav ? " avec-barre-nav" : ""}${avecBarreNav ? "" : " hors-onglet"}`}
    >
      <div className="layout-sidebar-static">
        <Sidebar collapsed={collapsed} onToggleCollapse={toggleCollapsed} />
      </div>

      <div
        className={`mobile-overlay ${mobileOpen ? "open" : ""}`}
        onClick={() => setMobileOpen(false)}
      />

      <div className={`sidebar-mobile-wrap ${mobileOpen ? "open" : ""}`}>
        <Sidebar onClose={() => setMobileOpen(false)} />
      </div>

      {/* Zone de contenu principale */}
      <div className="layout-main">
        {/* Topbar mobile (cache la sidebar sur petit ecran) */}
        <header className="topbar">
          <button
            className="topbar-menu"
            onClick={() => setMobileOpen(true)}
            aria-label={t("open_menu")}
          >
            <Icons.Menu />
          </button>
          <div className="topbar-brand">
            <img src={logo.src} alt={t("s2_logo_alt")} className={`topbar-school-logo${logo.fete ? " logo-fete" : ""}`} />
            <div className="topbar-brand-copy">
              <BrandName className="topbar-title" />
            </div>
          </div>
          <ThemeToggle />
        </header>

        {children}
      </div>

      <BarreNavigation isAgent={agent} />

      {/* Overlay global d'appel entrant (WebSocket incoming_call) */}
      {/* Pseudo d'appareil : demande une fois par compte, ici plutot que dans
          l'ecran de connexion — l'inscription enchaine directement sur la
          session, et la demande y serait sautee. */}
      <PseudoAppareilGate />
      <CodeRecuperationUnique />
      {/* Fenêtres de la console et version minimale du site (09/12/2026). */}
      <FenetresDemarrage />
      <VeilleSauvegarde />
      <ActiveCallFloating />
      {/* Le repondeur s'affiche DANS l'ecran d'appel. Ce composant-ci ne
          dessine rien : il y ramene quand on l'avait quitte — fenetre reduite
          pour ecrire un message, par exemple — car un service ne navigue pas. */}
      <RepondeurRetour />
      <GlobalIncomingCall />
    </div>
  )
}

// Ecoute les appels entrants du backend et affiche l'overlay d'acceptation.
function GlobalIncomingCall() {
  const navigate = useNavigate()
  const { incoming } = useCallState()
  const { t } = useTranslation()
  const toast = useToast()

  if (!incoming) return null

  const displayName = incoming.isGroup
    ? (incoming.groupName ?? incoming.callerName)
    : incoming.callerName

  return (
    <IncomingCallOverlay
      caller={{
        id: incoming.callerId,
        name: displayName,
        initials: toInitials(displayName),
        color: { bg: "var(--accent-dim)", fg: "var(--accent)" },
        // Appel de groupe : on montre le groupe, pas la photo de l'appelant.
        avatar: incoming.isGroup ? null : avatarDisplaySrc(incoming.callerAvatarUrl),
      }}
      type={incoming.callType}
      onAccept={() => {
        void acceptIncomingCall().then((callId) => {
          if (callId) {
            navigate(`/calls/${callId}?type=${incoming.callType}&returnTo=/calls`)
          }
        })
      }}
      onDecline={() => {
        void rejectIncomingCall()
      }}
      onMessage={(texte) => {
        // « Message » (appel video, comme WhatsApp) : refuser, puis ecrire a
        // l'appelant dans notre conversation a deux — chiffree si elle l'est.
        const appelant = incoming.callerId
        void rejectIncomingCall()
        void ouvrirConversationDirecte(appelant)
          .then((convId) => sendChatMessage(convId, texte, "text"))
          .then(
            () => toast.success(t("call_message_sent")),
            () => toast.error(t("call_message_failed"))
          )
      }}
      onTimeout={() => {
        // LE DELAI REFUSE, IL NE DISPARAIT PLUS EN SILENCE.
        //
        // L'ecran se fermait au bout de 30 s sans rien dire au serveur, qui
        // fait sonner l'agent 95 s : plus personne ne pouvait decrocher ici,
        // et l'appelant patientait encore une minute avant que le serveur
        // constate l'absence de reponse et le rende au menu.
        //
        // Un refus part donc a l'echeance, et l'appel passe immediatement a la
        // suite — un autre service, un autre agent — au lieu d'attendre une
        // expiration que personne n'observe.
        void rejectIncomingCall()
      }}
    />
  )
}
