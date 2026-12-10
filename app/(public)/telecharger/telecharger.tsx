import { useEffect, useState } from "react"
import { EnTetePublic, PiedPublic } from "../../../src/components/cadre-public"
import { useTranslation } from "../../../src/i18n"
import { adresseApk, fetchTelechargement, type Telechargement } from "../../../src/services/demarrage-service"
import "./telecharger.css"

/**
 * LA PAGE DE TÉLÉCHARGEMENT (09/12/2026) : alanyavox.com/telecharger, sans
 * compte. L'APK y est déposé depuis la console (page « Application ») ; le
 * bouton du Play Store apparaît quand la console en a le lien. C'est aussi là
 * que mènent l'écran « Mettre à jour » du téléphone et les fenêtres.
 */
function taille(octets: number) {
  return `${(octets / (1024 * 1024)).toFixed(1)} Mo`
}

export default function TelechargerPage() {
  const { t } = useTranslation()
  const [infos, setInfos] = useState<Telechargement | null>(null)
  const [erreur, setErreur] = useState(false)
  // Le Play Store sans lien encore : un clic annonce qu'il arrive (10/12/2026).
  const [bientot, setBientot] = useState(false)

  useEffect(() => {
    document.title = `${t("tel_titre")}`
    let annule = false
    fetchTelechargement()
      .then((i) => {
        if (!annule) setInfos(i)
      })
      .catch(() => {
        if (!annule) setErreur(true)
      })
    return () => {
      annule = true
    }
  }, [t])

  const apk = infos?.apk ?? null
  return (
    <div className="alanya-root telecharger-root">
      <EnTetePublic action="connexion" />
      <main className="telecharger-page">
        <h1>{t("tel_titre")}</h1>
        <p className="telecharger-sous">{t("tel_sous_titre")}</p>

        {!infos && !erreur && <p className="telecharger-attente">…</p>}
        {(erreur || (infos && !apk)) && <p className="telecharger-attente">{t("tel_aucune")}</p>}

        {/* Le bouton du Play Store est toujours là : sans lien dans la console,
            il annonce que l'application y arrive bientôt (demande du user). */}
        {(infos || erreur) && (
          <div className="telecharger-actions">
            {apk && (
              <a className="telecharger-bouton principal" href={adresseApk(apk.lien)} download>
                {t("tel_bouton", { taille: taille(apk.taille) })}
              </a>
            )}
            {infos?.lienPlayStore ? (
              <a className="telecharger-bouton" href={infos.lienPlayStore} target="_blank" rel="noopener noreferrer">
                {t("tel_play_store")}
              </a>
            ) : (
              <button
                type="button"
                className="telecharger-bouton"
                aria-expanded={bientot}
                aria-controls="telecharger-bientot"
                onClick={() => setBientot(true)}
              >
                {t("tel_play_store")}
              </button>
            )}
          </div>
        )}
        {bientot && (
          <p id="telecharger-bientot" className="telecharger-bientot" role="status">
            {t("tel_play_store_bientot")}
          </p>
        )}
        {/* Les anciens téléphones (32 bits) : le bouton principal est en 64 bits,
            le tiers de l'ancien APK universel (10/12/2026). */}
        {apk?.ancien && (
          <p className="telecharger-ancien">
            {t("tel_ancien")}{" "}
            <a href={adresseApk(apk.ancien.lien)} download>
              {t("tel_ancien_lien", { taille: taille(apk.ancien.taille) })}
            </a>
          </p>
        )}

        {apk && (
          <>
            <p className="telecharger-version">
              {t("tel_version", {
                version: apk.version ?? String(apk.build),
                date: new Date(apk.deposeLe).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }),
              })}
            </p>
            <section className="telecharger-etapes">
              <h2>{t("tel_etapes_titre")}</h2>
              <ol>
                <li>{t("tel_etape_1")}</li>
                <li>{t("tel_etape_2")}</li>
                <li>{t("tel_etape_3")}</li>
              </ol>
            </section>
            <details className="telecharger-empreinte">
              <summary>{t("tel_empreinte")}</summary>
              <code>SHA-256 {apk.sha256}</code>
            </details>
          </>
        )}
      </main>
      <PiedPublic />
    </div>
  )
}
