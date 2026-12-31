import { Help } from "../help/Help.tsx";
import { useActiveSlide } from "./useActiveSlide.ts";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { PageLink, PageNavLink } from "./PageLink.tsx";
import { ArrowRight, ChevronDown, PanelLeftClose, PanelLeftOpen, ClipboardCheck, ClipboardList, House, LogOut, Menu, ShoppingBag, Trophy, UserRound, Users, X, Zap, Shield, IdCard, type LucideIcon } from "lucide-react";
import { accountDestination, ROLE_LABELS, type OrgRole } from "@silkka/shared";
import { Brand } from "@silkka/ui";
import { useSession } from "../lib/session.tsx";
import { clearInvitation, clearPlan, clearTrial } from "../lib/account-flow.ts";
import { readLocal, writeLocal } from "../lib/credentials.ts";
import { LegalGate, legalPages } from "../pages/Legal.tsx";
import { HomeClose } from "../pages/Home.tsx";
import { supabase, supabaseConfigured } from "../lib/supabase.ts";
import { orgLinks, useOrgAccess, type OrgLink } from "../lib/orgAccess.ts";
import { LEAGUES_OPEN } from "../lib/site-sections.ts";
import { BrandLoader } from "./BrandLoader.tsx";
import { usePanelSplash } from "../lib/splash.ts";
import { EMAILS } from "../lib/contact.ts";
import { inStoreApp, openedAsApp, signedOutPath } from "../lib/install.ts";
import { OfflineMatches, useOffline } from "./OfflineMatches.tsx";

const preview = import.meta.env.VITE_PREVIEW === "1";

const PUBLIC_LINKS: ReadonlyArray<readonly [string, string]> = [
  ["/", "Inicio"], ["/como-funciona", "Cómo funciona"], ...(inStoreApp() ? [] : [["/precios", "Precios"] as const]),
  ...(LEAGUES_OPEN ? [["/ligas", "Ligas"] as const] : []), ["/tienda", "Tienda"], ["/player-plus", "Player Plus"], ["/nosotros", "Nosotros"], ["/contacto", "Contacto"],
];

