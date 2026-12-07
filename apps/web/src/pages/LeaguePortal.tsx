import { useState, type CSSProperties } from "react";
import { Link, useParams } from "react-router";
import { Alert, Badge, Card, EmptyState, Skeleton } from "@silkka/ui";
import { fmtDate, loadLeague, type LeagueBundle } from "../lib/league-data.ts";
import { supabase } from "../lib/supabase.ts";
import { useAsync } from "../lib/useAsync.ts";

type Tab = "tabla" | "calendario" | "resultados" | "goleadores" | "equipos";

export function LeaguePortal() {
  const { org = "", league = "" } = useParams();
  const state = useAsync(() => loadLeague(org, league), [org, league]);
  const [tab, setTab] = useState<Tab>("tabla");

  if (state.loading) return <div className="sk-container section"><Skeleton lines={8} /></div>;
  if (state.error || !state.data) return <div className="sk-container section"><Alert tone="danger">{state.error ?? "No disponible"}</Alert></div>;
  const d = state.data;
  const theme = { "--org-primary": d.org.primary_color, "--org-accent": d.org.secondary_color } as CSSProperties;
  const share = typeof window !== "undefined" ? window.location.href : "";

  return (
    <div style={theme}>
      <section className="portal-hero">
        <div className="sk-container">
          <h1 className="sk-display portal-hero__title">{d.league.name}</h1>
          <div className="sk-row">
            <Badge>{d.org.name}</Badge>
            <Badge>{d.league.modality === "f7" ? "Fútbol 7" : "Fútbol 11"}</Badge>
            <Badge>{d.league.gender[0]?.toUpperCase() + d.league.gender.slice(1)}</Badge>
            <Badge>{d.teams.length} equipos</Badge>
            <button className="sk-btn sk-btn--ghost portal-share" onClick={() => navigator.share ? navigator.share({ title: d.league.name, url: share }) : navigator.clipboard.writeText(share)}>Compartir</button>
          </div>
        </div>
      </section>

      <div className="sk-container section sk-stack">
        {d.announcements.map((a) => (
          <Card key={a.id} title={a.title}>
            {/* Texto plano: nunca se interpreta como HTML (protección XSS). */}
            <p style={{ margin: 0, whiteSpace: "pre-line" }}>{a.body}</p>
          </Card>
        ))}

        <nav className="tabs" aria-label="Secciones de la liga" role="tablist">
          {(["tabla", "calendario", "resultados", "goleadores", "equipos"] as Tab[]).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={`tab ${tab === t ? "tab--active" : ""}`} onClick={() => setTab(t)}>
              {t[0]?.toUpperCase() + t.slice(1)}
            </button>
          ))}
        </nav>

        <div role="tabpanel">
          {tab === "tabla" && <StandingsTable d={d} />}
          {tab === "calendario" && <Fixtures d={d} upcoming />}
          {tab === "resultados" && <Fixtures d={d} />}
          {tab === "goleadores" && <Scorers d={d} />}
          {tab === "equipos" && (
            <div className="sk-grid">
              {d.teams.map((t) => (
                <Card key={t.id}><div className="sk-row"><span className="team-dot" style={{ background: t.primary_color ?? "#999" }} aria-hidden="true" /><strong>{t.name}</strong></div></Card>
              ))}
            </div>
          )}
        </div>

        {d.sponsors.length > 0 && (
          <Card title="Patrocinadores">
            <div className="sk-row">{d.sponsors.map((s) => <Badge key={s.id as string}>{s.name}</Badge>)}</div>
          </Card>
        )}
      </div>
    </div>
  );
}

