import type { ComponentProps, MouseEvent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { RULEBOOK_DEFAULTS, type Rulebook, type RuleModality } from "@silkka/shared";
import type { Button } from "@silkka/ui";
import { Rules, RulesEditor, saveRules } from "./Rules.tsx";
import { loadMatchReport } from "../lib/match-report.ts";
import { MatchReportView } from "../components/MatchReportView.tsx";

const directory = {
  orgId: "demo", canManage: true,
  leagues: [
    { id: "uno", name: "Liga ficticia 1", status: "active", modality: "f11", settings: { play_minutes: 90 } },
    { id: "dos", name: "Liga ficticia 2", status: "active", modality: "f7", settings: { play_minutes: 50 } },
  ],
  tournaments: [{ id: "copa", name: "Copa ficticia", season: { league_id: "dos", name: "Temporada ficticia" },
    rules: { play_minutes: 40 }, closed: true }],
};
vi.mock("../lib/useAsync.ts", () => ({ useAsync: () => ({ data: directory }) }));
const rpc = vi.hoisted(() => vi.fn());
vi.mock("../lib/supabase.ts", () => ({ supabase: { rpc }, friendlyError: (e: Error) => e.message }));

// Vitest corre sin DOM. Conservamos los manejadores reales de los botones de cada render.
const buttons = new Map<string, () => void>();
vi.mock("@silkka/ui", async (original) => {
  const ui = await original<typeof import("@silkka/ui")>();
  return { ...ui, Button: (props: ComponentProps<typeof Button>) => {
    const name = props["aria-label"] ?? props.id ?? String(props.children);
    if (props.onClick && !props.disabled) buttons.set(name, () => props.onClick!({} as MouseEvent<HTMLButtonElement>));
    return <ui.Button {...props} />;
  } };
});

afterEach(() => { rpc.mockReset(); vi.unstubAllGlobals(); });

function editor(modality: RuleModality, tournament = false, canEdit = true, base = RULEBOOK_DEFAULTS[modality]) {
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  let rules = base;
  function render() {
    buttons.clear();
    return renderToStaticMarkup(<RulesEditor rules={rules} base={base} modality={modality} tournament={tournament}
      canEdit={canEdit} busy={false} onChange={(next) => { rules = next; }} />);
  }
  function click(name: string) {
    const action = buttons.get(name);
    if (!action) throw new Error(`Falta el botón ${name}`);
    action();
    return render();
  }
  return { render, click, value: () => rules };
}

it("al entrar por torneo selecciona su liga y mantiene un torneo cerrado en lectura", () => {
  function page(query: string) {
    const router = createMemoryRouter([{ path: "/panel/:orgId/reglas", element: <Rules /> }],
      { initialEntries: [`/panel/demo/reglas?${query}`] });
    const html = renderToStaticMarkup(<RouterProvider router={router} />);
    router.dispose();
    return html;
  }
  const closed = page("torneo=copa");
  expect(closed).toContain('value="dos" selected=""');
  expect(closed).toContain('value="copa" selected=""');
  expect(closed).toContain("2 tiempos de 20 minutos");
  expect(closed).not.toContain("Agregar regla");
  expect(closed).not.toContain("regla FIFA");
  expect(page("liga=uno&torneo=copa")).toContain("No encontramos la liga o el torneo");
  const league = page("liga=uno");
  expect(league).toContain("Agregar regla");
  expect(league).not.toContain("Guardar cambios");
});

it("edita por tiempo, respeta los límites y vuelve a la regla FIFA", () => {
  const e = editor("f11");
  expect(e.render()).not.toContain("Cambiada");
  expect(buttons.has("Aumentar Jugadores en cancha")).toBe(false);
  expect(e.click("Disminuir Tiempo de juego")).toContain("Usar regla FIFA");
  expect(e.value().play_minutes).toBe(88);
  expect(e.click("Usar regla FIFA")).not.toContain("Cambiada");
  expect(e.value().play_minutes).toBe(90);
  expect(e.click("Aumentar Espera antes del default")).toContain("Usar sugerencia");
});

it.each(["f7", "rapido"] as const)("solo ofrece la sugerencia en %s", (modality) => {
  const e = editor(modality);
  e.render();
  const html = e.click("Aumentar Tiempo de juego");
  expect(html).toContain("Usar sugerencia");
  expect(html).not.toContain("regla FIFA");
});

it("restaura lo heredado y guarda únicamente las excepciones del torneo, incluidas las reglas propias", async () => {
  const base: Rulebook = { ...RULEBOOK_DEFAULTS.f11, play_minutes: 72, notes: ["Regla ficticia de liga"] };
  const e = editor("f11", true, true, base);
  e.render();
  expect(e.click("Aumentar Tiempo de juego")).toContain("Usar la de la liga");
  e.click("Usar la de la liga");
  expect(e.value().play_minutes).toBe(72);
  expect(e.click("rule-add")).toContain("Regla propia 2");
  e.click("Quitar regla propia 1");
  e.click("Disminuir Descanso");
  rpc.mockResolvedValue({ error: null });
  await saveRules("liga", "torneo", { ...e.value(), notes: ["  Regla ficticia del torneo  "] }, base);
  expect(rpc).toHaveBeenCalledWith("save_rulebook", {
    p_league: "liga", p_competition: "torneo", p_rules: { half_time_minutes: 14, notes: ["Regla ficticia del torneo"] },
  });
});

it("al guardar la liga manda tiempo y tarjetas obligatorios sin copiar las reglas heredadas", async () => {
  const base = RULEBOOK_DEFAULTS.f11;
  const e = editor("f11");
  e.render();
  e.click("Disminuir Tiempo de juego");
  rpc.mockResolvedValue({ error: null });
  await saveRules("liga", null, e.value(), base);
  expect(rpc).toHaveBeenCalledWith("save_rulebook", {
    p_league: "liga", p_competition: null, p_rules: {
      play_minutes: 88, red_card_matches: 1, double_yellow_matches: 1, yellow_cards_for_suspension: 5, yellow_suspension_matches: 1,
    },
  });
});

it("sin permiso muestra solo los valores, con las reglas propias primero y como texto", () => {
  const html = editor("f11", false, false, { ...RULEBOOK_DEFAULTS.f11, notes: ["<b>Regla ficticia</b>"] }).render();
  expect(html).toContain("Solo lectura");
  expect(html).toContain("&lt;b&gt;Regla ficticia");
  expect(html.indexOf("Regla ficticia")).toBeLessThan(html.indexOf("2 tiempos de 45 minutos"));
  expect(html).not.toMatch(/<(button|input|select|textarea)\b/);
});

it("el resumen tolera un fallo del reglamento y solo el acta privada lo despliega", async () => {
  const match = { home: { id: "a", name: "Local ficticio" }, away: { id: "b", name: "Visitante ficticio" },
    status: "approved", events: [], scheduled_at: null, competition: "Torneo ficticio" };
  rpc.mockResolvedValueOnce({ data: match }).mockRejectedValueOnce(new Error("Sin señal"));
  const report = await loadMatchReport("partido");
  expect(report.rulebook).toBeNull();
  expect(report.home.name).toBe(match.home.name);
  const book = { ...RULEBOOK_DEFAULTS.f11, modality: "f11" };
  rpc.mockResolvedValueOnce({ data: match }).mockResolvedValueOnce({ data: book });
  const saved = await loadMatchReport("partido");
  expect(renderToStaticMarkup(<MatchReportView report={saved} />)).toContain("Reglas con las que se jugó");
  expect(renderToStaticMarkup(<MatchReportView report={saved} compact />)).not.toContain("Reglas con las que se jugó");
});
