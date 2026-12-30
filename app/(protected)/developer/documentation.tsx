import { useState } from "react"
import "./documentation.css"

/*
 * LA DOCUMENTATION DE LA CONSOLE DÉVELOPPEUR (refaite le 07/11/2026, demande
 * du user).
 *
 * 🔴 AUCUN COMMENTAIRE DANS LES BLOCS DE CODE. Chaque bloc a son bouton
 * « Copier » : ce qui est copié doit pouvoir être collé et lancé tel quel. Les
 * explications sont écrites AUTOUR des blocs, jamais dedans.
 *
 * Les exemples lisent la clé dans une variable d'environnement
 * (`ALANYA_API_KEY`) plutôt que de l'écrire en dur : une clé collée dans un
 * fichier finit tôt ou tard dans un dépôt de code.
 *
 * La référence complète reste `backend-alanya/docs/2026-08-21-api-v1-integration.md`.
 */

type Onglet = "demarrer" | "messages" | "fichiers" | "codes" | "webhook" | "erreurs"

const ONGLETS: { id: Onglet; titre: string }[] = [
  { id: "demarrer", titre: "Démarrer" },
  { id: "messages", titre: "Messages" },
  { id: "fichiers", titre: "Fichiers" },
  { id: "codes", titre: "Codes de vérification" },
  { id: "webhook", titre: "Webhook" },
  { id: "erreurs", titre: "Erreurs et limites" },
]

function BlocCode({ titre, langage, code }: { titre: string; langage: string; code: string }) {
  const [copie, setCopie] = useState(false)

  const copier = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopie(true)
      window.setTimeout(() => setCopie(false), 1800)
    } catch {
      // Presse-papiers refusé (contexte non sécurisé) : le texte reste sélectionnable.
    }
  }

  return (
    <div className="dev-doc-bloc">
      <div className="dev-doc-bloc-tete">
        <span>
          {titre} · {langage}
        </span>
        <button type="button" className="dev-doc-copier" onClick={() => void copier()} aria-label={`Copier : ${titre}`}>
          {copie ? "Copié ✓" : "Copier"}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  )
}

function Route({ methode, chemin }: { methode: string; chemin: string }) {
  return (
    <p>
      <span className="dev-doc-methode">{methode}</span>
      <code>{chemin}</code>
    </p>
  )
}

/* ─── Les exemples ─────────────────────────────────────────────────────── */

const CLE_BASH = String.raw`export ALANYA_API_KEY="ak_live_votre_cle"`

const PREMIER_MESSAGE = String.raw`curl -X POST https://api.alanya.cloud/api/v1/messages \
  -H "X-Api-Key: $ALANYA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "messaging_product": "alanya",
    "to": "12345678",
    "type": "text",
    "text": { "body": "Bonjour depuis Alanya" }
  }'`

const REPONSE_MESSAGE = String.raw`{
  "messaging_product": "alanya",
  "contacts": [{ "input": "12345678", "alanya_id": "12345678" }],
  "messages": [{ "id": "3f9a1c2e-7b4d-4e8a-9c1f-2d5e6f7a8b9c", "message_status": "accepted" }]
}`

const MESSAGE_NODE = String.raw`const reponse = await fetch("https://api.alanya.cloud/api/v1/messages", {
  method: "POST",
  headers: {
    "X-Api-Key": process.env.ALANYA_API_KEY,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    messaging_product: "alanya",
    to: "12345678",
    type: "text",
    text: { body: "Bonjour depuis Alanya" },
  }),
});

if (!reponse.ok) {
  const { error } = await reponse.json();
  throw new Error(error.code + " : " + error.message);
}

const { messages } = await reponse.json();
const idMessage = messages[0].id;`

const MESSAGE_PYTHON = String.raw`import os
import requests

reponse = requests.post(
    "https://api.alanya.cloud/api/v1/messages",
    headers={"X-Api-Key": os.environ["ALANYA_API_KEY"]},
    json={
        "messaging_product": "alanya",
        "to": "12345678",
        "type": "text",
        "text": {"body": "Bonjour depuis Alanya"},
    },
    timeout=10,
)
reponse.raise_for_status()
id_message = reponse.json()["messages"][0]["id"]`

