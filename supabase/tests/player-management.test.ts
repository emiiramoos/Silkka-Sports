/**
 * T-26 · Editar, transferir, dar de baja/reactivar y borrar jugadores (migración 2100).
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

interface Sandbox { org: string; owner: SupabaseClient; home: string; away: string }

async function sandbox(label: string): Promise<Sandbox> {
  const host = await confirmedFixture(`gestion.${label}.${randomUUID()}@demo.silkka.test`);
  await acceptLegal(host.client, true);
  const org = must(await legacyOrganization(host.client, {
    p_name: "Liga ficticia de gestión", p_slug: `gestion-${randomUUID().slice(0, 12)}`, p_plan_id: "organizador",
  })) as string;
  const league = must(await svc.from("leagues").insert({ organization_id: org, name: "Liga ficticia", slug: "liga-gestion", is_public: false }).select("id").single()).id as string;
  const [home, away] = (must(await svc.from("teams").insert([
    { organization_id: org, league_id: league, name: "Club Roble Ficticio" },
    { organization_id: org, league_id: league, name: "Club Sauce Ficticio" },
  ]).select("id")) as Row[]).map((t) => t.id as string) as [string, string];
  await licenseTeams(org, [home, away]);
  return { org, owner: host.client, home, away };
}

async function addPlayer(box: Sandbox, data: Row = {}): Promise<string> {
  return must(await svc.from("players").insert({
    organization_id: box.org, team_id: box.home, first_name: "Andrés", last_name: `Ficticio ${randomUUID().slice(0, 6)}`, ...data,
  }).select("id").single()).id as string;
}
const player = async (id: string) => must(await svc.from("players").select("*").eq("id", id).single()) as Row;

let s: Sandbox;
beforeAll(async () => { s = await sandbox("base"); });

describe("update_player", () => {
  it("edita nombre, apodo, número y posición con las mismas reglas que la importación", async () => {
    const id = await addPlayer(s, { jersey_number: 4 });
    expect(must(await s.owner.rpc("update_player", { p_player: id, p_data: {
      first_name: "  Andrés   Iván ", last_name: "Ficticio Editado", sport_name: "El Muro", jersey_number: 5, position: "DEF", birthdate: "1999-05-06",
    } }))).toEqual({ transferred: false });
    expect(await player(id)).toMatchObject({
      first_name: "Andrés Iván", last_name: "Ficticio Editado", sport_name: "El Muro", jersey_number: 5, position: "DEF", birthdate: "1999-05-06", team_id: s.home,
    });
    // Campos omitidos no cambian; null borra el dato opcional.
    must(await s.owner.rpc("update_player", { p_player: id, p_data: { sport_name: null } }));
    expect(await player(id)).toMatchObject({ sport_name: null, jersey_number: 5, position: "DEF" });

    const other = await addPlayer(s, { jersey_number: 8 });
    expect((await s.owner.rpc("update_player", { p_player: other, p_data: { jersey_number: 5 } })).error?.message).toMatch(/El número 5 ya lo usa/);
    expect((await s.owner.rpc("update_player", { p_player: other, p_data: { last_name: " " } })).error?.message).toMatch(/Falta el apellido/);
    expect((await s.owner.rpc("update_player", { p_player: other, p_data: { jersey_number: 100 } })).error?.message).toMatch(/entre 0 y 99/);
    expect((await s.owner.rpc("update_player", { p_player: other, p_data: { position: "XX" } })).error?.message).toMatch(/Posición inválida/);
    expect((await s.owner.rpc("update_player", { p_player: other, p_data: { team_id: null } })).error?.message).toMatch(/Elige el equipo/);
  });

  it("transfiere: guarda el historial, conserva sus suspensiones y mueve la cuenta del jugador", async () => {
    const id = await addPlayer(s, { jersey_number: 10, birthdate: "1995-01-01" });
    const fan = await confirmedFixture(`gestion.jugador.${randomUUID()}@demo.silkka.test`);
    must(await svc.from("athletes").update({ user_id: fan.id }).eq("id", (await player(id)).athlete_id as string).select("id"));
    must(await svc.from("memberships").insert({ organization_id: s.org, user_id: fan.id, role: "player", team_id: s.home }).select("id"));
    must(await s.owner.rpc("create_invitation", {
      p_org: s.org, p_role: "player", p_email: `gestion.${randomUUID()}@demo.silkka.test`, p_team: s.home, p_player: id,
    }));
    const pendingFor = async () => (must(await s.owner.rpc("list_pending_invitations", { p_org: s.org })) as Row[]).filter((i) => i.player_id === id);
    expect(await pendingFor()).toHaveLength(1);
    const sanction = must(await svc.from("sanctions").insert({ organization_id: s.org, player_id: id, reason: "Expulsión ficticia", matches_suspended: 2 }).select("id").single()).id;

    expect(must(await s.owner.rpc("update_player", { p_player: id, p_data: { team_id: s.away } }))).toEqual({ transferred: true });
    expect(await player(id)).toMatchObject({ team_id: s.away, jersey_number: 10, status: "active" });

    const history = must(await svc.from("player_team_history").select("team_id, left_at").eq("player_id", id).order("joined_at")) as Row[];
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({ team_id: s.home });
    expect(history[0]!.left_at).not.toBeNull();
    expect(history[1]).toMatchObject({ team_id: s.away, left_at: null });

    const memberships = must(await svc.from("memberships").select("team_id").eq("organization_id", s.org).eq("user_id", fan.id)) as Row[];
    expect(memberships).toEqual([{ team_id: s.away }]);
    expect(await pendingFor()).toHaveLength(0);
    expect((await svc.from("sanctions").select("player_id").eq("id", sanction).single()).data?.player_id).toBe(id);

    const audit = must(await svc.from("audit_log").select("action, data").eq("entity_id", id).eq("action", "player.transfer")) as Row[];
    expect(audit[0]?.data).toEqual({ from_team: s.home, to_team: s.away });
  });

  it("no transfiere a un equipo con el mismo número, el mismo nombre, dado de baja o de otra organización", async () => {
    const taken = await addPlayer(s, { team_id: s.away, jersey_number: 77, first_name: "Gemelo", last_name: "Ficticio Igual" });
    const id = await addPlayer(s, { jersey_number: 77 });
    expect((await s.owner.rpc("update_player", { p_player: id, p_data: { team_id: s.away } })).error?.message).toMatch(/El número 77 ya lo usa/);
    const twin = await addPlayer(s, { first_name: "gemelo", last_name: "ficticio igual" });
    expect((await s.owner.rpc("update_player", { p_player: twin, p_data: { team_id: s.away } })).error?.message).toMatch(/Ya hay un jugador con ese nombre/);
    expect(taken).toBeTruthy();

    const other = await sandbox("ajena");
    expect((await s.owner.rpc("update_player", { p_player: id, p_data: { team_id: other.home } })).error?.message).toMatch(/no pertenece a la organización/);
    const box = await sandbox("retirado");
    const retired = await addPlayer(box);
    must(await svc.from("teams").update({ status: "withdrawn" }).eq("id", box.away).select("id"));
    expect((await box.owner.rpc("update_player", { p_player: retired, p_data: { team_id: box.away } })).error?.message).toMatch(/dado de baja/);
  });

  it("solo el staff con permiso de deportes de esa organización puede editar", async () => {
    const id = await addPlayer(s);
    const other = await sandbox("intrusa");
    expect((await other.owner.rpc("update_player", { p_player: id, p_data: { first_name: "Intruso" } })).error?.code).toBe("42501");
    expect((await other.owner.rpc("set_player_active", { p_player: id, p_active: false })).error?.code).toBe("42501");
    expect((await other.owner.rpc("delete_player", { p_player: id })).error?.code).toBe("42501");

    const ref = await confirmedFixture(`gestion.arbitro.${randomUUID()}@demo.silkka.test`);
    must(await svc.from("memberships").insert({ organization_id: s.org, user_id: ref.id, role: "referee" }).select("id"));
    expect((await ref.client.rpc("update_player", { p_player: id, p_data: { first_name: "Árbitro" } })).error?.code).toBe("42501");

    const coord = await confirmedFixture(`gestion.coord.${randomUUID()}@demo.silkka.test`);
    must(await svc.from("memberships").insert({ organization_id: s.org, user_id: coord.id, role: "coordinator" }).select("id"));
    expect((await coord.client.rpc("update_player", { p_player: id, p_data: { sport_name: "Coordinado" } })).error).toBeNull();
    expect((await player(id)).sport_name).toBe("Coordinado");
  });
});

describe("set_player_active", () => {
  it("da de baja conservando el historial, libera el número y quita el acceso de su cuenta", async () => {
    const id = await addPlayer(s, { jersey_number: 33 });
    const fan = await confirmedFixture(`gestion.baja.${randomUUID()}@demo.silkka.test`);
    must(await svc.from("athletes").update({ user_id: fan.id }).eq("id", (await player(id)).athlete_id as string).select("id"));
    must(await svc.from("memberships").insert({ organization_id: s.org, user_id: fan.id, role: "player", team_id: s.home }).select("id"));
    must(await svc.from("sanctions").insert({ organization_id: s.org, player_id: id, reason: "Tarjeta ficticia" }).select("id"));

    expect((await s.owner.rpc("set_player_active", { p_player: id, p_active: false })).error).toBeNull();
    expect((await player(id)).status).toBe("archived");
    expect(must(await svc.from("sanctions").select("id").eq("player_id", id))).toHaveLength(1);
    expect(must(await svc.from("memberships").select("id").eq("organization_id", s.org).eq("user_id", fan.id))).toHaveLength(0);
    expect((await s.owner.rpc("update_player", { p_player: id, p_data: { first_name: "Otro" } })).error?.message).toMatch(/Reactiva al jugador/);

    // Otro jugador toma el 33; al reactivar se pide cambiar el número primero.
    const newcomer = await addPlayer(s, { jersey_number: 33 });
    expect((await s.owner.rpc("set_player_active", { p_player: id, p_active: true })).error?.message).toMatch(/El número 33 ya lo usa/);
    must(await s.owner.rpc("update_player", { p_player: newcomer, p_data: { jersey_number: 34 } }));
    expect((await s.owner.rpc("set_player_active", { p_player: id, p_active: true })).error).toBeNull();
    expect((await player(id)).status).toBe("active");
  });

  it("al reactivar vuelve a contar contra el cupo del plan", async () => {
    const box = await sandbox("cupo");
    const id = await addPlayer(box);
    must(await svc.from("players").insert(Array.from({ length: 399 }, (_, i) => ({
      organization_id: box.org, team_id: box.away, first_name: "Relleno", last_name: `Ficticio ${i}`,
    }))).select("id"));
    expect((await box.owner.rpc("set_player_active", { p_player: id, p_active: false })).error).toBeNull();
    await addPlayer(box, { team_id: box.away });
    const full = await box.owner.rpc("set_player_active", { p_player: id, p_active: true });
    expect(full.error?.message).toMatch(/Límite de jugadores del plan/);
  });
});

describe("delete_player", () => {
  it("borra a un jugador sin historial junto con su identidad deportiva", async () => {
    const id = await addPlayer(s);
    const athlete = (await player(id)).athlete_id as string;
    expect((await s.owner.rpc("delete_player", { p_player: id })).error).toBeNull();
    expect((await svc.from("players").select("id").eq("id", id)).data).toEqual([]);
    expect((await svc.from("athletes").select("id").eq("id", athlete)).data).toEqual([]);
  });

  it("no borra a quien ya tiene tarjetas o credencial: pide darlo de baja", async () => {
    const carded = await addPlayer(s);
    must(await svc.from("sanctions").insert({ organization_id: s.org, player_id: carded, reason: "Tarjeta ficticia" }).select("id"));
    const result = await s.owner.rpc("delete_player", { p_player: carded });
    expect(result.error?.message).toMatch(/ya tiene historial/);
    expect(result.error?.hint).toBe("player_has_history");

    const credentialed = await addPlayer(s);
    must(await svc.from("player_credentials").insert({
      organization_id: s.org, player_id: credentialed, source: "included", expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    }).select("id"));
    expect((await s.owner.rpc("delete_player", { p_player: credentialed })).error?.hint).toBe("player_has_history");
    expect(await player(credentialed)).toMatchObject({ status: "active" });
  });

  it("pide quitar la foto antes de borrar para no dejar archivos huérfanos", async () => {
    const id = await addPlayer(s, { birthdate: "1990-01-01" });
    must(await svc.from("players").update({ photo_path: `${s.org}/${id}/fotoficticia1.webp` }).eq("id", id).select("id"));
    expect((await s.owner.rpc("delete_player", { p_player: id })).error?.hint).toBe("player_has_photo");
    must(await svc.from("players").update({ photo_path: null }).eq("id", id).select("id"));
    expect((await s.owner.rpc("delete_player", { p_player: id })).error).toBeNull();
  });

  it("conserva la identidad deportiva si la cuenta del jugador ya la reclamó", async () => {
    const id = await addPlayer(s);
    const athlete = (await player(id)).athlete_id as string;
    const fan = await confirmedFixture(`gestion.borra.${randomUUID()}@demo.silkka.test`);
    must(await svc.from("athletes").update({ user_id: fan.id }).eq("id", athlete).select("id"));
    expect((await s.owner.rpc("delete_player", { p_player: id })).error).toBeNull();
    expect((await svc.from("athletes").select("id").eq("id", athlete)).data).toHaveLength(1);
  });
});
