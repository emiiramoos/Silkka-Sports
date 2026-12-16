import { BackLink } from "../components/BackLink.tsx";
import { LetterView, loadLetters } from "../components/TournamentLetters.tsx";
import { expiredOn, shortDate } from "../lib/tournament-term.ts";
import { Crest, ScoreRow, TeamLabel, type CrestTeam, type BoardStatus } from "../components/Scoreboard.tsx";
import { Trophy } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { ChoiceStrip } from "../components/TournamentFilters.tsx";
import { Alert, Badge, Button, Card, EmptyState, Skeleton } from "@silkka/ui";
import {
  DEFAULT_STANDINGS_CONFIG, buildBracket, computeStandings, playoffRoundName, playoffWinner, qualifiers,
  type MatchResult, type StandingRow, type StandingsConfig,
} from "@silkka/shared";
import { fmtDate, readAll } from "../lib/league-data.ts";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { TournamentCategories } from "../components/TournamentCategories.tsx";
import { TournamentRankings } from "../components/TournamentRankings.tsx";
import "./players.css";
import "./tournaments.css";

async function coverUrl(org: string, competition: string) {
  const folder = `${org}/${competition}`;
  const bucket = supabase.storage.from("tournament-covers");
  const files = await bucket.list(folder, { limit: 1 });
  if (!files.data?.length) return null;
  return (await bucket.createSignedUrl(`${folder}/cover`, 600)).data?.signedUrl ?? null;
}

interface TournamentMatch {
  id: string; round: number; status: BoardStatus; scheduled_at: string | null; home_team_id: string; away_team_id: string;
  home_score: number | null; away_score: number | null; playoff_round: number | null; playoff_slot: number | null;
  shootout_home: number | null; shootout_away: number | null; referee_id: string | null; category_id: string | null;
}

const OPEN = ["scheduled", "in_progress", "submitted", "suspended"];

async function load(orgId: string, competitionId: string) {
  const competition = must(await supabase.from("competitions")
    .select("id, name, starts_on, ends_on, format, rules, status, playoff_seeds, champion_team_id, finished_at, season:seasons!competitions_organization_id_season_id_fkey(name, league_id)")
    .eq("organization_id", orgId).eq("id", competitionId).single());
  const leagueId = competition.season?.league_id ?? "";
  const [org, league, teams, matches, permissions, cover, letters, directory] = await Promise.all([
    supabase.from("organizations").select("name, timezone").eq("id", orgId).single().then(must),
    supabase.from("leagues").select("name, slug, is_public, settings").eq("id", leagueId).single().then(must),
    supabase.from("teams").select("id, name, status, logo_path").eq("organization_id", orgId).eq("league_id", leagueId).order("name").then(must),
    readAll((a, b) => supabase.from("matches").select("id, round, status, scheduled_at, home_team_id, away_team_id, home_score, away_score, playoff_round, playoff_slot, shootout_home, shootout_away, referee_id, category_id")
      .eq("organization_id", orgId).eq("competition_id", competitionId).order("round").order("id").range(a, b)),
    supabase.rpc("my_permissions", { p_org: orgId }).then(must),
    coverUrl(orgId, competitionId), loadLetters(orgId, competitionId),
    readAll((a, b) => supabase.rpc("competition_directory", { p_org: orgId }).eq("competition_id", competitionId)
      .order("category_id").range(a, b)),
  ]);
  const categories = directory.flatMap((d) => d.category_id ? [{ id: d.category_id, name: d.category_name ?? "Categoría",
    seeds: d.playoff_seeds, champion: d.champion_team_id, finishedAt: d.finished_at }] : [])
    .sort((a, b) => a.name.localeCompare(b.name, "es-MX"));
  const frozen = letters.length ? await readAll((a, b) => supabase.rpc("readonly_matches", { p_org: orgId })
    .order("match_id").range(a, b)) : [];
  return { orgId, cover, letters, categories, readOnly: new Set(frozen.map((m) => m.match_id)), competition, org, league, teams, matches: matches as TournamentMatch[], canManage: permissions.includes("sports.manage") };
}

export function Tournament() {
  const { orgId = "", competitionId = "" } = useParams();
  const state = useAsync(() => load(orgId, competitionId), [orgId, competitionId]);
  if (state.error) return <div className="sk-container section"><Alert tone="danger">{state.error}</Alert></div>;
  if (state.data?.orgId !== orgId || state.data.competition.id !== competitionId) return <div className="sk-container section"><Skeleton lines={8} /></div>;
  return <TournamentView key={competitionId} data={state.data} orgId={orgId} reload={state.reload} />;
}

