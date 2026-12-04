import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { Menu, X } from "lucide-react";
import { accountDestination, ROLE_LABELS } from "@silkka/shared";
import { Brand } from "@silkka/ui";
import { useSession } from "../lib/session.tsx";
import { clearInvitation, clearPlan } from "../lib/account-flow.ts";
import { LegalGate, legalPages } from "../pages/Legal.tsx";
import { supabase, supabaseConfigured } from "../lib/supabase.ts";

const PUBLIC_LINKS = [
  ["/", "Inicio"], ["/como-funciona", "Cómo funciona"], ["/precios", "Precios"],
  ["/tienda", "Tienda"], ["/player-plus", "Player Plus"], ["/nosotros", "Nosotros"], ["/contacto", "Contacto"],
] as const;

export function Layout() {
  const { session, isPlatformAdmin, isReferee, memberships } = useSession();
  const nav = useNavigate();
  const { pathname, search, hash, key } = useLocation();
  const menu = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const inApp = Boolean(session) && (/^\/(?:inicio|cuenta|onboarding|panel|arbitro|admin)(?:\/|$)/.test(pathname)
    || (pathname === "/player-plus" && search === "?app=1"));
  const destination = accountDestination(isPlatformAdmin, memberships, isReferee);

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

  useEffect(() => {
    if (!hash || pathname === "/invitacion") {
      window.scrollTo(0, 0);
      return;
    }
    document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [pathname, hash]);

  const links: ReadonlyArray<readonly [string, string]> = inApp ? [
    ["/inicio", "Inicio"],
    ...(memberships.some((item) => item.roles.some((role) => role !== "player" && role !== "referee")) ? [["/panel", "Organizaciones"] as const] : []),
    ...(isReferee ? [["/arbitro", "Arbitraje"] as const] : []),
    ...(memberships.some((item) => item.roles.includes("player")) ? [["/player-plus?app=1", "Player Plus"] as const] : []),
    ...(isPlatformAdmin ? [["/admin", "Superadmin"] as const] : []),
    ["/tienda", "Tienda"],
  ] : PUBLIC_LINKS;

  async function signOut() {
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
  </> : session ? <Link className="sk-btn sk-btn--accent" to="/inicio">Ir a mi app</Link> : <>
    <Link className="sk-btn sk-btn--ghost" to="/entrar">Iniciar sesión</Link>
    <Link className="sk-btn sk-btn--accent" to="/entrar?modo=registro">Crear cuenta</Link>
  </>;
  const navLinks = links.map(([to, label]) => <NavLink key={to} end={to === "/" || to === "/inicio"} to={to} onClick={() => { if (menu.current?.open) closeMenu(); }}>{label}</NavLink>);

  return <>
    <a href="#main" className="app-skip">Saltar al contenido</a>
    <header className="app-header">
      <div className="sk-container app-header__inner">
        <Brand href={inApp ? "/inicio" : "/"} />
        <nav aria-label={inApp ? "Aplicación" : "Principal"} className="app-nav">{navLinks}</nav>
        <div className="app-header__actions" data-app={inApp}>{accountLinks}</div>
        <button ref={trigger} className="sk-btn sk-btn--ghost app-menu-toggle" aria-label="Abrir menú"
          aria-controls="site-menu" aria-expanded={open} onClick={() => {
            menu.current?.showModal();
            menu.current?.querySelector("button")?.focus();
            setOpen(true);
          }}><Menu size={21} aria-hidden /></button>
      </div>
      {inApp && destination.kind === "select" && <div className="sk-container app-context">
        <label htmlFor="app-context">Organización y rol</label>
        <select id="app-context" className="sk-select" value="" onChange={(event) => {
          const choice = destination.choices[Number(event.target.value)];
          if (choice) nav(choice.path === "/player-plus" ? "/player-plus?app=1" : choice.path);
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
        <nav aria-label={inApp ? "Aplicación móvil" : "Principal móvil"}>{navLinks}</nav>
        {!inApp && !session && <Link className="sk-btn sk-btn--accent" to="/entrar?modo=registro" onClick={closeMenu}>Crear cuenta</Link>}
        {inApp && <>
          <Link className="sk-btn sk-btn--ghost" to="/" onClick={closeMenu}>Sitio público</Link>
          <button className="sk-btn sk-btn--ghost app-menu__signout" onClick={() => { closeMenu(); void signOut(); }}>Salir</button>
        </>}
      </div>
    </dialog>
    {!supabaseConfigured && <div className="sk-container" style={{ marginTop: 16 }}>
      <div className="sk-alert sk-alert--warning">Falta configurar <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> en <code>apps/web/.env.local</code>. Ver README.</div>
    </div>}
    <main id="main" className="app-main" tabIndex={-1}><Outlet /></main>
    {inApp ? <footer className="app-footer"><div className="sk-container sk-row app-footer__app">
      <Link to="/">Sitio público</Link>
      <nav aria-label="Documentos legales" className="sk-row">
        <Link to="/legal/privacidad">Aviso de privacidad</Link>
        <Link to="/legal/terminos">Términos para organizadores</Link>
        <Link to="/legal/terminos-usuarios">Términos de uso</Link>
      </nav>
      <span>© Silkka Sports</span>
    </div></footer> : <footer className="app-footer">
      <div className="sk-container">
        <div className="app-footer__grid">
          <div><Brand /><p>Gestión de ligas de fútbol.</p></div>
          <nav aria-label="Producto"><strong>Producto</strong><Link to="/como-funciona">Cómo funciona</Link><Link to="/precios">Precios</Link><Link to="/ligas">Ligas</Link><Link to="/player-plus">Player Plus</Link></nav>
          <nav aria-label="Empresa"><strong>Empresa</strong><Link to="/nosotros">Nosotros</Link><Link to="/tienda">Tienda</Link></nav>
          <nav aria-label="Legal"><strong>Legal</strong>{Object.values(legalPages).map(({ path, label }) => <Link key={path} to={path}>{label}</Link>)}</nav>
          <nav aria-label="Contacto"><strong>Contacto</strong><Link to="/contacto">Escríbenos</Link></nav>
        </div>
        <p className="app-footer__copy">© Silkka Sports</p>
      </div>
    </footer>}
  </>;
}

export function RequireAuth({ children, organizer = false }: { children: React.ReactNode; organizer?: boolean }) {
  const { session, loading } = useSession();
  const location = useLocation();
  if (loading) return <div className="sk-container"><p className="sk-muted">Cargando…</p></div>;
  if (!session) return <div className="sk-container sk-stack"><p>Necesitas iniciar sesión.</p><Link className="sk-btn sk-btn--primary" to="/entrar">Entrar</Link></div>;
  return <LegalGate key={location.pathname} organizer={organizer}>{children}</LegalGate>;
}
