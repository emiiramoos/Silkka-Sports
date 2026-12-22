/**
 * REVISION-4400 #4 y REVISION-5600 #3–4 · Disparadores heredados (4700 y 5800).
 * Quien escribe en una organización ajena recibe el rechazo de RLS o de la FK, no el cupo,
 * el estado de la suscripción ni nombres de equipos y ligas ajenos. Datos ficticios.
 */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { PostgrestError } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { activatePro, confirmedFixture, service, tournamentDates } from "./env.ts";

const svc = service();
function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error || r.data == null) throw new Error(r.error?.message ?? "Falta un dato ficticio");
  return r.data;
}
const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (query: string) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();

function sameRlsRejection(errors: (PostgrestError | null)[]) {
  for (const error of errors) {
    expect(error).toMatchObject({ code: "42501", message: errors[0]?.message, details: null, hint: null });
    expect(error?.message).toMatch(/row-level security/i);
    expect(error?.message).not.toMatch(/Club Secreto Bravo|Liga secreta/i);
  }
}

async function organization(tag: string) {
  const { client } = await confirmedFixture(`heredados.${tag}.${randomUUID()}@demo.silkka.test`);
  const legal = must(await client.rpc("my_pending_legal", { p_organizer: true })) as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: true, p_document_ids: legal.map((d) => d.id) })).error).toBeNull();
  const org = must(await client.rpc("create_organization", {
    p_name: `Liga ficticia ${tag}`, p_slug: `heredados-${tag}-${randomUUID().slice(0, 8)}`, p_plan_id: "silkka_pro",
  })) as string;
  await activatePro(org);
  const competition = must(await client.rpc("create_tournament", {
    p_org: org, p_name: `Torneo ficticio ${tag}`, p_league_name: `Liga secreta ${tag}`,
    p_starts_on: tournamentDates.starts_on, p_ends_on: tournamentDates.ends_on,
  })) as string;
  const league = must(await client.from("leagues").select("id").eq("organization_id", org).single()).id as string;
  const season = must(await svc.from("competitions").select("season_id").eq("id", competition).single()).season_id as string;
  const category = must(await client.rpc("draft_category", { p_org: org, p_competition: competition, p_name: "Libre ficticia" })) as string;
  const base = { p_org: org, p_competition: competition, p_category: category };
  must(await client.rpc("license_category", { ...base, p_expected_cents: 250000 }));
  const team = (name: string) => client.rpc("create_category_team", {
    ...base, p_league: league, p_name: name, p_short_name: "", p_color: "#1f7a3a",
  }).then((r) => must(r) as string);
  return { client, org, league, season, competition, team };
}