export function Layout() {
  const { session, isPlatformAdmin, isReferee, memberships } = useSession();
  const nav = useNavigate();
  const { pathname, search, hash, key } = useLocation();
  const siteHeader = useRef<HTMLElement>(null);
  useEffect(() => {
    const header = siteHeader.current;
    if (!header || header.dataset.app === "true") return;
    const update = () => header.toggleAttribute("data-scrolled", window.scrollY > 24);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [pathname, session]);
  const bottom = useActiveSlide<HTMLElement>('a[aria-current="page"]');
  const menu = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  // La tienda y Player Plus se ven igual con o sin sesión; el panel los abre dentro de la app con ?app=1.
  const inApp = Boolean(session) && (/^\/(?:inicio|cuenta|onboarding|panel|arbitro|partido|admin|mi-credencial)(?:\/|$)/.test(pathname)
    || (["/tienda", "/player-plus"].includes(pathname) && new URLSearchParams(search).get("app") === "1"));
  const home = pathname === "/" && !inApp;
  usePanelSplash(pathname);
  const destination = useMemo(() => accountDestination(isPlatformAdmin, memberships, isReferee), [isPlatformAdmin, memberships, isReferee]);

  const [workspace, setWorkspace] = useState<{ role: OrgRole; organizationId?: string }>();
  const panelMatch = /^\/panel\/([^/]+)/.exec(pathname);
  const orgId = panelMatch?.[1] ?? workspace?.organizationId ?? memberships.find((item) => item.roles.some((role) => role !== "player" && role !== "referee"))?.organizationId;
  const panelPath = orgId ? `/panel/${orgId}` : "/panel";
  const organizing = memberships.some((item) => item.roles.some((role) => role !== "player" && role !== "referee"));
  const rolePath = pathname.startsWith("/arbitro") ? "referee" : ["/player-plus", "/mi-credencial"].includes(pathname) ? "player" : panelMatch ? "organizer" : workspace?.role;
  const refereeSpace = rolePath === "referee";
  const playerSpace = rolePath === "player";
  const storePath = "/tienda?app=1";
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
  const orgAccess = useOrgAccess(inApp && organizing ? orgId : undefined, pathname);
  const sideOrgLinks = inApp && orgId && organizing ? orgLinks(orgId, orgAccess) : [];
  const pendingActas = orgAccess.counts.data?.pending ?? 0;
  type MobileLink = { to: string; label: string; Icon: LucideIcon; active: boolean; fab?: boolean; badge?: number };
  const mobileLinks: MobileLink[] = [
    { to: "/inicio?espacios=1", label: "Inicio", Icon: House, active: pathname === "/inicio" },
    ...(refereeSpace || (!playerSpace && !organizing && isReferee)
      ? [{ to: "/arbitro", label: "Partidos", Icon: ClipboardList, active: pathname.startsWith("/arbitro"), fab: true }]
      : playerSpace || (!organizing && memberships.some((item) => item.roles.includes("player")))
        ? [{ to: "/player-plus?app=1", label: "Player Plus", Icon: Zap, active: pathname === "/player-plus" },
           { to: "/mi-credencial", label: "Credencial", Icon: IdCard, active: pathname === "/mi-credencial", fab: true },
           { to: storePath, label: "Tienda", Icon: ShoppingBag, active: pathname === "/tienda" }]
        : isPlatformAdmin && !organizing
          ? [{ to: "/admin", label: "Superadmin", Icon: Shield, active: pathname.startsWith("/admin"), fab: true },
             { to: storePath, label: "Tienda", Icon: ShoppingBag, active: pathname === "/tienda" }]
          : [{ to: panelPath, label: organizing ? "Ligas" : "Organizaciones", Icon: Trophy, active: pathname.startsWith("/panel") && !/\/(?:partidos|equipo-de-trabajo)$/.test(pathname) },
             ...(orgId && sideOrgLinks.some((link) => link.key === "partidos")
               ? [{ to: `${panelPath}/partidos`, label: "Actas", Icon: ClipboardCheck, active: /\/partidos$/.test(pathname), fab: true, badge: pendingActas }] : []),
             ...(orgId && (preview || memberships.find((item) => item.organizationId === orgId)?.roles.some((role) => role === "owner" || role === "league_admin"))
               ? [{ to: `${panelPath}/equipo-de-trabajo`, label: "Equipo", Icon: Users, active: pathname === `${panelPath}/equipo-de-trabajo` }] : []),
             ...(orgId && sideOrgLinks.some((link) => link.key === "partidos") ? [] : [{ to: storePath, label: "Tienda", Icon: ShoppingBag, active: pathname === "/tienda" }])]),
    { to: "/cuenta", label: "Cuenta", Icon: UserRound, active: pathname === "/cuenta" },
  ];

  const printCredential = /^\/panel\/[^/]+\/credenciales\/[^/]+\/imprimir\/?$/.test(pathname);
  useLayoutEffect(() => {
    document.documentElement.dataset.shell = inApp ? "app" : "site";
    document.documentElement.dataset.theme = printCredential ? "paper" : "night";
    // La franja de la hora toma el color del fondo: claro dentro de la app, oscuro en el sitio.
    const canvas = getComputedStyle(document.body).backgroundColor;
    if (!canvas.endsWith(", 0)")) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", canvas);
  }, [inApp, printCredential]);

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

  const links: ReadonlyArray<readonly [string, string]> = [
    ["/inicio?espacios=1", "Inicio"],
    ...(memberships.some((item) => item.roles.some((role) => role !== "player" && role !== "referee")) ? [["/panel", "Organizaciones"] as const] : []),
    ...(isReferee ? [["/arbitro", "Arbitraje"] as const] : []),
    ...(memberships.some((item) => item.roles.includes("player")) ? [["/player-plus?app=1", "Player Plus"] as const, ["/mi-credencial", "Mi credencial"] as const] : []),
    ...(isPlatformAdmin ? [["/admin", "Superadmin"] as const] : []),
    [storePath, "Tienda"],
  ];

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
    clearTrial();
    nav(signedOutPath());
  }

  const organizationName = memberships.find((item) => item.organizationId === orgId)?.organizationName;
  const accountLinks = preview ? <>
    <PageLink className="sk-btn sk-btn--ghost" to="/entrar">Iniciar sesión</PageLink>
    <PageLink className="sk-btn sk-btn--accent" to="/inicio">Ver demo</PageLink>
  </> : session ? <PageLink className="sk-btn sk-btn--accent" to="/inicio">Ir a mi app</PageLink> : <>
    <PageLink className="sk-btn sk-btn--ghost" to="/entrar">Iniciar sesión</PageLink>
    <PageLink className="sk-btn sk-btn--accent" to="/entrar?modo=registro">Crear cuenta</PageLink>
  </>;
  const navLinks = PUBLIC_LINKS.map(([to, label]) => <PageNavLink key={to} end={to === "/"} to={to} onClick={() => { if (menu.current?.open) closeMenu(); }}>{label}</PageNavLink>);

  return <>
    <a href="#main" className="app-skip" onClick={(event) => {
      event.preventDefault();
      document.getElementById("main")?.focus();
    }}>Saltar al contenido</a>
    {preview && <div className="preview-banner">Vista previa con datos ficticios</div>}
    <header ref={siteHeader} className={inApp ? "app-header sk-glass" : "app-header site-header"} data-app={inApp}>
      {inApp ? <div className="app-bar">
        <PageLink className="app-bar__brand" to="/inicio?espacios=1" aria-label="Silkka Sports, inicio">
          <img src={`${import.meta.env.BASE_URL}icon.svg`} width="28" height="28" alt="" />
        </PageLink>
        <strong className="app-bar__title">{appTitle(pathname, organizationName)}</strong>
        {destination.kind === "select" && <div className="app-context">
          <label htmlFor="app-context">Organización y rol</label>
          <div className="app-context__field">
            <select id="app-context" className={`sk-select${chosenContext >= 0 ? " sk-selected" : ""}`} value={chosenContext >= 0 ? chosenContext : ""} onChange={(event) => {
              const choice = destination.choices[Number(event.target.value)];
              if (choice) { setWorkspace({ role: choice.role, organizationId: choice.organizationId }); nav(choice.path === "/player-plus" ? "/player-plus?app=1" : choice.path); }
            }}>
              <option value="" disabled>Cambiar de espacio</option>
              {destination.choices.map(({ organizationId, role }, index) => <option key={`${organizationId}:${role}`} value={index}>
                {memberships.find((item) => item.organizationId === organizationId)?.organizationName ?? "Silkka Sports"} · {ROLE_LABELS[role]}
              </option>)}
            </select>
            <ChevronDown size={16} aria-hidden />
          </div>
        </div>}
      </div> : <div className="night-wrap app-header__inner">
        <span className="app-brand-slot" onClickCapture={(event) => { if (preview) { event.preventDefault(); nav("/"); } }}>
          <Brand href="/" />
        </span>
        <nav aria-label="Principal" className="app-nav">{navLinks}</nav>
        <div className="app-header__actions" data-app={false}>{accountLinks}</div>
        <button ref={trigger} className="sk-btn sk-btn--ghost app-menu-toggle" aria-label="Abrir menú"
          aria-controls="site-menu" aria-expanded={open} onClick={() => {
            menu.current?.showModal();
            menu.current?.querySelector("button")?.focus();
            setOpen(true);
          }}><Menu size={21} aria-hidden /></button>
      </div>}
      {signOutError && <div role="alert" className="sk-container">No se pudo cerrar la sesión. Intenta de nuevo.</div>}
    </header>
    {!inApp && <dialog ref={menu} id="site-menu" className="app-menu site-menu" aria-labelledby="site-menu-title"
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
        <div className="menu-account">{accountLinks}</div>
      </div>
    </dialog>}
    {!preview && !supabaseConfigured && <div className="sk-container" style={{ marginTop: 16 }}>
      <div className="sk-alert sk-alert--warning">Falta configurar <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> en <code>apps/web/.env.local</code>. Ver README.</div>
    </div>}
    {inApp && <nav ref={bottom} className="app-bottom sk-glass" aria-label="Aplicación">
      {mobileLinks.map(({ to, label, active, Icon, fab, badge }) => <PageLink key={to} to={to} className={fab ? "app-bottom__fab" : undefined} aria-current={active ? "page" : undefined}>
        <span className="app-bottom__icon"><Icon size={fab ? 24 : 20} aria-hidden />{badge ? <b className="app-bottom__badge" aria-hidden>{badge}</b> : null}</span><span className="sk-visually-hidden">{label}</span>
      </PageLink>)}
    </nav>}
    {inApp && <AppSidebar links={links} orgLinks={sideOrgLinks} organizationName={organizationName} onSignOut={() => void signOut()} />}
    <main id="main" className="app-main" tabIndex={-1}><Suspense fallback={<BrandLoader />}><Outlet /></Suspense>{inApp && !printCredential && <Help key={pathname} org={orgId} />}</main>
    {!inApp && <footer className="app-footer site-footer">
      {home && <HomeClose />}
      <div className="night-wrap">
        <div className="app-footer__grid">
          <div><span onClickCapture={(event) => { if (preview) { event.preventDefault(); nav("/"); } }}><Brand href="/" /></span><p>Gestión de ligas de fútbol.</p></div>
          <nav aria-label="Producto"><strong>Producto</strong><PageLink to="/como-funciona">Cómo funciona</PageLink>{!inStoreApp() && <PageLink to="/precios">Precios</PageLink>}{LEAGUES_OPEN && <PageLink to="/ligas">Ligas</PageLink>}<PageLink to="/player-plus">Player Plus</PageLink><PageLink to="/instalar">Instalar app</PageLink></nav>
          <nav aria-label="Empresa"><strong>Empresa</strong><PageLink to="/nosotros">Nosotros</PageLink><PageLink to="/tienda">Tienda</PageLink></nav>
          <nav aria-label="Legal"><strong>Legal</strong>{Object.values(legalPages).map(({ path, label }) => <PageLink key={path} to={path}>{label}</PageLink>)}</nav>
          <nav aria-label="Contacto"><strong>Contacto</strong><PageLink to="/contacto">Escríbenos</PageLink>
            <a href={`mailto:${EMAILS.contact}`}>{EMAILS.contact.split("@")[0]}<wbr />@{EMAILS.contact.split("@")[1]}</a></nav>
        </div>
        <p className="app-footer__copy">© Silkka Sports</p>
      </div>
    </footer>}
  </>;
}

