import { useActiveSlide } from "../components/useActiveSlide.ts";
import { Crest, ScoreRow, TeamLabel } from "../components/Scoreboard.tsx";
import { Trophy, FileText, Share2 } from "lucide-react";
import { useMemo, useState, type CSSProperties } from "react";
import { useParams, useSearchParams } from "react-router";
import { Alert, Badge, Card, EmptyState, Skeleton } from "@silkka/ui";
import { RulesList } from "../components/RulesList.tsx";
import { buildBracket, playoffRoundName, resolveRulebook } from "@silkka/shared";
import { type competitionView, fmtDate, loadLeague, portalSelection, readAll, type LeagueBundle, type PublicCompetition, type PublicMatch, type Scorer } from "../lib/league-data.ts";
import { supabase } from "../lib/supabase.ts";
import { MatchdayImages } from "../components/MatchdayImages.tsx";
import { RankingsPoster } from "../components/RankingsPoster.tsx";
import { MatchReportView } from "../components/MatchReportView.tsx";
import { loadPublicMatchReport } from "../lib/match-report.ts";
import { DirectoryView } from "../components/site/DirectoryView.tsx";
import { useAsync } from "../lib/useAsync.ts";
import "./league-portal.css";
import { BrandLoader } from "../components/BrandLoader.tsx";

type Tab = "tabla" | "rankings" | "liguilla" | "calendario" | "resultados" | "goleadores" | "jornada" | "equipos";
const TAB_LABEL: Record<Tab, string> = { tabla: "Tabla", rankings: "Rankings", liguilla: "Liguilla", calendario: "Calendario", resultados: "Resultados", goleadores: "Goleadores", jornada: "Imágenes", equipos: "Equipos" };

