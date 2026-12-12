import { MapPin } from "lucide-react";
import { Crest, Scoreboard } from "./Scoreboard.tsx";
import { fmtDate } from "../lib/league-data.ts";
import { reportTotals, type MatchReport, type ReportEvent } from "../lib/match-report.ts";
import { EventIcon } from "./EventIcon.tsx";

const STATUS: Partial<Record<MatchReport["status"], { label: string; tone?: "success" | "warning" }>> = {
  approved: { label: "Finalizado", tone: "success" },
  forfeit: { label: "Por default", tone: "warning" },
  submitted: { label: "Acta enviada, por aprobar", tone: "warning" },
  in_progress: { label: "En juego" },
  scheduled: { label: "Programado" },
  suspended: { label: "Suspendido" },
  cancelled: { label: "Cancelado" },
};
const WHAT: Record<ReportEvent["type"], string> = { goal: "Gol", penalty_goal: "Gol de penal", own_goal: "Autogol", yellow_card: "Amarilla", red_card: "Roja" };

const who = (e: ReportEvent) => `${e.player ?? "Sin jugador"}${e.number != null ? ` (${e.number})` : ""}`;

/** Resumen de lo que pasó en un partido: marcador, jugadas por minuto, tarjetas y registrados. */
export function MatchReportView({ report: r, timezone, stage, compact }: { report: MatchReport; timezone?: string; stage?: string; compact?: boolean }) {
  const status = STATUS[r.status] ?? { label: r.status };
  const scored = r.home_score != null && r.away_score != null;
  const totals = reportTotals(r);
  // Un autogol suma al rival: se muestra del lado del equipo que recibe el gol a favor.
  const side = (e: ReportEvent) => (e.type === "own_goal" ? (e.team_id === r.home.id ? "away" : "home") : e.team_id === r.home.id ? "home" : "away");
  const label = stage ?? (r.playoff_round ? "Liguilla" : r.round ? `Jornada ${r.round}` : "");

  return (
    <article className="match-report" aria-label={`Resumen: ${r.home.name} contra ${r.away.name}`}>
      {!compact && <>
        <div className="report-strip" aria-hidden="true">
          <Crest team={r.home} size="sm" /><strong>{scored ? `${r.home_score} – ${r.away_score}` : "– : –"}</strong><Crest team={r.away} size="sm" />
        </div>
        <div className="report-boards">
          <div className="report-venue">
            <svg viewBox="0 0 340 200" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true">
              <g stroke="currentColor" strokeWidth="1.5">
                <rect x="12" y="10" width="316" height="180" rx="3"/><path d="M170 10v180 M12 50h48v100H12 M328 50h-48v100h48 M12 72h17v56H12 M328 72h-17v56h17"/>
                <circle cx="170" cy="100" r="28"/><circle cx="170" cy="100" r="2"/>
                <path d="M60 80q19 20 0 40m220-40q-19 20 0 40"/>
              </g>
            </svg>
            <MapPin size={24} aria-hidden /><strong>{r.venue ?? "Sede por definir"}</strong>
            {r.field_number != null && <small>Cancha {r.field_number}</small>}
          </div>
          <Scoreboard home={r.home} away={r.away} homeScore={r.home_score} awayScore={r.away_score}
            competition={r.competition} venue={r.venue ?? "Sede por definir"} subtitle={fmtDate(r.scheduled_at, timezone)}
            status={r.status} stateLabel={label} foot={status.label}
            extra={r.shootout_home != null && r.shootout_away != null ? `Penales ${r.shootout_home}-${r.shootout_away}` : undefined} />
        </div>
        {r.referee && <span className="sk-muted">Árbitro: {r.referee}</span>}
      </>}

      {r.status === "forfeit" || r.is_administrative_result
        ? <p className="sk-help" style={{ textAlign: "center", margin: 0 }}>Resultado administrativo{r.result_note ? `: ${r.result_note}` : "."}</p>
        : r.result_note && <p className="sk-help" style={{ textAlign: "center", margin: 0 }}>Nota: {r.result_note}</p>}

      <section aria-label="Jugadas del partido">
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
      </section>

      <div className="sk-table-wrap">
        <table className="sk-table match-report__totals">
          <caption className={compact ? "sk-visually-hidden" : "report-caption"}>Totales por equipo</caption>
          <thead><tr><th scope="col">Equipo</th><th className="num" scope="col">Goles</th>
            <th className="num" scope="col"><EventIcon type="yellow_card" /><span className={compact ? "sk-visually-hidden" : undefined}>Amarillas</span></th>
            <th className="num" scope="col"><EventIcon type="red_card" /><span className={compact ? "sk-visually-hidden" : undefined}>Rojas</span></th>
            {r.lineups && <th className="num" scope="col"><abbr title="Registrados">Reg.</abbr></th>}</tr></thead>
          <tbody>{totals.map((t, i) => <tr key={t.team.id}>
            <th scope="row">{t.team.name}</th>
            <td className="num">{scored ? (i === 0 ? r.home_score : r.away_score) : "—"}</td>
            <td className="num">{t.yellow}</td><td className="num">{t.red}</td>
            {r.lineups && <td className="num">{t.registered}</td>}
          </tr>)}</tbody>
        </table>
      </div>

      {r.lineups && (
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
    </article>
  );
}
