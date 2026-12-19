import { useMemo, useState, type ReactNode } from "react"
import { useAuth } from "../../../src/components/auth-provider"
import { essaiApi, essaiFichier, type ResultatEssai } from "./enseignes-api"
import { genererCode, LANGAGES, type Langage } from "./code-exemples"
import type { DeveloperTab } from "./developer-layout"
import "./testeur.css"

/**
 * LE TESTEUR DE L'API (19/12/2026). Demande du user : « exactement comme sur
 * Meta », en précisant ensuite la page « Configuration de l'API » de WhatsApp
 * (tableau de bord de l'application) : des étapes numérotées.
 *   1. Accès (chez Meta : générer un jeton) → ici la connexion suffit ; lien
 *      vers les clés pour son propre serveur.
 *   2. Choisir les numéros « De » (l'enseigne) et « À » (le destinataire).
 *   3. Envoyer un message : le code de l'appel (cURL, Node.js, Java, Dart, PHP)
 *      et le bouton « Envoyer le message » ; la réponse s'affiche dessous.
 *      Le contenu se modifie en paramètres « nom = valeur » (valeur JSON si
 *      elle commence par { ou [, booléen pour true/false, texte sinon).
 *   4. Webhook, 5. Documentation : liens vers les onglets de la console.
 * La requête part au nom de l'enseigne, SANS clé (la session suffit), par le
 * même code que l'API, et s'inscrit au journal.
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
    corps: (to) => ({
      messaging_product: "alanya",
      to,
      type: "text",
      text: { body: "Bonjour depuis l'API Alanya" },
    }),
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
      document: {
        id: "<id rendu par « Téléverser un fichier »>",
        caption: "Votre facture",
        filename: "facture.pdf",
      },
    }),
  },
  {
    id: "position",
    titre: "Position",
    route: "messages",
    corps: (to) => ({
      to,
      type: "location",
      location: {
        latitude: 3.848,
        longitude: 11.502,
        name: "Agence de Yaoundé",
        address: "Avenue Kennedy",
      },
    }),
  },
  {
    id: "contact",
    titre: "Contact",
    route: "messages",
    corps: (to) => ({
      to,
      type: "contacts",
      contacts: [
        { name: { formatted_name: "Service client" }, phones: [{ phone: "+237691234567" }] },
      ],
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

interface Ligne {
  uid: number
  actif: boolean
  cle: string
  valeur: string
}

let prochainUid = 1
const nouvelleLigne = (cle = "", valeur = ""): Ligne => ({
  uid: prochainUid++,
  actif: true,
  cle,
  valeur,
})

/** Un objet d'exemple → une ligne par champ du premier niveau. */
const lignesDe = (corps: object | null): Ligne[] =>
  corps
    ? Object.entries(corps).map(([cle, v]) =>
        nouvelleLigne(cle, typeof v === "string" ? v : JSON.stringify(v))
      )
    : []