export function LeaguePortal() {
  const { org = "", league = "" } = useParams();
  const state = useAsync(() => loadLeague(org, league), [org, league]);
  const strip = useActiveSlide<HTMLElement>('[aria-selected="true"]');
  const [params, setParams] = useSearchParams();
  const [shareMessage, setShareMessage] = useState("");
  const [tab, setTab] = useState<Tab | null>(null);

  const selection = useMemo(() => state.data && portalSelection(state.data, params.get("torneo"), params.get("ver")), [state.data, params]);
  if (state.loading) return <BrandLoader />;
  if (state.error || !selection) return <div className="sk-container section"><Alert tone="danger">{state.error ?? "No disponible"}</Alert></div>;
  const { scoped: d, competition, category, view } = selection;
  const tabs: Tab[] = ["tabla", "rankings", ...(competition?.seeds ? ["liguilla" as const] : []), "calendario", "resultados", "goleadores", ...(competition ? ["jornada" as const] : []), "equipos"];
  const current: Tab = tab && tabs.includes(tab) ? tab : competition?.seeds ? "liguilla" : "tabla";
  const champion = competition?.champion ? d.teams.find((t) => t.id === competition.champion) : null;
  async function share() {
    setShareMessage("");
    try {
      if (navigator.share) await navigator.share({ title: d.league.name, url: window.location.href });
      else {
        await navigator.clipboard.writeText(window.location.href);
        setShareMessage("Enlace copiado.");
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setShareMessage("Copia el enlace desde la barra de direcciones.");
    }
  }

  return (
    <div className="league-portal">
      <section className="portal-hero" style={{
        "--portal-primary": d.org.primary_color,
        "--portal-secondary": d.org.secondary_color,
      } as CSSProperties}>
        <div className="sk-container">
          <div className="portal-org">{d.org.name}</div>
          <h1 className="sk-display portal-hero__title">{d.league.name}</h1>
          <div className="sk-row">
            <Badge>{d.league.modality === "rapido" ? "Fútbol rápido" : d.league.modality === "f7" ? "Fútbol 7" : "Fútbol 11"}</Badge>
            <Badge>{d.league.gender[0]?.toUpperCase() + d.league.gender.slice(1)}</Badge>
            <Badge>{d.teams.length} equipos</Badge>
            <button className="sk-btn sk-btn--ghost portal-share" onClick={() => void share()}><Share2 size={16} aria-hidden />Compartir</button>
            {shareMessage && <span role="status">{shareMessage}</span>}
          </div>
        </div>
      </section>

      <div className="sk-container section sk-stack">
        {d.competitions.length > 1 && <label className="portal-competition">
          <span className="sk-label">Torneo</span>
          <select className="sk-select" value={competition?.id ?? ""} onChange={(e) => { setParams({ torneo: e.target.value }, { replace: true }); setTab(null); }}>
            {d.competitions.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.season}</option>)}
          </select>
        </label>}
        {d.competitions.length === 1 && competition && <p className="sk-muted" style={{ margin: 0 }}>{competition.name} · {competition.season}</p>}
        {competition && competition.categories.length > 1 && <label className="portal-competition">
          <span className="sk-label">Categoría</span>
          <select className="sk-select" value={category?.id} onChange={(e) => {
            setParams({ torneo: competition.id, ver: e.target.value }, { replace: true });
            setTab(null);
          }}>
            {competition.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>}
        {competition && <details className="rules-details">
          <summary>Reglas</summary>
          <RulesList rules={resolveRulebook(d.league.modality, d.league.settings, competition.rules).rules} />
        </details>}
        {champion && <div className="portal-champion" role="status"><Trophy size={18} aria-hidden /> Campeón del {competition!.name}{category && ` · ${category.name}`}: <strong><TeamLabel team={champion} /></strong></div>}
        {d.announcements.map((a) => (
          <Card key={a.id} title={a.title}>
            {/* Texto plano: nunca se interpreta como HTML (protección XSS). */}
            <p style={{ margin: 0, whiteSpace: "pre-line" }}>{a.body}</p>
          </Card>
        ))}

        <nav ref={strip} className="tabs" aria-label="Secciones de la liga" role="tablist">
          {tabs.map((t, index) => (
            <button key={t} role="tab" id={`league-tab-${t}`} aria-controls="league-section" tabIndex={current === t ? 0 : -1}
              onKeyDown={(e) => {
                const next = e.key === "ArrowRight" ? (index + 1) % tabs.length
                  : e.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length
                  : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
                if (next === null) return;
                e.preventDefault();
                const target = tabs[next]!;
                setTab(target);
                document.getElementById(`league-tab-${target}`)?.focus();
              }} aria-selected={current === t} className={`tab ${current === t ? "tab--active" : ""}`} onClick={() => setTab(t)}>
              {TAB_LABEL[t]}
            </button>
          ))}
        </nav>

        <div role="tabpanel" id="league-section" aria-labelledby={`league-tab-${current}`} tabIndex={0}>
          {current === "tabla" && <StandingsTable d={d} rows={view.standings} competition={competition} />}
          {current === "rankings" && <RankingsPoster org={d.org.name ?? ""} teams={d.teams}
            title={[d.league.name, competition?.name, category?.name, competition?.season].filter(Boolean).join(" · ")} {...view} />}
          {current === "liguilla" && competition?.seeds && <PlayoffBracket d={d} competition={competition} matches={view.matches} />}
          {current === "calendario" && <Fixtures d={d} matches={view.matches} seeds={competition?.seeds?.length ?? 0} upcoming />}
          {current === "resultados" && <Fixtures d={d} matches={view.matches} seeds={competition?.seeds?.length ?? 0} />}
          {current === "goleadores" && <Scorers scorers={view.scorers} />}
          {current === "jornada" && competition && <MatchdayImages key={category?.id} d={d} competition={competition} />}
          {current === "equipos" && (
            <div className="sk-grid">
              {d.teams.map((t) => (
                <Card key={t.id}><div className="sk-row"><Crest team={t} /><strong>{t.name}</strong></div></Card>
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

function StandingsTable({ d, rows, competition }: { d: LeagueBundle; rows: ReturnType<typeof competitionView>["standings"]; competition: PublicCompetition | null }) {
  if (rows.every((r) => r.played === 0)) return <EmptyState title="Aún no hay partidos jugados">La tabla aparecerá con el primer resultado aprobado.</EmptyState>;
  const teams = new Map(d.teams.map((t) => [t.id, t]));
  const cut = competition?.seeds?.length ?? competition?.qualifiers ?? 0;
  return (
    <div className="sk-card sk-card--flush sk-table-wrap">
      <table className="sk-table portal-standings">
        <caption className="sk-visually-hidden">Tabla de posiciones</caption>
        <thead>
          <tr><th scope="col">#</th><th scope="col">Equipo</th><th scope="col" className="num" title="Jugados">PJ</th><th className="num" title="Ganados">G</th><th className="num" title="Empatados">E</th><th className="num" title="Perdidos">P</th><th className="num" title="Goles a favor">GF</th><th className="num" title="Goles en contra">GC</th><th className="num" title="Diferencia">DG</th><th className="num" title="Puntos">PTS</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr data-leader={r.position === 1 || undefined} key={r.teamId} className={r.position <= cut && !r.withdrawn ? "zone-top" : ""}>
              <td className="pos">{r.position}</td>
              <th scope="row" style={{ fontWeight: 600 }}><TeamLabel team={teams.get(r.teamId) ?? { name: r.teamName }} /> {r.withdrawn && <Badge tone="danger">Retirado</Badge>}</th>
              <td className="num">{r.played}</td><td className="num">{r.won}</td><td className="num">{r.drawn}</td><td className="num">{r.lost}</td>
              <td className="num">{r.goalsFor}</td><td className="num">{r.goalsAgainst}</td>
              <td className="num">{r.goalDifference > 0 ? `+${r.goalDifference}` : r.goalDifference}
                <small className="portal-goals">
                  <span aria-hidden>{r.goalsFor}:{r.goalsAgainst}</span>
                  <span className="sk-visually-hidden">Goles a favor: {r.goalsFor}. Goles en contra: {r.goalsAgainst}.</span>
                </small>
              </td>
              <td className="num"><strong>{r.points}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sk-help" style={{ padding: "8px 16px" }}>{cut > 0 ? `Franja de color: zona de liguilla (${cut} primeros). ` : ""}Fase regular. Solo cuentan resultados aprobados.</p>
    </div>
  );
}

function PlayoffBracket({ d, competition, matches }: { d: LeagueBundle; competition: PublicCompetition; matches: PublicMatch[] }) {
  const seeds = competition.seeds ?? [];
  const team = new Map(d.teams.map((t) => [t.id, t]));
  const plan = buildBracket(seeds);
  const rounds = [...new Set(plan.map((m) => m.round))];
  return <div className="bracket">
    {rounds.map((round) => <section key={round} className="bracket__round" aria-label={playoffRoundName(round, seeds.length)}>
      <h3>{playoffRoundName(round, seeds.length)}</h3>
      <ul className="plain-list sk-stack">
        {plan.filter((p) => p.round === round).map((p) => {
          if (round === 1 && p.isBye) return <li key={p.slot} className="sk-card bracket__match"><TeamLabel team={team.get(p.home ?? p.away ?? "")} /> <span className="sk-muted">pasa directo</span></li>;
          const m = matches.find((x) => x.playoff_round === round && x.playoff_slot === p.slot);
          if (!m) return <li key={p.slot} className="sk-card bracket__match sk-muted">Por definir</li>;
          return <li key={p.slot} className="bracket__match match-glass">
            <ScoreRow led variant="line" home={team.get(m.home_team_id) ?? { name: "Local" }} away={team.get(m.away_team_id) ?? { name: "Visitante" }}
              status={m.status} homeScore={m.home_score} awayScore={m.away_score} shootoutHome={m.shootout_home} shootoutAway={m.shootout_away}
              side={m.home_score == null ? fmtDate(m.scheduled_at, d.org.timezone) : undefined} />
          </li>;
        })}
      </ul>
    </section>)}
  </div>;
}

function Fixtures({ d, matches, seeds, upcoming }: { d: LeagueBundle; matches: PublicMatch[]; seeds: number; upcoming?: boolean }) {
  const team = new Map(d.teams.map((t) => [t.id, t]));
  const list = matches.filter((m) => (upcoming ? m.status === "scheduled" : m.status === "approved" || m.status === "forfeit"));
  const shown = upcoming ? list.slice(0, 30) : list.slice(-30).reverse();
  if (!shown.length) return <EmptyState title={upcoming ? "Sin partidos programados" : "Sin resultados todavía"} />;
  return (
    <div className="sk-stack">
      {shown.map((m) => (
        <article key={m.id} className="match-card match-glass">
          <ScoreRow led home={team.get(m.home_team_id) ?? { name: "Local" }} away={team.get(m.away_team_id) ?? { name: "Visitante" }}
            status={m.status} homeScore={upcoming ? null : m.home_score} awayScore={upcoming ? null : m.away_score} shootoutHome={m.shootout_home} shootoutAway={m.shootout_away}
            side={fmtDate(m.scheduled_at, d.org.timezone)}
            meta={<>{d.venues.get(m.venue_id ?? "") ?? "Sede por definir"}{m.field_number && ` · Cancha ${m.field_number}`} · {m.playoff_round ? `Liguilla · ${playoffRoundName(m.playoff_round, seeds)}` : `Jornada ${m.round}`}{m.stage?.startsWith("group_") && ` · Grupo ${m.stage.slice(6)}`}</>} />
          {!upcoming && <PortalMatchReport d={d} m={m} stage={m.playoff_round ? `Liguilla · ${playoffRoundName(m.playoff_round, seeds)}` : undefined} />}
        </article>
      ))}
    </div>
  );
}

function PortalMatchReport({ d, m, stage }: { d: LeagueBundle; m: PublicMatch; stage?: string }) {
  const [open, setOpen] = useState(false);
  const label = `${d.teams.find((t) => t.id === m.home_team_id)?.name ?? "Local"} contra ${d.teams.find((t) => t.id === m.away_team_id)?.name ?? "Visitante"}`;
  return <>
    <button type="button" className="stage-round-button match-card__more" aria-expanded={open} aria-controls={open ? `resumen-${m.id}` : undefined}
      onClick={() => setOpen(!open)}><FileText size={15} aria-hidden />{open ? "Ocultar resumen" : <>Ver resumen <span aria-hidden>→</span></>}<span className="sk-visually-hidden">: {label}</span></button>
    {open && <div id={`resumen-${m.id}`}><PortalReportBody d={d} m={m} stage={stage} /></div>}
  </>;
}

function PortalReportBody({ d, m, stage }: { d: LeagueBundle; m: PublicMatch; stage?: string }) {
  const state = useAsync(() => loadPublicMatchReport(d, m), [d, m]);
  if (state.loading) return <BrandLoader />;
  if (state.error || !state.data) return <Alert tone="danger">{state.error ?? "No disponible"}</Alert>;
  return <MatchReportView report={state.data} timezone={d.org.timezone} stage={stage} compact />;
}

function Scorers({ scorers }: { scorers: Scorer[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!scorers.length) return <EmptyState title="Sin goles registrados" />;
  return (
    <div className="sk-card sk-card--flush sk-table-wrap">
      <table className="sk-table">
        <caption className="sk-visually-hidden">Tabla de goleadores</caption>
        <thead><tr><th>#</th><th>Jugador</th><th>Equipo</th><th className="num">Goles</th><th className="num">Asist.</th></tr></thead>
        <tbody>
          {scorers.map((s, i) => [
            <tr key={s.playerId}><td className="pos">{i + 1}</td>
              <th scope="row" style={{ fontWeight: 600 }}>
                <button type="button" className="scorer-name" aria-expanded={open === s.playerId} aria-controls={open === s.playerId ? `historial-${s.playerId}` : undefined}
                  onClick={() => setOpen(open === s.playerId ? null : s.playerId)}>{s.name}<span className="sk-visually-hidden">: ver goles por torneo</span></button>
              </th>
              <td>{s.team}</td><td className="num"><strong>{s.goals}</strong></td><td className="num">{s.assists}</td></tr>,
            open === s.playerId && <tr key={`${s.playerId}-historial`} id={`historial-${s.playerId}`} className="scorer-history-row">
              <td colSpan={5}><ScorerHistory playerId={s.playerId} name={s.name} /></td></tr>,
          ])}
        </tbody>
      </table>
    </div>
  );
}

/** Goles por torneo de la misma persona en esta organización (solo torneos públicos). */
function ScorerHistory({ playerId, name }: { playerId: string; name: string }) {
  const state = useAsync(async () => {
    const { data, error } = await supabase.rpc("public_player_history", { p_player: playerId });
    if (error) throw new Error("No pudimos cargar su historial.");
    return data ?? [];
  }, [playerId]);
  if (state.loading) return <Skeleton lines={2} />;
  if (state.error || !state.data) return <p className="sk-muted">{state.error}</p>;
  return <div className="scorer-history">
    <strong>Goles de {name} por torneo</strong>
    <ul className="plain-list">
      {state.data.map((row) => <li key={`${row.competition_id}-${row.team_name}`}>
        <span>{row.competition_name} <span className="sk-muted">· {row.league_name} · {row.team_name}</span></span>
        <span className="num"><strong>{row.goals}</strong> {row.goals === 1 ? "gol" : "goles"} <span className="sk-muted">en {row.played} PJ</span></span>
      </li>)}
    </ul>
  </div>;
}

export function Directory() {
  const state = useAsync(async () => {
    const [orgs, leagues, seasons, categories] = await Promise.all([
      readAll((from, to) => supabase.from("public_organizations").select("id, slug, name, city").order("id").range(from, to)),
      readAll((from, to) => supabase.from("leagues").select("id, slug, name, organization_id, city")
        .eq("is_public", true).eq("status", "active").order("name").order("id").range(from, to)),
      readAll((from, to) => supabase.from("seasons").select("league_id, competitions(id)").order("id").range(from, to)),
      readAll((from, to) => supabase.from("public_category_results").select("competition_id, category_name")
        .order("category_name").order("category_id").range(from, to)),
    ]);
    const organizations = new Map(orgs.map((org) => [org.id, org]));
    const tournamentLeague = new Map(seasons.flatMap((season) =>
      season.competitions.map((competition) => [competition.id, season.league_id] as const)));
    const names = new Map<string, Set<string>>();
    for (const category of categories) {
      const id = tournamentLeague.get(category.competition_id);
      if (!id) continue;
      if (!names.has(id)) names.set(id, new Set());
      names.get(id)!.add(category.category_name);
    }
    return leagues.flatMap((league) => {
      const org = organizations.get(league.organization_id);
      return org ? [{
        name: league.name, to: `/l/${org.slug}/${league.slug}`, organization: org.name,
        city: league.city || org.city, categories: Array.from(names.get(league.id) ?? []),
      }] : [];
    });
  }, []);
  return <DirectoryView rows={state.data} loading={state.loading} error={state.error} />;
}
