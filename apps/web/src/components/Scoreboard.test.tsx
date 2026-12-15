import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Scoreboard, ScoreRow } from "./Scoreboard.tsx";

const teams = { home: { name: "Club Ficticio" }, away: { name: "Visitante Demo", logo_path: "/demo.svg" } };
const draw = { ...teams, homeScore: 1, awayScore: 1 };
const penalties = { ...draw, shootoutHome: 3, shootoutAway: 4 };

it("respeta el escudo, usa la estrella para las iniciales y no da ganador en un empate", () => {
  const html = renderToStaticMarkup(<ScoreRow {...draw} status="approved" />);
  expect(html).toContain('class="avatar-star crest crest--md"');
  expect(html).toContain('data-initials="CF"');
  expect(html).toContain('src="/demo.svg"');
  expect(html).not.toContain("is-winner");
});

it("identifica al equipo que ganó en penales en la tarjeta, la llave y el resumen", () => {
  const card = renderToStaticMarkup(<ScoreRow {...penalties} status="approved" side="Final" />);
  expect(card).toContain("Final (3-4 pen.)");
  expect(card).toContain('class="score-row__team is-winner"><img');
  const line = renderToStaticMarkup(<ScoreRow {...penalties} status="approved" variant="line" />);
  expect(line).toContain('<span class="is-winner">Visitante Demo</span>');
  const board = renderToStaticMarkup(<Scoreboard {...penalties} competition="Torneo demo" venue="Cancha ficticia"
    subtitle="Final" status="approved" stateLabel="Finalizado" foot="Finalizado" />);
  expect(board).toContain('class="stadium-board match-glass"');
  expect(board).toContain("Penales 3-4");
  expect(board).toContain('data-winner="true"><img');
});
