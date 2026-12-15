import { Alert } from "@silkka/ui";
import { overTerm } from "../lib/tournament-term.ts";

type Dates = { starts_on: string; ends_on: string };

export function TermNotice({ starts_on, ends_on, months }: Dates & { months: number }) {
  return overTerm(starts_on, ends_on, months)
    ? <Alert tone="warning">El torneo supera el máximo de {months} meses. Se guardará con estas fechas y Silkka revisará su duración.</Alert>
    : <span className="sk-help">Máximo de {months} meses. Cada licencia vence al terminar el último día del torneo.</span>;
}

export function TournamentDates({ value, onChange, months }: {
  value: Dates; onChange: (value: Dates) => void; months: number;
}) {
  return <>
    <label className="sk-field"><span className="sk-label">Fecha de inicio del torneo</span>
      <input className="sk-input" type="date" required max="9999-12-31" value={value.starts_on}
        onChange={(e) => onChange({ ...value, starts_on: e.target.value })} /></label>
    <label className="sk-field"><span className="sk-label">Fecha de fin del torneo</span>
      <input className="sk-input" type="date" required max="9999-12-31" min={value.starts_on || undefined} value={value.ends_on}
        onChange={(e) => onChange({ ...value, ends_on: e.target.value })} /></label>
    <TermNotice {...value} months={months} />
  </>;
}
