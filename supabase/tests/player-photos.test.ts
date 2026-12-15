/**
 * T-09 · Fotos de jugadores en Storage (migración 1500).
 * Bucket privado; acceso por organización, entrenador, el propio jugador y árbitro asignado.
 * Solo datos y bytes ficticios.
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { legacyOrganization, ORG, anon, confirmedFixture, email, service, signIn, tournamentDates } from "./env.ts";

const svc = service();
const BUCKET = "player-photos";
const bytes = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 0xff, 0xd9])], { type: "image/jpeg" });
type Row = Record<string, unknown>;

function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error || result.data === null || result.data === undefined) throw new Error(result.error?.message ?? "Faltan datos ficticios");
  return result.data;
}

async function acceptLegal(client: SupabaseClient, organizer = false) {
  const pending = must(await client.rpc("my_pending_legal", { p_organizer: organizer })) as { id: string }[];
  expect((await client.rpc("accept_current_legal", { p_organizer: organizer, p_document_ids: pending.map((d) => d.id) })).error).toBeNull();
}

interface Sandbox {
  org: string; owner: SupabaseClient; coordinator: SupabaseClient; referee: SupabaseClient; otherReferee: SupabaseClient;
  player: SupabaseClient; playerId: string; awayPlayer: string; benchPlayer: string; minor: string;
}

async function sandbox(): Promise<Sandbox> {
  const host = await confirmedFixture(`foto.${randomUUID()}@demo.silkka.test`);
  await acceptLegal(host.client, true);
  const org = must(await legacyOrganization(host.client, {
    p_name: "Liga ficticia de fotos", p_slug: `foto-${randomUUID().slice(0, 12)}`, p_plan_id: "organizador",
  })) as string;
  const league = must(await svc.from("leagues").insert({ organization_id: org, name: "Liga ficticia", slug: "liga-fotos", is_public: false }).select("id").single()).id as string;
  const season = must(await svc.from("seasons").insert({ organization_id: org, league_id: league, name: "Temporada ficticia" }).select("id").single()).id as string;
  const competition = must(await svc.from("competitions").insert({ ...tournamentDates, organization_id: org, season_id: season, name: "Torneo ficticio" }).select("id").single()).id as string;
  const [home, away, bench] = (must(await svc.from("teams").insert([
    { organization_id: org, league_id: league, name: "Club Cima Ficticio" },
    { organization_id: org, league_id: league, name: "Club Brisa Ficticio" },
    { organization_id: org, league_id: league, name: "Club Banca Ficticio" },
  ]).select("id")) as Row[]).map((t) => t.id as string) as [string, string, string];

  const account = await confirmedFixture(`foto.jugador.${randomUUID()}@demo.silkka.test`);
  const addPlayer = async (team: string, extra: Row = {}, user?: string) => {
    const athlete = must(await svc.from("athletes").insert(user ? { user_id: user } : {}).select("id").single()).id as string;
    return must(await svc.from("players").insert({
      organization_id: org, athlete_id: athlete, team_id: team, first_name: "Jugador", last_name: "Demo", birthdate: "1995-03-01", ...extra,
    }).select("id").single()).id as string;
  };
  const playerId = await addPlayer(home, {}, account.id);
  const awayPlayer = await addPlayer(away);
  const benchPlayer = await addPlayer(bench);
  const minor = await addPlayer(home, { birthdate: "2014-05-01" });

  const ref = await confirmedFixture(`foto.arbitro.${randomUUID()}@demo.silkka.test`);
  must(await svc.from("memberships").insert({ organization_id: org, user_id: ref.id, role: "referee" }).select("id"));
  const refereeId = must(await svc.from("referees").insert({ organization_id: org, user_id: ref.id, display_name: "Árbitro ficticio" }).select("id").single()).id as string;
  const other = await confirmedFixture(`foto.arbitro2.${randomUUID()}@demo.silkka.test`);
  must(await svc.from("memberships").insert({ organization_id: org, user_id: other.id, role: "referee" }).select("id"));
  must(await svc.from("referees").insert({ organization_id: org, user_id: other.id, display_name: "Árbitro sin partido" }).select("id"));
  const coord = await confirmedFixture(`foto.coord.${randomUUID()}@demo.silkka.test`);
  must(await svc.from("memberships").insert({ organization_id: org, user_id: coord.id, role: "coordinator" }).select("id"));
  must(await svc.from("matches").insert({
    organization_id: org, competition_id: competition, round: 1, home_team_id: home, away_team_id: away,
    referee_id: refereeId, scheduled_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  }).select("id"));
  return {
    org, owner: host.client, coordinator: coord.client, referee: ref.client, otherReferee: other.client,
    player: account.client, playerId, awayPlayer, benchPlayer, minor,
  };
}

const pathFor = (org: string, player: string) => `${org}/${player}/${randomUUID().replaceAll("-", "")}.jpg`;
const upload = (client: SupabaseClient, path: string) => client.storage.from(BUCKET).upload(path, bytes(), { contentType: "image/jpeg" });
const canRead = async (client: SupabaseClient, path: string) => !(await client.storage.from(BUCKET).download(path)).error;

let s: Sandbox;
let foreignOwner: SupabaseClient;
beforeAll(async () => {
  s = await sandbox();
  foreignOwner = await signIn(email("owner", ORG.cumbres));
});

describe("Fotos de jugadores: escritura", () => {
  it("el staff sube la foto y la asigna al jugador", async () => {
    const path = pathFor(s.org, s.playerId);
    expect((await upload(s.owner, path)).error).toBeNull();
    expect((await s.owner.from("players").update({ photo_path: path }).eq("id", s.playerId)).error).toBeNull();
    expect((await s.coordinator.from("players").select("photo_path").eq("id", s.playerId).single()).data?.photo_path).toBe(path);
  });

  it("nadie de otra organización, ni árbitros ni el jugador, puede subir", async () => {
    expect((await upload(foreignOwner, pathFor(s.org, s.playerId))).error).not.toBeNull();
    expect((await upload(s.referee, pathFor(s.org, s.playerId))).error).not.toBeNull();
    expect((await upload(s.player, pathFor(s.org, s.playerId))).error).not.toBeNull();
    expect((await upload(anon(), pathFor(s.org, s.playerId))).error).not.toBeNull();
  });

  it("rechaza rutas que no corresponden a un jugador de la organización", async () => {
    const foreignOrg = must(await svc.from("organizations").select("id").eq("slug", ORG.cumbres).single()).id as string;
    expect((await upload(s.owner, pathFor(foreignOrg, s.playerId))).error).not.toBeNull();
    expect((await upload(s.owner, pathFor(s.org, randomUUID()))).error).not.toBeNull();
    expect((await upload(s.owner, `${s.org}/${s.playerId}/../../x.jpg`)).error).not.toBeNull();
    expect((await s.owner.storage.from(BUCKET).upload(`${s.org}/${s.playerId}/foto-ficticia.png`, bytes(), { contentType: "image/png" })).error).not.toBeNull();
  });

  it("photo_path solo acepta fotos subidas de ese mismo jugador", async () => {
    const other = pathFor(s.org, s.awayPlayer);
    expect((await upload(s.owner, other)).error).toBeNull();
    const wrong = await s.owner.from("players").update({ photo_path: other }).eq("id", s.playerId);
    expect(wrong.error?.hint).toBe("photo_path_invalid");
    const missing = await s.owner.from("players").update({ photo_path: pathFor(s.org, s.playerId) }).eq("id", s.playerId);
    expect(missing.error?.hint).toBe("photo_missing");
    const external = await s.owner.from("players").update({ photo_path: "https://example.invalid/x.jpg" }).eq("id", s.playerId);
    expect(external.error?.hint).toBe("photo_path_invalid");
  });

  it("menores y fecha de nacimiento desconocida: requiere consentimiento del tutor", async () => {
    const unknown = must(await svc.from("players").select("athlete_id, team_id").eq("id", s.benchPlayer).single());
    const athlete = must(await svc.from("athletes").insert({}).select("id").single()).id as string;
    const noBirthdate = must(await svc.from("players").insert({
      organization_id: s.org, athlete_id: athlete, team_id: unknown.team_id, first_name: "Jugador", last_name: "Sin fecha",
    }).select("id").single()).id as string;
    expect((await upload(s.owner, pathFor(s.org, noBirthdate))).error).not.toBeNull();
    expect((await upload(s.owner, pathFor(s.org, s.minor))).error).not.toBeNull();
    must(await svc.from("players").update({ guardian_name: "Tutor ficticio", guardian_consent_at: new Date().toISOString() }).eq("id", s.minor).select("id"));
    const path = pathFor(s.org, s.minor);
    expect((await upload(s.owner, path)).error).toBeNull();
    expect((await s.owner.from("players").update({ photo_path: path }).eq("id", s.minor)).error).toBeNull();
  });
});

describe("Fotos de jugadores: lectura", () => {
  let home: string; let bench: string;
  beforeAll(async () => {
    home = must(await svc.from("players").select("photo_path").eq("id", s.playerId).single()).photo_path as string;
    bench = pathFor(s.org, s.benchPlayer);
    expect((await upload(s.owner, bench)).error).toBeNull();
  });

  it("staff y el propio jugador la ven", async () => {
    expect(await canRead(s.owner, home)).toBe(true);
    expect(await canRead(s.coordinator, home)).toBe(true);
    expect(await canRead(s.player, home)).toBe(true);
    expect(await canRead(s.player, bench)).toBe(false);
  });

  it("el árbitro asignado ve solo a los equipos de su partido próximo", async () => {
    expect(await canRead(s.referee, home)).toBe(true);
    expect(await canRead(s.referee, bench)).toBe(false);
    expect(await canRead(s.otherReferee, home)).toBe(false);
  });

  it("otra organización y anónimos no la ven", async () => {
    expect(await canRead(foreignOwner, home)).toBe(false);
    expect(await canRead(anon(), home)).toBe(false);
    expect((await foreignOwner.storage.from(BUCKET).list(s.org)).data ?? []).toHaveLength(0);
  });

  it("el bucket es privado", async () => {
    const bucket = must(await svc.storage.getBucket(BUCKET));
    expect(bucket.public).toBe(false);
  });
});
