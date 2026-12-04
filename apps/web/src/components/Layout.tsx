import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { Brand } from "@silkka/ui";
import { useSession } from "../lib/session.tsx";
import { supabase, supabaseConfigured } from "../lib/supabase.ts";

export function Layout() {
  const { session, isPlatformAdmin, isReferee, memberships } = useSession();
  const nav = useNavigate();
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
            {memberships.length > 0 && <NavLink to="/panel">Mi panel</NavLink>}
            {isReferee && <NavLink to="/arbitro">Arbitraje</NavLink>}
            {isPlatformAdmin && <NavLink to="/admin">Superadmin</NavLink>}
            {session ? (
              <button className="sk-btn sk-btn--ghost" onClick={async () => { await supabase.auth.signOut(); nav("/"); }}>Salir</button>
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
      <main id="main" className="app-main">
        <Outlet />
      </main>
      <footer className="app-footer">
        <div className="sk-container sk-row" style={{ justifyContent: "space-between" }}>
          <span className="sk-muted">© {new Date().getFullYear()} Silkka Sports. Entorno de desarrollo — datos ficticios.</span>
          <Link className="sk-muted" to="/player-plus">Player Plus</Link>
          <span className="sk-muted">v0.1.0</span>
        </div>
      </footer>
    </>
  );
}

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { session, loading } = useSession();
  if (loading) return <div className="sk-container"><p className="sk-muted">Cargando…</p></div>;
  if (!session) return <div className="sk-container sk-stack"><p>Necesitas iniciar sesión.</p><Link className="sk-btn sk-btn--primary" to="/entrar">Entrar</Link></div>;
  return <>{children}</>;
}