function tournamentStats({ matches, competition, teams, league }: Awaited<ReturnType<typeof load>>) {
  const regular = matches.filter((m) => m.playoff_round == null);
  const playoff = matches.filter((m) => m.playoff_round != null);
  const pending = regular.filter((m) => OPEN.includes(m.status)).length;
  const played = regular.filter((m) => m.status === "approved" || m.status === "forfeit").length;
  const rules = (competition.rules ?? {}) as { qualifiers?: number };
  const cfg: StandingsConfig = { ...DEFAULT_STANDINGS_CONFIG, ...((league.settings ?? {}) as Partial<StandingsConfig>) };
  const participants = new Set(regular.flatMap((m) => [m.home_team_id, m.away_team_id]));
  const table = computeStandings(
    teams.filter((t) => participants.has(t.id)).map((t) => ({ id: t.id, name: t.name, withdrawn: t.status === "withdrawn" })),
    regular.map<MatchResult>((m) => ({ id: m.id, homeTeamId: m.home_team_id, awayTeamId: m.away_team_id, homeScore: m.home_score, awayScore: m.away_score, status: m.status as MatchResult["status"] })),
    cfg,
  );
  return { regular, playoff, pending, played, rules, table };
}

export function RankingView({ orgId, competitionId }: { orgId: string; competitionId: string }) {
  const state = useAsync(() => load(orgId, competitionId), [orgId, competitionId]);
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (!state.data) return <Skeleton lines={6} />;
  const { org, competition, league, teams, matches } = state.data;
  return <TournamentRankings org={orgId} organization={org.name} competition={competition.id}
    title={[league.name, competition.name, competition.season?.name].filter(Boolean).join(" · ")}
    standings={tournamentStats(state.data).table} teams={teams} matches={matches} />;
}

