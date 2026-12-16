// T-31. Solo cuentas, datos y archivos ficticios en Supabase local.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { anon, confirmedFixture, service } from "./env.ts";
import { acceptLegal, fictitiousCurp, organization, player, value } from "./registration-fixtures.ts";

type Org = Awaited<ReturnType<typeof organization>>;
const db = service();
let home: Org, away: Org;
beforeAll(async () => { [home, away] = await Promise.all([organization(), organization()]); });

async function account(accept = true) {
  const user = await confirmedFixture(`solicitud.${randomUUID()}@demo.silkka.test`);
  if (accept) await acceptLegal(user.client);
  return user;
}
const fields = (birthdate = "1992-03-04") => ({ first_name: "Persona", last_name: "Ficticia", sport_name: "Prueba",
  birthdate, curp: fictitiousCurp(birthdate), curp_consent: true, position: "MED" });
const link = async (box: Org, max?: number) =>
  value(await box.owner.rpc("create_team_registration_link", { p_team: box.team, ...(max == null ? {} : { p_max_uses: max }) })) as string;
const submit = (user: SupabaseClient, token: string, data: ReturnType<typeof fields>) =>
  user.rpc("submit_player_registration", { p_token: token, p_data: data });
const approve = (client: SupabaseClient, id: string, number?: number) =>
  client.rpc("approve_player_registration", { p_registration: id, ...(number == null ? {} : { p_jersey: number }) });
const preview = (token: string) => anon().rpc("preview_team_registration", { p_token: token });
function sql(text: string) {
  execFileSync("docker", ["exec", "-i", "supabase_db_silkka-sports", "psql", "-U", "postgres", "-XAt", "-v", "ON_ERROR_STOP=1", "-c", text]);
}
async function photo(user: SupabaseClient, org: string, id: string) {
  const path = `reg/${org}/${id}/${randomUUID()}.jpg`;
  const file = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 0xff, 0xd9])], { type: "image/jpeg" });
  value(await user.storage.from("player-photos").upload(path, file));
  expect((await user.rpc("set_registration_photo", { p_registration: id, p_path: path })).error).toBeNull();
  return path;
}
const canRead = async (client: SupabaseClient, path: string) => !(await client.storage.from("player-photos").download(path)).error;

