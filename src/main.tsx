import React from "react"
import ReactDOM from "react-dom/client"
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom"
import { AuthProvider } from "./components/auth-provider"
import { EntreeDeveloppeur, ProtectedRoute, PublicOnlyRoute, RouteDeveloppeur } from "./components/route-guards"
import { ThemeProvider } from "./components/theme-provider"
import { LanguageProvider } from "./i18n"
import { ToastProvider } from "./components/toast"
import { AppErrorBoundary } from "./components/app-error-boundary"
import { EcranMaintenance } from "./components/ecran-maintenance"
import { CallRatingGate } from "./components/call-rating-gate"
import "./styles/globals.css"
import LoginPage from "../app/(auth)/login/login"
import ChatRoomPage from "../app/(protected)/chats/[chatId]/chat"
import CallRoomPage from "../app/(protected)/calls/[callId]/call"
import CallsPage from "../app/(protected)/calls/calls"
import NewCallPage from "../app/(protected)/calls/new-call"
import ProtectedLayout from "../app/(protected)/layout"
import AiAssistantPage from "../app/(protected)/ai/ai"
import ForgotPasswordPage from "../app/(auth)/forgot-password/forgot-password"
import SignUpPage from "../app/(auth)/signup/signup"
import WelcomePage from "../app/(public)/welcome/welcome"
import FonctionnalitesPage from "../app/(public)/fonctionnalites/fonctionnalites"
import PageLegale from "../app/(public)/legal/page-legale"
import TelechargerPage from "../app/(public)/telecharger/telecharger"
import SuppressionComptePage from "../app/(public)/legal/suppression-compte"
import E2eeTestPage from "./pages/E2eeTestPage"
import NotFoundPage from "../app/(public)/not-found/not-found"
import SettingsPage from "../app/(protected)/settings/settings"
import RestaurationPage from "../app/(protected)/restauration/restauration"
import AbandonedClientsPage from "../app/(protected)/abandoned-clients/abandoned-clients"
import NewChatPage from "../app/(protected)/chats/new/new-chat"
import ConvInfoPage from "../app/(protected)/chats/[chatId]/chat-info"
import { RejoindreGroupePage } from "../app/(protected)/g/rejoindre-groupe"
import ChatsSplit, { ChatEmptyState } from "../app/(protected)/chats/chats-split"
import SectionSplit from "../app/(protected)/section-split"
import PanneauComposeur from "../app/(protected)/calls/panneau-composeur"
import ContactsPage, { ListesContactsPage } from "../app/(protected)/contacts/contacts"
import ColleguesPage from "../app/(protected)/collegues/collegues"
import EntreprisesPage from "../app/(protected)/entreprises/entreprises"
import StatusPage from "../app/(protected)/status/status"
import MeetingsPage from "../app/(protected)/meetings/meetings"
import MeetingRoomPage from "../app/(protected)/meetings/[meetingId]/meeting-room"
import DeveloperPage from "../app/(protected)/developer/developer"
import DeveloperLayout from "../app/(protected)/developer/developer-layout"
import DeveloperAuthPage from "../app/(public)/developer/auth"
import PartageRecuPage from "../app/(protected)/partage-recu/partage-recu"
import { assurerServiceWorker } from "./services/partage-recu"

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <ThemeProvider>
        <LanguageProvider>
          <ToastProvider>
            <BrowserRouter basename={import.meta.env.BASE_URL}>
              <AuthProvider>
                <Routes>
                  {/*
                    🔴 BANC D'ESSAI DU CHIFFREMENT — DEVELOPPEMENT UNIQUEMENT.
                    Route volontairement HORS du garde d'authentification et
                    sans lien depuis l'interface : elle n'a rien a faire dans
                    un parcours, et rien ne doit y mener par accident. Elle
                    disparait quand le chiffrement rejoint le fil de discussion.
                  */}
                  <Route path="/e2ee-test" element={<E2eeTestPage />} />
                  <Route path="/" element={<WelcomePage />} />
                  <Route path="/welcome" element={<WelcomePage />} />
                  <Route path="/fonctionnalites" element={<FonctionnalitesPage />} />
                  {/* Pages légales publiques (18/11/2026, exigence du Play Store). */}
                  <Route path="/confidentialite" element={<PageLegale slug="confidentialite" />} />
                  <Route path="/conditions" element={<PageLegale slug="conditions" />} />
                  <Route path="/suppression-compte" element={<SuppressionComptePage />} />
                  {/* La page de téléchargement de l'application (09/12/2026). */}
                  <Route path="/telecharger" element={<TelechargerPage />} />
                  {/* Le lien d'un groupe (18/11/2026) : la page de secours du
                  serveur (/g/<code>) envoie ici. Sans session, connexion puis retour. */}
                  <Route
                    path="/g/:code"
                    element={
                      <ProtectedRoute>
                        <RejoindreGroupePage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/login"
                    element={
                      <PublicOnlyRoute>
                        <LoginPage />
                      </PublicOnlyRoute>
                    }
                  />
                  <Route
                    path="/signup"
                    element={
                      <PublicOnlyRoute>
                        <SignUpPage />
                      </PublicOnlyRoute>
                    }
                  />
                  <Route
                    path="/sign-in"
                    element={
                      <PublicOnlyRoute>
                        <Navigate to="/signup" replace />
                      </PublicOnlyRoute>
                    }
                  />
                  <Route
                    path="/forgot-password"
                    element={
                      <PublicOnlyRoute>
                        <ForgotPasswordPage />
                      </PublicOnlyRoute>
                    }
                  />

                  {/* L'ecran d'accueil est la liste des discussions, comme sur mobile. */}
                  <Route path="/dashboard" element={<Navigate to="/chats" replace />} />
                  {/* Entre la connexion et la session : l historique chiffré revient,
                  avec sa progression. Plein écran, hors de la mise en page. */}
                  <Route
                    path="/restauration"
                    element={
                      <ProtectedRoute>
                        <RestaurationPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/ai"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <AiAssistantPage />
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  />
                  {/* Un partage reçu d'une autre application : « dans quelle discussion ? » */}
                  <Route
                    path="/partage-recu"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <PartageRecuPage />
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  />
                  {/* Nouveau chat et fiche info : plein ecran (hors vue deux colonnes) */}
                  <Route
                    path="/chats/new"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <NewChatPage />
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/chats/:chatId/info"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <ConvInfoPage />
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  />
                  {/* Vue deux colonnes facon WhatsApp Web : liste (persistante) + conversation.
                  Le routage imbrique garde la liste montee quand on change de conversation. */}
                  <Route
                    path="/chats"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <ChatsSplit />
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  >
                    <Route index element={<ChatEmptyState />} />
                    <Route path=":chatId" element={<ChatRoomPage />} />
                  </Route>

                  {/*
                    Annuaire des collegues. La route existe pour tous ; c est le
                    serveur qui refuse par 403 a qui n est pas agent, et le menu
                    qui masque l entree. Une route conditionnee cote client
                    donnerait un 404 la ou un 403 explique.
                  */}
                  {/*
                    Annuaire des entreprises. Ouvert a TOUS les comptes, et pas
                    seulement aux particuliers : la route serveur le dit deja en
                    toutes lettres — un annuaire de standards publics n a aucune
                    raison d etre refuse a un agent, qui a le droit d appeler le
                    service client d une autre entreprise comme n importe qui.
                  */}
                  <Route
                    path="/entreprises"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <EntreprisesPage />
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/collegues"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <ColleguesPage />
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/contacts"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <ContactsPage />
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/contacts/listes"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <ListesContactsPage />
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/status"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <SectionSplit
                            title="status"
                            subtitle="core_status_sub"
                            icon={
                              <svg
                                width="34"
                                height="34"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.6"
                                strokeLinecap="round"
                              >
                                <circle cx="12" cy="12" r="9" strokeDasharray="4 3" />
                                <circle cx="12" cy="12" r="3.5" fill="currentColor" stroke="none" />
                              </svg>
                            }
                          >
                            <StatusPage />
                          </SectionSplit>
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/calls"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <SectionSplit
                            title="calls"
                            subtitle="core_calls_sub"
                            panel={<PanneauComposeur />}
                            icon={
                              <svg
                                width="34"
                                height="34"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.6"
                                strokeLinecap="round"
                              >
                                <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
                              </svg>
                            }
                          >
                            <CallsPage />
                          </SectionSplit>
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/calls/new"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <NewCallPage />
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/calls/:callId"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <CallRoomPage />
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/meetings"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <SectionSplit
                            title="meetings"
                            subtitle="core_meetings_sub"
                            icon={
                              <svg
                                width="34"
                                height="34"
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
                            }
                          >
                            <MeetingsPage />
                          </SectionSplit>
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/meetings/:meetingId"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <MeetingRoomPage />
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  />

                  <Route path="/developer/auth" element={<DeveloperAuthPage />} />
                  {/*
                    alanyavox.com/developer arrive ici (redirection du serveur,
                    07/11/2026) : la console si l'on est connecté, sinon la page
                    d'entrée de l'espace développeur — et non la connexion
                    générale, qui ne propose pas de créer un compte développeur.
                  */}
                  <Route path="/developer" element={<EntreeDeveloppeur />} />
                  <Route
                    path="/developer/dashboard"
                    element={
                      <RouteDeveloppeur>
                        <DeveloperLayout>
                          <DeveloperPage />
                        </DeveloperLayout>
                      </RouteDeveloppeur>
                    }
                  />
                  <Route
                    path="/settings"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <SettingsPage />
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/abandoned-clients"
                    element={
                      <ProtectedRoute>
                        <ProtectedLayout>
                          <AbandonedClientsPage />
                        </ProtectedLayout>
                      </ProtectedRoute>
                    }
                  />
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
                {/* Racine, pas dans l'ecran d'appel : voir la doc de CallRatingGate. */}
                <CallRatingGate />
                {/* Par-dessus tout : le serveur est en maintenance. */}
                <EcranMaintenance />
              </AuthProvider>
            </BrowserRouter>
          </ToastProvider>
        </LanguageProvider>
      </ThemeProvider>
    </AppErrorBoundary>
  </React.StrictMode>
)

/*
 * Le service worker reçoit les partages des autres applications (07/10/2026) :
 * il doit exister même sans notifications activées. Après le premier rendu,
 * pour ne pas retarder l'affichage. Voir `services/partage-recu.ts`.
 */
void assurerServiceWorker()
