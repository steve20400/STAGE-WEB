import { useMemo, useState } from "react"
import { useAuth } from "../../../src/components/auth-provider"
import { essaiApi, essaiFichier, type ResultatEssai } from "./enseignes-api"
import "./testeur.css"

/**
 * LE TESTEUR DE L'API (19/12/2026, demande du user : « comme Meta »).
 *
 * On choisit une requête, on modifie son corps, on l'envoie : elle part au nom
 * de l'enseigne choisie, SANS clé (la session suffit), et passe par le même
 * code que l'API. La réponse s'affiche telle quelle, avec la commande curl
 * équivalente à copier dans son propre serveur.
 */

type Route = "messages" | "media" | "verifications" | "verifications/check"

interface Modele {
  id: string
  titre: string
  route: Route
  corps: (moi: string) => object | null
}

const MODELES: Modele[] = [
  {
    id: "texte",
    titre: "Message texte",
    route: "messages",
    corps: (to) => ({ messaging_product: "alanya", to, type: "text", text: { body: "Bonjour depuis l'API Alanya" } }),
  },
  {
    id: "boutons",
    titre: "Message avec boutons",
    route: "messages",
    corps: (to) => ({
      to,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: "Confirmez-vous le rendez-vous de demain ?" },
        action: {
          buttons: [
            { type: "reply", reply: { id: "oui", title: "OUI" } },
            { type: "reply", reply: { id: "non", title: "NON" } },
          ],
        },
      },
    }),
  },
  {
    id: "document",
    titre: "Message avec un fichier",
    route: "messages",
    corps: (to) => ({
      to,
      type: "document",
      document: { id: "<id rendu par « Téléverser un fichier »>", caption: "Votre facture", filename: "facture.pdf" },
    }),
  },
  {
    id: "position",
    titre: "Position",
    route: "messages",
    corps: (to) => ({
      to,
      type: "location",
      location: { latitude: 3.848, longitude: 11.502, name: "Agence de Yaoundé", address: "Avenue Kennedy" },
    }),
  },
  {
    id: "contact",
    titre: "Contact",
    route: "messages",
    corps: (to) => ({
      to,
      type: "contacts",
      contacts: [{ name: { formatted_name: "Service client" }, phones: [{ phone: "+237691234567" }] }],
    }),
  },
  { id: "fichier", titre: "Téléverser un fichier", route: "media", corps: () => null },
  {
    id: "code",
    titre: "Envoyer un code",
    route: "verifications",
    corps: (to) => ({ purpose: "contact_validation", to, channel: "alanya", language: "fr" }),
  },
  {
    id: "verifier",
    titre: "Vérifier un code",
    route: "verifications/check",
    corps: (to) => ({ purpose: "contact_validation", to, code: "123456" }),
  },
]

const texteDe = (v: unknown) => JSON.stringify(v, null, 2)

function commandeCurl(route: Route, corps: string, fichier: File | null): string {
  const base = `curl -X POST https://api.alanya.cloud/api/v1/${route} \\\n  -H "X-Api-Key: $ALANYA_API_KEY"`
  if (route === "media") return `${base} \\\n  -F "messaging_product=alanya" \\\n  -F "file=@${fichier?.name ?? "fichier.pdf"}"`
  let compact = corps
  try {
    compact = JSON.stringify(JSON.parse(corps), null, 2)
  } catch {
    // Laisse le texte tel qu'écrit.
  }
  return `${base} \\\n  -H "Content-Type: application/json" \\\n  -d '${compact.replace(/'/g, "'\\''")}'`
}

