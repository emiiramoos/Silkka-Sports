import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { PageLink, PageNavLink } from "./PageLink.tsx";
import { ClipboardList, House, Menu, ShoppingBag, Trophy, UserRound, Users, X, Zap, Shield, IdCard } from "lucide-react";
import { accountDestination, ROLE_LABELS, type OrgRole } from "@silkka/shared";
import { Brand } from "@silkka/ui";
import { useSession } from "../lib/session.tsx";
import { clearInvitation, clearPlan } from "../lib/account-flow.ts";
import { LegalGate, legalPages } from "../pages/Legal.tsx";
import { HomeClose } from "../pages/Home.tsx";
import { supabase, supabaseConfigured } from "../lib/supabase.ts";

const preview = import.meta.env.VITE_PREVIEW === "1";

const PUBLIC_LINKS = [
  ["/", "Inicio"], ["/como-funciona", "Cómo funciona"], ["/precios", "Precios"],
  ["/tienda", "Tienda"], ["/player-plus", "Player Plus"], ["/nosotros", "Nosotros"], ["/contacto", "Contacto"],
] as const;

export function Layout() {
  const { session, isPlatformAdmin, isReferee, memberships } = useSession();
  const nav = useNavigate();
  const { pathname, search, hash, key } = useLocation();
  const previousPath = useRef(pathname);
  const [whistle, setWhistle] = useState<string>();
  useEffect(() => {
    if (previousPath.current !== pathname && !document.startViewTransition) setWhistle(key);
    previousPath.current = pathname;
  }, [key, pathname]);
  const menu = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const inApp = Boolean(session) && (/^\/(?:inicio|cuenta|onboarding|panel|arbitro|admin|mi-credencial)(?:\/|$)/.test(pathname)
    || (pathname === "/tienda" && (!preview || new URLSearchParams(search).get("app") === "1")) || (pathname === "/player-plus" && new URLSearchParams(search).get("app") === "1"));
  const home = pathname === "/" && !inApp;
  const destination = useMemo(() => accountDestination(isPlatformAdmin, memberships, isReferee), [isPlatformAdmin, memberships, isReferee]);

  const [workspace, setWorkspace] = useState<{ role: OrgRole; organizationId?: string }>();
  const panelMatch = /^\/panel\/([^/]+)/.exec(pathname);
  const orgId = panelMatch?.[1] ?? workspace?.organizationId ?? memberships.find((item) => item.roles.some((role) => role !== "player" && role !== "referee"))?.organizationId;
  const panelPath = orgId ? `/panel/${orgId}` : "/panel";
  const organizing = memberships.some((item) => item.roles.some((role) => role !== "player" && role !== "referee"));
  const rolePath = pathname.startsWith("/arbitro") ? "referee" : ["/player-plus", "/mi-credencial"].includes(pathname) ? "player" : panelMatch ? "organizer" : workspace?.role;
  const refereeSpace = rolePath === "referee";
  const playerSpace = rolePath === "player";
  const storePath = preview ? "/tienda?app=1" : "/tienda";
  const panelRole = destination.kind === "select" && panelMatch
    ? destination.choices.find((choice) => choice.path === panelPath && choice.role === workspace?.role)?.role
      ?? destination.choices.find((choice) => choice.path === panelPath)?.role
    : undefined;
  const chosenContext = destination.kind === "select" ? destination.choices.findIndex((choice) => {
    if (pathname.startsWith("/arbitro")) return choice.role === "referee";
    if (["/player-plus", "/mi-credencial"].includes(pathname)) return choice.role === "player";
    if (panelMatch) return choice.path === panelPath && choice.role === panelRole;
    return choice.role === workspace?.role && choice.organizationId === workspace.organizationId;
  }) : -1;
  const mobileLinks = [
    { to: "/inicio?espacios=1", label: "Inicio", Icon: House, active: pathname === "/inicio" },
    ...(refereeSpace || (!playerSpace && !organizing && isReferee)
      ? [{ to: "/arbitro", label: "Partidos", Icon: ClipboardList, active: pathname.startsWith("/arbitro") }]
      : playerSpace || (!organizing && memberships.some((item) => item.roles.includes("player")))
        ? [{ to: "/player-plus?app=1", label: "Player Plus", Icon: Zap, active: pathname === "/player-plus" },
           { to: "/mi-credencial", label: "Credencial", Icon: IdCard, active: pathname === "/mi-credencial" },
           { to: storePath, label: "Tienda", Icon: ShoppingBag, active: pathname === "/tienda" }]
        : isPlatformAdmin && !organizing
          ? [{ to: "/admin", label: "Superadmin", Icon: Shield, active: pathname.startsWith("/admin") }]
          : [{ to: panelPath, label: organizing ? "Ligas" : "Organizaciones", Icon: Trophy, active: pathname.startsWith("/panel") && hash !== "#equipo-de-trabajo" },
             ...(orgId && (preview || memberships.find((item) => item.organizationId === orgId)?.roles.some((role) => role === "owner" || role === "league_admin"))
               ? [{ to: `${panelPath}#equipo-de-trabajo`, label: "Equipo", Icon: Users, active: pathname === panelPath && hash === "#equipo-de-trabajo" }] : []),
             { to: storePath, label: "Tienda", Icon: ShoppingBag, active: pathname === "/tienda" }]),
    { to: "/cuenta", label: "Cuenta", Icon: UserRound, active: pathname === "/cuenta" },
  ];

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = inApp ? "day" : "night";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", inApp ? "#ffffff" : "#011a1d");
  }, [inApp]);

  useEffect(() => {
    if (!session) { setWorkspace(undefined); return; }
    if (destination.kind !== "select" || chosenContext < 0) return;
    const choice = destination.choices[chosenContext];
    if (choice && (workspace?.role !== choice.role || workspace.organizationId !== choice.organizationId)) {
      setWorkspace({ role: choice.role, organizationId: choice.organizationId });
    }
  }, [chosenContext, destination, session, workspace]);

  function closeMenu() {
    menu.current?.close();
    setOpen(false);
  }

  useEffect(() => {
    closeMenu();
  }, [key]);

  useEffect(() => {
    const desktop = matchMedia("(min-width: 1160px)");
    const closeOnDesktop = () => { if (desktop.matches) closeMenu(); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  useLayoutEffect(() => {
    if (!hash || pathname === "/invitacion") {
      window.scrollTo(0, 0);
      return;
    }
    const target = () => document.getElementById(hash.slice(1));
    if (target()) { target()?.scrollIntoView(); return; }
    const observer = new MutationObserver(() => {
      if (!target()) return;
      target()?.scrollIntoView();
      observer.disconnect();
    });
    observer.observe(document.querySelector("main") ?? document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [pathname, hash]);

  const links: ReadonlyArray<readonly [string, string]> = inApp ? [
    ["/inicio?espacios=1", "Inicio"],
    ...(memberships.some((item) => item.roles.some((role) => role !== "player" && role !== "referee")) ? [["/panel", "Organizaciones"] as const] : []),
    ...(isReferee ? [["/arbitro", "Arbitraje"] as const] : []),
    ...(memberships.some((item) => item.roles.includes("player")) ? [["/player-plus?app=1", "Player Plus"] as const, ["/mi-credencial", "Mi credencial"] as const] : []),
    ...(isPlatformAdmin ? [["/admin", "Superadmin"] as const] : []),
    [storePath, "Tienda"],
  ] : PUBLIC_LINKS;

  async function signOut() {
    if (preview) { nav("/"); return; }
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      setSignOutError(true);
      return;
    }
    setSignOutError(false);
    clearInvitation();
    clearPlan();
    nav("/");
  }

  const accountLinks = inApp ? <>
    <NavLink className="sk-btn sk-btn--ghost" to="/cuenta">Mi cuenta</NavLink>
    <button className="sk-btn sk-btn--ghost app-signout" onClick={() => void signOut()}>Salir</button>
  </> : preview ? <>
    <PageLink className="sk-btn sk-btn--ghost" to="/entrar">Iniciar sesión</PageLink>
    <PageLink className="sk-btn sk-btn--accent" to="/inicio">Ver demo</PageLink>
  </> : session ? <PageLink className="sk-btn sk-btn--accent" to="/inicio">Ir a mi app</PageLink> : <>
    <PageLink className="sk-btn sk-btn--ghost" to="/entrar">Iniciar sesión</PageLink>
    <PageLink className="sk-btn sk-btn--accent" to="/entrar?modo=registro">Crear cuenta</PageLink>
  </>;
  const navLinks = links.map(([to, label]) => <PageNavLink viewTransition={!inApp} key={to} end={to === "/" || to.startsWith("/inicio?")} to={to} onClick={() => { if (menu.current?.open) closeMenu(); }}>{label}</PageNavLink>);

  return <>
    <div aria-hidden className="app-whistle-snapshot" />
    {whistle && <div key={whistle} aria-hidden className="app-whistle" onAnimationEnd={() => setWhistle(undefined)} />}
    <a href="#main" className="app-skip" onClick={(event) => {
      event.preventDefault();
      document.getElementById("main")?.focus();
    }}>Saltar al contenido</a>
    {preview && <div className="preview-banner">Vista previa con datos ficticios</div>}
    <header className={home ? "app-header nav h-nav" : "app-header"} data-app={inApp}>
      <div className="sk-container app-header__inner">
        <span className="app-brand-slot" onClickCapture={(event) => { if (preview) { event.preventDefault(); nav(inApp ? "/inicio?espacios=1" : "/"); } }}>
          <Brand href={inApp ? "/inicio?espacios=1" : "/"} {...(inApp ? { tone: "dark" as const } : {})} />
        </span>
        <nav aria-label={inApp ? "Aplicación" : "Principal"} className="app-nav">{navLinks}</nav>
        <div className="app-header__actions" data-app={inApp}>{accountLinks}</div>
        {!inApp && <button ref={trigger} className="sk-btn sk-btn--ghost app-menu-toggle" aria-label="Abrir menú"
          aria-controls="site-menu" aria-expanded={open} onClick={() => {
            menu.current?.showModal();
            menu.current?.querySelector("button")?.focus();
            setOpen(true);
          }}><Menu size={21} aria-hidden /></button>}
      </div>
      {inApp && destination.kind === "select" && <div className="sk-container app-context">
        <label htmlFor="app-context">Organización y rol</label>
        <select id="app-context" className={`sk-select${chosenContext >= 0 ? " sk-selected" : ""}`} value={chosenContext >= 0 ? chosenContext : ""} onChange={(event) => {
          const choice = destination.choices[Number(event.target.value)];
          if (choice) { setWorkspace({ role: choice.role, organizationId: choice.organizationId }); nav(choice.path === "/player-plus" ? "/player-plus?app=1" : choice.path); }
        }}>
          <option value="" disabled>Cambiar de espacio</option>
          {destination.choices.map(({ organizationId, role }, index) => <option key={`${organizationId}:${role}`} value={index}>
            {memberships.find((item) => item.organizationId === organizationId)?.organizationName ?? "Silkka Sports"} · {ROLE_LABELS[role]}
          </option>)}
        </select>
      </div>}
      {signOutError && <div role="alert" className="sk-container">No se pudo cerrar la sesión. Intenta de nuevo.</div>}
    </header>
    <dialog ref={menu} id="site-menu" className="app-menu" aria-labelledby="site-menu-title"
      onClose={() => { setOpen(false); trigger.current?.focus(); }}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("button, a[href]")].filter((control) => control.getClientRects().length > 0);
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
      onClick={(event) => { if (event.target === menu.current) closeMenu(); }}>
      <div className="app-menu__panel">
        <div className="app-menu__top"><strong id="site-menu-title">Menú</strong><button autoFocus className="sk-btn sk-btn--ghost" onClick={closeMenu} aria-label="Cerrar menú"><X size={22} aria-hidden /></button></div>
        <nav aria-label="Principal móvil">{navLinks}</nav>
        {!inApp && preview && <PageLink className="sk-btn sk-btn--accent" to="/inicio" onClick={closeMenu}>Ver demo</PageLink>}
        {!inApp && (!session || preview) && <PageLink className="sk-btn sk-btn--accent" to="/entrar?modo=registro" onClick={closeMenu}>Crear cuenta</PageLink>}
      </div>
    </dialog>
    {!preview && !supabaseConfigured && <div className="sk-container" style={{ marginTop: 16 }}>
      <div className="sk-alert sk-alert--warning">Falta configurar <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> en <code>apps/web/.env.local</code>. Ver README.</div>
    </div>}
    {inApp && <nav className="app-bottom" aria-label="Aplicación">
      {mobileLinks.map(({ to, label, active, Icon }) => <PageLink key={to} to={to} aria-current={active ? "page" : undefined}>
        <Icon size={20} aria-hidden /><span>{label}</span>
      </PageLink>)}
    </nav>}
    <main id="main" className="app-main" tabIndex={-1}><Suspense fallback={<div className="sk-container section sk-muted">Cargando…</div>}><Outlet /></Suspense></main>
    {inApp ? <footer className="app-footer"><div className="sk-container sk-row app-footer__app">
      <PageLink to="/">Sitio público</PageLink>
      <nav aria-label="Documentos legales" className="sk-row">
        <PageLink to="/legal/privacidad">Aviso de privacidad</PageLink>
        <PageLink to="/legal/terminos">Términos para organizadores</PageLink>
        <PageLink to="/legal/terminos-usuarios">Términos de uso</PageLink>
      </nav>
      <span>© Silkka Sports</span>
    </div></footer> : <footer className={home ? "app-footer closing h-closing" : "app-footer"}>
      <div className={home ? "sk-container wrap h-closing__wrap" : "sk-container"}>
        {home && <HomeClose />}
        <div className="app-footer__dir">
        <div className="app-footer__grid">
          <div><span onClickCapture={(event) => { if (preview) { event.preventDefault(); nav("/"); } }}><Brand href="/" /></span><p>Gestión de ligas de fútbol.</p></div>
          <nav aria-label="Producto"><strong>Producto</strong><PageLink to="/como-funciona">Cómo funciona</PageLink><PageLink to="/precios">Precios</PageLink><PageLink to="/ligas">Ligas</PageLink><PageLink to="/player-plus">Player Plus</PageLink></nav>
          <nav aria-label="Empresa"><strong>Empresa</strong><PageLink to="/nosotros">Nosotros</PageLink><PageLink to="/tienda">Tienda</PageLink></nav>
          <nav aria-label="Legal"><strong>Legal</strong>{Object.values(legalPages).map(({ path, label }) => <PageLink key={path} to={path}>{label}</PageLink>)}</nav>
          <nav aria-label="Contacto"><strong>Contacto</strong><PageLink to="/contacto">Escríbenos</PageLink></nav>
        </div>
        <p className="app-footer__copy">© Silkka Sports</p>
        </div>
      </div>
    </footer>}
  </>;
}

export function RequireAuth({ children, organizer = false, offline = false }: { children: React.ReactNode; organizer?: boolean; offline?: boolean }) {
  const { session, loading } = useSession();
  const location = useLocation();
  if (loading) return <div className="sk-container"><p className="sk-muted">Cargando…</p></div>;
  if (!session) return <div className="sk-container sk-stack"><p>Necesitas iniciar sesión.</p><PageLink className="sk-btn sk-btn--primary" to="/entrar">Entrar</PageLink></div>;
  return <LegalGate key={location.pathname} organizer={organizer} offline={offline}>{children}</LegalGate>;
}
