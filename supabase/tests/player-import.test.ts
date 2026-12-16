/**
 * T-02 · Importación de jugadores desde Excel/CSV (migración 1600).
 * El cliente interpreta el archivo; la RPC valida, omite repetidos y guarda todo o nada.
 * Solo datos ficticios.
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { legacyOrganization, confirmedFixture, service, licenseTeams } from "./env.ts";

const svc = service();
type Row = Record<string, unknown>;

function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error || result.data === null || result.data === undefined) throw new Error(result.error?.message ?? "Faltan datos ficticios");
  return result.data;
}

async function acceptLegal(client: SupabaseClient, organizer = false) {
  const pending = must(await client.rpc("my_pending_legal", { p_organizer: organizer })) as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: organizer, p_document_ids: pending.map((d) => d.id) })).error).toBeNull();
}

interface Sandbox { org: string; owner: SupabaseClient; home: string; away: string; league: string }

async function sandbox(label: string): Promise<Sandbox> {
  const host = await confirmedFixture(`importa.${label}.${randomUUID()}@demo.silkka.test`);
  await acceptLegal(host.client, true);
  const org = must(await legacyOrganization(host.client, {
    p_name: "Liga ficticia de importación", p_slug: `importa-${randomUUID().slice(0, 12)}`, p_plan_id: "organizador",
  })) as string;
  const league = must(await svc.from("leagues").insert({ organization_id: org, name: "Liga ficticia", slug: "liga-importa", is_public: false }).select("id").single()).id as string;
  const [home, away] = (must(await svc.from("teams").insert([
    { organization_id: org, league_id: league, name: "Club Cima Ficticio" },
    { organization_id: org, league_id: league, name: "Club Brisa Ficticio" },
  ]).select("id")) as Row[]).map((t) => t.id as string) as [string, string];
  await licenseTeams(org, [home, away]);
  return { org, owner: host.client, home, away, league };
}

const importPlayers = (client: SupabaseClient, org: string, rows: Row[]) => client.rpc("import_players", { p_org: org, p_rows: rows });
const players = async (org: string) => must(await svc.from("players")
  .select("first_name, last_name, sport_name, jersey_number, team_id, birthdate, position").eq("organization_id", org).order("jersey_number")) as Row[];

let s: Sandbox;
beforeAll(async () => { s = await sandbox("base"); });

describe("import_players", () => {
  it("guarda nombre, apellido, número y apodo, y no duplica al volver a subir el archivo", async () => {
    const rows = [
      { first_name: "Mateo", last_name: "Ficticio Uno", sport_name: "El Rayo", jersey_number: 9, team_id: s.home, position: "DEL", birthdate: "1998-02-03" },
      { first_name: "Iker", last_name: "Ficticio Dos", jersey_number: 1, team_id: s.home, position: "POR" },
      { first_name: "Leo", last_name: "Ficticio Tres", sport_name: "Chapulín", jersey_number: 9, team_id: s.away },
    ];
    const first = must(await importPlayers(s.owner, s.org, rows)) as Row;
    expect(first).toMatchObject({ inserted: 3, skipped: 0 });
    const saved = await players(s.org);
    expect(saved).toEqual(expect.arrayContaining([
      expect.objectContaining({ first_name: "Mateo", last_name: "Ficticio Uno", sport_name: "El Rayo", jersey_number: 9, team_id: s.home, birthdate: "1998-02-03", position: "DEL" }),
      expect.objectContaining({ first_name: "Leo", sport_name: "Chapulín", jersey_number: 9, team_id: s.away }),
    ]));

    const again = must(await importPlayers(s.owner, s.org, rows.map((r) => ({ ...r, first_name: (r.first_name as string).toUpperCase() })))) as Row;
    expect(again).toMatchObject({ inserted: 0, skipped: 3, skipped_rows: [1, 2, 3] });
    expect(await players(s.org)).toHaveLength(3);
  });

  it("es todo o nada: una fila inválida no deja guardadas las demás", async () => {
    const before = (await players(s.org)).length;
    const result = await importPlayers(s.owner, s.org, [
      { first_name: "Válido", last_name: "Ficticio", jersey_number: 20, team_id: s.home },
      { first_name: "Sin", last_name: "", jersey_number: 21, team_id: s.home },
    ]);
    expect(result.error?.message).toMatch(/Fila 2: falta el apellido/);
    expect(await players(s.org)).toHaveLength(before);
  });

  it("rechaza números repetidos en el equipo, duplicados en el archivo y datos fuera de rango", async () => {
    const jersey = await importPlayers(s.owner, s.org, [{ first_name: "Nuevo", last_name: "Ficticio", jersey_number: 9, team_id: s.home }]);
    expect(jersey.error?.message).toMatch(/Fila 1: ese número ya lo usa otro jugador/);
    const repeated = await importPlayers(s.owner, s.org, [
      { first_name: "Gemelo", last_name: "Ficticio", team_id: s.home },
      { first_name: "gemelo", last_name: "ficticio", team_id: s.home },
    ]);
    expect(repeated.error?.message).toMatch(/Fila 2: el jugador está repetido/);
    const range = await importPlayers(s.owner, s.org, [{ first_name: "Alto", last_name: "Ficticio", jersey_number: 120, team_id: s.home }]);
    expect(range.error?.message).toMatch(/entre 0 y 99/);
    const position = await importPlayers(s.owner, s.org, [{ first_name: "Pos", last_name: "Ficticio", position: "XX", team_id: s.home }]);
    expect(position.error?.message).toMatch(/posición inválida/);
    const size = await importPlayers(s.owner, s.org, []);
    expect(size.error?.message).toMatch(/entre 1 y 500/);
  });

  it("no permite usar equipos de otra organización ni importar sin permiso", async () => {
    const other = await sandbox("otra");
    const foreign = await importPlayers(s.owner, s.org, [{ first_name: "Ajeno", last_name: "Ficticio", team_id: other.home }]);
    expect(foreign.error?.message).toMatch(/no pertenece a la organización/);
    const intruder = await importPlayers(other.owner, s.org, [{ first_name: "Intruso", last_name: "Ficticio", team_id: s.home }]);
    expect(intruder.error?.code).toBe("42501");

    const ref = await confirmedFixture(`importa.arbitro.${randomUUID()}@demo.silkka.test`);
    must(await svc.from("memberships").insert({ organization_id: s.org, user_id: ref.id, role: "referee" }).select("id"));
    const referee = await importPlayers(ref.client, s.org, [{ first_name: "Árbitro", last_name: "Ficticio", team_id: s.home }]);
    expect(referee.error?.code).toBe("42501");

    const coord = await confirmedFixture(`importa.coord.${randomUUID()}@demo.silkka.test`);
    must(await svc.from("memberships").insert({ organization_id: s.org, user_id: coord.id, role: "coordinator" }).select("id"));
    const allowed = must(await importPlayers(coord.client, s.org, [{ first_name: "Coordinado", last_name: "Ficticio", team_id: s.away }])) as Row;
    expect(allowed).toMatchObject({ inserted: 1 });
  });

  it("respeta el cupo de jugadores del plan antes de guardar", async () => {
    const box = await sandbox("cupo");
    const filler = Array.from({ length: 398 }, (_, i) => ({
      organization_id: box.org, team_id: box.home, first_name: "Relleno", last_name: `Ficticio ${i}`,
    }));
    must(await svc.from("players").insert(filler).select("id"));
    const result = await importPlayers(box.owner, box.org, [
      { first_name: "Uno", last_name: "Ficticio", team_id: box.away },
      { first_name: "Dos", last_name: "Ficticio", team_id: box.away },
      { first_name: "Tres", last_name: "Ficticio", team_id: box.away },
    ]);
    expect(result.error?.message).toMatch(/Tu plan permite 400 jugadores: tienes 398 y el archivo agrega 3/);
    expect(must(await importPlayers(box.owner, box.org, [{ first_name: "Uno", last_name: "Ficticio", team_id: box.away }]))).toMatchObject({ inserted: 1 });
  });
});