function StandingsTable({ d }: { d: LeagueBundle }) {
  if (d.standings.every((r) => r.played === 0)) return <EmptyState title="Aún no hay partidos jugados">La tabla aparecerá con el primer resultado aprobado.</EmptyState>;
  return (
    <div className="sk-card sk-card--flush sk-table-wrap">
      <table className="sk-table">
        <caption className="sk-visually-hidden">Tabla de posiciones</caption>
        <thead>
          <tr><th scope="col">#</th><th scope="col">Equipo</th><th scope="col" className="num" title="Jugados">PJ</th><th className="num" title="Ganados">G</th><th className="num" title="Empatados">E</th><th className="num" title="Perdidos">P</th><th className="num" title="Goles a favor">GF</th><th className="num" title="Goles en contra">GC</th><th className="num" title="Diferencia">DG</th><th className="num" title="Puntos">PTS</th></tr>
        </thead>
        <tbody>
          {d.standings.map((r) => (
            <tr key={r.teamId} className={r.position <= 8 && !r.withdrawn ? "zone-top" : ""}>
              <td className="pos">{r.position}</td>
              <th scope="row" style={{ fontWeight: 600 }}>{r.teamName} {r.withdrawn && <Badge tone="danger">Retirado</Badge>}</th>
              <td className="num">{r.played}</td><td className="num">{r.won}</td><td className="num">{r.drawn}</td><td className="num">{r.lost}</td>
              <td className="num">{r.goalsFor}</td><td className="num">{r.goalsAgainst}</td><td className="num">{r.goalDifference > 0 ? `+${r.goalDifference}` : r.goalDifference}</td>
              <td className="num"><strong>{r.points}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sk-help" style={{ padding: "8px 16px" }}>Franja de color: zona de liguilla (8 primeros). Solo cuentan resultados aprobados.</p>
    </div>
  );
}

function Fixtures({ d, upcoming }: { d: LeagueBundle; upcoming?: boolean }) {
  const team = new Map(d.teams.map((t) => [t.id, t.name]));
  const list = d.matches.filter((m) => (upcoming ? m.status === "scheduled" : m.status === "approved" || m.status === "forfeit"));
  const shown = upcoming ? list.slice(0, 30) : list.slice(-30).reverse();
  if (!shown.length) return <EmptyState title={upcoming ? "Sin partidos programados" : "Sin resultados todavía"} />;
  return (
    <div className="sk-stack">
      {shown.map((m) => (
        <article key={m.id} className="sk-card match-card">
          <p className="sk-meta" style={{ margin: 0 }}>Jornada {m.round}{m.stage?.startsWith("group_") && ` · Grupo ${m.stage.slice(6)}`} · {fmtDate(m.scheduled_at, d.org.timezone)} · {d.venues.get(m.venue_id ?? "") ?? "Sede por definir"}{m.field_number && ` · Cancha ${m.field_number}`}</p>
          <div className="sk-score">
            <span className="match-card__team">{team.get(m.home_team_id)}</span>
            <span className="sk-score__value">{upcoming ? "vs" : `${m.home_score} – ${m.away_score}`}</span>
            <span className="match-card__team match-card__team--away">{team.get(m.away_team_id)}</span>
          </div>
        </article>
      ))}
    </div>
  );
}

function Scorers({ d }: { d: LeagueBundle }) {
  if (!d.scorers.length) return <EmptyState title="Sin goles registrados" />;
  return (
    <div className="sk-card sk-card--flush sk-table-wrap">
      <table className="sk-table">
        <caption className="sk-visually-hidden">Tabla de goleadores</caption>
        <thead><tr><th>#</th><th>Jugador</th><th>Equipo</th><th className="num">Goles</th><th className="num">Asist.</th></tr></thead>
        <tbody>
          {d.scorers.map((s, i) => (
            <tr key={s.playerId}><td className="pos">{i + 1}</td><th scope="row" style={{ fontWeight: 600 }}>{s.name}</th><td>{s.team}</td><td className="num"><strong>{s.goals}</strong></td><td className="num">{s.assists}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Directory() {
  const state = useAsync(async () => {
    const [orgs, leagues] = await Promise.all([
      supabase.from("public_organizations").select("*"),
      supabase.from("leagues").select("id, slug, name, organization_id, modality, gender"),
    ]);
    if (orgs.error) throw new Error(orgs.error.message);
    if (leagues.error) throw new Error(leagues.error.message);
    return (orgs.data ?? []).map((o) => ({ ...o, leagues: (leagues.data ?? []).filter((l) => l.organization_id === o.id) }));
  }, []);
  return (
    <div className="sk-container section sk-stack">
      <h1 className="sk-display" style={{ fontSize: "var(--sk-text-3xl)", margin: 0 }}>Descubre ligas</h1>
      {state.loading ? <Skeleton /> : state.error ? <Alert tone="danger">{state.error}</Alert> : !state.data?.length ? <EmptyState title="Aún no hay ligas públicas" /> : (
        <div className="sk-grid">
          {state.data.map((o) => (
            <Card key={o.id as string} title={o.name}>
              <p className="sk-muted" style={{ marginTop: 0 }}>{o.city}</p>
              <ul className="plain-list">
                {o.leagues.map((l) => <li key={l.id}><Link to={`/l/${o.slug}/${l.slug}`}>{l.name}</Link></li>)}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
