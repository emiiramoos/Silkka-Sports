/**
 * D-16b · Primero se paga la licencia y después se agregan equipos y jugadores (migración 4100).
 * Organizaciones y personas ficticias.
 */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { activatePro, confirmedFixture, service, tournamentDates } from "./env.ts";

const svc = service();
function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error || r.data == null) throw new Error(r.error?.message ?? "Falta un dato ficticio");
  return r.data;
}

async function organization() {
  const { client } = await confirmedFixture(`licencia.${randomUUID()}@demo.silkka.test`);
  const legal = must(await client.rpc("my_pending_legal", { p_organizer: true })) as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: true, p_document_ids: legal.map((d) => d.id) })).error).toBeNull();
  const org = must(await client.rpc("create_organization", {
    p_name: "Liga ficticia sin licencia", p_slug: `sin-licencia-${randomUUID().slice(0, 10)}`, p_plan_id: "silkka_pro",
  })) as string;
  await activatePro(org);
  const competition = must(await client.rpc("create_tournament", {
    p_org: org, p_name: "Torneo ficticio D16b", p_league_name: "Liga ficticia D16b",
    p_starts_on: tournamentDates.starts_on, p_ends_on: tournamentDates.ends_on,
  })) as string;
  const league = must(await client.from("leagues").select("id").eq("organization_id", org).single()).id as string;
  const category = must(await client.rpc("draft_category", { p_org: org, p_competition: competition, p_name: "Libre ficticia" })) as string;
  return { client, org, competition, league, category, base: { p_org: org, p_competition: competition, p_category: category } };
}

describe("primero la licencia", () => {
  it("sin categoría pagada no se crean equipos (ni directo ni inscritos)", async () => {
    const t = await organization();
    const direct = await t.client.from("teams").insert({ organization_id: t.org, league_id: t.league, name: "Club ficticio sin pago" });
    expect(direct.error?.hint).toBe("license_required");
    const enrolled = await t.client.rpc("create_category_team", {
      ...t.base, p_league: t.league, p_name: "Club ficticio pendiente", p_short_name: "", p_color: "#1f7a3a",
    });
    expect(enrolled.error).not.toBeNull();
    expect(must(await svc.from("teams").select("id").eq("organization_id", t.org))).toEqual([]);
  });

  it("después de pagar, el equipo se inscribe y recibe jugadores y link de inscripción", async () => {
    const t = await organization();
    must(await t.client.rpc("license_category", { ...t.base, p_expected_cents: 250000 }));
    const team = must(await t.client.rpc("create_category_team", {
      ...t.base, p_league: t.league, p_name: "Club ficticio pagado", p_short_name: "", p_color: "#1f7a3a",
    })) as string;
    expect((await t.client.from("players").insert({ organization_id: t.org, team_id: team, first_name: "Jugador", last_name: "Ficticio" })).error).toBeNull();
    expect((await t.client.rpc("create_team_registration_link", { p_team: team })).error).toBeNull();

    // Un equipo que no está en ninguna categoría pagada no recibe jugadores ni links.
    const loose = must(await svc.from("teams").insert({ organization_id: t.org, league_id: t.league, name: "Club ficticio suelto" }).select("id").single()).id as string;
    const player = await t.client.from("players").insert({ organization_id: t.org, team_id: loose, first_name: "Otro", last_name: "Ficticio" });
    expect(player.error?.hint).toBe("license_required");
    expect((await t.client.rpc("create_team_registration_link", { p_team: loose })).error?.hint).toBe("license_required");
    const moved = must(await svc.from("players").select("id").eq("team_id", team).single()).id as string;
    expect((await t.client.from("players").update({ team_id: loose }).eq("id", moved)).error?.hint).toBe("license_required");
  });
});
