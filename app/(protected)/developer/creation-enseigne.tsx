import React, { useState } from "react"
import { api, codeErreur, messageErreur, type ChoixNumero, type Enseigne, type TypeNumero } from "./enseignes-api"

/*
 * CRÉER UNE ENSEIGNE (07/11/2026).
 *
 * Deux étapes au plus :
 *   1. le nom de l'enseigne, et son numéro : un neuf, ou le sien (30/12/2026) ;
 *   2. SEULEMENT si le compte a l'application Alanya sur un téléphone : le code
 *      à six chiffres envoyé dedans (la même double authentification que la
 *      connexion web). Créer une enseigne donne le droit d'écrire à n'importe
 *      qui sur Alanya : c'est une action sensible.
 *
 * Un code validé vaut 30 minutes ; quelqu'un qui vient de se connecter avec le
 * sien ne le ressaisit pas.
 */

const champ: React.CSSProperties = {
  width: "100%",
  padding: "10px 14px",
  borderRadius: "8px",
  border: "1px solid var(--dev-border)",
  background: "var(--dev-bg-page)",
  color: "var(--dev-text-primary)",
  fontSize: "0.9375rem",
  boxSizing: "border-box",
}

const CHOIX: { id: TypeNumero; titre: string; texte: string }[] = [
  {
    id: "nouveau",
    titre: "Un nouveau numéro",
    texte: "L'enseigne reçoit son propre numéro Alanya. Votre compte ne change pas.",
  },
  {
    id: "existant",
    titre: "Mon numéro actuel",
    texte:
      "L'API écrit avec votre numéro, dans vos discussions habituelles. Vous continuez à répondre depuis Alanya.",
  },
]