const estJson = (valeur: string) => /^[[{]/.test(valeur.trim())

const jsonInvalide = (valeur: string) => {
  if (!estJson(valeur)) return false
  try {
    JSON.parse(valeur)
    return false
  } catch {
    return true
  }
}

const lireValeur = (valeur: string): unknown => {
  const v = valeur.trim()
  if (v === "true") return true
  if (v === "false") return false
  if (estJson(v)) {
    try {
      return JSON.parse(v)
    } catch {
      return valeur
    }
  }
  return valeur
}

/** Les lignes actives → le corps JSON envoyé à l'API. */
const corpsDe = (lignes: Ligne[]) => {
  const objet: Record<string, unknown> = {}
  for (const l of lignes) if (l.actif && l.cle.trim()) objet[l.cle.trim()] = lireValeur(l.valeur)
  return objet
}

const GROUPES: { titre: string; route: Route[] }[] = [
  { titre: "Messages", route: ["messages"] },
  { titre: "Fichiers", route: ["media"] },
  { titre: "Codes de vérification", route: ["verifications", "verifications/check"] },
]

function BlocCode({ route, corps, fichier }: { route: Route; corps: string; fichier: string }) {
  const [langage, setLangage] = useState<Langage>("curl")
  const [copie, setCopie] = useState(false)
  const code = genererCode(langage, route, corps, fichier)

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
    <div className="config-code">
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
        <button type="button" className="explo-copier" onClick={() => void copier()}>
          {copie ? "Copié" : "Copier le code"}
        </button>
      </div>
      <div className="explo-code">
        <pre>
          <code>{code}</code>
        </pre>
      </div>
    </div>
  )
}

function Etape({
  numero,
  titre,
  children,
}: {
  numero: number
  titre: string
  children: ReactNode
}) {
  return (
    <li className="config-etape">
      <span className="config-num" aria-hidden="true">
        {numero}
      </span>
      <div className="config-etape-corps">
        <h4>
          <span className="sr-only">Étape {numero} : </span>
          {titre}
        </h4>
        {children}
      </div>
    </li>
  )
}

interface EnseigneCourte {
  id: string
  nom: string
  numero: string
}

export default function Testeur({
  enseigneId,
  numeroEnseigne,
  enseignes = [],
  onChoisirEnseigne,
  onOnglet,
}: {
  enseigneId: string
  numeroEnseigne?: string
  enseignes?: EnseigneCourte[]
  onChoisirEnseigne?: (id: string) => void
  onOnglet?: (onglet: DeveloperTab) => void
}) {
  const { user } = useAuth()
  const [destinataire, setDestinataire] = useState(user?.phone ?? "")
  const [route, setRoute] = useState<Route>("messages")
  const [modeleId, setModeleId] = useState(MODELES[0].id)
  const [lignes, setLignes] = useState<Ligne[]>(() => lignesDe(MODELES[0].corps(user?.phone ?? "")))
  const [fichier, setFichier] = useState<File | null>(null)
  const [enCours, setEnCours] = useState(false)
  const [resultat, setResultat] = useState<ResultatEssai | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  const corps = useMemo(() => corpsDe(lignes), [lignes])
  const nbInvalides = lignes.filter((l) => l.actif && jsonInvalide(l.valeur)).length

  const choisirModele = (id: string, remplacerId?: string) => {
    const m = MODELES.find((x) => x.id === id)!
    setRoute(m.route)
    setModeleId(id)
    const c = m.corps(destinataire)
    if (c && remplacerId && "document" in c)
      (c as { document: { id: string } }).document.id = remplacerId
    setLignes(lignesDe(c))
    setResultat(null)
    setErreur(null)
  }

  const changerDestinataire = (v: string) => {
    setDestinataire(v)
    setLignes((ls) => ls.map((l) => (l.cle === "to" ? { ...l, valeur: v } : l)))
  }

  const changerLigne = (uid: number, champ: Partial<Ligne>) =>
    setLignes((ls) => ls.map((l) => (l.uid === uid ? { ...l, ...champ } : l)))

  const envoyer = async () => {
    setEnCours(true)
    setErreur(null)
    setResultat(null)
    try {
      if (route === "media") {
        if (!fichier) throw new Error("Choisissez d'abord un fichier.")
        setResultat(await essaiFichier(enseigneId, fichier))
      } else {
        setResultat(await essaiApi(enseigneId, route, corps))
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
  const libelleEnvoi =
    route === "messages"
      ? "Envoyer le message"
      : route === "media"
        ? "Téléverser le fichier"
        : route === "verifications"
          ? "Envoyer le code"
          : "Vérifier le code"
  const listeEnseignes = enseignes.length
    ? enseignes
    : [{ id: enseigneId, nom: "Enseigne", numero: numeroEnseigne ?? "" }]

  return (
    <div className="config">
      <p className="config-intro">
        Envoyez un premier message avec l'API en quelques étapes. Les requêtes partent pour de vrai
        et sont inscrites au journal.
      </p>

      <ol className="config-etapes">
        <Etape numero={1} titre="Accès à l'API">
          <p className="config-texte">
            Ici, votre connexion suffit : aucune clé n'est nécessaire pour les essais. Depuis votre
            serveur, chaque appel porte une clé d'API dans l'en-tête <code>X-Api-Key</code>.
          </p>
          <button type="button" className="config-bouton-second" onClick={() => onOnglet?.("keys")}>
            Créer une clé d'API
          </button>
        </Etape>

        <Etape numero={2} titre="Choisir les numéros">
          <div className="config-numeros">
            <label className="config-champ">
              <span>De</span>
              <select
                value={enseigneId}
                onChange={(e) => onChoisirEnseigne?.(e.target.value)}
                aria-label="De"
              >
                {listeEnseignes.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.numero} · {e.nom}
                  </option>
                ))}
              </select>
              <small>
                ID de l'enseigne : <code>{enseigneId}</code>
              </small>
            </label>
            <label className="config-champ">
              <span>À</span>
              <input
                value={destinataire}
                onChange={(e) => changerDestinataire(e.target.value.trim())}
                inputMode="numeric"
                placeholder="Numéro Alanya"
                aria-label="À"
              />
              <small>Par défaut votre propre numéro : vous recevez les messages d'essai.</small>
            </label>
          </div>
        </Etape>

        <Etape numero={3} titre="Envoyer des messages avec l'API">
          <p className="config-texte">
            Choisissez la requête et réglez ses paramètres à gauche : le code à droite se met à jour
            à chaque changement. Cliquez sur « {libelleEnvoi} » pour l'essayer, ou copiez le code
            dans votre serveur.
          </p>
          <div className="config-deux">
            <div className="config-gauche">
              <label className="config-champ config-type">
                <span>Requête</span>
                <select
                  aria-label="Requête"
                  value={modeleId}
                  onChange={(e) => choisirModele(e.target.value)}
                >
                  {GROUPES.map((g) => (
                    <optgroup key={g.titre} label={g.titre}>
                      {MODELES.filter((m) => g.route.includes(m.route)).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.titre}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              {route === "media" && (
                <label className="config-champ">
                  <span>Fichier</span>
                  <input
                    type="file"
                    aria-label="Fichier à téléverser"
                    onChange={(e) => setFichier(e.target.files?.[0] ?? null)}
                  />
                </label>
              )}
              {route !== "media" && (
                <div className="config-params">
                  <div className="config-params-tete">Paramètres</div>
                  <div className="explo-params">
                    {lignes.map((l, n) => {
                      const invalide = l.actif && jsonInvalide(l.valeur)
                      const long = l.valeur.length > 34
                      return (
                        <div key={l.uid} className={`explo-param${l.actif ? "" : " inactif"}`}>
                          <input
                            type="checkbox"
                            checked={l.actif}
                            onChange={(e) => changerLigne(l.uid, { actif: e.target.checked })}
                            aria-label={`Envoyer le paramètre ${l.cle || n + 1}`}
                          />
                          <input
                            className="explo-param-cle"
                            value={l.cle}
                            placeholder="nom"
                            spellCheck={false}
                            onChange={(e) => changerLigne(l.uid, { cle: e.target.value })}
                            aria-label={`Nom du paramètre ${n + 1}`}
                          />
                          <textarea
                            className={`explo-param-valeur${invalide ? " invalide" : ""}`}
                            value={l.valeur}
                            placeholder="valeur"
                            rows={long ? Math.min(6, Math.ceil(l.valeur.length / 34)) : 1}
                            spellCheck={false}
                            onChange={(e) => changerLigne(l.uid, { valeur: e.target.value })}
                            aria-label={`Valeur de ${l.cle || "paramètre " + (n + 1)}`}
                            aria-invalid={invalide}
                          />
                          <button
                            type="button"
                            className="explo-param-suppr"
                            onClick={() => setLignes((ls) => ls.filter((x) => x.uid !== l.uid))}
                            aria-label={`Supprimer ${l.cle || "le paramètre " + (n + 1)}`}
                          >
                            <svg
                              width="14"
                              height="14"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              aria-hidden="true"
                            >
                              <line x1="6" y1="6" x2="18" y2="18" />
                              <line x1="18" y1="6" x2="6" y2="18" />
                            </svg>
                          </button>
                        </div>
                      )
                    })}
                    <div className="explo-params-pied">
                      <button
                        type="button"
                        className="explo-ajouter"
                        onClick={() => setLignes((ls) => [...ls, nouvelleLigne()])}
                      >
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          aria-hidden="true"
                        >
                          <line x1="12" y1="5" x2="12" y2="19" />
                          <line x1="5" y1="12" x2="19" y2="12" />
                        </svg>
                        Ajouter un paramètre
                      </button>
                      <button
                        type="button"
                        className="explo-lien"
                        onClick={() => choisirModele(modeleId)}
                      >
                        Rétablir l'exemple
                      </button>
                    </div>
                    <p className={nbInvalides ? "explo-etat-ko" : "explo-aide"}>
                      {nbInvalides
                        ? `${nbInvalides} valeur${nbInvalides > 1 ? "s" : ""} JSON non valide${nbInvalides > 1 ? "s" : ""} : l'API répondra 422.`
                        : "Une valeur qui commence par { ou [ est lue comme un objet JSON."}
                    </p>
                  </div>
                </div>
              )}
            </div>
            <BlocCode
              route={route}
              corps={texteDe(corps)}
              fichier={fichier?.name ?? "fichier.pdf"}
            />
          </div>

          <div className="config-envoi">
            <button
              type="button"
              className="config-bouton"
              onClick={() => void envoyer()}
              disabled={enCours}
            >
              {enCours ? "Envoi…" : libelleEnvoi}
            </button>
            {resultat && (
              <span className="explo-statut">
                <span className={`explo-pastille ${reussi ? "ok" : "ko"}`}>
                  {resultat.statut} {reussi ? "Réussi" : "Refusé"}
                </span>
                <span className="explo-duree">{resultat.dureeMs} ms</span>
              </span>
            )}
          </div>

          <div aria-live="polite">
            {erreur && <p className="explo-etat-ko">{erreur}</p>}
            {resultat && (
              <div className="config-reponse" aria-label="Réponse">
                <span className="config-reponse-titre">Réponse</span>
                <pre>
                  <code>
                    {typeof resultat.corps === "string" ? resultat.corps : texteDe(resultat.corps)}
                  </code>
                </pre>
                {idFichier && (
                  <button
                    type="button"
                    className="explo-lien"
                    onClick={() => choisirModele("document", idFichier)}
                  >
                    Envoyer ce fichier dans un message
                  </button>
                )}
              </div>
            )}
          </div>
        </Etape>

        <Etape numero={4} titre="Recevoir les réponses et les statuts">
          <p className="config-texte">
            Indiquez l'adresse de votre serveur : Alanya y envoie les statuts des messages (envoyé,
            distribué, lu).
          </p>
          <button
            type="button"
            className="config-bouton-second"
            onClick={() => onOnglet?.("webhooks")}
          >
            Configurer le webhook
          </button>
        </Etape>

        <Etape numero={5} titre="Découvrir l'API et créer votre application">
          <p className="config-texte">
            Toutes les routes, les champs et les codes d'erreur sont décrits dans la documentation.
          </p>
          <div className="config-liens">
            <button
              type="button"
              className="config-bouton-second"
              onClick={() => onOnglet?.("docs")}
            >
              Lire la documentation
            </button>
            <button
              type="button"
              className="config-bouton-second"
              onClick={() => onOnglet?.("logs")}
            >
              Voir le journal des appels
            </button>
          </div>
        </Etape>
      </ol>
    </div>
  )
}
