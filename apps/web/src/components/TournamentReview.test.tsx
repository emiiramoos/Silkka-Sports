import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { TournamentDates } from "./TournamentDates.tsx";
import { LetterView } from "./TournamentLetters.tsx";

it("pide ambas fechas y avisa sin recortar el periodo elegido", () => {
  const html = renderToStaticMarkup(<TournamentDates months={6} onChange={() => {}}
    value={{ starts_on: "2030-01-31", ends_on: "2030-08-01" }} />);
  expect(html.match(/required=""/g)).toHaveLength(2);
  expect(html).toContain('min="2030-01-31"');
  expect(html).toContain('value="2030-08-01"');
  expect(html).toContain("supera el máximo de 6 meses");
});

it("la carta escapa el texto, identifica el alcance y ofrece imprimir", () => {
  const letter = { id: "folio", organization_id: "demo", competition_id: "torneo", category_id: "libre",
    target: "Liga ficticia · Libre", effective_on: "2030-01-02", body: "Texto ficticio <b>de la liga</b>" };
  const html = renderToStaticMarkup(<LetterView letter={letter} />);
  expect(html).toContain("Categoría deshabilitada por Silkka");
  expect(html).toContain("02/01/2030");
  expect(html).toContain("&lt;b&gt;de la liga&lt;/b&gt;");
  expect(html).toContain("Imprimir o guardar PDF");
  expect(renderToStaticMarkup(<LetterView letter={{ ...letter, category_id: null }} />)).toContain("Torneo deshabilitado por Silkka");
});
