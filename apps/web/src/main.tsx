import { StrictMode, Suspense, lazy, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, createMemoryRouter, createRoutesFromElements, Navigate, Route, useSearchParams } from "react-router";
import { RouterProvider } from "react-router/dom";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource/anton/latin-400.css"; // solo marcadores, rankings y cifras grandes
import "@fontsource/chakra-petch/latin-400.css"; // solo para "SPORTS" en la marca
import "@silkka/ui/tokens.css";
import "@silkka/ui/components.css";
import "./app.css";
import "./shell.css";
import { Layout, RequireAuth } from "./components/Layout.tsx";
import { SessionProvider } from "./lib/session.tsx";
import { AccessStage } from "./components/site/AccessStage.tsx";
import { NotFound } from "./pages/NotFound.tsx";
import { Crash } from "./pages/Crash.tsx";
import { watchErrors } from "./lib/report-error.ts";
import { inStoreApp } from "./lib/install.ts";
import { openWithSplash } from "./lib/splash.ts";
import { LEAGUES_OPEN, STORE_OPEN } from "./lib/site-sections.ts";
import { BrandLoader } from "./components/BrandLoader.tsx";
import { Auth, RecoverPassword } from "./pages/Auth.tsx";
import { AccountHome, Invitation, MyAccount, ResetPassword } from "./pages/Account.tsx";
import { ProfilePage, ReceiptsPage, SecurityPage } from "./pages/AccountPages.tsx";
import { rememberedPlan } from "./lib/account-flow.ts";
import { LegalGate, LegalPage, legalPages } from "./pages/Legal.tsx";
import { About, HowItWorks } from "./pages/Landing.tsx";
import { Home } from "./pages/Home.tsx";

import { Prices } from "./pages/Pricing.tsx";
import { Onboarding } from "./pages/Onboarding.tsx";
import { TrialLink } from "./pages/TrialLink.tsx";
import { RedeemCodePage } from "./components/CoachPasses.tsx";
const preview = import.meta.env.VITE_PREVIEW === "1";

watchErrors();

