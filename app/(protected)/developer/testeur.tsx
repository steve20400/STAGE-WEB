import { useEffect, useMemo, useState } from "react"
import { useAuth } from "../../../src/components/auth-provider"
import { essaiApi, essaiFichier, type ResultatEssai } from "./enseignes-api"
import { genererCode, LANGAGES, type Langage } from "./code-exemples"
import "./testeur.css"

/**
 * LE TESTEUR DE L'API (19/12/2026, demande du user : « exactement comme sur
 * Meta »). Disposition de l'explorateur de Meta (Graph API Explorer) : la barre
 * de requête en haut (méthode, adresse, envoi), le corps à gauche, la réponse
 * à droite, le contexte sur le côté, et « Obtenir le code » en plusieurs
 * langages (cURL, Node.js, Java, Dart, PHP).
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

const ROUTES: Route[] = ["messages", "media", "verifications", "verifications/check"]

function FenetreCode({
  route,
  corps,
  fichier,
  onFermer,
}: {
  route: Route
  corps: string
  fichier: string
  onFermer: () => void
}) {
  const [langage, setLangage] = useState<Langage>("curl")
  const [copie, setCopie] = useState(false)
  const code = genererCode(langage, route, corps, fichier)

  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFermer()
    }
    window.addEventListener("keydown", surTouche)
    return () => window.removeEventListener("keydown", surTouche)
  }, [onFermer])

  const copier = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopie(true)
      window.setTimeout(() => setCopie(false), 1800)
    } catch {
      // Presse-papiers refusé : le texte reste sélectionnable.
    }
  }

  return (
    <div className="explo-voile" onClick={onFermer}>
      <div
        className="explo-fenetre"
        role="dialog"
        aria-modal="true"
        aria-label="Obtenir le code"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="explo-fenetre-tete">
          <h4>Obtenir le code</h4>
          <button type="button" className="explo-fermer" onClick={onFermer} aria-label="Fermer">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="18" y1="6" x2="6" y2="18" />
            </svg>
          </button>
        </div>
        <div className="explo-langages" role="tablist" aria-label="Langage">
          {LANGAGES.map((l) => (
            <button
              key={l.id}
              type="button"
              role="tab"
              aria-selected={langage === l.id}
              className="explo-langage"
              onClick={() => setLangage(l.id)}
            >
              {l.titre}
            </button>
          ))}
        </div>
        <div className="explo-code">
          <button type="button" className="explo-copier" onClick={() => void copier()}>
            {copie ? "Copié" : "Copier le code"}
          </button>
          <pre>
            <code>{code}</code>
          </pre>
        </div>
        <p className="explo-fenetre-note">
          La clé se lit dans la variable d'environnement <code>ALANYA_API_KEY</code> de votre serveur.
        </p>
      </div>
    </div>
  )
}

export default function Testeur({ enseigneId, numeroEnseigne }: { enseigneId: string; numeroEnseigne?: string }) {
  const { user } = useAuth()
  const moi = user?.phone ?? "12345678"
  const [route, setRoute] = useState<Route>("messages")
  const [modeleId, setModeleId] = useState(MODELES[0].id)
  const [corps, setCorps] = useState(() => texteDe(MODELES[0].corps(moi)))
  const [fichier, setFichier] = useState<File | null>(null)
  const [enCours, setEnCours] = useState(false)
  const [resultat, setResultat] = useState<ResultatEssai | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [codeOuvert, setCodeOuvert] = useState(false)

  const modelesDeLaRoute = MODELES.filter((m) => m.route === route)

  const jsonValide = useMemo(() => {
    if (route === "media") return true
    try {
      JSON.parse(corps)
      return true
    } catch {
      return false
    }
  }, [corps, route])

  const choisirModele = (id: string, remplacerId?: string) => {
    const m = MODELES.find((x) => x.id === id)!
    setRoute(m.route)
    setModeleId(id)
    const c = m.corps(moi)
    if (c && remplacerId && "document" in c) (c as { document: { id: string } }).document.id = remplacerId
    setCorps(c ? texteDe(c) : "")
    setResultat(null)
    setErreur(null)
  }

  const choisirRoute = (r: Route) => choisirModele(MODELES.find((m) => m.route === r)!.id)

  const envoyer = async () => {
    setEnCours(true)
    setErreur(null)
    setResultat(null)
    try {
      if (route === "media") {
        if (!fichier) throw new Error("Choisissez d'abord un fichier.")
        setResultat(await essaiFichier(enseigneId, fichier))
      } else {
        let objet: unknown = corps
        try {
          objet = JSON.parse(corps)
        } catch {
          // Envoyé tel quel : l'API dira ce qui ne va pas.
        }
        setResultat(await essaiApi(enseigneId, route, objet))
      }
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "La requête n'a pas pu partir.")
    } finally {
      setEnCours(false)
    }
  }

  const reussi = resultat !== null && resultat.statut < 300
  const idFichier =
    route === "media" && reussi && typeof (resultat?.corps as { id?: unknown })?.id === "string"
      ? (resultat!.corps as { id: string }).id
      : null

  return (
    <div className="explo">
      {/* La barre de requête : méthode, adresse, envoi. */}
      <div className="explo-barre">
        <span className="explo-methode">POST</span>
        <div className="explo-adresse">
          <span className="explo-base">api.alanya.cloud/api/v1/</span>
          <select aria-label="Route" value={route} onChange={(e) => choisirRoute(e.target.value as Route)}>
            {ROUTES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className="explo-envoyer" onClick={() => void envoyer()} disabled={enCours}>
          {enCours ? "Envoi…" : "Envoyer"}
        </button>
      </div>

      <div className="explo-corps">
        <div className="explo-colonnes">
          <section className="explo-panneau" aria-label="Requête">
            <div className="explo-panneau-tete">
              <span>{route === "media" ? "Fichier" : "Corps de la requête"}</span>
              {modelesDeLaRoute.length > 1 && (
                <select aria-label="Exemple" value={modeleId} onChange={(e) => choisirModele(e.target.value)}>
                  {modelesDeLaRoute.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.titre}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {route === "media" ? (
              <label className="explo-fichier">
                <span>multipart/form-data · champ « file »</span>
                <input type="file" onChange={(e) => setFichier(e.target.files?.[0] ?? null)} />
              </label>
            ) : (
              <>
                <textarea
                  className={`explo-editeur${jsonValide ? "" : " invalide"}`}
                  aria-label="Corps de la requête (JSON)"
                  value={corps}
                  onChange={(e) => setCorps(e.target.value)}
                  spellCheck={false}
                />
                <div className="explo-panneau-pied">
                  <span className={jsonValide ? "explo-etat-ok" : "explo-etat-ko"}>
                    {jsonValide ? "JSON valide" : "Ce n'est pas du JSON valide : l'API répondra 422."}
                  </span>
                  <button type="button" className="explo-lien" onClick={() => choisirModele(modeleId)}>
                    Rétablir l'exemple
                  </button>
                </div>
              </>
            )}
          </section>

          <section className="explo-panneau" aria-label="Réponse" aria-live="polite">
            <div className="explo-panneau-tete">
              <span>Réponse</span>
              {resultat && (
                <span className="explo-statut">
                  <span className={`explo-pastille ${reussi ? "ok" : "ko"}`}>
                    {resultat.statut} {reussi ? "Réussi" : "Refusé"}
                  </span>
                  <span className="explo-duree">{resultat.dureeMs} ms</span>
                </span>
              )}
            </div>
            <div className="explo-sortie">
              {erreur && <p className="explo-etat-ko">{erreur}</p>}
              {!resultat && !erreur && <p className="explo-vide">Cliquez sur « Envoyer » pour voir la réponse de l'API.</p>}
              {resultat && (
                <pre>
                  <code>{typeof resultat.corps === "string" ? resultat.corps : texteDe(resultat.corps)}</code>
                </pre>
              )}
            </div>
            <div className="explo-panneau-pied">
              {idFichier ? (
                <button type="button" className="explo-lien" onClick={() => choisirModele("document", idFichier)}>
                  Envoyer ce fichier dans un message
                </button>
              ) : (
                <span />
              )}
              <button type="button" className="explo-code-bouton" onClick={() => setCodeOuvert(true)}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <polyline points="16 18 22 12 16 6" />
                  <polyline points="8 6 2 12 8 18" />
                </svg>
                Obtenir le code
              </button>
            </div>
          </section>
        </div>

        {/* Le contexte, comme le panneau de droite de Meta. */}
        <aside className="explo-cote" aria-label="Contexte">
          <div className="explo-cote-bloc">
            <h4>Enseigne</h4>
            <p className="explo-valeur">{numeroEnseigne ?? "—"}</p>
            <p className="explo-aide">Les messages partent de ce numéro.</p>
          </div>
          <div className="explo-cote-bloc">
            <h4>Authentification</h4>
            <p className="explo-aide">
              Ici, votre connexion suffit : aucune clé n'est envoyée. Depuis votre serveur, l'en-tête{" "}
              <code>X-Api-Key</code> porte la clé.
            </p>
          </div>
          <div className="explo-cote-bloc">
            <h4>Destinataire des exemples</h4>
            <p className="explo-valeur">{moi}</p>
            <p className="explo-aide">Votre propre numéro : vous recevez les messages d'essai.</p>
          </div>
          <p className="explo-alerte" role="note">
            Les requêtes partent pour de vrai et sont inscrites au journal.
          </p>
        </aside>
      </div>

      {codeOuvert && (
        <FenetreCode
          route={route}
          corps={corps}
          fichier={fichier?.name ?? "fichier.pdf"}
          onFermer={() => setCodeOuvert(false)}
        />
      )}
    </div>
  )
}