export default function CreationEnseigne({
  confirmationRequise,
  choix,
  dejaLie,
  onCree,
}: {
  confirmationRequise: boolean
  choix?: ChoixNumero
  /** Son numéro est déjà relié : il ne peut l'être qu'une fois. */
  dejaLie: boolean
  onCree: (enseigne: Enseigne) => void
}) {
  const ouverts = CHOIX.filter((c) => (c.id === "nouveau" ? choix?.nouveau !== false : choix?.existant === true && !dejaLie))
  const [choisi, setChoisi] = useState<TypeNumero>("nouveau")
  const numero = ouverts.some((c) => c.id === choisi) ? choisi : ouverts[0]?.id
  const [nom, setNom] = useState("")
  const [defiId, setDefiId] = useState<string | null>(null)
  const [code, setCode] = useState("")
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, setEnCours] = useState(false)

  const demanderCode = async () => {
    const r = await api.demanderCode()
    setDefiId(r.defiId)
    setCode("")
  }

  const creer = async () => {
    if (!numero) return
    try {
      onCree(await api.creerEnseigne(nom.trim(), numero))
    } catch (err) {
      // Le code a expiré entre-temps : on en redemande un, sans tout recommencer.
      if (codeErreur(err) === "CONFIRMATION_REQUISE") {
        await demanderCode()
        return
      }
      throw err
    }
  }

  const envoyerNom = async (e: React.FormEvent) => {
    e.preventDefault()
    if (nom.trim().length < 2) return
    setErreur(null)
    setEnCours(true)
    try {
      if (confirmationRequise) await demanderCode()
      else await creer()
    } catch (err) {
      setErreur(messageErreur(err, "La création a échoué."))
    } finally {
      setEnCours(false)
    }
  }

  const envoyerCode = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!defiId || !/^\d{6}$/.test(code)) return
    setErreur(null)
    setEnCours(true)
    try {
      await api.confirmerCode(defiId, code)
      await creer()
    } catch (err) {
      setErreur(messageErreur(err, "Le code n'a pas été accepté."))
    } finally {
      setEnCours(false)
    }
  }

  if (defiId) {
    return (
      <form onSubmit={envoyerCode} style={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: "420px" }}>
        <p style={{ margin: 0, fontSize: "0.875rem", lineHeight: 1.6 }}>
          Pour confirmer que c'est bien vous, un code à 6 chiffres vient d'être envoyé dans l'application Alanya de
          votre téléphone.
        </p>
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="123456"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          style={{ ...champ, letterSpacing: "6px", fontSize: "1.25rem", textAlign: "center" }}
          autoFocus
        />
        {erreur && <div style={{ color: "#ef4444", fontSize: "0.875rem", fontWeight: 600 }}>{erreur}</div>}
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <button
            type="submit"
            disabled={enCours || code.length !== 6}
            className="dev-metric-btn"
            style={{ background: "#10b981", color: "#ffffff", padding: "10px 20px" }}
          >
            {enCours ? "Vérification…" : "Confirmer et créer"}
          </button>
          <button
            type="button"
            disabled={enCours}
            className="dev-refresh-btn"
            onClick={() => {
              setErreur(null)
              demanderCode().catch((err) => setErreur(messageErreur(err, "Impossible d'envoyer le code.")))
            }}
          >
            Renvoyer un code
          </button>
        </div>
      </form>
    )
  }

  if (!numero) {
    return <p style={{ margin: 0, fontWeight: 600 }}>La création est fermée pour le moment. Contactez l'équipe Alanya.</p>
  }

  return (
    <form onSubmit={envoyerNom} style={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: "420px" }}>
      <label style={{ fontSize: "0.8125rem", fontWeight: 600 }} htmlFor="nom-enseigne">
        Nom de l'enseigne
      </label>
      <input
        id="nom-enseigne"
        placeholder="ex. : Pharmacie du Centre"
        value={nom}
        maxLength={60}
        onChange={(e) => setNom(e.target.value)}
        style={champ}
        autoFocus
        required
      />
      <p style={{ margin: 0, fontSize: "0.8125rem", color: "var(--dev-text-secondary)", lineHeight: 1.5 }}>
        {numero === "existant"
          ? "Il sert à vous repérer ici. Vos correspondants continuent de voir le nom de votre compte."
          : "C'est le nom que verront les personnes à qui vous écrirez."}
      </p>
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "8px" }}>
        <legend style={{ fontSize: "0.8125rem", fontWeight: 600, padding: 0, marginBottom: "8px" }}>Numéro d'envoi</legend>
        {ouverts.map((c) => (
          <label
            key={c.id}
            style={{
              display: "flex",
              gap: "10px",
              alignItems: "flex-start",
              padding: "12px 14px",
              borderRadius: "8px",
              border: `1px solid ${numero === c.id ? "var(--dev-text-primary)" : "var(--dev-border)"}`,
              cursor: "pointer",
            }}
          >
            <input
              type="radio"
              name="numero-envoi"
              value={c.id}
              checked={numero === c.id}
              onChange={() => setChoisi(c.id)}
              style={{ marginTop: "3px" }}
            />
            <span style={{ fontSize: "0.875rem", lineHeight: 1.5 }}>
              <strong style={{ display: "block" }}>{c.titre}</strong>
              <span style={{ color: "var(--dev-text-secondary)", fontSize: "0.8125rem" }}>{c.texte}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {numero === "existant" && (
        <div style={{ fontSize: "0.8125rem", lineHeight: 1.6 }}>
          <strong>Avant de relier votre numéro :</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: "18px" }}>
            <li>le logiciel recevra les messages de toutes vos discussions à deux, même personnelles ;</li>
            <li>chaque correspondant verra un avis qui le lui dit ;</li>
            <li>les groupes, les messages à vue unique et les documents protégés ne lui sont jamais transmis ;</li>
            <li>retirer l'API plus tard n'efface ni votre compte ni vos discussions.</li>
          </ul>
        </div>
      )}
      {erreur && <div style={{ color: "#ef4444", fontSize: "0.875rem", fontWeight: 600 }}>{erreur}</div>}
      <button
        type="submit"
        disabled={enCours || nom.trim().length < 2}
        className="dev-metric-btn"
        style={{ background: "#10b981", color: "#ffffff", padding: "10px 20px", alignSelf: "flex-start" }}
      >
        {enCours ? "Un instant…" : numero === "existant" ? "Relier mon numéro" : "Créer l'enseigne"}
      </button>
    </form>
  )
}