const MESSAGE_FICHIER = String.raw`curl -X POST https://api.alanya.cloud/api/v1/messages \
  -H "X-Api-Key: $ALANYA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "to": "12345678",
    "type": "document",
    "document": {
      "id": "b7d0a1c2-3e4f-4a5b-8c6d-7e8f9a0b1c2d",
      "caption": "Votre facture",
      "filename": "facture-0042.pdf"
    }
  }'`

const MESSAGE_BOUTONS = String.raw`curl -X POST https://api.alanya.cloud/api/v1/messages \
  -H "X-Api-Key: $ALANYA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "to": "12345678",
    "type": "interactive",
    "interactive": {
      "type": "button",
      "body": { "text": "Confirmez-vous le rendez-vous de demain ?" },
      "action": {
        "buttons": [
          { "type": "reply", "reply": { "id": "oui", "title": "OUI" } },
          { "type": "reply", "reply": { "id": "non", "title": "NON" } }
        ]
      }
    }
  }'`

const MESSAGE_POSITION = String.raw`curl -X POST https://api.alanya.cloud/api/v1/messages \
  -H "X-Api-Key: $ALANYA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "to": "12345678",
    "type": "location",
    "location": { "latitude": 3.848, "longitude": 11.502, "name": "Agence de Yaoundé", "address": "Avenue Kennedy" }
  }'`

const MESSAGE_CONTACT = String.raw`curl -X POST https://api.alanya.cloud/api/v1/messages \
  -H "X-Api-Key: $ALANYA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "to": "12345678",
    "type": "contacts",
    "contacts": [
      { "name": { "formatted_name": "Service client" }, "phones": [{ "phone": "+237691234567", "wa_id": "87654321" }] }
    ]
  }'`

const TELEVERSER = String.raw`curl -X POST https://api.alanya.cloud/api/v1/media \
  -H "X-Api-Key: $ALANYA_API_KEY" \
  -F "messaging_product=alanya" \
  -F "file=@facture.pdf"`

const REPONSE_TELEVERSER = String.raw`{ "id": "b7d0a1c2-3e4f-4a5b-8c6d-7e8f9a0b1c2d" }`

const ENVOYER_CODE = String.raw`curl -X POST https://api.alanya.cloud/api/v1/verifications \
  -H "X-Api-Key: $ALANYA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"purpose": "auth_2fa", "to": "client@exemple.com", "channel": "email", "language": "fr"}'`

const REPONSE_ENVOYER_CODE = String.raw`{
  "messaging_product": "alanya",
  "id": "5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b",
  "purpose": "auth_2fa",
  "channel": "email",
  "to": "client@exemple.com",
  "expiration_timestamp": "1797682363",
  "delivery_status": "delivered"
}`

const VERIFIER_CODE = String.raw`curl -X POST https://api.alanya.cloud/api/v1/verifications/check \
  -H "X-Api-Key: $ALANYA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"purpose": "auth_2fa", "to": "client@exemple.com", "code": "042518"}'`

const REPONSE_CODE_BON = String.raw`{ "messaging_product": "alanya", "verified": true }`

const REPONSE_CODE_REFUSE = String.raw`{ "messaging_product": "alanya", "verified": false, "attempts_remaining": 2 }`

const CHARGE_WEBHOOK = String.raw`{
  "object": "alanya_business_account",
  "entry": [
    {
      "id": "<identifiant de votre enseigne>",
      "changes": [
        {
          "field": "messages",
          "value": {
            "messaging_product": "alanya",
            "metadata": { "display_phone_number": "20200001", "phone_number_id": "<identifiant du numéro>" },
            "statuses": [
              {
                "id": "3f9a1c2e-7b4d-4e8a-9c1f-2d5e6f7a8b9c",
                "status": "sent",
                "timestamp": "1797681763",
                "recipient_id": "12345678"
              }
            ]
          }
        }
      ]
    }
  ]
}`

