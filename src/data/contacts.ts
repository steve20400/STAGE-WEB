export type ContactColor = "amber" | "blue" | "violet" | "teal" | "rose"

export interface Contact {
  /**
   * Identifiant de la LIGNE d'annuaire — pas celui de la personne.
   *
   * ⚠️ Ne JAMAIS le comparer a un `senderId` de message : ce sont deux uuid
   * distincts (`Contact.id` et `Contact.contactId` en base). Une recherche
   * `contacts.find((c) => c.id === senderId)` ne peut jamais aboutir ; elle a
   * existe ici et faisait tomber l'affichage sur le nom du GROUPE.
   */
  id: string
  /**
   * Identifiant de la PERSONNE, celui que portent les messages.
   *
   * Facultatif : les contacts de demonstration n'en ont pas, et un contact
   * range avant que ce champ existe n'en aura pas non plus.
   */
  userId?: string
  name: string
  initials: string
  color: ContactColor
  online: boolean
  email: string
  phone: string
  /** Photo de profil (data-URL miniature ou URL). */
  avatar?: string | null
}

// Sans photo, l'initiale blanche sur l'or du mobile (05/12/2026).
export const CONTACT_COLORS: Record<ContactColor, { bg: string; fg: string }> = {
  amber: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
  blue: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
  violet: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
  teal: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
  rose: { bg: "var(--av-personne-bg)", fg: "var(--av-personne-fg)" },
}

export const DEFAULT_CONTACTS: Contact[] = [
  {
    id: "1",
    name: "Kevin Manga",
    initials: "KM",
    color: "amber",
    online: true,
    email: "k.manga@enspy.cm",
    phone: "+237690000001",
  },
  {
    id: "2",
    name: "Groupe Alanya II",
    initials: "GA",
    color: "blue",
    online: false,
    email: "group.alanya@enspy.cm",
    phone: "+237690000002",
  },
  {
    id: "3",
    name: "Dr. NANA BINKEU",
    initials: "NB",
    color: "violet",
    online: false,
    email: "nana.binkeu@enspy.cm",
    phone: "+237690000003",
  },
  {
    id: "4",
    name: "Laure Ateba",
    initials: "LA",
    color: "teal",
    online: true,
    email: "l.ateba@enspy.cm",
    phone: "+237690000004",
  },
  {
    id: "5",
    name: "Paul Essomba",
    initials: "PE",
    color: "rose",
    online: false,
    email: "p.essomba@enspy.cm",
    phone: "+237690000005",
  },
  {
    id: "6",
    name: "Nina Fouda",
    initials: "NF",
    color: "amber",
    online: false,
    email: "n.fouda@enspy.cm",
    phone: "+237690000006",
  },
]

export interface DirectoryAccount {
  name: string
  phone: string
  email: string
  online: boolean
  color: ContactColor
}

export const ACCOUNT_DIRECTORY: DirectoryAccount[] = [
  {
    name: "Kevin Manga",
    phone: "+237690000001",
    email: "k.manga@enspy.cm",
    online: true,
    color: "amber",
  },
  {
    name: "Groupe Alanya II",
    phone: "+237690000002",
    email: "group.alanya@enspy.cm",
    online: false,
    color: "blue",
  },
  {
    name: "Dr. NANA BINKEU",
    phone: "+237690000003",
    email: "nana.binkeu@enspy.cm",
    online: false,
    color: "violet",
  },
  {
    name: "Laure Ateba",
    phone: "+237690000004",
    email: "l.ateba@enspy.cm",
    online: true,
    color: "teal",
  },
  {
    name: "Paul Essomba",
    phone: "+237690000005",
    email: "p.essomba@enspy.cm",
    online: false,
    color: "rose",
  },
  {
    name: "Nina Fouda",
    phone: "+237690000006",
    email: "n.fouda@enspy.cm",
    online: false,
    color: "amber",
  },
  {
    name: "Serge Mvondo",
    phone: "+237690000007",
    email: "s.mvondo@enspy.cm",
    online: true,
    color: "blue",
  },
  {
    name: "Anita Mekongo",
    phone: "+237690000008",
    email: "a.mekongo@enspy.cm",
    online: false,
    color: "teal",
  },
]

const STORAGE_KEY = "alanya-contacts-v1"

function canUseStorage() {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined"
}

export function loadContacts(): Contact[] {
  if (!canUseStorage()) return []

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as Contact[]
    if (!Array.isArray(parsed)) return []
    return parsed
  } catch {
    return []
  }
}

export function persistContacts(contacts: Contact[]) {
  if (!canUseStorage()) return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(contacts))
}

export function normalizePhone(phone: string) {
  return phone.replace(/\s+/g, "").replace(/[()-]/g, "")
}

export function findDirectoryAccountByPhone(phone: string): DirectoryAccount | null {
  const normalized = normalizePhone(phone)
  const found = ACCOUNT_DIRECTORY.find((account) => normalizePhone(account.phone) === normalized)
  return found ?? null
}

export function toInitials(name: string) {
  // La première LETTRE ou le premier CHIFFRE de chaque mot : une parenthèse,
  // un tiret ou un émoji n'est pas une initiale (« 3GI (banc) » → « 3B », et
  // non « 3( », 20/11/2026).
  return (
    name
      .split(/\s+/)
      .map((part) => part.match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() ?? "")
      .filter(Boolean)
      .slice(0, 2)
      .join("") || "NC"
  )
}
