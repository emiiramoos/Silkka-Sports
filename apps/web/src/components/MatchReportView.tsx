import { useId, useState } from "react";
import { useActiveSlide } from "./useActiveSlide.ts";
import { Football } from "lucide-react";
import { RulesList } from "./RulesList.tsx";
import { Scoreboard } from "./Scoreboard.tsx";
import { fmtDate } from "../lib/league-data.ts";
import { reportTotals, type MatchReport, type ReportEvent } from "../lib/match-report.ts";
import { EventIcon } from "./EventIcon.tsx";

const STATUS: Record<MatchReport["status"], string> = {
  approved: "Finalizado", forfeit: "Por default", submitted: "Acta enviada, por aprobar",
  in_progress: "En juego", scheduled: "Programado", suspended: "Suspendido", cancelled: "Cancelado",
};
const WHAT: Record<ReportEvent["type"], string> = { goal: "Gol", penalty_goal: "Gol de penal", own_goal: "Autogol", yellow_card: "Amarilla", red_card: "Roja" };

const who = (e: ReportEvent) => `${e.player ?? "Sin jugador"}${e.number != null ? ` (${e.number})` : ""}`;

/** Resumen de lo que pasó en un partido: marcador, jugadas por minuto, tarjetas y registrados. */
export function MatchReportView({ report: r, timezone, stage, compact }: { report: MatchReport; timezone?: string; stage?: string; compact?: boolean }) {
  const sections = ["Resumen", "Jugadas", "Estadísticas"] as const;
  const [selected, setSelected] = useState(0);
  const strip = useActiveSlide<HTMLDivElement>('[aria-selected="true"]');
  const panel = useId();
  const scored = r.home_score != null && r.away_score != null;
  const [home, away] = reportTotals(r);
  const goals = r.events.filter((e) => !e.type.endsWith("_card"));
  // Un autogol suma al rival: se muestra del lado del equipo que recibe el gol a favor.
  const side = (e: ReportEvent) => (e.type === "own_goal" ? (e.team_id === r.home.id ? "away" : "home") : e.team_id === r.home.id ? "home" : "away");
  const label = stage ?? (r.playoff_round ? "Liguilla" : r.round ? `Jornada ${r.round}` : "");

  return (
    <article className="match-report" aria-label={`Resumen: ${r.home.name} contra ${r.away.name}`}>
      {!compact && <Scoreboard home={r.home} away={r.away} homeScore={r.home_score} awayScore={r.away_score}
        shootoutHome={r.shootout_home} shootoutAway={r.shootout_away}
        competition={r.competition} venue={`${r.venue ?? "Sede por definir"}${r.field_number != null ? ` · Cancha ${r.field_number}` : ""}`}
        subtitle={label} status={r.status} stateLabel={STATUS[r.status]} foot={fmtDate(r.scheduled_at, timezone)} />}
      {goals.length > 0 && <div className="report-scorers" aria-label="Goleadores">
        {(["home", "away"] as const).map((team) => <ul className="plain-list" key={team} aria-label={r[team].name}>
          {goals.filter((e) => side(e) === team).map((e) => <li key={e.id}>
            {who(e)} {e.minute != null && <b>{e.minute}′</b>}{e.type === "own_goal" && " (Autogol)"}
          </li>)}
        </ul>)}
        <Football size={17} aria-hidden />
      </div>}
      {!compact && r.referee && <span className="sk-muted report-referee">Árbitro: {r.referee}</span>}
      <div ref={strip} className="tabs" role="tablist" aria-label={`Secciones del resumen de ${r.home.name} contra ${r.away.name}`}>
        {sections.map((section, i) => <button key={section} type="button" role="tab" className="tab"
          id={`${panel}-tab-${i}`} aria-controls={panel} aria-selected={i === selected} tabIndex={i === selected ? 0 : -1}
          onKeyDown={(e) => {
            const offset = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
            if (!offset) return;
            e.preventDefault();
            const next = (i + offset + sections.length) % sections.length;
            setSelected(next);
            strip.current?.querySelectorAll("button")[next]?.focus();
          }} onClick={() => setSelected(i)}>{section}</button>)}
      </div>
      <div className="report-content" role="tabpanel" id={panel} aria-labelledby={`${panel}-tab-${selected}`}>
        {r.status === "forfeit" || r.is_administrative_result
          ? <p className="sk-help" style={{ textAlign: "center", margin: 0 }}>Resultado administrativo{r.result_note ? `: ${r.result_note}` : "."}</p>
          : r.result_note && <p className="sk-help" style={{ textAlign: "center", margin: 0 }}>Nota: {r.result_note}</p>}

        {selected !== 2 && <section aria-label="Jugadas del partido">
          <h3 className="match-report__title">Cómo fue el partido</h3>
          {r.events.length ? (
            <ol className="plain-list match-report__timeline">
              {r.events.map((e) => (
                <li key={e.id} className={`match-report__event match-report__event--${side(e)}`}>
                  <span className="match-report__what"><EventIcon type={e.type} /> {WHAT[e.type]}: {who(e)}
                    <span className="sk-visually-hidden"> · {e.team_id === r.home.id ? r.home.name : r.away.name}</span></span>
                  <span className="match-report__minute">{e.minute != null ? `${e.minute}'` : "—"}</span>
                </li>
              ))}
            </ol>
          ) : <p className="sk-muted" style={{ margin: 0 }}>{scored ? "El acta no tiene goles ni tarjetas registrados." : "Aún no hay jugadas registradas."}</p>}
        </section>}

        {selected !== 1 && <div className="sk-table-wrap">
          <table className="sk-table match-report__totals">
            <caption>Totales por equipo</caption>
            <thead><tr><th scope="col">{r.home.name}</th><th scope="col">Equipo</th><th scope="col">{r.away.name}</th></tr></thead>
            <tbody>
              <StatRow label="Goles" home={r.home_score} away={r.away_score} />
              <StatRow label="Amarillas" type="yellow_card" home={home!.yellow} away={away!.yellow} />
              <StatRow label="Rojas" type="red_card" home={home!.red} away={away!.red} />
              {r.lineups && <StatRow label="Reg." home={home!.registered} away={away!.registered} />}
            </tbody>
          </table>
        </div>}

        {selected === 0 && !compact && r.rulebook && <details className="rules-details">
          <summary>Reglas con las que se jugó</summary>
          <RulesList rules={r.rulebook} />
        </details>}
        {selected === 0 && r.lineups && (
          <section aria-label="Jugadores registrados" className="match-report__lineups">
            {[r.home, r.away].map((t) => {
              const list = r.lineups!.filter((l) => l.team_id === t.id);
              return <div key={t.id}>
                <h3 className="match-report__title">Registrados · {t.name}</h3>
                {list.length ? <ul className="plain-list">
                  {list.map((l) => <li key={`${l.player}-${l.number}`}>{l.number != null ? <strong>{l.number}</strong> : "—"} {l.player}
                    <span className="sk-help"> · {l.method === "qr" ? "QR" : "manual"}{l.review === "pending" ? " · por revisar" : ""}</span></li>)}
                </ul> : <p className="sk-muted" style={{ margin: 0 }}>Sin registros.</p>}
              </div>;
            })}
          </section>
        )}
        {r.approved_at && <p className="sk-help" style={{ margin: 0 }}>Aprobado el {fmtDate(r.approved_at, timezone)}.</p>}
      </div>
    </article>
  );
}

function StatRow({ label, home, away, type }: { label: string; home?: number | null; away?: number | null; type?: string }) {
  const total = (home ?? 0) + (away ?? 0);
  const cell = (value: number | null | undefined) => <td>{value ?? "—"}
    <span className="stat-track" aria-hidden><i style={{ width: `${total ? (value ?? 0) / total * 100 : 0}%` }} /></span>
  </td>;
  return <tr>{cell(home)}<th scope="row">{type && <EventIcon type={type} />} {label}</th>{cell(away)}</tr>;
}