const SIGNATURE_NODE = String.raw`import crypto from "node:crypto";

export function signatureValide(corpsBrut, entete) {
  const attendu =
    "sha256=" +
    crypto
      .createHmac("sha256", process.env.ALANYA_WEBHOOK_SECRET)
      .update(corpsBrut)
      .digest("hex");
  const recu = Buffer.from(entete ?? "");
  const calcule = Buffer.from(attendu);
  return recu.length === calcule.length && crypto.timingSafeEqual(recu, calcule);
}`

const SIGNATURE_PYTHON = String.raw`import hashlib
import hmac
import os


def signature_valide(corps_brut: bytes, entete: str | None) -> bool:
    secret = os.environ["ALANYA_WEBHOOK_SECRET"].encode()
    attendu = "sha256=" + hmac.new(secret, corps_brut, hashlib.sha256).hexdigest()
    return hmac.compare_digest(attendu, entete or "")`

const CHARGE_RECUE = String.raw`{
  "object": "alanya_business_account",
  "entry": [{
    "id": "<identifiant de l'enseigne>",
    "changes": [{
      "field": "messages",
      "value": {
        "messaging_product": "alanya",
        "metadata": { "display_phone_number": "84213307", "phone_number_id": "<compte de l'enseigne>" },
        "contacts": [{ "profile": { "name": "Awa" }, "alanya_id": "12345678" }],
        "messages": [{
          "from": "12345678",
          "id": "9f1c2d7e-4b8a-4f3e-9a51-2c6d8e0b7a14",
          "timestamp": "1766157731",
          "type": "text",
          "text": { "body": "Bonjour, ma commande est-elle prête ?" }
        }]
      }
    }]
  }]
}`

const REPONSE_BOUTON = String.raw`{
  "from": "12345678",
  "id": "4e0b…",
  "timestamp": "1766157790",
  "type": "interactive",
  "context": { "from": "84213307", "id": "<le message aux boutons>" },
  "interactive": {
    "type": "button_reply",
    "button_reply": { "id": "OUI", "title": "OUI" }
  }
}`

const TELECHARGER = String.raw`curl -L "https://api.alanya.cloud/api/v1/media/<id reçu>" \
  -H "X-Api-Key: $ALANYA_API_KEY" \
  -o fichier-recu`

const ERREUR = String.raw`{
  "error": {
    "message": "Too many requests. Wait before retrying.",
    "code": "RATE_LIMITED"
  }
}`

/* ─── Les tableaux ─────────────────────────────────────────────────────── */

const CHAMPS_MESSAGE: [string, string, string][] = [
  ["messaging_product", "non", "Toujours « alanya »."],
  ["recipient_type", "non", "Toujours « individual »."],
  ["to", "oui", "Numéro Alanya ou numéro de mobile de la personne."],
  ["type", "non", "text (par défaut), image, video, audio, document, contacts, location ou interactive."],
  ["text", "type text", "{ body } : le message, 500 caractères au plus."],
  ["image, video", "selon le type", "{ id, caption } : le fichier téléversé et sa légende."],
  ["audio", "type audio", "{ id } : le fichier téléversé."],
  ["document", "type document", "{ id, caption, filename } : le fichier, sa légende et le nom affiché."],
  ["contacts", "type contacts", "Liste de { name: { formatted_name }, phones: [{ phone, wa_id }] }. wa_id = Alanya ID."],
  ["location", "type location", "{ latitude, longitude, name, address }."],
  ["interactive", "type interactive", "Boutons de réponse rapide, voir plus bas."],
]