describe("Inscripción por equipo", () => {
  it("usa el tope configurado, respeta los 14 días y no revoca al rechazar un cupo inválido", async () => {
    const box = await organization();
    expect(value(await box.owner.rpc("registration_max_per_link"))).toBe(25);
    const token = await link(box);
    const row = value(await box.owner.from("team_registration_links").select("created_at,expires_at,max_uses")
      .eq("team_id", box.team).single());
    expect(row.max_uses).toBe(25);
    expect(Date.parse(row.expires_at) - Date.parse(row.created_at)).toBe(14 * 86400000);
    for (const places of [0, 26, 60]) {
      expect((await box.owner.rpc("create_team_registration_link", { p_team: box.team, p_max_uses: places })).error?.code).toBe("22023");
    }
    expect((await away.owner.rpc("create_team_registration_link", { p_team: box.team })).error?.code).toBe("42501");
    expect(value(await preview(token))[0].remaining).toBe(25);
  });

  it("dos emisiones concurrentes dejan un solo link activo y conservan la solicitud anterior", async () => {
    const box = await organization(), user = await account(), old = await link(box);
    const id = value(await submit(user.client, old, fields()));
    const tokens = await Promise.all([link(box), link(box)]);
    expect(value(await preview(old))).toEqual([]);
    const results = await Promise.all(tokens.map(preview));
    expect(results.flatMap(r => value(r))).toHaveLength(1);
    expect(value(await box.owner.rpc("list_team_registration_links", { p_org: box.org }))
      .filter((r: { revoked_at: string | null }) => !r.revoked_at)).toHaveLength(1);
    expect(value(await user.client.rpc("my_player_registrations", { p_token: old }))[0].id).toBe(id);
  });

  it("ajusta los links históricos con la misma operación de la migración sin borrar registros", async () => {
    const box = await organization(), user = await account(), token = await link(box);
    const id = value(await submit(user.client, token, fields()));
    // Simula el ajuste anterior dentro de una transacción invisible para las demás pruebas.
    sql(`begin;
      update public.platform_settings set value='60' where key='registration.max_per_link';
      update public.team_registration_links set max_uses=60 where team_id='${box.team}';
      do $$ begin
        if public.registration_max_per_link() <> 60 or not exists(select from public.team_registration_links
          where team_id='${box.team}' and max_uses=60) then raise exception 'Falta el link histórico'; end if;
      end $$;
      update public.platform_settings set value='25' where key='registration.max_per_link';
      do $$ begin
        if not exists(select from public.team_registration_links l join public.player_registrations r on r.link_id=l.id
          where r.id='${id}' and l.max_uses=25 and r.status='pending') then raise exception 'Ajuste incompleto'; end if;
      end $$;
      rollback;`);
  });

  it("muestra el mensaje público de cupo lleno solo para un link vigente", async () => {
    const box = await organization(), token = await link(box), user = await account();
    const message = () => anon().rpc("registration_full_message", { p_token: token });
    expect((await message()).data).toBeNull();
    const id = value(await submit(user.client, token, fields()));
    // Las aprobadas también ocupan lugar. Solo se usan datos ficticios en esta organización.
    sql(`insert into public.player_registrations(organization_id,team_id,link_id,user_id,first_name,last_name,
      birthdate,curp_hash,curp_masked,curp_consent_at,status)
      select organization_id,team_id,link_id,user_id,first_name,last_name,birthdate,curp_hash,curp_masked,curp_consent_at,'approved'
      from public.player_registrations cross join generate_series(1,24) where id='${id}'`);
    expect(value(await preview(token))).toEqual([]);
    expect(value(await message())).toBe("Este link ya llegó a 25 jugadores. Pide al administrador de tu liga que hable con Silkka si necesitan más lugares.");
    expect((await submit((await account()).client, token, fields())).error?.code).toBe("22023");
    await link(box);
    expect((await message()).data).toBeNull();
  });

  it("conserva el atleta entre organizaciones, el QR, la foto, la membresía y el aislamiento", async () => {
    const user = await account();
    const data = fields();
    const original = await player(away);
    value(await away.owner.rpc("set_player_curp", { p_player: original.id, p_curp: data.curp }));
    const token = await link(home);
    // Saber el CURP no basta para reclamar un perfil sin cuenta de otra organización.
    expect((await submit(user.client, token, data)).error?.hint).toBe("curp_claim_required");
    // La organización de origen lo invita y la persona liga su cuenta (equivale a aceptar la invitación).
    value(await db.from("athletes").update({ user_id: user.id }).eq("id", original.athlete_id).select("id"));
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(value(await preview(token))[0]).toMatchObject({ organization_id: home.org, team_name: "Equipo ficticio", remaining: 25 });
    const id = value(await submit(user.client, token, data));
    expect(value(await submit(user.client, token, data))).toBe(id);
    expect((await approve(home.owner, id)).error?.hint).toBe("photo_missing");
    const wrong = `reg/${home.org}/${randomUUID()}/foto-ficticia.jpg`;
    expect((await user.client.rpc("set_registration_photo", { p_registration: id, p_path: wrong })).error?.hint).toBe("photo_path_invalid");
    const path = await photo(user.client, home.org, id);
    expect((await away.owner.rpc("set_registration_photo", { p_registration: id, p_path: path })).error?.code).toBe("42501");
    expect(await canRead(away.owner, path)).toBe(false);
    expect((await approve(away.owner, id)).error?.code).toBe("42501");
    expect((await approve(user.client, id)).error?.code).toBe("42501");
    expect(value(await away.owner.rpc("list_player_registrations", { p_org: home.org }))).toEqual([]);
    expect(value(await away.owner.from("player_registrations").select("id").eq("id", id))).toEqual([]);
    expect((await anon().from("player_registrations").select("id")).error).toBeTruthy();
    for (const client of [home.owner, user.client, anon(), db]) {
      expect((await client.from("player_registrations").select("curp_hash")).error).toBeTruthy();
      expect((await client.from("player_registrations").update({ status: "approved" }).eq("id", id)).error).toBeTruthy();
    }
    const listed = value(await home.owner.rpc("list_player_registrations", { p_org: home.org })).find((r: { id: string }) => r.id === id);
    expect(listed).toMatchObject({ photo_path: path, curp_masked: "XAXX************" + data.curp.slice(-2), existing_curp: false });
    const playerId = value(await approve(home.owner, id, 17));
    expect(value(await db.from("players").select("athlete_id,team_id,status,jersey_number,photo_path").eq("id", playerId).single()))
      .toMatchObject({ athlete_id: original.athlete_id, team_id: home.team, status: "active", jersey_number: 17, photo_path: path });
    expect(value(await user.client.rpc("my_credentials"))).toEqual(expect.arrayContaining([
      expect.objectContaining({ player_id: playerId, credential_token: expect.any(String) }),
      expect.objectContaining({ player_id: original.id }),
    ]));
    expect(value(await db.from("memberships").select("role").eq("team_id", home.team).eq("user_id", user.id))).toContainEqual({ role: "player" });
    expect(value(await user.client.rpc("my_player_registrations"))[0]).toMatchObject({ status: "approved", player_id: playerId });
    expect(await canRead(home.owner, path)).toBe(true);
    expect(await canRead(user.client, path)).toBe(true);
    expect((await user.client.rpc("set_registration_photo", { p_registration: id, p_path: path })).error?.code).toBe("42501");
    expect(value(await db.from("audit_log").select("data").eq("entity_id", playerId).eq("action", "player.registration_approved").single()).data)
      .toEqual({ registration: id, team: home.team });
    expect((await submit(user.client, token, data)).error?.hint).toBe("player_same_league");
    const another = await account();
    expect((await submit(another.client, token, data)).error?.hint).toBe("curp_other_account");
    expect((await submit(user.client, token, fields("1993-04-05"))).error?.hint).toBe("curp_mismatch_account");
  });

  it("la última plaza se reserva una sola vez y el reintento recupera el mismo id", async () => {
    const token = await link(home, 1);
    const users = await Promise.all([account(), account()]);
    const data = fields();
    const results = await Promise.all(users.map(u => submit(u.client, token, data)));
    expect(results.filter(r => !r.error)).toHaveLength(1);
    const index = results.findIndex(r => r.data);
    expect(value(await preview(token))).toEqual([]);
    expect(value(await submit(users[index]!.client, token, data))).toBe(results[index]!.data);
    expect(value(await users[index]!.client.rpc("my_player_registrations", { p_token: token }))[0].status).toBe("pending");
    expect((await users[index]!.client.rpc("cancel_player_registration", { p_registration: results[index]!.data })).error).toBeNull();
    expect(value(await preview(token))[0].remaining).toBe(1);
  });

  it("rechaza con motivo, permite borrar la foto y volver a enviar", async () => {
    const user = await account(), data = fields(), token = await link(home);
    const id = value(await submit(user.client, token, data));
    const path = await photo(user.client, home.org, id);
    expect((await home.owner.rpc("reject_player_registration", { p_registration: id, p_reason: " " })).error?.code).toBe("22023");
    expect(value(await home.owner.rpc("reject_player_registration", { p_registration: id, p_reason: "Repite la foto" }))).toBe(path);
    expect(value(await home.owner.storage.from("player-photos").remove([path]))).toHaveLength(1);
    expect(await canRead(user.client, path)).toBe(false);
    expect(value(await user.client.rpc("my_player_registrations"))[0]).toMatchObject({ status: "rejected", reject_reason: "Repite la foto" });
    expect(value(await submit(user.client, token, data))).not.toBe(id);
  });

  it("exige confirmación, documentos, consentimiento propio, edad y fecha coherente", async () => {
    const user = await account(false), token = await link(home), data = fields();
    expect((await submit(user.client, token, data)).error?.hint).toBe("registration_legal");
    await acceptLegal(user.client);
    sql(`update auth.users set email_confirmed_at=null where id='${user.id}'`);
    try { expect((await submit(user.client, token, data)).error?.hint).toBe("registration_email"); }
    finally { sql(`update auth.users set email_confirmed_at=now() where id='${user.id}'`); }
    expect((await submit(user.client, token, { ...data, curp_consent: false })).error?.code).toBe("22023");
    expect((await submit(user.client, token, { ...data, birthdate: "1999-01-01" })).error?.hint).toBe("curp_birthdate_mismatch");
    expect((await submit(user.client, token, fields(new Date().getUTCFullYear() + "-01-01"))).error?.hint).toBe("registration_minor");
  });

  it("revalida identidad y número al aprobar dos solicitudes con el mismo CURP", async () => {
    const box = await organization(), data = fields(), token = await link(box);
    const users = await Promise.all([account(), account()]);
    const ids = await Promise.all(users.map(async u => {
      const id = value(await submit(u.client, token, data));
      await photo(u.client, box.org, id);
      return id;
    }));
    const roster = await player(box);
    value(await db.from("players").update({ jersey_number: 9, first_name: data.first_name, last_name: data.last_name }).eq("id", roster.id).select("id"));
    expect((await approve(box.owner, ids[0]!, 9)).error?.hint).toBe("player_jersey");
    value(await approve(box.owner, ids[0]!, 10));
    expect((await approve(box.owner, ids[1]!, 11)).error?.hint).toBe("curp_other_account");
    expect(value(await box.owner.rpc("list_player_registrations", { p_org: box.org }))[0])
      .toMatchObject({ id: ids[1], existing_curp: true, duplicate_name: true });
  });

  it("un link vencido o revocado no abre ni admite altas", async () => {
    const user = await account(), data = fields();
    for (const expired of [true, false]) {
      const token = await link(home);
      const id = value(await home.owner.rpc("list_team_registration_links", { p_org: home.org }))[0].id;
      if (expired) sql(`update public.team_registration_links set created_at=now()-interval '2 days', expires_at=now()-interval '1 day' where id='${id}'`);
      else expect((await home.owner.rpc("revoke_team_registration_link", { p_link: id })).error).toBeNull();
      expect(value(await preview(token))).toEqual([]);
      expect((await submit(user.client, token, data)).error).toBeTruthy();
    }
  });

  it("el límite del plan se aplica al aprobar y se revierte toda la operación", async () => {
    const box = await organization(), user = await account(), token = await link(box);
    const limit = value(await db.from("plans").select("max_players").eq("id", "organizador").single()).max_players as number;
    value(await db.from("players").insert(Array.from({ length: limit }, (_, i) => ({
      organization_id: box.org, team_id: box.team, first_name: "Prueba", last_name: `Ficticia ${i}`,
    }))).select("id"));
    const id = value(await submit(user.client, token, fields()));
    await photo(user.client, box.org, id);
    expect((await approve(box.owner, id)).error?.hint).toBe("plan_limit_players");
    expect(value(await user.client.rpc("my_player_registrations"))[0]).toMatchObject({ status: "pending", player_id: null });
    expect(value(await user.client.rpc("my_credentials"))).toEqual([]);
  });
});
