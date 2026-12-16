/**
 * D-16b · Primero se paga la licencia y después se agregan equipos y jugadores (migración 4100).
 * Organizaciones y personas ficticias.
 */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { activatePro, anon, confirmedFixture, service, tournamentDates } from "./env.ts";
import { acceptLegal, fictitiousCurp } from "./registration-fixtures.ts";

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

  it("no crea jugadores sin equipo, no reactiva sin licencia y una licencia vencida ya no cuenta", async () => {
    const t = await organization();
    must(await t.client.rpc("license_category", { ...t.base, p_expected_cents: 250000 }));
    const team = must(await t.client.rpc("create_category_team", {
      ...t.base, p_league: t.league, p_name: "Club ficticio vigente", p_short_name: "", p_color: "#1f7a3a",
    })) as string;
    const orphan = await t.client.from("players").insert({ organization_id: t.org, first_name: "Sin", last_name: "Equipo" });
    expect(orphan.error?.hint).toBe("license_required");
    const id = must(await t.client.from("players").insert({ organization_id: t.org, team_id: team, first_name: "Jugador", last_name: "Vigente" }).select("id").single()).id as string;
    expect((await t.client.from("players").update({ status: "archived" }).eq("id", id)).error).toBeNull();
    // El torneo termina: la licencia ya no está vigente.
    must(await svc.from("competitions").update({ finished_at: new Date().toISOString() }).eq("id", t.competition).select("id"));
    expect((await t.client.from("players").update({ status: "active" }).eq("id", id)).error?.hint).toBe("license_required");
    expect((await t.client.from("players").insert({ organization_id: t.org, team_id: team, first_name: "Otro", last_name: "Vencido" })).error?.hint).toBe("license_required");
    expect((await t.client.from("teams").insert({ organization_id: t.org, league_id: t.league, name: "Club ficticio tardío" })).error?.hint).toBe("license_required");
  });

  it("un equipo de otra organización no da pistas: falla igual que uno inexistente", async () => {
    const [a, b] = await Promise.all([organization(), organization()]);
    must(await b.client.rpc("license_category", { ...b.base, p_expected_cents: 250000 }));
    const foreign = must(await b.client.rpc("create_category_team", {
      ...b.base, p_league: b.league, p_name: "Club ajeno ficticio", p_short_name: "", p_color: "#1f7a3a",
    })) as string;
    const row = (team: string) => ({ organization_id: a.org, team_id: team, first_name: "Intruso", last_name: "Ficticio" });
    const [ajeno, inexistente] = await Promise.all([a.client.from("players").insert(row(foreign)), a.client.from("players").insert(row(randomUUID()))]);
    expect(ajeno.error?.hint).toBe(inexistente.error?.hint);
    expect(ajeno.error?.message).toBe(inexistente.error?.message);
  });
});

