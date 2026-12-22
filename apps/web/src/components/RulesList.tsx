import { ruleText, type Rulebook, type RuleKey } from "@silkka/shared";
import "./rules-list.css";

export type RowKey = Exclude<RuleKey, "notes" | "unlimited_substitutions">;
export const ruleGroups = [
  { title: "Partido", rows: [
    ["play_minutes", "Tiempo de juego"],
    ["half_time_minutes", "Descanso"],
    ["wait_minutes", "Espera antes del default"],
  ] },
  { title: "Jugadores y cambios", rows: [
    ["players", "Jugadores en cancha"],
    ["min_players", "Mínimo para jugar"],
    ["substitutions", "Cambios por equipo"],
    ["return_substitutions", "Quien sale puede volver"],
  ] },
  { title: "En la cancha", rows: [
    ["offside", "Fuera de juego"],
    ["goalkeeper_seconds", "Portero con el balón en las manos"],
    ["restart_seconds", "Cuenta para saques de banda y de meta"],
    ["sin_bin_minutes", "Expulsión temporal por amarilla"],
    ["ball_size", "Balón"],
  ] },
  { title: "Tarjetas", rows: [
    ["red_card_matches", "Roja directa"],
    ["double_yellow_matches", "Doble amarilla"],
    ["yellow_cards_for_suspension", "Acumulación de amarillas"],
    ["yellow_suspension_matches", "Partidos por acumulación"],
  ] },
] as const satisfies readonly { title: string; rows: readonly [RowKey, string][] }[];

/** Las reglas propias van primero. ruleText ya incluye la sanción en la fila de acumulación. */
export function RulesList({ rules }: { rules: Rulebook }) {
  return <div className="rules-list">
    {rules.notes.length > 0 && <ul aria-label="Reglas propias">
      {rules.notes.map((note, index) => <li key={index}>{note}</li>)}
    </ul>}
    <dl>
      {ruleGroups.map(({ rows }) => rows.map(([key, label]) =>
        key !== "yellow_suspension_matches" && <div key={key}>
          <dt>{key === "return_substitutions" ? "Reingreso" : label}</dt>
          <dd>{ruleText(rules, key)}</dd>
        </div>))}
    </dl>
  </div>;
}