const SIDE_ICONS: Record<string, LucideIcon> = {
  Inicio: House, Organizaciones: Trophy, Arbitraje: ClipboardList, "Player Plus": Zap, "Mi credencial": IdCard, Superadmin: Shield, Tienda: ShoppingBag,
};

const SIDEBAR_STORAGE_KEY = "silkka.menu.contraido";

function AppSidebar({ links, orgLinks: sideOrgLinks, organizationName, onSignOut }: {
  links: ReadonlyArray<readonly [string, string]>;
  orgLinks: OrgLink[];
  organizationName?: string;
  onSignOut: () => void;
}) {
  const nav = useNavigate();
  const { pathname, hash } = useLocation();
  const side = useActiveSlide<HTMLElement>('.app-side__nav a[aria-current], .app-side__account[aria-current]');
  const [collapsed, setCollapsed] = useState(() => readLocal<boolean>(SIDEBAR_STORAGE_KEY) === true);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [hint, setHint] = useState<{ top: number; label: string } | null>(null);
  const labelClass = collapsed ? "sk-visually-hidden" : "app-side__text";
  const isOrgActive = (link: OrgLink) => link.to === `${pathname}${hash}` || (!link.to.includes("#") && pathname === link.to);
  const orgActive = sideOrgLinks.some(isOrgActive);
  const promo = collapsed ? undefined : sideOrgLinks.find((link) => link.primary);

  function toggle() {
    setCollapsed(!collapsed);
    setAnchor(null);
    writeLocal(SIDEBAR_STORAGE_KEY, !collapsed);
  }

  function showHint(target: EventTarget | null) {
    if (!collapsed) return;
    const element = target instanceof Element ? target : null;
    if (!element?.closest('[role="tooltip"]')) setAnchor(element?.closest<HTMLElement>("a, button") ?? null);
  }

  useLayoutEffect(() => {
    if (!anchor || !side.current) { setHint(null); return; }
    const sidebar = side.current;
    function position() {
      if (!anchor || !sidebar.contains(anchor)) { setAnchor(null); return; }
      const bounds = anchor.getBoundingClientRect();
      const scrollArea = anchor.closest(".app-side__scroll")?.getBoundingClientRect();
      if (!bounds.height || (scrollArea && (bounds.bottom <= scrollArea.top || bounds.top >= scrollArea.bottom))) {
        setAnchor(null);
        return;
      }
      setHint({
        top: bounds.top - sidebar.getBoundingClientRect().top + bounds.height / 2,
        label: anchor.getAttribute("aria-label") ?? anchor.textContent?.trim() ?? "",
      });
    }
    function dismiss(event: KeyboardEvent) { if (event.key === "Escape") setAnchor(null); }
    position();
    anchor.setAttribute("aria-describedby", "app-side-tip");
    sidebar.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    window.addEventListener("keydown", dismiss);
    return () => {
      anchor.removeAttribute("aria-describedby");
      sidebar.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      window.removeEventListener("keydown", dismiss);
    };
  }, [anchor, sideOrgLinks]);

  return (
    <aside ref={side} className="app-side sk-glass" data-collapsed={collapsed} aria-label="Menú de la aplicación"
      onMouseOver={(event) => showHint(event.target)}
      onMouseLeave={() => showHint(side.current?.querySelector(":focus") ?? null)}
      onFocus={(event) => showHint(event.target)}
      onBlur={() => setAnchor(null)}>
      <div className="app-side__top">
        <span className="app-side__brand">
          {collapsed ? <PageLink className="app-side__mark" to="/inicio?espacios=1" aria-label="Silkka Sports, inicio">
            <img src={`${import.meta.env.BASE_URL}icon.svg`} width="32" height="32" alt="" />
          </PageLink> : <span onClickCapture={(event) => {
            if (preview) { event.preventDefault(); nav("/inicio?espacios=1"); }
          }}><Brand href="/inicio?espacios=1" /></span>}
        </span>
      </div>
      <div id="app-side-nav" className="app-side__scroll" tabIndex={0} role="region" aria-label="Navegación lateral">
        <nav aria-label="Aplicación" className="app-side__nav">
          <span className="app-side__label">General</span>
          {links.map(([to, label]) => {
            const Icon = SIDE_ICONS[label];
            if (to === "/panel" && orgActive) return <PageLink key={to} to={to}>
              {Icon && <Icon size={18} aria-hidden />}<span className={labelClass}>{label}</span>
            </PageLink>;
            return <PageNavLink key={to} end={to.startsWith("/inicio?")} to={to}>
              {Icon && <Icon size={18} aria-hidden />}<span className={labelClass}>{label}</span>
            </PageNavLink>;
          })}
        </nav>
        {sideOrgLinks.length > 0 && <nav aria-label="Organización" className="app-side__nav">
          <span className="app-side__label">{organizationName ?? "Organización"}</span>
          {sideOrgLinks.filter((link) => link !== promo).map((link) => <SideOrgLink key={link.key} link={link} labelClass={labelClass} active={isOrgActive(link)} />)}
        </nav>}
        {promo && <div className="app-side__promo">
          <Trophy className="app-side__promo-art" size={64} strokeWidth={1.2} aria-hidden />
          <strong>{organizationName ?? "Tu liga"}</strong>
          <span>Arma tu torneo y activa las categorías al inscribir equipos.</span>
          <PageLink className="app-side__promo-go" to={promo.to} aria-current={isOrgActive(promo) ? "page" : undefined}>Armar torneo<ArrowRight size={16} aria-hidden /></PageLink>
        </div>}
      </div>
      <div className="app-side__foot">
        <button className="app-side__account app-side__toggle" type="button" aria-expanded={!collapsed} aria-controls="app-side-nav"
          aria-label={collapsed ? "Expandir menú" : "Contraer menú"} onClick={toggle}>
          {collapsed ? <PanelLeftOpen size={18} aria-hidden /> : <PanelLeftClose size={18} aria-hidden />}
          <span className={labelClass} aria-hidden>{collapsed ? "Expandir menú" : "Contraer menú"}</span>
        </button>
        <NavLink className="app-side__account" to="/cuenta"><UserRound size={18} aria-hidden /><span className={labelClass}>Mi cuenta</span></NavLink>
        <button className="app-side__account" onClick={onSignOut}><LogOut size={18} aria-hidden /><span className={labelClass}>Salir</span></button>
      </div>
      {collapsed && hint && <span id="app-side-tip" role="tooltip" className="sk-tooltip app-side__tip" style={{ top: hint.top }}>
        {hint.label}
      </span>}
    </aside>
  );
}