export default function Testeur({ enseigneId, numeroEnseigne }: { enseigneId: string; numeroEnseigne?: string }) {
  const { user } = useAuth()
  const moi = user?.phone ?? "12345678"
  const [modeleId, setModeleId] = useState(MODELES[0].id)
  const modele = MODELES.find((m) => m.id === modeleId)!
  const [corps, setCorps] = useState(() => texteDe(MODELES[0].corps(moi)))
  const [fichier, setFichier] = useState<File | null>(null)
  const [enCours, setEnCours] = useState(false)
  const [resultat, setResultat] = useState<ResultatEssai | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [copie, setCopie] = useState(false)

  const jsonValide = useMemo(() => {
    if (modele.route === "media") return true
    try {
      JSON.parse(corps)
      return true
    } catch {
      return false
    }
  }, [corps, modele.route])

  const choisir = (id: string, remplacerId?: string) => {
    const m = MODELES.find((x) => x.id === id)!
    setModeleId(id)
    const c = m.corps(moi)
    if (c && remplacerId && "document" in c) (c as { document: { id: string } }).document.id = remplacerId
    setCorps(c ? texteDe(c) : "")
    setResultat(null)
    setErreur(null)
  }

  const envoyer = async () => {
    setEnCours(true)
    setErreur(null)
    setResultat(null)
    try {
      if (modele.route === "media") {
        if (!fichier) throw new Error("Choisissez un fichier.")
        setResultat(await essaiFichier(enseigneId, fichier))
      } else {
        let objet: unknown = corps
        try {
          objet = JSON.parse(corps)
        } catch {
          // Envoyé tel quel : l'API dira ce qui ne va pas.
        }
        setResultat(await essaiApi(enseigneId, modele.route, objet))
      }
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "L'essai n'a pas pu partir.")
    } finally {
      setEnCours(false)
    }
  }

  const curl = commandeCurl(modele.route, corps, fichier)
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(curl)
      setCopie(true)
      window.setTimeout(() => setCopie(false), 1800)
    } catch {
      // Presse-papiers refusé : le texte reste sélectionnable.
    }
  }

  const reussi = resultat !== null && resultat.statut < 300
  const idFichier =
    modele.route === "media" && reussi && typeof (resultat?.corps as { id?: unknown })?.id === "string"
      ? (resultat!.corps as { id: string }).id
      : null

  return (
    <div className="dev-testeur">
      <p className="dev-testeur-avertissement" role="note">
        Les requêtes partent pour de vrai, au nom de l'enseigne
        {numeroEnseigne ? ` (${numeroEnseigne})` : ""}, sans clé : votre connexion suffit. Les exemples écrivent à votre
        propre numéro, {moi}.
      </p>

      <div className="dev-testeur-grille">
        <section className="dev-testeur-requete" aria-label="Requête">
          <label className="dev-testeur-libelle" htmlFor="dev-testeur-modele">
            Requête
          </label>
          <select id="dev-testeur-modele" value={modeleId} onChange={(e) => choisir(e.target.value)}>
            {MODELES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.titre}
              </option>
            ))}
          </select>

          <p className="dev-testeur-route">
            <span className="dev-doc-methode">POST</span>
            <code>/api/v1/{modele.route}</code>
          </p>

          {modele.route === "media" ? (
            <label className="dev-testeur-fichier">
              <span>Fichier à téléverser (image, vidéo, son ou document)</span>
              <input type="file" onChange={(e) => setFichier(e.target.files?.[0] ?? null)} />
            </label>
          ) : (
            <>
              <label className="dev-testeur-libelle" htmlFor="dev-testeur-corps">
                Corps de la requête (JSON)
              </label>
              <textarea
                id="dev-testeur-corps"
                className={`dev-testeur-corps${jsonValide ? "" : " invalide"}`}
                value={corps}
                onChange={(e) => setCorps(e.target.value)}
                spellCheck={false}
                rows={16}
              />
              {!jsonValide && (
                <p className="dev-testeur-aide" role="status">
                  Ce n'est pas du JSON valide : l'API répondra 422.
                </p>
              )}
            </>
          )}

          <div className="dev-testeur-actions">
            <button type="button" className="dev-testeur-envoyer" onClick={() => void envoyer()} disabled={enCours}>
              {enCours ? "Envoi…" : "Envoyer la requête"}
            </button>
            {modele.route !== "media" && (
              <button type="button" className="dev-testeur-secondaire" onClick={() => choisir(modeleId)}>
                Rétablir l'exemple
              </button>
            )}
          </div>
        </section>

        <section className="dev-testeur-reponse" aria-label="Réponse" aria-live="polite">
          <div className="dev-testeur-libelle">Réponse</div>
          {erreur && <p className="dev-testeur-erreur">{erreur}</p>}
          {!resultat && !erreur && <p className="dev-testeur-vide">La réponse de l'API s'affichera ici.</p>}
          {resultat && (
            <>
              <p className="dev-testeur-statut">
                <span className={`dev-testeur-pastille ${reussi ? "ok" : "ko"}`}>
                  {resultat.statut} · {reussi ? "Réussi" : "Refusé"}
                </span>
                <span className="dev-testeur-duree">{resultat.dureeMs} ms</span>
              </p>
              <pre className="dev-testeur-json">
                <code>{typeof resultat.corps === "string" ? resultat.corps : texteDe(resultat.corps)}</code>
              </pre>
              {idFichier && (
                <button type="button" className="dev-testeur-secondaire" onClick={() => choisir("document", idFichier)}>
                  Envoyer ce fichier dans un message
                </button>
              )}
            </>
          )}

          <div className="dev-testeur-libelle dev-testeur-code-titre">
            <span>La même requête depuis votre serveur</span>
            <button type="button" className="dev-doc-copier" onClick={() => void copier()} aria-label="Copier la commande curl">
              {copie ? "Copié" : "Copier"}
            </button>
          </div>
          <pre className="dev-testeur-json">
            <code>{curl}</code>
          </pre>
        </section>
      </div>
    </div>
  )
}