describe("disparadores heredados sin pistas de otra organización", () => {
  it("una suscripción ajena suspendida responde como RLS en ligas, equipos y jugadores", async () => {
    const a = await organization("a");
    const b = await organization("b");
    const bTeam = await b.team("Club secreto B");
    must(await svc.from("subscriptions").update({ status: "suspended" }).eq("organization_id", b.org).select("organization_id"));

    const league = await a.client.from("leagues").insert({ organization_id: b.org, name: "Intrusa", slug: `intrusa-${randomUUID().slice(0, 8)}` });
    const team = await a.client.from("teams").insert({ organization_id: b.org, league_id: b.league, name: "Club intruso" });
    const player = await a.client.from("players").insert({ organization_id: b.org, team_id: bTeam, first_name: "Jugador", last_name: "Intruso" });
    for (const r of [league, team, player]) {
      expect(r.error?.code).toBe("42501");
      expect(r.error?.hint ?? "").not.toMatch(/subscription_not_writable|plan_limit/);
    }
    expect(must(await svc.from("teams").select("id").eq("organization_id", b.org))).toHaveLength(1);
  });

  it("la organización propia sigue recibiendo el aviso de suscripción y el alta masiva respeta el cupo", async () => {
    const a = await organization("propia");
    const team = await a.team("Club propio");
    must(await svc.from("subscriptions").update({ status: "suspended" }).eq("organization_id", a.org).select("organization_id"));
    const blocked = await a.client.from("players").insert({ organization_id: a.org, team_id: team, first_name: "Jugador", last_name: "Suspendido" });
    expect(blocked.error).not.toBeNull();
    expect(must(await svc.from("players").select("id").eq("team_id", team))).toEqual([]);

    // Cupo de equipos con el conteo en AFTER: un alta masiva que lo excede se rechaza completa.
    must(await svc.from("subscriptions").update({ status: "active" }).eq("organization_id", a.org).select("organization_id"));
    const limit = Number(sql(`select p.max_teams from public.subscriptions s join public.plans p on p.id=s.plan_id where s.organization_id='${a.org}'`));
    const used = must(await svc.from("teams").select("id").eq("organization_id", a.org).eq("status", "active")).length;
    const rows = Array.from({ length: limit - used + 1 }, (_, i) => ({ organization_id: a.org, league_id: a.league, name: `Club masivo ${i}` }));
    const bulk = await svc.from("teams").insert(rows);
    expect(bulk.error?.message).toMatch(/Límite de equipos del plan/);
    expect(must(await svc.from("teams").select("id").eq("organization_id", a.org))).toHaveLength(used);
  });

  it("solo el gestor de B recibe el aviso de suspensión al crear un torneo en B", async () => {
    const a = await organization("estado-a");
    const b = await organization("estado-b");
    const insert = (client: typeof a.client, organization_id: string) => client.from("competitions").insert({
      organization_id, season_id: b.season, name: "Torneo ficticio", ...tournamentDates,
    });
    const active = await insert(a.client, b.org);
    must(await svc.from("subscriptions").update({ status: "suspended" }).eq("organization_id", b.org).select("organization_id").single());
    const suspended = await insert(a.client, b.org);
    const missing = await insert(a.client, randomUUID());
    sameRlsRejection([active.error, suspended.error, missing.error]);
    expect((await insert(b.client, b.org)).error).toMatchObject({ code: "P0001", hint: "subscription_not_writable" });
  });

  it("sedes, partidos y eventos ajenos responden igual exista o no lo que se nombra", async () => {
    const a = await organization("sedes-a");
    const b = await organization("sedes-b");
    const [home, away] = [await b.team("Club Secreto Bravo"), await b.team("Club Secreto Bravo Dos")];
    const venue = must(await svc.from("venues").insert({ organization_id: b.org, name: "Sede secreta", fields_count: 2 }).select("id").single()).id as string;
    const match = must(await svc.from("matches").insert({
      organization_id: b.org, competition_id: b.competition, round: 1, home_team_id: home, away_team_id: away,
      status: "approved", home_score: 1, away_score: 0,
    }).select("id").single()).id as string;
    const addVenue = (organization_id: string) => a.client.from("venues").insert({ organization_id, name: "Sede intrusa" });
    const addEvent = (match_id: string) => a.client.from("match_events").insert({
      organization_id: b.org, match_id, client_event_id: randomUUID(), type: "goal", team_id: home,
    });
    const addMatch = (venue_id: string) => a.client.from("matches").insert({
      organization_id: b.org, competition_id: b.competition, round: 2, home_team_id: home, away_team_id: away, venue_id, field_number: 1,
    });
    const active = await addVenue(b.org);
    sameRlsRejection([(await addEvent(match)).error, (await addEvent(randomUUID())).error]);
    sameRlsRejection([(await addMatch(venue)).error, (await addMatch(randomUUID())).error]);
    must(await svc.from("subscriptions").update({ status: "suspended" }).eq("organization_id", b.org).select("organization_id"));
    sameRlsRejection([active.error, (await addVenue(b.org)).error, (await addVenue(randomUUID())).error]);
    // Una ficha arbitral archivada ya no cuenta como pertenencia.
    const former = sql(`select id from auth.users where email like 'heredados.sedes-a.%' order by created_at desc limit 1`);
    sql(`insert into public.referees(organization_id,user_id,display_name,status) values ('${b.org}','${former}','Exárbitro ficticio','archived')`);
    sameRlsRejection([active.error, (await addVenue(b.org)).error]);
    // El gestor de B sigue viendo el motivo real.
    expect((await b.client.from("venues").insert({ organization_id: b.org, name: "Sede propia" })).error?.hint).toBe("subscription_not_writable");
  });

  it("un torneo en otra organización sin cupo responde como RLS; en la propia siguen el límite y el torneo extra", async () => {
    const a = await organization("torneo-a");
    const b = await organization("torneo-b");
    // B pasa a un plan con un solo torneo en curso, ya ocupado.
    must(await svc.from("subscriptions").update({ plan_id: "organizador" }).eq("organization_id", b.org).select("organization_id"));
    const intruder = await a.client.from("competitions").insert({
      organization_id: b.org, season_id: b.season, name: "Torneo intruso",
      starts_on: tournamentDates.starts_on, ends_on: tournamentDates.ends_on,
    });
    expect(intruder.error?.code).toBe("42501");
    expect(intruder.error?.hint ?? "").not.toMatch(/plan_limit/);

    // Dentro de B el límite y el torneo extra siguen funcionando.
    const full = await b.client.rpc("create_tournament", {
      p_org: b.org, p_name: "Torneo B sin cupo", p_league: b.league,
      p_starts_on: tournamentDates.starts_on, p_ends_on: tournamentDates.ends_on,
    });
    expect(full.error?.hint).toBe("plan_limit_competitions");
    const extra = sql(`insert into public.competition_extras(organization_id,status,price_cents) values ('${b.org}','paid',30000) returning id`);
    const own = await b.client.rpc("create_tournament", {
      p_org: b.org, p_name: "Segundo torneo B", p_league: b.league,
      p_starts_on: tournamentDates.starts_on, p_ends_on: tournamentDates.ends_on,
    });
    expect(own.error).toBeNull();
    expect(sql(`select used_at is not null from public.competition_extras where id='${extra}'`)).toBe("t");
  });

  it("un atleta compartido no revela el club ni la liga de la otra organización", async () => {
    const a = await organization("atleta-a");
    const b = await organization("atleta-b");
    const aTeam = await a.team("Club A ficticio");
    const aTeam2 = await a.team("Club A dos");
    const bTeam = await b.team("Club Secreto Bravo");
    const athlete = sql("insert into public.athletes default values returning id");
    const aPlayer = sql(`select set_config('app.registration_athlete','${athlete}',false);
      insert into public.players(organization_id,team_id,athlete_id,first_name,last_name)
      values ('${a.org}','${aTeam}','${athlete}','Atleta','Compartido') returning id`).split("\n").pop()!;
    sql(`select set_config('app.registration_athlete','${athlete}',false);
      insert into public.players(organization_id,team_id,athlete_id,first_name,last_name)
      values ('${b.org}','${bTeam}','${athlete}','Atleta','Compartido')`);

    const onlyA = must(await a.client.from("players").insert({
      organization_id: a.org, team_id: aTeam, first_name: "Atleta", last_name: "Ficticio",
    }).select("athlete_id").single()).athlete_id;
    const insertInB = (athlete_id: string, team_id: string) => a.client.from("players").insert({
      organization_id: b.org, team_id, athlete_id, first_name: "Atleta", last_name: "Ficticio",
    });
    const shared = await insertInB(athlete, bTeam);
    const unshared = await insertInB(onlyA, bTeam);
    const missingTeam = await insertInB(athlete, randomUUID());
    sameRlsRejection([shared.error, unshared.error, missingTeam.error]);

    const movedOrg = await a.client.from("players").update({ organization_id: b.org, team_id: bTeam }).eq("id", aPlayer);
    expect(movedOrg.error?.code).toBe("42501");
    expect(JSON.stringify(movedOrg.error)).not.toMatch(/Secreto Bravo|Liga secreta|player_same_league/i);

    const moved = await a.client.from("players").update({ team_id: bTeam }).eq("id", aPlayer);
    expect(moved.error).not.toBeNull();
    expect(moved.error?.hint ?? "").not.toBe("player_same_league");
    expect(`${moved.error?.message} ${moved.error?.details ?? ""}`).not.toMatch(/Secreto Bravo|Liga secreta/);
    expect(sql(`select team_id from public.players where id='${aPlayer}'`)).toBe(aTeam);

    // En su propia organización, un atleta que solo juega en B y uno que no existe dan la misma respuesta.
    const onlyB = must(await svc.from("players").insert({ organization_id: b.org, team_id: bTeam, first_name: "Atleta", last_name: "Ajeno" }).select("athlete_id").single()).athlete_id;
    const [foreign, unknown] = await Promise.all([onlyB, randomUUID()].map((athlete_id) =>
      a.client.from("players").insert({ organization_id: a.org, team_id: aTeam, athlete_id, first_name: "Atleta", last_name: "Ficticio" })));
    expect(foreign!.error).toMatchObject({ code: "42501" });
    expect(foreign!.error).toEqual(unknown!.error);
    // Uno sin fichas (se borró la última) tampoco se puede tomar por su identificador.
    const orphan = sql("insert into public.athletes default values returning id");
    expect((await a.client.from("players").insert({ organization_id: a.org, team_id: aTeam, athlete_id: orphan, first_name: "Atleta", last_name: "Ficticio" })).error).toEqual(unknown!.error);

    // En su propia liga la regla sigue: no puede estar en dos equipos a la vez.
    const twice = await a.client.from("players").insert({ organization_id: a.org, team_id: aTeam2, athlete_id: athlete, first_name: "Atleta", last_name: "Compartido" });
    expect(twice.error?.hint).toBe("player_same_league");
  });
});
