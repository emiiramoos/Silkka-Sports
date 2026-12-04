import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { Brand } from "@silkka/ui";
import { useSession } from "../lib/session.tsx";
import { clearInvitation, clearPlan } from "../lib/account-flow.ts";
import { LegalGate, LegalLinks } from "../pages/Legal.tsx";
import { supabase, supabaseConfigured } from "../lib/supabase.ts";

export function Layout() {
  const { session, isPlatformAdmin, isReferee, memberships } = useSession();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const accountPage = /^\/(?:entrar|inicio|onboarding|cuenta|invitacion|recuperar|restablecer|legal)(?:\/|$)/.test(pathname);
  return (
    <>
      <a href="#main" className="sk-visually-hidden">Saltar al contenido</a>
      <header className="app-header">
        <div className="sk-container app-header__inner">
          <Brand />
          <nav aria-label="Principal" className="app-nav">
            {!session && <a className="app-nav__link" href="/#producto">Producto</a>}
            {!session && <a className="app-nav__link" href="/#precios">Planes</a>}
            <NavLink className="app-nav__link" to="/ligas">Ligas</NavLink>
            <NavLink className="app-nav__link" to="/tienda">Tienda</NavLink>
            <NavLink className="app-nav__link" to="/player-plus">Player Plus</NavLink>
            {memberships.length > 0 && <NavLink className="app-nav__link" to="/inicio">Mi panel</NavLink>}
            {isReferee && <NavLink className="app-nav__link" to="/arbitro">Arbitraje</NavLink>}
            {isPlatformAdmin && <NavLink className="app-nav__link" to="/admin">Superadmin</NavLink>}
            {session ? (
              <>
                <NavLink className="sk-btn sk-btn--ghost" to="/cuenta">Mi cuenta</NavLink>
                <button className="sk-btn sk-btn--ghost" onClick={async () => {
                  await supabase.auth.signOut({ scope: "local" });
                  clearInvitation();
                  clearPlan();
                  nav("/");
                }}>Salir</button>
              </>
            ) : (
              <>
                <Link className="sk-btn app-nav__login" to="/entrar" aria-label="Iniciar sesión"><span className="app-nav__long">Iniciar sesión</span><span className="app-nav__short" aria-hidden="true">Entrar</span></Link>
                <Link className="sk-btn sk-btn--accent" to="/entrar?modo=registro">Crear cuenta</Link>
              </>
            )}
          </nav>
        </div>
      </header>
      {!supabaseConfigured && (
        <div className="sk-container" style={{ marginTop: 16 }}>
          <div className="sk-alert sk-alert--warning">Falta configurar <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> en <code>apps/web/.env.local</code>. Ver README.</div>
        </div>
      )}
      <main id="main" className={accountPage ? "app-main account-theme" : "app-main"}>
        <Outlet />
      </main>
      <footer className="app-footer">
        <div className="sk-container sk-row" style={{ justifyContent: "space-between" }}>
          <span className="sk-muted">© {new Date().getFullYear()} Silkka Sports. Entorno de desarrollo — datos ficticios.</span>
          <LegalLinks />
        </div>
      </footer>
    </>
  );
}

export function RequireAuth({ children, organizer = false }: { children: React.ReactNode; organizer?: boolean }) {
  const { session, loading } = useSession();
  const location = useLocation();
  if (loading) return <div className="sk-container"><p className="sk-muted">Cargando…</p></div>;
  if (!session) return <div className="sk-container sk-stack"><p>Necesitas iniciar sesión.</p><Link className="sk-btn sk-btn--primary" to="/entrar">Entrar</Link></div>;
  return <LegalGate key={location.pathname} organizer={organizer}>{children}</LegalGate>;
}
