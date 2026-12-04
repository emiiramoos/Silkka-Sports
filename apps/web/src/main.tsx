import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, HashRouter, Route, Routes } from "react-router";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/plus-jakarta-sans/wght-italic.css";
import "@fontsource-variable/geist";
import "@fontsource/chakra-petch/latin-400.css"; // solo para "SPORTS" en la marca
import "@silkka/ui/tokens.css";
import "@silkka/ui/components.css";
import "./app.css";
import { Layout, RequireAuth } from "./components/Layout.tsx";
import { SessionProvider } from "./lib/session.tsx";
import { Auth, RecoverPassword } from "./pages/Auth.tsx";
import { AccountHome, Invitation, MyAccount, ResetPassword } from "./pages/Account.tsx";
import { LegalGate, LegalPage } from "./pages/Legal.tsx";
import { About, HowItWorks, Landing } from "./pages/Landing.tsx";
import { Directory, LeaguePortal } from "./pages/LeaguePortal.tsx";
import { Onboarding } from "./pages/Onboarding.tsx";
const preview = import.meta.env.VITE_PREVIEW === "1";

// Divididos por ruta: el portal público y la landing cargan lo mínimo.
const Prices = lazy(() => import("./pages/Pricing.tsx").then((m) => ({ default: m.Prices })));
const Contact = lazy(() => import("./pages/Contact.tsx").then((m) => ({ default: m.Contact })));
const Admin = preview ? () => null : lazy(() => import("./pages/Admin.tsx").then((m) => ({ default: m.Admin })));
const PlayerPlus = lazy(() => import("./pages/PlayerPlus.tsx").then((m) => ({ default: m.PlayerPlus })));
const AdminPlayerPlus = preview ? () => null : lazy(() => import("./pages/AdminPlayerPlus.tsx").then((m) => ({ default: m.AdminPlayerPlus })));
const Store = lazy(() => import("./pages/Store.tsx").then((m) => ({ default: m.Store })));
const DashboardIndex = lazy(() => import("./pages/Dashboard.tsx").then((m) => ({ default: m.DashboardIndex })));
const OrgDashboard = lazy(() => import("./pages/Dashboard.tsx").then((m) => ({ default: m.OrgDashboard })));
const RefereeHome = lazy(() => import("./pages/Referee.tsx").then((m) => ({ default: m.RefereeHome })));
const MatchCapture = lazy(() => import("./pages/Referee.tsx").then((m) => ({ default: m.MatchCapture })));

const Router = preview ? HashRouter : BrowserRouter;
const PreviewUnavailable = preview ? lazy(() => import("./preview/Pages.tsx").then((m) => ({ default: m.PreviewUnavailable }))) : () => null;
const PreviewAccount = preview ? lazy(() => import("./preview/Pages.tsx").then((m) => ({ default: m.PreviewAccount }))) : () => null;
const PreviewDirectory = preview ? lazy(() => import("./preview/Pages.tsx").then((m) => ({ default: m.PreviewDirectory }))) : () => null;

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <SessionProvider>
      <Router>
        <Suspense fallback={<div className="sk-container section sk-muted">Cargando…</div>}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Landing />} />
            <Route path="como-funciona" element={<HowItWorks />} />
            <Route path="precios" element={<Prices />} />
            <Route path="nosotros" element={<About />} />
            <Route path="contacto" element={<Contact />} />
            <Route path="entrar" element={<Auth />} />
            <Route path="inicio" element={<RequireAuth><AccountHome /></RequireAuth>} />
            <Route path="cuenta" element={<RequireAuth>{preview ? <PreviewAccount /> : <MyAccount />}</RequireAuth>} />
            <Route path="invitacion" element={preview ? <PreviewUnavailable /> : <Invitation />} />
            <Route path="recuperar" element={preview ? <PreviewUnavailable /> : <RecoverPassword />} />
            <Route path="restablecer" element={preview ? <PreviewUnavailable /> : <ResetPassword />} />
            <Route path="legal/privacidad" element={preview ? <PreviewUnavailable /> : <LegalPage kind="privacy_notice" />} />
            <Route path="legal/terminos" element={preview ? <PreviewUnavailable /> : <LegalPage kind="terms_organizer" />} />
            <Route path="legal/terminos-usuarios" element={preview ? <PreviewUnavailable /> : <LegalPage kind="terms_user" />} />
            <Route path="ligas" element={preview ? <PreviewDirectory /> : <Directory />} />
            <Route path="player-plus" element={<LegalGate><PlayerPlus /></LegalGate>} />
            <Route path="tienda" element={<LegalGate><Store /></LegalGate>} />
            <Route path="l/:org/:league" element={preview ? <PreviewUnavailable /> : <LeaguePortal />} />
            <Route path="onboarding" element={preview ? <PreviewUnavailable /> : <RequireAuth organizer><Onboarding /></RequireAuth>} />
            <Route path="panel" element={<RequireAuth><DashboardIndex /></RequireAuth>} />
            <Route path="panel/:orgId" element={<RequireAuth><OrgDashboard /></RequireAuth>} />
            <Route path="arbitro" element={<RequireAuth><RefereeHome /></RequireAuth>} />
            <Route path="arbitro/partido/:matchId" element={<RequireAuth><MatchCapture /></RequireAuth>} />
            <Route path="admin/player-plus" element={preview ? <PreviewUnavailable /> : <RequireAuth><AdminPlayerPlus /></RequireAuth>} />
            <Route path="admin" element={preview ? <PreviewUnavailable /> : <RequireAuth><Admin /></RequireAuth>} />
            <Route path="*" element={<div className="sk-container section"><h1>Página no encontrada</h1></div>} />
          </Route>
        </Routes>
        </Suspense>
      </Router>
    </SessionProvider>
  </StrictMode>,
);

if (!preview && "serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => void navigator.serviceWorker.register("/sw.js"));
}
