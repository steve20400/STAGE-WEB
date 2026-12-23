import { AsYouType, type CountryCode } from "libphonenumber-js"

/**
 * LA MISE EN FORME D'UN NUMÉRO PENDANT QU'ON LE TAPE, comme WhatsApp
 * (23/12/2026, demande du user). Jumeau de `lib/core/saisie_telephone.dart`
 * sur le mobile.
 *
 * Le découpage vient de `libphonenumber-js`, réécriture en JavaScript de
 * libphonenumber de Google (celle qu'utilise Android). Ses règles couvrent
 * tous les pays.
 *
 * 🔴 RIEN N'EST JAMAIS BLOQUÉ. Quand la saisie ne correspond à aucun format du
 * pays — trop longue, préfixe inconnu —, `AsYouType` rend les chiffres bruts :
 * la mise en forme s'annule, la saisie continue.
 *
 * ⚠️ CE N'EST QUE DE LA PRÉSENTATION. Le serveur ne garde que les chiffres et
 * ajoute l'indicatif du pays choisi (`normaliserTelephone`, côté serveur).
 */

/** Plafond de SÉCURITÉ commun à tous les pays (E.164 : 15 chiffres, +2). */
export const CHIFFRES_TELEPHONE_MAX = 17

const chiffres = (s: string) => s.replace(/\D/g, "")

/**
 * [saisie] mise en forme pour le pays [iso2]. Un « + » en tête garde le
 * numéro international tel quel (l'indicatif est alors celui tapé).
 */
export function formaterPendantSaisie(saisie: string, iso2: string | null | undefined): string {
  const international = saisie.trim().startsWith("+")
  const n = chiffres(saisie)
  if (n === "") return international ? "+" : ""
  const pays = (iso2 ?? "").trim().toUpperCase()
  try {
    const formateur = international
      ? new AsYouType()
      : /^[A-Z]{2}$/.test(pays)
        ? new AsYouType(pays as CountryCode)
        : null
    if (!formateur) return n
    const sortie = formateur.input(international ? `+${n}` : n)
    // Garde-fou : la mise en forme ne perd ni n'ajoute aucun chiffre.
    return chiffres(sortie) === n ? sortie : international ? `+${n}` : n
  } catch {
    return international ? `+${n}` : n
  }
}

/**
 * Le gestionnaire du champ : nouvelle valeur et position du curseur, à partir
 * de ce que le navigateur vient de produire.
 *
 * - Le curseur reste après le même nombre de CHIFFRES : on corrige au milieu
 *   du numéro sans être renvoyé au bout.
 * - Effacer un espace de mise en forme efface le chiffre qui le précède (sans
 *   quoi la remise en forme recréait l'espace et le curseur restait bloqué).
 * - Au-delà de 17 chiffres, la frappe est ignorée : plafond commun, jamais une
 *   règle par pays.
 */
export function saisieTelephone(
  ancien: string,
  brut: string,
  curseurBrut: number | null,
  iso2: string | null | undefined,
): { texte: string; curseur: number } | null {
  const curseur = curseurBrut == null ? brut.length : Math.min(curseurBrut, brut.length)
  let n = chiffres(brut)
  let avantCurseur = chiffres(brut.slice(0, curseur)).length

  if (n === chiffres(ancien) && brut.length < ancien.length && avantCurseur > 0) {
    n = n.slice(0, avantCurseur - 1) + n.slice(avantCurseur)
    avantCurseur -= 1
  }
  if (n.length > CHIFFRES_TELEPHONE_MAX) return null

  const international = brut.trim().startsWith("+")
  const texte = formaterPendantSaisie(international ? `+${n}` : n, iso2)

  let position = 0
  let vus = 0
  while (position < texte.length && vus < avantCurseur) {
    if (/\d/.test(texte[position])) vus++
    position++
  }
  return { texte, curseur: position }
}