function TournamentView({ data, orgId, reload }: { data: Awaited<ReturnType<typeof load>>; orgId: string; reload: () => void }) {
  const { competition, league, teams, matches: allMatches, canManage, org, categories } = data;
  const [rankings, setRankings] = useState(false);
  const [params, setParams] = useSearchParams();
  // La tabla es de una categoría: los equipos de categorías distintas no se enfrentan.
  const category = categories.find((c) => c.id === params.get("ver")) ?? categories[0];
  const matches = categories.length > 1 && category ? allMatches.filter((m) => m.category_id === category.id) : allMatches;
  const names = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const { regular, playoff, pending, played, rules, table } = tournamentStats({ ...data, matches });
  // Un cuadro histórico mixto conserva su propia siembra global.
  const legacy = categories.length > 1 && !!competition.playoff_seeds;
  const seeds = category?.seeds ?? competition.playoff_seeds;
  const championId = category?.champion ?? competition.champion_team_id;
  const champion = championId ? names.get(championId) : null;
  const tournamentFinished = competition.finished_at != null || competition.champion_team_id != null;
  const finished = tournamentFinished || category?.finishedAt != null || !!championId;
  const expired = expiredOn(competition.ends_on, org.timezone);
  const blocked = new Set(data.letters.map((letter) => letter.category_id));
  const editable = canManage && !blocked.has(null) && !expired && !tournamentFinished && competition.status === "active";
  const categoryBlocked = !!category && blocked.has(category.id);
  const canPlay = editable && !categoryBlocked && !finished && !legacy;
  const phase = blocked.has(null) || categoryBlocked ? "Deshabilitado" : expired ? "Solo lectura" : competition.status === "archived" ? "Archivado" : finished ? "Terminado" : seeds ? "Liguilla" : "Fase regular";
  // Terminar torneo cancela partidos de todas sus categorías.
  const writableMatches = expired ? [] : allMatches.filter((m) => !data.readOnly.has(m.id));
  const unplayed = writableMatches.filter((m) => m.status === "scheduled" || m.status === "suspended").length;
  const live = writableMatches.filter((m) => m.status === "in_progress" || m.status === "submitted").length;

  return (
    <div className="sk-container section sk-stack players-page">
      <BackLink fallback={`/panel/${orgId}/torneos`} />
      <div className="sk-row" style={{ justifyContent: "space-between" }}>
        {data.cover && <img className="tournament-cover" width="72" height="72" src={data.cover} alt="" />}
        <div style={{ flex: "1 1 12rem", minWidth: 0 }}>
          <h1 style={{ margin: 0 }}>{competition.name}</h1>
          <p className="sk-muted" style={{ margin: 0 }}>{league.name} · {competition.season?.name}</p>
        </div>
        <Badge tone={finished ? "success" : seeds ? "warning" : undefined}>{phase}</Badge>
      </div>
      <span>Vigencia del {shortDate(competition.starts_on)} al {shortDate(competition.ends_on)}</span>
      {expired && <Alert tone="warning">Las licencias vencieron. Los resultados y el historial siguen disponibles en solo lectura.</Alert>}
      {data.letters.map((l) => <LetterView key={l.id} letter={l} />)}
      {tournamentFinished && !champion && <Alert>Este torneo terminó. La tabla y los resultados quedan guardados.</Alert>}
      {champion && <div className="champion-card" role="status">
        <Crest team={champion} size="lg" /><Trophy size={18} aria-hidden />
        <div><span className="sk-muted">Campeón{legacy ? " del torneo" : categories.length > 1 ? ` · ${category?.name}` : ""}</span><strong>{champion.name}</strong></div>
      </div>}
      <nav className="sk-row">
        <Link className="sk-btn" to={`/panel/${orgId}/partidos?torneo=${competition.id}${category ? "&categoria=" + category.id : ""}`}>Partidos, fechas y árbitros</Link>
        {canManage && <Button variant="ghost" aria-expanded={rankings} onClick={() => setRankings(!rankings)}>Rankings</Button>}
      </nav>
      {canManage && rankings && <TournamentRankings org={orgId} organization={org.name} competition={competition.id}
        title={[league.name, competition.name, competition.season?.name].filter(Boolean).join(" · ")}
        standings={table} teams={teams} matches={matches} />}
      {canManage && competition.season && <TournamentCategories org={orgId} competition={competition.id}
        league={competition.season.league_id} expired={expired} blocked={blocked} open={editable} onChanged={reload} />}

      <Card title={category ? `Fase regular · ${category.name}` : "Fase regular"}>
        {categories.length > 1 && <ChoiceStrip label="Categoría de la tabla" options={categories} value={category?.id ?? ""}
          onChange={(id) => { const next = new URLSearchParams(params); next.set("ver", id); setParams(next, { replace: true }); }} />}
        <p style={{ marginTop: 0 }}>{played} de {regular.length} partidos con resultado oficial{pending > 0 && ` · faltan ${pending}`}.</p>
        <Standings teams={names} rows={table} cut={seeds ? seeds.length : rules.qualifiers ?? 0} />
      </Card>

      {seeds ? <Bracket key={category?.id} seeds={seeds} matches={legacy ? allMatches.filter((m) => m.playoff_round != null) : playoff}
        names={names} timezone={org.timezone} canManage={canPlay} competitionId={competition.id}
        category={category} legacy={legacy} reload={reload} />
        : canPlay && competition.format !== "knockout" && table.filter((r) => !r.withdrawn).length >= 2 &&
          <PlayoffSetup key={category?.id} table={table} defaultCount={rules.qualifiers || Math.min(8, table.length)}
            pending={pending} competitionId={competition.id} category={category} reload={reload} />}

      {canManage && !blocked.has(null) && !tournamentFinished && competition.status === "active"
        && <FinishCompetition competitionId={competition.id} unplayed={unplayed} live={live} reload={reload} />}
    </div>
  );
}