const ERREURS: [string, string, string][] = [
  ["API_KEY_MISSING", "401", "Aucune clé dans la requête."],
  ["API_KEY_INVALID", "401", "Clé inconnue ou révoquée."],
  ["INVALID_REQUEST", "400", "Mauvais format, par exemple du JSON envoyé à /media."],
  ["VALIDATION", "422", "Corps illisible, ou un champ manque ou sort des limites. Le détail est dans error.details."],
  ["RECIPIENT_NOT_FOUND", "404", "Ce numéro n'a pas de compte Alanya."],
  ["RECIPIENT_BLOCKED", "403", "Blocage entre l'enseigne et la personne. Inutile de réessayer."],
  ["RECIPIENT_NOT_READY", "409", "Avec votre propre numéro : la personne n'a pas d'application à jour pour recevoir ce message. Réessayez plus tard."],
  ["MESSAGE_REFUSED", "409", "Message refusé pour une autre raison, donnée dans error.message."],
  ["MEDIA_FORBIDDEN", "403", "Fichier inconnu ou téléversé par une autre enseigne ; au téléchargement, fichier chiffré ou à vue unique."],
  ["MEDIA_NOT_FOUND", "404", "Au téléchargement : fichier inconnu, ou hors des conversations de l'enseigne."],
  ["BUSINESS_PENDING_APPROVAL", "403", "Enseigne pas encore validée : elle n'écrit qu'au numéro de son propriétaire."],
  ["BUSINESS_REJECTED", "403", "Enseigne refusée : le motif est dans error.message. Corrigez, puis redemandez la validation."],
  ["BUSINESS_SUSPENDED", "403", "Enseigne suspendue : le motif est dans error.message. Contactez l'équipe Alanya."],
  ["MEDIA_TYPE_REJECTED", "415", "Type de fichier non accepté."],
  ["MEDIA_TOO_LARGE", "413", "Fichier trop gros."],
  ["RATE_LIMITED", "429", "Trop d'appels : attendez le nombre de secondes indiqué par Retry-After."],
  ["VERIFICATION_NOT_DELIVERED", "502", "Le code n'a pas pu être remis à la destination."],
  ["STORAGE_UNAVAILABLE", "502", "Notre stockage de fichiers n'a pas répondu : réessayez."],
  ["INTERNAL_ERROR", "500", "Erreur de notre côté : réessayez plus tard."],
]

const NON_RECUS = String.raw`# Ce que votre serveur n'a pas reçu, du plus ancien au plus récent (50 au plus)
curl https://api.alanya.cloud/api/v1/messages/undelivered \
  -H "Authorization: Bearer VOTRE_CLE"

# Une fois traités, confirmez-les : ils ne seront plus envoyés
curl -X POST https://api.alanya.cloud/api/v1/messages/undelivered \
  -H "Authorization: Bearer VOTRE_CLE" \
  -H "Content-Type: application/json" \
  -d '{"delivery_ids": ["3f0c…"]}'`

const PLAFONDS: [string, string][] = [
  ["Envoyer un message", "60 par minute"],
  ["Téléverser un fichier", "30 par minute"],
  ["Vérifier un code", "30 par minute"],
  ["Télécharger un fichier reçu", "120 par minute"],
  ["Envoyer un code", "20 par minute ; pour une même destination, 5 par heure (connexion) ou 3 (autres finalités)"],
]