// Una versión nueva retira los módulos anteriores: quien tenía el sitio abierto recarga una vez para tomarla.
window.addEventListener("vite:preloadError", (event) => {
  if (!navigator.onLine) return;
  try {
    const last = Number(sessionStorage.getItem("silkka-reload") ?? 0);
    if (Date.now() - last < 60_000) return;
    sessionStorage.setItem("silkka-reload", String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  window.location.reload();
});

// Divididos por ruta: el portal público y la landing cargan lo mínimo.
const Directory = lazy(() => import("./pages/LeaguePortal.tsx").then((m) => ({ default: m.Directory })));
const LeaguePortal = lazy(() => import("./pages/LeaguePortal.tsx").then((m) => ({ default: m.LeaguePortal })));
const Contact = lazy(() => import("./pages/Contact.tsx").then((m) => ({ default: m.Contact })));
const Admin = preview ? () => null : lazy(() => import("./pages/Admin.tsx").then((m) => ({ default: m.Admin })));
const PaymentReturn = preview ? () => null : lazy(() => import("./pages/PaymentReturn.tsx"));
const PlayerPlus = lazy(() => import("./pages/PlayerPlus.tsx").then((m) => ({ default: m.PlayerPlus })));
const AdminPlayerPlus = preview ? () => null : lazy(() => import("./pages/AdminPlayerPlus.tsx").then((m) => ({ default: m.AdminPlayerPlus })));
const Store = lazy(() => import("./pages/Store.tsx").then((m) => ({ default: m.Store })));
const DashboardIndex = lazy(() => import("./pages/Dashboard.tsx").then((m) => ({ default: m.DashboardIndex })));
const OrgDashboard = lazy(() => import("./pages/Dashboard.tsx").then((m) => ({ default: m.OrgDashboard })));
const LeagueBuilder = preview ? () => null : lazy(() => import("./pages/LeagueBuilder.tsx").then((m) => ({ default: m.LeagueBuilder })));
const LeagueEditor = preview ? () => null : lazy(() => import("./pages/LeagueEditor.tsx").then((m) => ({ default: m.LeagueEditor })));
const OrganizerCredentials = lazy(() => import("./pages/Credentials.tsx").then((m) => ({ default: m.OrganizerCredentials })));
const PrintableCredential = lazy(() => import("./pages/Credentials.tsx").then((m) => ({ default: m.PrintableCredential })));
const MyCredential = lazy(() => import("./pages/Credentials.tsx").then((m) => ({ default: m.MyCredential })));
const OrganizerMatches = lazy(() => import("./pages/Matches.tsx").then((m) => ({ default: m.OrganizerMatches })));
const TournamentBuilder = preview ? () => null : lazy(() => import("./pages/TournamentBuilder.tsx").then((m) => ({ default: m.TournamentBuilder })));
const TournamentEditor = preview ? () => null : lazy(() => import("./pages/TournamentEditor.tsx").then((m) => ({ default: m.TournamentEditor })));
const Tournaments = lazy(() => import("./pages/Tournaments.tsx").then((m) => ({ default: m.Tournaments })));
const Tournament = lazy(() => import("./pages/Tournament.tsx").then((m) => ({ default: m.Tournament })));
const Rules = lazy(() => import("./pages/Rules.tsx").then((m) => ({ default: m.Rules })));
const OrganizerSanctions = lazy(() => import("./pages/Sanctions.tsx").then((m) => ({ default: m.OrganizerSanctions })));
const DeleteAccount = lazy(() => import("./pages/DeleteAccount.tsx").then((m) => ({ default: m.DeleteAccount })));
const Install = lazy(() => import("./pages/Install.tsx").then((m) => ({ default: m.Install })));
const TeamRegistration = lazy(() => import("./pages/TeamRegistration.tsx"));
const OrganizerPlayers = lazy(() => import("./pages/Players.tsx").then((m) => ({ default: m.OrganizerPlayers })));
const CheckinReview = lazy(() => import("./pages/CheckinReview.tsx").then((m) => ({ default: m.CheckinReview })));
const RefereeHome = lazy(() => import("./pages/Referee.tsx").then((m) => ({ default: m.RefereeHome })));
const MatchReportPage = lazy(() => import("./pages/MatchReport.tsx").then((m) => ({ default: m.MatchReportPage })));
const MatchCapture = lazy(() => import("./pages/Referee.tsx").then((m) => ({ default: m.MatchCapture })));

// La vista previa vive dentro del marco de claude.ai: cambiar la URL (#/ruta) hace que la app móvil
// recargue o bloquee la página, así que ahí la navegación vive solo en memoria.
const createRouter: typeof createBrowserRouter = preview ? (routes) => createMemoryRouter(routes) : createBrowserRouter;
const PreviewUnavailable = preview ? lazy(() => import("./preview/Pages.tsx").then((m) => ({ default: m.PreviewUnavailable }))) : () => null;
const PreviewAccount = preview ? lazy(() => import("./preview/Pages.tsx").then((m) => ({ default: m.PreviewAccount }))) : () => null;
const PreviewDirectory = preview ? lazy(() => import("./preview/Pages.tsx").then((m) => ({ default: m.PreviewDirectory }))) : () => null;

/** Páginas públicas que también se abren dentro de la app: los textos legales pendientes solo se piden ahí o para cotizar. */
function InAppGate({ children, open = false }: { children: ReactNode; open?: boolean }) {
  const [params] = useSearchParams();
  return params.get("app") === "1" || open ? <LegalGate>{children}</LegalGate> : children;
}

const router = createRouter(createRoutesFromElements(
  <Route element={<Layout />} errorElement={<Crash />}>
    <Route index element={<Home />} />
    <Route path="como-funciona" element={<HowItWorks />} />
    <Route path="precios" element={inStoreApp() ? <Navigate to="/inicio" replace /> : <Prices />} />
    <Route path="nosotros" element={<About />} />
    <Route path="contacto" element={<Contact />} />
    <Route path="entrar" element={<AccessStage><Auth /></AccessStage>} />
    {/* Quien se registró eligiendo un plan acepta de una vez los términos de organizador. */}
    <Route path="inicio" element={<RequireAuth organizer={!preview && Boolean(rememberedPlan())}><AccountHome /></RequireAuth>} />
    <Route path="codigo" element={preview ? <PreviewUnavailable /> : <RequireAuth><RedeemCodePage /></RequireAuth>} />
    <Route path="cuenta" element={<RequireAuth>{preview ? <PreviewAccount /> : <MyAccount />}</RequireAuth>} />
    <Route path="cuenta/perfil" element={preview ? <PreviewUnavailable /> : <RequireAuth><ProfilePage /></RequireAuth>} />
    <Route path="cuenta/seguridad" element={preview ? <PreviewUnavailable /> : <RequireAuth><SecurityPage /></RequireAuth>} />
    <Route path="cuenta/documentos" element={preview ? <PreviewUnavailable /> : <RequireAuth><ReceiptsPage /></RequireAuth>} />
    <Route path="inscripcion" element={preview ? <PreviewUnavailable /> : <AccessStage guestOnly><TeamRegistration /></AccessStage>} />
    <Route path="invitacion" element={preview ? <PreviewUnavailable /> : <AccessStage guestOnly><Invitation /></AccessStage>} />
    <Route path="prueba" element={preview ? <PreviewUnavailable /> : <AccessStage guestOnly><TrialLink /></AccessStage>} />
    <Route path="instalar" element={preview ? <PreviewUnavailable /> : <AccessStage><Install /></AccessStage>} />
    <Route path="eliminar-cuenta" element={preview ? <PreviewUnavailable /> : <AccessStage><DeleteAccount /></AccessStage>} />
    <Route path="recuperar" element={preview ? <PreviewUnavailable /> : <AccessStage><RecoverPassword /></AccessStage>} />
    <Route path="restablecer" element={preview ? <PreviewUnavailable /> : <AccessStage><ResetPassword /></AccessStage>} />
    {(Object.keys(legalPages) as (keyof typeof legalPages)[]).map((kind) =>
      <Route key={kind} path={legalPages[kind].path} element={preview ? <PreviewUnavailable /> : <LegalPage key={kind} kind={kind} />} />)}
    <Route path="ligas" element={preview ? <PreviewDirectory /> : LEAGUES_OPEN ? <Directory /> : <Navigate to="/" replace />} />
    <Route path="player-plus" element={<InAppGate><PlayerPlus /></InAppGate>} />
    <Route path="tienda" element={<InAppGate open={STORE_OPEN}><Store /></InAppGate>} />
    <Route path="l/:org/:league" element={preview ? <PreviewUnavailable /> : <LeaguePortal />} />
    <Route path="onboarding" element={preview ? <PreviewUnavailable /> : <RequireAuth organizer><Onboarding /></RequireAuth>} />
    <Route path="pago/listo" element={preview ? <PreviewUnavailable /> : <RequireAuth><PaymentReturn /></RequireAuth>} />
    <Route path="pago/cancelado" element={preview ? <PreviewUnavailable /> : <RequireAuth><PaymentReturn canceled /></RequireAuth>} />
    <Route path="panel" element={<RequireAuth><DashboardIndex /></RequireAuth>} />
    <Route path="panel/:orgId" element={<RequireAuth><OrgDashboard /></RequireAuth>} />
    <Route path="panel/:orgId/equipo-de-trabajo" element={<RequireAuth><OrgDashboard view="team" /></RequireAuth>} />
    <Route path="panel/:orgId/avisos" element={preview ? <PreviewUnavailable /> : <RequireAuth><OrgDashboard view="notices" /></RequireAuth>} />
    <Route path="panel/:orgId/equipos" element={preview ? <PreviewUnavailable /> : <RequireAuth><OrgDashboard view="teams" /></RequireAuth>} />
    <Route path="panel/:orgId/armar-liga" element={preview ? <PreviewUnavailable /> : <RequireAuth><LeagueBuilder /></RequireAuth>} />
    <Route path="panel/:orgId/ligas/:leagueId" element={preview ? <PreviewUnavailable /> : <RequireAuth><LeagueEditor /></RequireAuth>} />
    <Route path="panel/:orgId/torneos" element={<RequireAuth><Tournaments /></RequireAuth>} />
    <Route path="panel/:orgId/rankings" element={<RequireAuth><Tournaments rankings /></RequireAuth>} />
    <Route path="panel/:orgId/torneos/nuevo" element={preview ? <PreviewUnavailable /> : <RequireAuth><TournamentBuilder /></RequireAuth>} />
    <Route path="panel/:orgId/torneos/:competitionId/configurar" element={preview ? <PreviewUnavailable /> : <RequireAuth><TournamentEditor /></RequireAuth>} />
    <Route path="panel/:orgId/torneos/:competitionId" element={preview ? <PreviewUnavailable /> : <RequireAuth><Tournament /></RequireAuth>} />
    <Route path="panel/:orgId/partidos" element={<RequireAuth><OrganizerMatches /></RequireAuth>} />
    <Route path="panel/:orgId/reglas" element={preview ? <PreviewUnavailable /> : <RequireAuth><Rules /></RequireAuth>} />
    <Route path="panel/:orgId/sanciones" element={<RequireAuth><OrganizerSanctions /></RequireAuth>} />
    <Route path="panel/:orgId/jugadores" element={<RequireAuth><OrganizerPlayers /></RequireAuth>} />
    <Route path="panel/:orgId/credenciales" element={<RequireAuth><OrganizerCredentials /></RequireAuth>} />
    <Route path="panel/:orgId/credenciales/:playerId/imprimir" element={<RequireAuth><PrintableCredential /></RequireAuth>} />
    <Route path="panel/:orgId/registros-por-revisar" element={<RequireAuth><CheckinReview /></RequireAuth>} />
    <Route path="mi-credencial" element={<RequireAuth offline><MyCredential /></RequireAuth>} />
    <Route path="arbitro" element={<RequireAuth><RefereeHome /></RequireAuth>} />
    <Route path="partido/:matchId/resumen" element={preview ? <PreviewUnavailable /> : <RequireAuth><MatchReportPage /></RequireAuth>} />
    <Route path="arbitro/partido/:matchId" element={<RequireAuth offline><MatchCapture /></RequireAuth>} />
    <Route path="admin/player-plus" element={preview ? <PreviewUnavailable /> : <RequireAuth><AdminPlayerPlus /></RequireAuth>} />
    <Route path="admin" element={preview ? <PreviewUnavailable /> : <RequireAuth><Admin /></RequireAuth>} />
    <Route path="admin/:section" element={preview ? <PreviewUnavailable /> : <RequireAuth><Admin /></RequireAuth>} />
    <Route path="admin/:section/:orgId" element={preview ? <PreviewUnavailable /> : <RequireAuth><Admin /></RequireAuth>} />
    <Route path="*" element={<NotFound />} />
  </Route>
));

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <SessionProvider>
      <Suspense fallback={<BrandLoader />}>
        {/* Sin transición: si una página tarda en llegar se ve el logo y no la página anterior congelada. */}
        <RouterProvider router={router} useTransitions={false} />
      </Suspense>
    </SessionProvider>
  </StrictMode>,
);

if (!preview && "serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js");
    // En la primera visita los archivos principales llegan antes de que el service worker los pueda guardar.
    void navigator.serviceWorker.ready.then((ready) => ready.active?.postMessage({
      assets: performance.getEntriesByType("resource").map(({ name }) => name).filter((name) => name.startsWith(`${location.origin}/assets/`)),
    }));
  });
}

openWithSplash();
