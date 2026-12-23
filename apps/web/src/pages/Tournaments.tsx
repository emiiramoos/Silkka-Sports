import { BackLink } from "../components/BackLink.tsx";
import { loadLetters } from "../components/TournamentLetters.tsx";
import { shortDate, expiredOn } from "../lib/tournament-term.ts";
import { Link, useParams, useSearchParams } from "react-router";
import { Alert, Card } from "@silkka/ui";
import { categoryIndex, LicenseStatus } from "../components/TournamentCategories.tsx";
import { readAll } from "../lib/league-data.ts";
import { supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { RankingView } from "./Tournament.tsx";
import { ExampleRankings } from "../components/ExampleRankings.tsx";
import "./tournaments.css";
import { BrandLoader } from "../components/BrandLoader.tsx";

async function directory(org: string) {
  if (import.meta.env.VITE_PREVIEW === "1") {
    const demo = (await import("../preview/data.ts")).dashboard(org);
    return { org, events: demo.competitions.map((c) => ({ ...c, dates: "", blocked: false, expired: false, ended: c.phase === "Terminado", league: demo.leagues[0]?.name })),
      categories: demo.competitions.map((c) => ({ id: c.id, competition_id: c.id, name: "Libre", paid_at: "demo", blocked: false, ids: { size: demo.teams } })) };
  }
  const [events, categories, terms, letters, organization] = await Promise.all([
    readAll((a, b) => supabase.from("competitions")
      .select("id,name,starts_on,ends_on,status,finished_at,champion_team_id,season:seasons!competitions_organization_id_season_id_fkey(name,league:leagues!seasons_organization_id_league_id_fkey(name))")
      .eq("organization_id", org).order("created_at", { ascending: false }).order("id").range(a, b)),
    categoryIndex(org), supabase.rpc("tournament_terms", { p_org: org }).then(must),
    loadLetters(org), supabase.from("organizations").select("timezone").eq("id", org).single().then(must),
  ]);
  if (!terms.length) throw new Error("Necesitas permiso de Deporte para consultar los torneos.");
  const disabled = new Set(letters.map((l) => l.category_id ?? l.competition_id));
  return { org, categories: categories.map((c) => ({ ...c, blocked: disabled.has(c.id) })), events: events.map((c) => ({ id: c.id, name: c.name, league: c.season?.league?.name,
    season: c.season?.name, dates: shortDate(c.starts_on) + " al " + shortDate(c.ends_on),
    expired: expiredOn(c.ends_on, organization.timezone), blocked: disabled.has(c.id), ended: c.status !== "active" || !!c.finished_at || !!c.champion_team_id })) };
}

export function Tournaments({ rankings = false }: { rankings?: boolean }) {
  const { orgId = "" } = useParams();
  const [params, change] = useSearchParams();
  const state = useAsync(() => directory(orgId), [orgId]);
  const base = `/panel/${orgId}`;
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (state.data?.org !== orgId) return <BrandLoader />;
  const { events, categories } = state.data;
  const active = events.filter((c) => !c.ended && !c.blocked && !c.expired);
  const frozen = events.filter((c) => !c.ended && (c.blocked || c.expired));
  const ended = events.filter((c) => c.ended);
  const current = events.find((c) => c.id === params.get("torneo")) ?? active[0] ?? frozen[0] ?? ended[0];
  const cards = (rows: typeof active) => rows.map((c) => {
    const groups = categories.filter((g) => g.competition_id === c.id);
    return <Card key={c.id} title={c.name} className="tournament-tile">
      <p className="sk-muted">{c.league} · {c.season}</p>
      {c.dates && <p>{c.dates}</p>}
      {c.blocked ? <p>Torneo deshabilitado por Silkka</p> : c.expired && <p>Solo lectura por vencimiento</p>}
      {!groups.length && <p>Sin categorías</p>}
      {groups.map((g) => <div key={g.id} className="slot-line"><strong>{g.name}</strong>
        <LicenseStatus blocked={c.blocked || g.blocked} expired={c.expired} paid={!!g.paid_at} count={g.ids.size} /></div>)}
      <div className="sk-row"><Link className="sk-btn sk-btn--accent" to={`${base}/torneos/${c.id}`}>Abrir torneo</Link>
        <Link className="sk-btn sk-btn--ghost" to={`${base}/rankings?torneo=${c.id}`}>Rankings</Link></div>
    </Card>;
  });
  return <div className="sk-container section sk-stack tournament-index">
    <BackLink fallback={`/panel/${orgId}`} />
    <header className="slot-line"><h1>{rankings ? "Rankings" : "Torneos"}</h1>
      <Link className="sk-btn sk-btn--accent" to={`${base}/torneos/nuevo`}>Armar torneo</Link></header>
    {rankings ? current ? <>
      <label className="sk-label">Torneo<select className="sk-select" value={current.id} onChange={(e) => change({ torneo: e.target.value })}>
        {[...active, ...frozen, ...ended].map((c) => <option key={c.id} value={c.id}>{c.name} · {c.league} · {c.season}{c.ended ? " · Terminado" : c.blocked || c.expired ? " · Solo lectura" : ""}</option>)}
      </select></label>
      {import.meta.env.VITE_PREVIEW === "1" ? <ExampleRankings title={current.name} /> :
        <RankingView key={current.id} orgId={orgId} competitionId={current.id} />}
    </> : <p>Aún no hay torneos.</p> : <>
      <h2>En curso ({active.length})</h2>
      {active.length ? <div className="tournament-grid">{cards(active)}</div> : <p>No hay torneos en curso.</p>}
      {!!frozen.length && <><h2>Solo lectura ({frozen.length})</h2><div className="tournament-grid">{cards(frozen)}</div></>}
      {!!ended.length && <details><summary>Terminados y archivados ({ended.length})</summary><div className="tournament-grid">{cards(ended)}</div></details>}
    </>}
  </div>;
}