// 4400 · Revisión de GPT, hallazgos 3 (equipos), 4 y 6. Datos ficticios.
describe("la licencia cuenta por liga y los links la revalidan", () => {
  async function paidWithTeam() {
    const t = await organization();
    must(await t.client.rpc("license_category", { ...t.base, p_expected_cents: 250000 }));
    const team = must(await t.client.rpc("create_category_team", {
      ...t.base, p_league: t.league, p_name: "Club ficticio con licencia", p_short_name: "", p_color: "#1f7a3a",
    })) as string;
    return { ...t, team };
  }

  it("pagar en una liga no habilita equipos en otra, ni mover un equipo inscrito de liga", async () => {
    const t = await paidWithTeam();
    const other = must(await svc.from("leagues").insert({ organization_id: t.org, name: "Otra liga ficticia", slug: `otra-${randomUUID().slice(0, 8)}`, status: "archived" }).select("id").single()).id as string;
    const loose = await t.client.from("teams").insert({ organization_id: t.org, league_id: other, name: "Club ficticio de otra liga" });
    expect(loose.error?.hint).toBe("license_required");
    const moved = await t.client.from("teams").update({ league_id: other }).eq("id", t.team);
    expect(moved.error?.hint).toBe("team_enrolled");
    expect(must(await svc.from("teams").select("league_id").eq("id", t.team).single()).league_id).toBe(t.league);
    // Un equipo activo sin inscripción tampoco se muda a una liga sin licencia (REVISION-4400 #3).
    const free = must(await t.client.from("teams").insert({ organization_id: t.org, league_id: t.league, name: "Club ficticio libre" }).select("id").single()).id as string;
    expect((await t.client.from("teams").update({ league_id: other }).eq("id", free)).error?.hint).toBe("license_required");
  });

  it("un equipo dado de baja no se reactiva si su liga ya no tiene licencia vigente", async () => {
    const t = await paidWithTeam();
    expect((await t.client.from("teams").update({ status: "withdrawn" }).eq("id", t.team)).error).toBeNull();
    must(await svc.from("competitions").update({ finished_at: new Date().toISOString() }).eq("id", t.competition).select("id"));
    expect((await t.client.from("teams").update({ status: "active" }).eq("id", t.team)).error?.hint).toBe("license_required");
    expect(must(await svc.from("teams").select("status").eq("id", t.team).single()).status).toBe("withdrawn");
  });

  it("una solicitud pendiente no avanza ni recibe foto si la licencia vence (REVISION-4400 #1)", async () => {
    const t = await paidWithTeam();
    const token = must(await t.client.rpc("create_team_registration_link", { p_team: t.team })) as string;
    const { client: person } = await confirmedFixture(`solicitud.${randomUUID()}@demo.silkka.test`);
    await acceptLegal(person);
    const birthdate = "1992-03-04";
    const data = { first_name: "Persona", last_name: "Ficticia", birthdate, curp: fictitiousCurp(birthdate), curp_consent: true, position: "MED" };
    const id = must(await person.rpc("submit_player_registration", { p_token: token, p_data: data })) as string;
    must(await svc.from("competitions").update({ finished_at: new Date().toISOString() }).eq("id", t.competition).select("id"));
    const again = await person.rpc("submit_player_registration", { p_token: token, p_data: data });
    expect(again.error?.message).toBe("El link de inscripción no está disponible.");
    const path = `reg/${t.org}/${id}/${randomUUID().replaceAll("-", "")}.webp`;
    const upload = await person.storage.from("player-photos").upload(path, new Blob([new Uint8Array([1, 2, 3])], { type: "image/webp" }), { contentType: "image/webp" });
    expect(upload.error).not.toBeNull();
    expect((await person.rpc("set_registration_photo", { p_registration: id, p_path: path })).error?.message).toBe("Solicitud no disponible.");
    expect((await anon().rpc("registration_full_message", { p_token: token })).data).toBeNull();
  });

  it("un link emitido deja de pedir datos si la licencia vence, sin dejar solicitud pendiente", async () => {
    const t = await paidWithTeam();
    const token = must(await t.client.rpc("create_team_registration_link", { p_team: t.team })) as string;
    expect(must(await anon().rpc("preview_team_registration", { p_token: token }))).toHaveLength(1);
    must(await svc.from("competitions").update({ finished_at: new Date().toISOString() }).eq("id", t.competition).select("id"));
    expect(must(await anon().rpc("preview_team_registration", { p_token: token }))).toEqual([]);
    const { client: person } = await confirmedFixture(`solicitud.${randomUUID()}@demo.silkka.test`);
    await acceptLegal(person);
    const birthdate = "1992-03-04";
    const sent = await person.rpc("submit_player_registration", { p_token: token, p_data: {
      first_name: "Persona", last_name: "Ficticia", birthdate, curp: fictitiousCurp(birthdate), curp_consent: true, position: "MED" } });
    expect(sent.error?.message).toBe("El link de inscripción no está disponible.");
    const pending = execFileSync("docker", ["exec", "-i", "supabase_db_silkka-sports", "psql", "-U", "postgres", "-XAt", "-c",
      `select count(*) from public.player_registrations where team_id = '${t.team}'`]).toString().trim();
    expect(pending).toBe("0");
  });
});
