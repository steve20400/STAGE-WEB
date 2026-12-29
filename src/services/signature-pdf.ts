import type { ProtectionPdf } from "./e2ee-media"
import { CLE } from "./signature-document"

/**
 * PDF SIGNÉ D'UN DOCUMENT SENSIBLE (22/10/2026) — pendant web de
 * `SignatureDocument.kt` du mobile.
 *
 * Le texte de la signature est écrit aux QUATRE BORDS de chaque page (par-
 * dessus le contenu, rien n'est effacé), et le dictionnaire Info reçoit
 * Creator, Producer, Subject, Keywords et les champs Alanya (« Alanya ID »,
 * « Empreinte numerique »…), visibles dans les propriétés du document.
 *
 * pdf-lib (MIT) n'est chargé qu'au premier PDF signé. Un PDF chiffré lève
 * ici : l'appelant laisse alors la copie sortir telle quelle.
 *
 * 🔴 UN PDF PROTÉGÉ PAR L'EXPÉDITEUR (26/10/2026, jumeau de
 * `protection_pdf_copie.dart` du mobile) passe par `@cantoo/pdf-lib` (MIT),
 * la même bibliothèque qui sait aussi CHIFFRER (AES-256) :
 *
 * - avec mot de passe : plus de texte aux quatre bords, seulement l'empreinte
 *   numérique EN HAUT À DROITE de chaque page ([coin]) ;
 * - sans mot de passe (impression interdite) : plus rien ne sort depuis le
 *   29/12/2026 (`sortieInterdite`) ; les quatre bords et la restriction restent
 *   écrits si l'on arrive malgré tout jusqu'ici.
 *
 * 🔴 L'IMPRESSION N'EST JAMAIS LIBRE dans une copie protégée (29/12/2026, user) :
 * même autorisée, elle demande d'ouvrir le PDF avec le mot de passe PROPRIÉTAIRE.
 *
 * Les noms des champs (« Empreinte#20numerique ») restent lisibles dans les
 * octets : un PDF ne chiffre que ses chaînes, jamais ses noms.
 */

/** Rouge des documents sensibles (#E53935). */
const ROUGE = { r: 0xe5 / 255, g: 0x39 / 255, b: 0x35 / 255 }

export async function signerPdf(
  octets: ArrayBuffer,
  texte: string,
  meta: Record<string, string>,
  protection?: ProtectionPdf,
  coin?: string,
): Promise<Uint8Array> {
  const { PDFDocument, PDFDict, PDFHexString, PDFName, StandardFonts, degrees, rgb } = protection
    ? ((await import("@cantoo/pdf-lib")) as unknown as typeof import("pdf-lib"))
    : await import("pdf-lib")
  // `updateMetadata: false` : pdf-lib n'écrit pas son propre nom par-dessus.
  // Mot de passe VIDE pour une copie protégée : un original verrouillé contre la
  // seule modification s'ouvre ainsi, et repart sous la protection choisie.
  const doc = await PDFDocument.load(octets, { updateMetadata: false, ...(protection ? { password: "" } : {}) })
  const police = await doc.embedFont(StandardFonts.HelveticaBold)
  // Helvetica ne connaît que le jeu Windows-1252 : un caractère hors jeu
  // devient « ? » plutôt que de faire échouer toute la signature.
  const ecrit = Array.from(texte, (c) => {
    try {
      police.encodeText(c)
      return c
    } catch {
      return "?"
    }
  }).join("")
  const unite = police.widthOfTextAtSize(ecrit, 1)
  const couleur = rgb(ROUGE.r, ROUGE.g, ROUGE.b)

  // Avec mot de passe : l'empreinte seule, en haut à droite (comme le mobile).
  if (protection?.ouverture && coin) {
    for (const page of doc.getPages()) {
      const { x, y, width: l, height: h } = page.getCropBox()
      const taille = Math.min(12, Math.max(7, Math.min(l, h) / 50))
      const largeur = police.widthOfTextAtSize(coin, taille)
      const marge = taille * 1.2
      page.drawText(coin, { font: police, size: taille, color: couleur, x: x + l - marge - largeur, y: y + h - marge - taille })
    }
  }
  for (const page of protection?.ouverture ? [] : doc.getPages()) {
    const { x, y, width: l, height: h } = page.getCropBox()
    const base = Math.min(9, Math.max(5, Math.min(l, h) / 75))
    const marge = base * 0.9
    // Réduite si le bord est trop court pour la ligne entière.
    const taillePour = (longueur: number) => Math.min(base, (longueur - 2 * marge) / unite)
    const tH = taillePour(l)
    const tV = taillePour(h)
    const commun = { font: police, color: couleur, opacity: 0.85 }
    // Haut et bas, centrés.
    page.drawText(ecrit, { ...commun, size: tH, x: x + (l - unite * tH) / 2, y: y + h - marge - tH * 0.75 })
    page.drawText(ecrit, { ...commun, size: tH, x: x + (l - unite * tH) / 2, y: y + marge + tH * 0.2 })
    // Gauche : lu de bas en haut. Droite : lu de haut en bas.
    page.drawText(ecrit, {
      ...commun,
      size: tV,
      x: x + marge + tV * 0.75,
      y: y + (h - unite * tV) / 2,
      rotate: degrees(90),
    })
    page.drawText(ecrit, {
      ...commun,
      size: tV,
      x: x + l - marge - tV * 0.75,
      y: y + (h + unite * tV) / 2,
      rotate: degrees(-90),
    })
  }

  const application = meta[CLE.application] ?? "Alanya Work"
  doc.setCreator(application)
  doc.setProducer(application)
  doc.setSubject(texte)
  doc.setKeywords(
    [application, meta[CLE.alanyaId] && `Alanya ${meta[CLE.alanyaId]}`, meta[CLE.empreinte] && `Trace ${meta[CLE.empreinte]}`].filter(
      (k): k is string => Boolean(k),
    ),
  )
  // Les champs Alanya (« Alanya ID », « Empreinte numerique »…) dans le
  // dictionnaire Info, créé par les appels ci-dessus.
  const info = doc.context.lookup(doc.context.trailerInfo.Info, PDFDict)
  for (const [cle, valeur] of Object.entries(meta)) {
    info.set(PDFName.of(cle), PDFHexString.fromText(valeur))
  }
  // 🔴 SANS FLUX D'OBJETS (24/10/2026) : pdf-lib compresse par défaut le
  // dictionnaire Info avec le reste. En clair, « Empreinte#20numerique » se
  // lit dans les octets, et l'envoi refuse de faire repartir cette copie en
  // « sensible » (`detecteur-copie-signee.ts`, et son jumeau du mobile).
  if (protection) {
    ;(doc as unknown as { encrypt: (o: object) => void }).encrypt({
      userPassword: protection.ouverture ?? "",
      ownerPassword: protection.proprietaire,
      permissions: {
        printing: false,
        modifying: false,
        copying: false,
        annotating: false,
        fillingForms: false,
        // Les lecteurs d'écran gardent l'accès au texte.
        contentAccessibility: true,
        documentAssembly: false,
      },
    })
  }
  return doc.save({ useObjectStreams: false })
}