function appTitle(pathname: string, organizationName?: string) {
  const [, section = "", subpage] = pathname.split("/");
  if (section === "panel" && subpage) return organizationName ?? "Panel de organización";
  if (section === "arbitro") return subpage ? "Captura de partido" : "Mis partidos";
  if (section === "admin") return subpage === "player-plus" ? "Player Plus" : "Superadmin";
  const titles: Record<string, string> = {
    inicio: "Inicio", cuenta: "Mi cuenta", onboarding: "Crear organización", panel: "Organizaciones",
    partido: "Resumen del partido", "mi-credencial": "Mi credencial", "player-plus": "Player Plus", tienda: "Tienda",
  };
  return titles[section] ?? "Silkka Sports";
}

function SideOrgLink({ link, active, labelClass }: { link: OrgLink; active: boolean; labelClass: string }) {
  const { Icon } = link;
  const count = link.key === "partidos" ? Number(/\((\d+)/.exec(link.label)?.[1] ?? 0) : link.count;
  const label = link.key === "partidos" ? "Partidos" : link.label;
  const name = link.key === "partidos" && count ? `Partidos (${count} por aprobar)` : link.key === "registros" && count != null ? `${label} (${count})` : undefined;
  return <PageLink to={link.to} className={link.primary ? "app-side__cta" : undefined} aria-current={active ? "page" : undefined} aria-label={name}>
    <Icon size={18} aria-hidden /><span className={labelClass}>{label}</span>
    {name && <span aria-hidden className={`app-side__count${count ? "" : " is-zero"}`}>{count}</span>}
  </PageLink>;
}

export function RequireAuth({ children, organizer = false, offline = false }: { children: React.ReactNode; organizer?: boolean; offline?: boolean }) {
  const { session, loading, waitingSignal } = useSession();
  const location = useLocation();
  const cut = useOffline();
  if (loading) return <BrandLoader />;
  // Desde el icono se abre siempre la app: sin sesión se va directo a Entrar.
  if (!session && openedAsApp()) return <Navigate to="/entrar" replace state={{ payment: location.pathname + location.search }} />;
  if (!session) return <div className="sk-container sk-stack"><p>Necesitas iniciar sesión.</p><PageLink className="sk-btn sk-btn--primary" to="/entrar" state={{ payment: location.pathname + location.search }}>Entrar</PageLink></div>;
  if ((cut || waitingSignal) && !preview && ["/inicio", "/arbitro"].includes(location.pathname)) return <OfflineMatches userId={session.user.id} />;
  const org = location.pathname.match(/^\/panel\/([0-9a-f-]{36})(?:\/|$)/)?.[1];
  return <LegalGate key={location.pathname} organizer={organizer} offline={offline}>
    {org && !preview && !offline ? <PanelGate org={org}>{children}</PanelGate> : children}</LegalGate>;
}

// Solo se recuerda el acceso concedido: tras la compra la siguiente visita vuelve a consultar.
const panelReady = new Set<string>();
function PanelGate({ org, children }: { org: string; children: React.ReactNode }) {
  const [access, setAccess] = useState(panelReady.has(org) ? "ready" : "");
  useEffect(() => {
    if (panelReady.has(org)) return;
    let live = true;
    supabase.rpc("panel_access", { p_org: org }).then(({ data, error }) => {
      if (!live) return;
      const value = error ? "ready" : String(data);
      if (value === "ready") panelReady.add(org);
      setAccess(value);
    });
    return () => { live = false; };
  }, [org]);
  if (!access) return <BrandLoader />;
  if (access === "setup") return <Navigate to={`/onboarding?org=${org}`} replace />;
  if (access === "pending") return <div className="sk-container section sk-stack"><h1>La liga aún se está configurando</h1>
    <p>Quien creó la organización debe terminar el alta y comprar al menos una categoría. Después podrás entrar al panel.</p>
    <PageLink className="sk-btn sk-btn--primary" to="/cuenta">Ir a Mi cuenta</PageLink></div>;
  return children;
}
