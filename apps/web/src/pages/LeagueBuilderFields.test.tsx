import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, it } from "vitest";
import { BackLink } from "../components/BackLink.tsx";
import { CategoryActions } from "../components/TournamentCategories.tsx";
import { newTeam, teamAbbreviation } from "../lib/league-builder.ts";
import { EditorSection, TeamFields, TimeZoneField } from "./LeagueBuilderFields.tsx";

it("sugiere iniciales o las primeras cinco letras sin signos ni números", () => {
  expect(teamAbbreviation(" Atlético Toros Libres ")).toBe("ATL");
  expect(teamAbbreviation("Águilas 2026")).toBe("ÁGUIL");
  expect(teamAbbreviation("1 - 2")).toBe("");
  expect(teamAbbreviation("Uno Dos Tres Cuatro Cinco Seis")).toBe("UDTCC");
  const html = renderToStaticMarkup(<TeamFields value={newTeam("Club Ficticio")} onChange={() => {}} />);
  expect(html).toContain('value="CF"');
  expect(html.match(/class="team-swatch"/g)).toHaveLength(10);
  expect(html).toContain("Confirmar color");
  expect(html).toContain("Otro color");
});

it("conserva la zona guardada, incluidas las que no aparecen en la lista", () => {
  const zone = (value: string) => renderToStaticMarkup(<TimeZoneField value={value} onChange={() => {}} />);
  expect(zone("America/Tijuana")).toContain('value="America/Tijuana" selected=""');
  expect(zone("America/Hermosillo")).toContain("Pacífico (Sonora)");
  expect(zone("America/Merida")).toContain('value="America/Merida"');
});

it("al entrar directamente abre Equipos y conserva el padre y la categoría en los enlaces", () => {
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={["/panel/demo/ligas/ficticia?seccion=equipos"]}>
    <BackLink fallback="/panel/demo/equipos" />
    <EditorSection section="datos" title="Datos">Liga ficticia</EditorSection>
    <EditorSection section="equipos" title="Equipos">Club ficticio</EditorSection>
    <CategoryActions org="demo" id="libre" />
  </MemoryRouter>);
  expect(html.match(/<details[^>]* open=""/g)).toHaveLength(1);
  expect(html).toContain('open=""><summary>Equipos</summary>');
  expect(html).toContain('href="/panel/demo/equipos"');
  for (const page of ["equipos", "jugadores"]) expect(html).toContain(`href="/panel/demo/${page}?categoria=libre"`);
});