function Tableau({ entetes, lignes, premiereEnCode = false }: { entetes: string[]; lignes: string[][]; premiereEnCode?: boolean }) {
  return (
    <div className="dev-doc-defile">
      <table className="dev-doc-tableau">
        <thead>
          <tr>
            {entetes.map((e) => (
              <th key={e}>{e}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((l) => (
            <tr key={l[0]}>
              {l.map((cellule, i) => (
                <td key={i}>{i === 0 && premiereEnCode ? <code>{cellule}</code> : cellule}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/* ─── La page ──────────────────────────────────────────────────────────── */

export default function Documentation({ numeroEnseigne }: { numeroEnseigne?: string }) {
  const [onglet, setOnglet] = useState<Onglet>("demarrer")

  return (
    <div className="dev-doc">
      <div className="dev-doc-onglets" role="tablist" aria-label="Sections de la documentation">
        {ONGLETS.map((o) => (
          <button
            key={o.id}
            type="button"
            role="tab"
            aria-selected={onglet === o.id}
            className="dev-doc-onglet"
            onClick={() => setOnglet(o.id)}
          >
            {o.titre}
          </button>
        ))}
      </div>

      {onglet === "demarrer" && (
        <>
          <section className="dev-doc-section">
            <h3>Le principe</h3>
            <p>
              Votre serveur appelle l'API Alanya avec une clé. Les messages partent du numéro de votre enseigne
              {numeroEnseigne ? (
                <>
                  {" "}
                  (<strong>{numeroEnseigne}</strong>)
                </>
              ) : null}
              , vers n'importe quel utilisateur d'Alanya.
            </p>
            <p className="dev-doc-note">
              Une nouvelle enseigne doit être validée par l'équipe Alanya. En attendant, elle n'écrit qu'au numéro de
              son propriétaire : vos essais marchent, les autres envois répondent{" "}
              <code>403 BUSINESS_PENDING_APPROVAL</code>. Vous êtes prévenu par un message Alanya dès la décision.
            </p>
            <ul>
              <li>
                Adresse de l'API : <code>https://api.alanya.cloud/api/v1</code>
              </li>
              <li>
                Authentification : l'en-tête <code>X-Api-Key</code> avec votre clé.
              </li>
              <li>Corps des requêtes et des réponses : JSON, sauf l'envoi de fichiers.</li>
            </ul>
            <p className="dev-doc-note">
              Appelez l'API depuis votre serveur, jamais depuis une page web ou une application : une clé présente dans
              du code envoyé aux utilisateurs peut être lue par n'importe qui.
            </p>
          </section>

          <section className="dev-doc-section">
            <h3>1. Gardez votre clé dans une variable</h3>
            <p>
              Créez une clé dans l'onglet <strong>Clés d'API</strong>, puis rangez-la dans une variable d'environnement de
              votre serveur. Tous les exemples de cette documentation la lisent sous ce nom.
            </p>
            <BlocCode titre="Terminal" langage="bash" code={CLE_BASH} />
          </section>

          <section className="dev-doc-section">
            <h3>2. Envoyez votre premier message</h3>
            <p>
              Remplacez <code>12345678</code> par votre propre numéro Alanya : vous recevrez le message dans votre
              application.
            </p>
            <BlocCode titre="Requête" langage="curl" code={PREMIER_MESSAGE} />
            <p>
              La réponse arrive avec le statut <code>200</code>, comme chez Meta. <code>messages[0].id</code> identifie
              le message ; c'est la même valeur que dans le webhook. La réponse dit seulement que le message est accepté.
            </p>
            <BlocCode titre="Réponse" langage="json" code={REPONSE_MESSAGE} />
          </section>

          <section className="dev-doc-section">
            <h3>3. Depuis votre code</h3>
            <BlocCode titre="Node.js 18 et plus" langage="javascript" code={MESSAGE_NODE} />
            <BlocCode titre="Python" langage="python" code={MESSAGE_PYTHON} />
          </section>
        </>
      )}

      {onglet === "messages" && (
        <>
          <section className="dev-doc-section">
            <h3>Envoyer un message</h3>
            <Route methode="POST" chemin="/api/v1/messages" />
            <Tableau entetes={["Champ", "Obligatoire", "Description"]} lignes={CHAMPS_MESSAGE} premiereEnCode />
            <p>
              Les noms et la forme sont ceux de l'API WhatsApp de Meta : un champ <code>type</code>, et le sous-objet du
              même nom qui porte le message. Un texte trop long est refusé, jamais coupé. Un fichier se donne par son{" "}
              <code>id</code> (onglet <strong>Fichiers</strong>) : <code>link</code> n'est pas accepté.
            </p>
          </section>

          <section className="dev-doc-section">
            <h4>Un message avec un fichier</h4>
            <p>
              Téléversez d'abord le fichier (onglet <strong>Fichiers</strong>), puis donnez son <code>id</code> dans
              l'objet <code>image</code>, <code>video</code>, <code>audio</code> ou <code>document</code>. Un message porte
              un seul fichier.
            </p>
            <BlocCode titre="Requête" langage="curl" code={MESSAGE_FICHIER} />
          </section>

          <section className="dev-doc-section">
            <h4>Des boutons de réponse rapide</h4>
            <p>
              La personne voit votre question avec un bouton par <code>reply</code>. Un appui envoie le{" "}
              <code>title</code> du bouton comme un message ordinaire : la réponse vaut exactement <code>OUI</code> ou{" "}
              <code>NON</code>.
            </p>
            <BlocCode titre="Requête" langage="curl" code={MESSAGE_BOUTONS} />
            <ul>
              <li>De 1 à 3 boutons, comme chez Meta.</li>
              <li>20 caractères au plus par <code>title</code>, sans crochet.</li>
              <li>
                La réponse arrive sur votre webhook en <code>type: "interactive"</code> (onglet <strong>Webhook</strong>).
                Son <code>button_reply.id</code> est le <code>title</code> du bouton : l'<code>id</code> que vous donnez
                n'est pas encore conservé.
              </li>
            </ul>
            <p className="dev-doc-note">
              Tout texte entre crochets devient un bouton, même sans <code>interactive</code> : « commande [12345] prête »
              afficherait un bouton « 12345 ». N'utilisez pas de crochets dans vos textes.
            </p>
          </section>

          <section className="dev-doc-section">
            <h4>Une position</h4>
            <BlocCode titre="Requête" langage="curl" code={MESSAGE_POSITION} />
          </section>

          <section className="dev-doc-section">
            <h4>Un contact</h4>
            <p>
              <code>wa_id</code> est l'Alanya ID du contact, s'il en a un : la personne pourra alors lui écrire d'un
              appui.
            </p>
            <BlocCode titre="Requête" langage="curl" code={MESSAGE_CONTACT} />
          </section>
        </>
      )}

      {onglet === "fichiers" && (
        <section className="dev-doc-section">
          <h3>Téléverser un fichier</h3>
          <Route methode="POST" chemin="/api/v1/media" />
          <p>
            Le corps est un formulaire <code>multipart/form-data</code> avec le fichier dans le champ <code>file</code>,
            comme chez Meta. Pour un son ou une vidéo, vous pouvez ajouter sa durée en millisecondes dans le champ{" "}
            <code>duration_ms</code>.
          </p>
          <BlocCode titre="Requête" langage="curl" code={TELEVERSER} />
          <BlocCode titre="Réponse" langage="json" code={REPONSE_TELEVERSER} />
          <p>
            Donnez ensuite cet <code>id</code> dans le message. Une enseigne ne peut joindre
            que les fichiers qu'elle a téléversés elle-même.
          </p>
          <h3>Télécharger un fichier reçu</h3>
          <Route methode="GET" chemin="/api/v1/media/{id}" />
          <p>
            Quand une personne envoie une photo, une vidéo, un vocal ou un document à votre enseigne, le webhook
            donne seulement son <code>id</code>. Téléchargez le fichier avec votre clé. L'option <code>-L</code> suit
            la redirection vers le stockage.
          </p>
          <BlocCode titre="Requête" langage="curl" code={TELECHARGER} />
          <p>
            Seuls les fichiers des conversations de votre enseigne sont accessibles. Un document protégé ou un fichier
            envoyé « à vue unique » ne peut pas être téléchargé. Avec votre propre numéro, un fichier se télécharge pendant
            30 jours.
          </p>
        </section>
      )}

      {onglet === "codes" && (
        <>
          <section className="dev-doc-section">
            <h3>Envoyer un code</h3>
            <Route methode="POST" chemin="/api/v1/verifications" />
            <p>Alanya tire un code à 6 chiffres et le livre lui-même. Il ne figure jamais dans la réponse.</p>
            <ul>
              <li>
                <code>purpose</code> : <code>auth_2fa</code> (connexion), <code>agent_creation</code> ou{" "}
                <code>contact_validation</code>.
              </li>
              <li>
                <code>to</code> : l'adresse e-mail, ou le numéro Alanya pour le canal <code>alanya</code>.
              </li>
              <li>
                <code>channel</code> : <code>email</code> (par défaut pour <code>auth_2fa</code>) ou <code>alanya</code>{" "}
                (un message dans l'application).
              </li>
              <li>
                <code>language</code> (facultatif) : <code>fr</code>, <code>en</code>, <code>es</code>, <code>de</code>,{" "}
                <code>pt</code>, <code>ru</code>, <code>zh</code>, <code>sv</code> ou <code>no</code>.
              </li>
            </ul>
            <BlocCode titre="Requête" langage="curl" code={ENVOYER_CODE} />
            <BlocCode titre="Réponse" langage="json" code={REPONSE_ENVOYER_CODE} />
            <p>
              <code>delivery_status: "delivered"</code> veut dire que le code est réellement parti.{" "}
              <code>expiration_timestamp</code> est l'heure d'expiration, en secondes Unix comme chez Meta. S'il n'a pas pu l'être, vous
              recevez une erreur <code>502 VERIFICATION_NOT_DELIVERED</code>. Demander un nouveau code remplace le
              précédent que votre enseigne avait envoyé à cette personne.
            </p>
          </section>

          <section className="dev-doc-section">
            <h3>Vérifier un code</h3>
            <Route methode="POST" chemin="/api/v1/verifications/check" />
            <BlocCode titre="Requête" langage="curl" code={VERIFIER_CODE} />
            <p>Code bon :</p>
            <BlocCode titre="Réponse" langage="json" code={REPONSE_CODE_BON} />
            <p>Code refusé :</p>
            <BlocCode titre="Réponse" langage="json" code={REPONSE_CODE_REFUSE} />
            <p>
              Un refus ne dit pas pourquoi (code faux, expiré ou déjà utilisé) : c'est voulu. Affichez{" "}
              <code>attempts_remaining</code> à la personne. Un code vaut 5 minutes et 3 essais pour la connexion.
            </p>
          </section>
        </>
      )}

      {onglet === "webhook" && (
        <>
          <section className="dev-doc-section">
            <h3>Ce que reçoit votre serveur</h3>
            <p>
              Réglez l'adresse dans l'onglet <strong>Webhook</strong>. Elle doit commencer par <code>https://</code> et être
              joignable sur Internet. Alanya l'appelle en <code>POST</code> quand un message de votre enseigne part et
              quand votre enseigne reçoit un message, et attend au plus 5 secondes.
            </p>
            <BlocCode titre="Corps reçu" langage="json" code={CHARGE_WEBHOOK} />
            <p>
              C'est l'enveloppe de Meta : <code>entry</code>, puis <code>changes</code>, puis <code>value</code>. Aujourd'hui
              seul <code>field: "messages"</code> arrive, avec <code>statuses[].status</code> valant <code>sent</code> ; les
              statuts <code>delivered</code>, <code>read</code> et <code>failed</code> viendront. Vérifiez toujours{" "}
              <code>field</code> et <code>status</code>. <code>timestamp</code> est en secondes Unix.
            </p>
          </section>

          <section className="dev-doc-section">
            <h3>Les messages reçus par votre enseigne</h3>
            <p>
              Quand une personne écrit à votre enseigne, depuis son téléphone ou le web, votre serveur reçoit le message
              dans la même enveloppe, avec <code>messages</code> au lieu de <code>statuses</code>, et le nom de l'auteur
              dans <code>contacts</code>.
            </p>
            <BlocCode titre="Corps reçu" langage="json" code={CHARGE_RECUE} />
            <ul>
              <li>
                <code>text</code> : <code>{"{ body }"}</code>.
              </li>
              <li>
                <code>image</code>, <code>video</code>, <code>audio</code>, <code>document</code> :{" "}
                <code>{"{ id, mime_type, caption }"}</code> (et <code>filename</code> pour un document). Téléchargez le
                fichier avec son <code>id</code> (onglet <strong>Fichiers</strong>).
              </li>
              <li>
                <code>location</code> et <code>contacts</code> : la même forme qu'à l'envoi.
              </li>
              <li>
                <code>interactive</code> : un appui sur un de vos boutons, voir ci-dessous.
              </li>
              <li>
                <code>unsupported</code> : un message qui ne peut pas être transmis (sticker, vue unique, document protégé).
                Le détail est dans <code>errors</code>.
              </li>
              <li>
                <code>context</code> : présent quand la personne répond à un message précis ; <code>context.id</code>{" "}
                est l'identifiant de ce message.
              </li>
            </ul>
            <h4>Un appui sur un bouton</h4>
            <BlocCode titre="messages[0]" langage="json" code={REPONSE_BOUTON} />
            <p className="dev-doc-note">
              Les messages de groupe ne sont pas transmis : seules les conversations directes avec l'enseigne le sont.
            </p>
            <p className="dev-doc-note">
              Si vous avez relié votre propre numéro, les messages que vous écrivez vous-même dans Alanya ne sont pas
              transmis non plus. Vos correspondants voient un avis qui leur dit qu'un logiciel lit la discussion.
            </p>
          </section>

          <section className="dev-doc-section">
            <h3>Quand votre serveur ne répond pas</h3>
            <p>
              Un message reçu est renvoyé tant que votre serveur ne répond pas par un code 2xx : après 10 secondes, 1
              minute, 5 minutes, 30 minutes, 2 heures, puis toutes les 6 heures. Au bout de quelques jours (7 en général),
              il n'est plus envoyé. Vous êtes prévenu dans Alanya après une heure de panne.
            </p>
            <p>
              L'en-tête <code>X-Alanya-Delivery</code> est le même à chaque nouvel essai : gardez-le, et ignorez un envoi
              déjà traité. Les messages peuvent arriver dans le désordre : triez-les avec <code>timestamp</code>.
            </p>
            <Route methode="GET" chemin="/api/v1/messages/undelivered" />
            <p>
              Au retour d'une panne, vous pouvez aussi demander ce qui manque. Seuls les messages non reçus sont rendus :
              ce n'est pas un historique. <code>payload</code> est exactement ce que le webhook aurait reçu.
            </p>
            <BlocCode titre="Requête" langage="curl" code={NON_RECUS} />
          </section>

          <section className="dev-doc-section">
            <h3>Vérifier qu'un envoi vient d'Alanya</h3>
            <p>
              Chaque envoi porte l'en-tête <code>X-Alanya-Signature</code>, calculé avec le secret de votre webhook
              (bouton <strong>Afficher</strong> de l'onglet Webhook). Rangez ce secret dans la variable{" "}
              <code>ALANYA_WEBHOOK_SECRET</code>.
            </p>
            <ol>
              <li>Calculez la signature sur le corps brut reçu, avant de le lire comme du JSON.</li>
              <li>Comparez avec une fonction à temps constant, comme ci-dessous.</li>
              <li>Refusez tout envoi sans signature valable.</li>
            </ol>
            <BlocCode titre="Node.js" langage="javascript" code={SIGNATURE_NODE} />
            <BlocCode titre="Python" langage="python" code={SIGNATURE_PYTHON} />
          </section>
        </>
      )}

      {onglet === "erreurs" && (
        <>
          <section className="dev-doc-section">
            <h3>Forme d'une erreur</h3>
            <p>
              Une erreur a toujours cette forme. Branchez votre code sur <code>code</code>, qui ne change pas ;{" "}
              <code>message</code> est fait pour être lu et peut être reformulé.
            </p>
            <BlocCode titre="Réponse" langage="json" code={ERREUR} />
            <Tableau entetes={["Code", "HTTP", "Que faire"]} lignes={ERREURS} premiereEnCode />
          </section>

          <section className="dev-doc-section">
            <h3>Limites</h3>
            <p>
              L'API est gratuite et sans quota de volume. Seule la cadence est limitée, par clé et par route : une rafale
              de messages ne bloque pas vos codes de vérification.
            </p>
            <Tableau entetes={["Route", "Plafond"]} lignes={PLAFONDS} />
            <p>
              Au-delà, la réponse est <code>429</code> avec l'en-tête <code>Retry-After</code> : attendez ce nombre de
              secondes, puis réessayez. C'est la seule erreur pour laquelle réessayer a un sens.
            </p>
          </section>
        </>
      )}
    </div>
  )
}