/** Cierra el torneo: libera su lugar en el plan y queda como registro. */
function FinishCompetition({ competitionId, unplayed, live, reload }: {
  competitionId: string; unplayed: number; live: number; reload: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function finish() {
    setBusy(true);
    setError(null);
    const { error: failure } = await supabase.rpc("finish_competition", { p_competition: competitionId });
    setBusy(false);
    if (failure) return setError(friendlyError(failure));
    reload();
  }
  return <Card title="Terminar torneo">
    <div className="sk-stack">
      <p style={{ margin: 0 }}>Al terminarlo se cierran las inscripciones y las licencias de sus categorías. Tabla, resultados y estadísticas quedan guardados.</p>
      {live > 0 && <p className="sk-help">Hay {live} {live === 1 ? "partido en juego o acta" : "partidos en juego o actas"} por revisar: termínalos antes de cerrarlo.</p>}
      {error && <Alert tone="danger">{error}</Alert>}
      {!confirming ? <div><Button variant="ghost" disabled={live > 0} onClick={() => setConfirming(true)}>Terminar torneo</Button></div> : <>
        <p style={{ margin: 0 }}><strong>¿Terminar este torneo?</strong>{unplayed === 1 ? " El partido sin jugar se cancela." : unplayed > 1 ? ` Los ${unplayed} partidos sin jugar se cancelan.` : ""} Ya no se podrán iniciar partidos en él.</p>
        <div className="sk-row">
          <Button variant="danger" disabled={busy} onClick={() => void finish()}>{busy ? "Terminando…" : "Sí, terminar torneo"}</Button>
          <Button variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>Cancelar</Button>
        </div>
      </>}
    </div>
  </Card>;
}

function Standings({ teams, rows, cut }: { teams: Map<string, CrestTeam>; rows: StandingRow[]; cut: number }) {
  if (!rows.length) return <EmptyState title="Este torneo aún no tiene partidos" />;
  return <div className="sk-table-wrap">
    <table className="sk-table">
      <caption className="sk-visually-hidden">Tabla de la fase regular</caption>
      <thead><tr><th scope="col">#</th><th scope="col">Equipo</th><th className="num" title="Jugados">PJ</th><th className="num" title="Diferencia de goles">DG</th><th className="num" title="Puntos">PTS</th></tr></thead>
      <tbody>{rows.map((r) => <tr data-leader={r.position === 1 || undefined} key={r.teamId} className={r.position <= cut && !r.withdrawn ? "zone-top" : ""}>
        <td className="pos">{r.position}{r.unresolvedTie && <span title="Empate sin resolver"> *</span>}</td>
        <th scope="row"><TeamLabel team={teams.get(r.teamId) ?? { name: r.teamName }} /></th><td className="num">{r.played}</td>
        <td className="num">{r.goalDifference > 0 ? `+${r.goalDifference}` : r.goalDifference}</td><td className="num"><strong>{r.points}</strong></td>
      </tr>)}</tbody>
    </table>
    {cut > 0 && <p className="sk-help">Franja de color: los {cut} que van a la liguilla.</p>}
  </div>;
}

type PlayoffCategory = { id: string; name: string } | undefined;

function PlayoffSetup({ table, defaultCount, pending, competitionId, category, reload }: {
  category: PlayoffCategory;
  table: StandingRow[]; defaultCount: number; pending: number; competitionId: string; reload: () => void;
}) {
  const active = table.filter((r) => !r.withdrawn);
  const [count, setCount] = useState(Math.max(2, Math.min(defaultCount || 2, active.length)));
  const cut = qualifiers(active, count);
  const [order, setOrder] = useState<string[] | null>(null);
  const seeds = order ?? active.slice(0, count).map((r) => r.teamId);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = (id: string) => active.find((r) => r.teamId === id)?.teamName ?? "Equipo";
  const others = active.filter((r) => !seeds.includes(r.teamId));
  const firstRound = buildBracket(seeds).filter((m) => m.round === 1);

  function move(index: number, delta: number) {
    const next = [...seeds];
    [next[index], next[index + delta]] = [next[index + delta]!, next[index]!];
    setOrder(next);
  }
  async function start() {
    setBusy(true);
    setError("");
    const { error: failure } = await supabase.rpc("start_playoffs", { p_competition: competitionId, p_category: category?.id, p_seeds: seeds });
    setBusy(false);
    if (failure) { setConfirming(false); return setError(friendlyError(failure) ?? failure.message); }
    reload();
  }

  if (active.length < 2) return null;
  return <Card title={category ? `Armar la liguilla · ${category.name}` : "Armar la liguilla"}>
    <div className="sk-stack">
      {pending > 0 && <Alert tone="warning">Faltan {pending} partido(s) de la fase regular. Cuando todos tengan resultado aprobado (o estén cancelados) podrás armar la liguilla.</Alert>}
      <label className="referee-pick"><span>¿Cuántos equipos clasifican?</span>
        <select className="sk-select" value={count} onChange={(e) => { setCount(Number(e.target.value)); setOrder(null); }}>
          {Array.from({ length: Math.min(active.length, 32) - 1 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n} equipos</option>)}
        </select>
      </label>
      {cut.pending.length > 0 && !order && <Alert tone="warning">
        Hay un empate sin resolver por el último lugar entre {cut.pending.map(name).join(", ")}. Revisa el orden y, si hace falta, cambia el equipo.
      </Alert>}
      <ol className="seed-list">
        {seeds.map((id, index) => <li key={id}>
          <span><strong>{index + 1}.</strong> {name(id)}</span>
          <span className="sk-row">
            {index > 0 && <Button variant="ghost" aria-label={`Subir a ${name(id)}`} onClick={() => move(index, -1)}>↑</Button>}
            {index < seeds.length - 1 && <Button variant="ghost" aria-label={`Bajar a ${name(id)}`} onClick={() => move(index, 1)}>↓</Button>}
            {others.length > 0 && <select className="sk-select" aria-label={`Cambiar a ${name(id)} por otro equipo`} value=""
              onChange={(e) => e.target.value && setOrder(seeds.map((s) => s === id ? e.target.value : s))}>
              <option value="">Cambiar…</option>
              {others.map((r) => <option key={r.teamId} value={r.teamId}>{r.position}. {r.teamName}</option>)}
            </select>}
          </span>
        </li>)}
      </ol>
      <div>
        <strong>{playoffRoundName(1, seeds.length)}</strong>
        <ul className="plain-list">{firstRound.map((m) => <li key={m.slot} className={m.isBye ? undefined : "bracket__match match-glass"}>
          {m.isBye ? `${name(m.home ?? m.away ?? "")} pasa directo a la siguiente ronda` : `${name(m.home!)} vs ${name(m.away!)}`}
        </li>)}</ul>
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      {!confirming
        ? <Button disabled={pending > 0 || busy} onClick={() => setConfirming(true)}>Armar liguilla con {seeds.length} equipos</Button>
        : <div className="sk-row">
          <Button disabled={busy} onClick={() => void start()}>{busy ? "Armando…" : "Sí, armar liguilla"}</Button>
          <Button variant="ghost" onClick={() => setConfirming(false)}>Seguir revisando</Button>
        </div>}
      <p className="sk-help">Los cruces se crean sin fecha: ponles día, cancha y árbitro en Partidos. Cada ronda siguiente se arma sola al aprobarse los resultados.</p>
    </div>
  </Card>;
}

function Bracket({ seeds, matches, names, timezone, canManage, competitionId, category, legacy, reload }: {
  category: PlayoffCategory; legacy: boolean;
  seeds: string[]; matches: TournamentMatch[]; names: Map<string, CrestTeam>; timezone: string; canManage: boolean; competitionId: string; reload: () => void;
}) {
  const plan = buildBracket(seeds);
  const rounds = [...new Set(plan.map((m) => m.round))];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const started = matches.some((m) => m.status !== "scheduled");
  const name = (id: string | null | undefined) => <TeamLabel team={names.get(id ?? "") ?? { name: "Por definir" }} />;

  async function undo() {
    setBusy(true);
    const { error: failure } = await supabase.rpc("cancel_playoffs", { p_competition: competitionId, p_category: category?.id });
    setBusy(false);
    if (failure) return setError(friendlyError(failure) ?? failure.message);
    reload();
  }

  return <Card title={legacy ? "Liguilla del torneo" : category ? `Liguilla · ${category.name}` : "Liguilla"}>
    <div className="bracket">
      {rounds.map((round) => <section key={round} className="bracket__round" aria-label={playoffRoundName(round, seeds.length)}>
        <h3>{playoffRoundName(round, seeds.length)}</h3>
        <ul className="plain-list sk-stack">
          {plan.filter((p) => p.round === round).map((p) => {
            const match = matches.find((m) => m.playoff_round === round && m.playoff_slot === p.slot);
            if (round === 1 && p.isBye) return <li key={p.slot} className="bracket__match bracket__match--bye">{name(p.home ?? p.away)} <span className="sk-muted">pasa directo</span></li>;
            if (!match) return <li key={p.slot} className="bracket__match sk-muted">Esperando resultados</li>;
            const winner = playoffWinner({ homeTeamId: match.home_team_id, awayTeamId: match.away_team_id, homeScore: match.status === "approved" || match.status === "forfeit" ? match.home_score : null, awayScore: match.away_score, shootoutHome: match.shootout_home, shootoutAway: match.shootout_away });
            return <li key={p.slot} className="bracket__match match-glass">
              <ScoreRow variant="line" home={names.get(match.home_team_id) ?? { name: "Por definir" }} away={names.get(match.away_team_id) ?? { name: "Por definir" }}
                status={match.status} homeScore={match.home_score} awayScore={match.away_score}
                shootoutHome={match.shootout_home} shootoutAway={match.shootout_away}
                side={!winner && <>{match.scheduled_at ? fmtDate(match.scheduled_at, timezone) : "Sin fecha"}{!match.referee_id && " · sin árbitro"}</>} />
            </li>;
          })}
        </ul>
      </section>)}
    </div>
    {error && <Alert tone="danger">{error}</Alert>}
    {canManage && !started && <Button variant="ghost" disabled={busy} onClick={() => void undo()}>Deshacer liguilla</Button>}
  </Card>;
}
