import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../../packages/types/src/database.ts";
import { ORG, activatePro, anon, confirmedFixture, email, service, signIn, licenseTeams } from "./env.ts";

type Client = SupabaseClient<Database>;
const svc = service() as Client;
const address = () => `invitacion.${randomUUID()}@demo.silkka.test`;
let org: string;
let owner: Client;
let admin: Client;
let referee: Client;
let coordinator: Client;
let foreign: Client;
let leagueAdminId: string;
let leagueAdmin: Client;

function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error || result.data === null || result.data === undefined) throw new Error(result.error?.message ?? "Faltan datos ficticios");
  return result.data;
}

function psql(sql: string) {
  return execFileSync("docker", [
    "exec", "-i", "supabase_db_silkka-sports", "psql", "-U", "postgres", "-XAt", "-v", "ON_ERROR_STOP=1", "-c", sql,
  ], { encoding: "utf8" }).trim();
}

async function fixture(mail = address()) {
  const { client, id } = await confirmedFixture(mail);
  return { client: client as Client, id, mail };
}

async function acceptLegal(client: Client, organizer = false) {
  const pending = must(await client.rpc("my_pending_legal", { p_organizer: organizer }));
  expect((await client.rpc("accept_current_legal", {
    p_organizer: organizer, p_document_ids: pending.map((d) => d.id),
  })).error).toBeNull();
}

/** Organización desechable para fichas que no se pueden borrar (Player Plus conserva su historial). */
async function sandboxOrg() {
  const host = await fixture();
  await acceptLegal(host.client, true);
  const id = must(await host.client.rpc("create_organization", {
    p_name: "Liga ficticia desechable", p_slug: `desechable-${randomUUID()}`, p_plan_id: "silkka_pro",
  }));
  await activatePro(id as string);
  const league = must(await svc.from("leagues").insert({
    organization_id: id, name: "Liga ficticia", slug: "liga-ficticia", is_public: false,
  }).select("id").single());
  const team = must(await svc.from("teams").insert({
    organization_id: id, league_id: league.id, name: "Equipo ficticio",
  }).select("id").single());
  await licenseTeams(id, [team.id]);
  return { id, owner: host.client, team: team.id };
}

async function invite(mail: string, role: Database["public"]["Enums"]["org_role"] = "referee", scope = {}) {
  return must(await owner.rpc("create_invitation", { p_org: org, p_role: role, p_email: mail, ...scope }));
}

beforeAll(async () => {
  [owner, admin, referee, coordinator, foreign] = await Promise.all([
    signIn(email("owner", ORG.valle)), signIn("superadmin@demo.silkka.test"),
    signIn(email("arbitro", ORG.valle)), signIn(email("coordinador", ORG.valle)),
    signIn(email("owner", ORG.cumbres)),
  ]) as [Client, Client, Client, Client, Client];
  org = must(await svc.from("organizations").select("id").eq("slug", ORG.valle).single()).id;
  const staff = await fixture();
  expect((await svc.from("memberships").insert({ organization_id: org, user_id: staff.id, role: "league_admin" })).error).toBeNull();
  leagueAdmin = staff.client;
  leagueAdminId = staff.id;
});

// La liga demo tiene cupo para 3 administradores: hay que dejarlo como estaba para las demás pruebas.
afterAll(async () => { expect((await svc.from("memberships").delete().eq("user_id", leagueAdminId)).error).toBeNull(); });

describe("Invitaciones de un solo uso", () => {
  it("verifica correo normalizado, versiones legales y uso único, con reintento idempotente", async () => {
    const user = await fixture();
    const token = await invite(user.mail.toUpperCase(), "coordinator");
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(must(await (anon() as Client).rpc("preview_invitation", { p_token: token }))).toEqual([
      expect.objectContaining({ email: user.mail, role: "coordinator" }),
    ]);
    expect(must(await foreign.rpc("preview_invitation", { p_token: token }))[0]).toMatchObject({ email: null, email_matches: false });
    expect((await foreign.rpc("accept_invitation", { p_token: token })).error?.message).toMatch(/correo confirmada/);
    expect((await user.client.rpc("accept_invitation", { p_token: token })).error?.message).toMatch(/documentos vigentes/);
    await acceptLegal(user.client);
    const expected = [{ organization_id: org, role: "coordinator" }];
    const concurrent = await Promise.all([
      user.client.rpc("accept_invitation", { p_token: token }),
      user.client.rpc("accept_invitation", { p_token: token }),
    ]);
    for (const result of concurrent) expect(must(result)).toEqual(expected);
    expect(must(await user.client.from("memberships").select("role").eq("user_id", user.id))).toEqual([{ role: "coordinator" }]);
    expect((await foreign.rpc("accept_invitation", { p_token: token })).error?.message).toBe("La invitación ya no está disponible");
    expect(must(await owner.rpc("list_pending_invitations", { p_org: org })).some((i) => i.email === user.mail)).toBe(false);
  });

  it("rechaza tokens vencidos, revocados y cuentas con correo sin confirmar", async () => {
    const user = await fixture();
    await acceptLegal(user.client);
    const pending = async () => {
      const token = await invite(user.mail);
      const items = must(await owner.rpc("list_pending_invitations", { p_org: org }));
      return { token, id: items.find((i) => i.email === user.mail)!.id };
    };
    const expired = await pending();
    psql(`update public.invitations set expires_at = now() - interval '1 second' where id = '${expired.id}'`);
    expect((await user.client.rpc("accept_invitation", { p_token: expired.token })).error?.message).toBe("La invitación ya no está disponible");
    const revoked = await pending();
    expect((await owner.rpc("revoke_invitation", { p_id: revoked.id })).error).toBeNull();
    expect((await user.client.rpc("accept_invitation", { p_token: revoked.token })).error?.message).toBe("La invitación ya no está disponible");
    const open = await pending();
    // Conserva una sesión ya emitida para probar la revalidación en PostgreSQL.
    psql(`update auth.users set email_confirmed_at = null where id = '${user.id}'`);
    try {
      expect((await user.client.rpc("accept_invitation", { p_token: open.token })).error?.message).toMatch(/correo confirmada/);
    } finally {
      psql(`update auth.users set email_confirmed_at = now() where id = '${user.id}'`);
      expect((await owner.rpc("revoke_invitation", { p_id: open.id })).error).toBeNull();
    }
  });

  it("restringe los roles, el tenant, la suscripción, y oculta el hash incluso al servicio", async () => {
    expect((await owner.rpc("create_invitation", {
      p_org: org, p_role: "owner", p_email: address(),
    })).error).toMatchObject({ code: "42501", message: "La transferencia de propiedad se hará con soporte de Silkka" });
    for (const role of ["owner", "league_admin", "finance"] as const) {
      expect((await leagueAdmin.rpc("create_invitation", { p_org: org, p_role: role, p_email: address() })).error?.code).toBe("42501");
    }
    for (const client of [coordinator, referee, foreign]) {
      const args = { p_role: "referee" as const, p_email: address() };
      const r = await client.rpc("create_invitation", { ...args, p_org: org });
      expect(r.error).toMatchObject({ code: "42501", message: "No puedes gestionar invitaciones para esta organización" });
      expect((await client.rpc("create_invitation", { ...args, p_org: randomUUID() })).error?.message).toBe(r.error?.message);
      expect(must(await client.rpc("list_pending_invitations", { p_org: org }))).toEqual([]);
    }
    const foreignTeam = must(await svc.from("teams").select("id").neq("organization_id", org).limit(1).single());
    expect((await owner.rpc("create_invitation", {
      p_org: org, p_role: "coach", p_email: address(), p_team: foreignTeam.id,
    })).error?.code).toBe("22023");
    expect((await leagueAdmin.from("memberships").insert({
      organization_id: org, user_id: randomUUID(), role: "finance",
    })).error?.code).toBe("42501");
    for (const client of [anon() as Client, owner, leagueAdmin, admin, svc]) {
      expect((await client.from("invitations").select("token_hash").limit(1)).error?.code).toBe("42501");
    }
    const status = must(await svc.from("subscriptions").select("status").eq("organization_id", org).single()).status;
    expect((await svc.from("subscriptions").update({ status: "suspended" }).eq("organization_id", org)).error).toBeNull();
    try {
      expect((await owner.rpc("create_invitation", { p_org: org, p_role: "referee", p_email: address() })).error?.code).toBe("42501");
    } finally {
      expect((await svc.from("subscriptions").update({ status }).eq("organization_id", org)).error).toBeNull();
    }
  });

  it("delega invitaciones y bajas solo en la liga asignada al administrador acotado", async () => {
    const staff = await fixture();
    const guest = await fixture();
    const league = must(await svc.from("leagues").select("id").eq("organization_id", org).limit(1).single());
    const other = must(await service().from("leagues").insert({
      organization_id: org, name: "Otra liga ficticia 006", slug: `otra-${randomUUID()}`, is_public: false, status: "archived",
    }).select("id").single());
    const adminMembership = must(await svc.from("memberships").insert({
      organization_id: org, user_id: staff.id, role: "league_admin", league_id: league.id,
    }).select("id").single());
    try {
      expect(must(await staff.client.rpc("can_manage_team", { p_org: org }))).toBe(true);
      expect(new Set(must(await staff.client.rpc("invitation_scopes", { p_org: org })).map((s) => s.league_id))).toEqual(new Set([league.id]));
      const args = { p_org: org, p_role: "coordinator" as const, p_email: guest.mail };
      expect((await staff.client.rpc("create_invitation", args)).error?.code).toBe("42501");
      expect((await staff.client.rpc("create_invitation", { ...args, p_league: other.id })).error?.code).toBe("42501");
      expect((await staff.client.rpc("create_invitation", { ...args, p_role: "league_admin", p_league: league.id })).error?.code).toBe("42501");
      const token = must(await staff.client.rpc("create_invitation", { ...args, p_league: league.id }));
      await acceptLegal(guest.client);
      expect((await guest.client.rpc("accept_invitation", { p_token: token })).error).toBeNull();
      const roster = must(await staff.client.rpc("work_team_members", { p_org: org }));
      // Solo ve miembros de su liga (nunca de toda la organización ni de otra liga).
      expect(roster.length).toBeGreaterThan(0);
      const leagueTeams = new Set(must(await svc.from("teams").select("id").eq("league_id", league.id)).map((t) => t.id));
      const inScope = (m: { league_id: string | null; team_id: string | null }) =>
        m.league_id === league.id || (m.team_id !== null && leagueTeams.has(m.team_id));
      expect(roster.every((m) => inScope(m) && m.role !== "owner" && m.role !== "league_admin" && m.role !== "finance")).toBe(true);
      const invited = must(await svc.from("memberships").select("id").eq("organization_id", org).eq("user_id", guest.id).single());
      expect(roster).toContainEqual(expect.objectContaining({ id: invited.id, role: "coordinator", league_id: league.id, removable: true }));
      expect((await staff.client.rpc("remove_team_member", { p_org: org, p_id: adminMembership.id })).error?.code).toBe("42501");
      expect((await staff.client.rpc("remove_team_member", { p_org: org, p_id: invited.id })).error).toBeNull();
      expect(must(await guest.client.rpc("my_organization_roles"))).toEqual([]);
    } finally {
      expect((await svc.from("memberships").delete().eq("id", adminMembership.id)).error).toBeNull();
      expect((await service().from("leagues").delete().eq("id", other.id)).error).toBeNull();
    }
  });

  it("aplica el límite configurable con dos altas simultáneas y redacta la auditoría", async () => {
    const setting = must(await svc.from("platform_settings").select("value").eq("key", "invitations.max_pending").single());
    const pending = must(await owner.rpc("list_pending_invitations", { p_org: org }));
    const addresses = [address(), address()];
    expect((await svc.from("platform_settings").update({ value: pending.length + 1 }).eq("key", "invitations.max_pending")).error).toBeNull();
    try {
      const results = await Promise.all(addresses.map((p_email) => leagueAdmin.rpc("create_invitation", { p_org: org, p_role: "referee", p_email })));
      expect(results.filter((r) => !r.error)).toHaveLength(1);
      expect(results.find((r) => r.error)?.error?.message).toMatch(/límite/);
      const created = must(await owner.rpc("list_pending_invitations", { p_org: org })).find((i) => addresses.includes(i.email))!;
      expect((await owner.rpc("revoke_invitation", { p_id: created.id })).error).toBeNull();
      const audit = must(await owner.from("audit_log").select("action, data").eq("entity", "invitations").eq("entity_id", created.id).order("id"));
      expect(audit.map(({ action }) => action)).toEqual(["insert", "update"]);
      expect(JSON.stringify(audit)).not.toMatch(/token_hash|@demo\.silkka\.test/);
    } finally {
      expect((await svc.from("platform_settings").update(setting).eq("key", "invitations.max_pending")).error).toBeNull();
    }
  });

  it("reactiva al árbitro y permite ver el partido que le asignaron", async () => {
    const user = await fixture();
    await acceptLegal(user.client);
    const row = must(await svc.from("referees").insert({
      organization_id: org, user_id: user.id, display_name: "Árbitro ficticio", status: "archived",
    }).select("id").single());
    const match = must(await svc.from("matches").select("id, referee_id, competition_id").eq("organization_id", org)
      .eq("status", "scheduled").limit(1).single());
    const competition = must(await svc.from("competitions").select("season_id").eq("id", match.competition_id).single());
    const season = must(await svc.from("seasons").select("league_id").eq("id", competition.season_id).single());
    try {
      expect((await user.client.from("matches").select("id").eq("id", match.id)).data).toEqual([]);
      expect((await user.client.rpc("accept_invitation", { p_token: await invite(user.mail, "referee", { p_league: season.league_id }) })).error).toBeNull();
      expect(must(await user.client.from("referees").select("id, status").eq("user_id", user.id))).toEqual([{ id: row.id, status: "active" }]);
      expect((await svc.from("matches").update({ referee_id: row.id }).eq("id", match.id)).error).toBeNull();
      expect(must(await user.client.from("matches").select("id").eq("id", match.id))).toEqual([{ id: match.id }]);
      const member = must(await user.client.from("memberships").select("id").eq("user_id", user.id).single());
      expect((await owner.from("memberships").delete().eq("id", member.id)).error).toBeNull();
      expect(must(await user.client.from("matches").select("id").eq("id", match.id))).toEqual([]);
    } finally {
      expect((await svc.from("matches").update({ referee_id: match.referee_id }).eq("id", match.id)).error).toBeNull();
      expect((await svc.from("referees").delete().eq("id", row.id)).error).toBeNull();
    }
  });

  it.each([
    ["1990-01-01", false, null],
    ["2020-01-01", false, "Los perfiles de menores se gestionan con su madre, padre o tutor (próximamente)"],
    [null, false, "Los perfiles de menores se gestionan con su madre, padre o tutor (próximamente)"],
    ["1990-01-01", true, "Este perfil ya está vinculado a otra cuenta"],
  ] as const)("reclama solo un perfil adulto libre (%s, ocupado: %s)", async (birthdate, occupied, denied) => {
    const user = await fixture();
    await acceptLegal(user.client);
    const holder = occupied ? await fixture() : null;
    const sandbox = await sandboxOrg();
    const team = { id: sandbox.team };
    const athlete = must(await svc.from("athletes").insert({ user_id: holder?.id }).select("id").single());
    const player = must(await svc.from("players").insert({
      organization_id: sandbox.id, team_id: team.id, athlete_id: athlete.id, first_name: "Jugador", last_name: "Ficticio", birthdate: "1990-01-01",
    }).select("id").single());
    try {
      const token = must(await sandbox.owner.rpc("create_invitation", {
        p_org: sandbox.id, p_role: "player", p_email: user.mail, p_team: team.id, p_player: player.id,
      }));
      if (birthdate !== "1990-01-01") {
        expect((await svc.from("players").update({ birthdate }).eq("id", player.id)).error).toBeNull();
        expect((await sandbox.owner.rpc("create_invitation", {
          p_org: sandbox.id, p_role: "player", p_email: user.mail, p_team: team.id, p_player: player.id,
        })).error?.message).toBe(denied);
        expect(must(await (anon() as Client).rpc("preview_invitation", { p_token: token }))[0]?.guardian_required).toBe(true);
      }
      const result = await user.client.rpc("accept_invitation", { p_token: token });
      if (denied) {
        expect(result.error?.message).toBe(denied);
        expect(must(await svc.from("athletes").select("user_id").eq("id", athlete.id).single()).user_id).toBe(holder?.id ?? null);
        return;
      }
      expect(must(result)).toEqual([{ organization_id: sandbox.id, role: "player" }]);
      expect(must(await svc.from("athletes").select("user_id").eq("id", athlete.id).single()).user_id).toBe(user.id);
      const terms = must(await user.client.from("wellness_documents").select("id").single());
      expect((await user.client.from("wellness_consents").insert({ document_id: terms.id })).error).toBeNull();
      expect((await user.client.from("wellness_readiness").insert({ declared_fit_at: new Date().toISOString() })).error).toBeNull();
      expect((await user.client.rpc("activate_player_plus")).error).toBeNull();
    } finally {
      // Las fichas usadas por Player Plus se conservan con su historial.
      if (denied) {
        expect((await svc.from("players").delete().eq("id", player.id)).error).toBeNull();
        expect((await svc.from("athletes").delete().eq("id", athlete.id)).error).toBeNull();
      }
    }
  });
});

describe("Documentos legales y recibos", () => {
  it("hace públicos los documentos publicados y protege borradores y versiones publicadas", async () => {
    // Desde 4600 solo una migración crea borradores, ni siquiera el superadmin escribe por API.
    const draftId = randomUUID();
    expect(psql(`begin;
      insert into public.legal_documents(id,kind,version,title,body)
      values ('${draftId}','privacy_notice',1000,'Borrador ficticio','Contenido ficticio en revisión.');
      set local role anon;
      select 'visibles=' || count(*) from public.legal_documents where id='${draftId}';
      rollback;`).split("\n")).toContain("visibles=0");
    const publicDocs = must(await (anon() as Client).from("legal_documents").select("id, kind, version"));
    expect([...new Set(publicDocs.map((d) => d.kind))].sort()).toEqual([
      "local_storage", "minors_image", "payments", "privacy_notice", "privacy_short", "security_policy", "terms_organizer", "terms_user",
    ]);
    const published = publicDocs[0]!;
    expect((await admin.from("legal_documents").update({ title: "Cambio ficticio" }).eq("id", published.id)).error?.code).toBe("42501");
    expect((await admin.from("legal_documents").delete().eq("id", published.id)).error?.code).toBe("42501");
    // El trigger también debe proteger el texto si se escribe desde SQL con privilegios.
    psql(`begin;
      do $$ begin
        begin
          update public.legal_documents set title='Cambio ficticio' where id='${published.id}';
          raise exception 'Se pudo editar un documento publicado';
        exception when insufficient_privilege then null;
        end;
        begin
          delete from public.legal_documents where id='${published.id}';
          raise exception 'Se pudo borrar un documento publicado';
        exception when insufficient_privilege then null;
        end;
      end $$;
      rollback;`);
  });

  it("pide aceptar una versión nueva sin modificar el recibo anterior", async () => {
    const user = await fixture();
    await acceptLegal(user.client);
    expect(psql(`begin;
      insert into public.legal_documents (kind, version, title, body, published_at)
      values ('terms_user', 900, 'Versión ficticia', 'Borrador pendiente de revisión legal', now());
      set local role authenticated;
      set local "request.jwt.claim.sub" = '${user.id}';
      select kind || ':' || version from public.my_pending_legal();
      rollback;`).split("\n")).toContain("terms_user:900");
    expect(must(await user.client.rpc("my_pending_legal"))).toEqual([]);
  });

  it("revalida el contrato por membresía de dueño sin pedirlo al árbitro ni bloquear por guías nuevas", async () => {
    const userId = (await owner.auth.getUser()).data.user!.id;
    const refereeId = (await referee.auth.getUser()).data.user!.id;
    const rows = psql(`begin;
      insert into public.legal_documents(kind, version, title, body, published_at) values
        ('terms_organizer', 900, 'Contrato ficticio', 'Borrador pendiente de revisión legal', now()),
        ('payments', 900, 'Guía ficticia', 'Borrador pendiente de revisión legal', now());
      set local role authenticated;
      set local "request.jwt.claim.sub" = '${userId}';
      select 'dueño=' || kind || ':' || version from public.my_pending_legal();
      set local "request.jwt.claim.sub" = '${refereeId}';
      select 'árbitro=' || kind || ':' || version from public.my_pending_legal();
      rollback;`).split("\n");
    expect(rows.filter((row) => row.startsWith("dueño=") || row.startsWith("árbitro="))).toEqual(["dueño=terms_organizer:900"]);
  });

  it("pide términos del organizador y deja recibos inmutables incluso ante service_role", async () => {
    const user = await fixture();
    const args = { p_name: "Organización ficticia 006", p_slug: `ficticia-${randomUUID()}`, p_plan_id: "silkka_pro" };
    await acceptLegal(user.client);
    expect((await user.client.rpc("create_organization", args)).error).toMatchObject({ code: "42501" });
    expect(must(await user.client.rpc("my_pending_legal", { p_organizer: true })).map((d) => d.kind)).toEqual(["terms_organizer"]);
    expect((await user.client.rpc("accept_current_legal", { p_organizer: true, p_document_ids: [] })).error?.code).toBe("P0001");
    await acceptLegal(user.client, true);
    await acceptLegal(user.client, true);
    const receipts = must(await user.client.from("legal_acceptances").select("*"));
    expect(receipts).toHaveLength(3);
    expect(must(await foreign.from("legal_acceptances").select("id").eq("user_id", user.id))).toEqual([]);
    expect(must(await admin.from("legal_acceptances").select("*").eq("user_id", user.id))).toHaveLength(3);
    for (const client of [user.client, admin, svc]) {
      expect((await client.from("legal_acceptances").update({ accepted_at: "2000-01-01" }).eq("id", receipts[0]!.id)).error?.code).toBe("42501");
      expect((await client.from("legal_acceptances").delete().eq("id", receipts[0]!.id)).error?.code).toBe("42501");
    }
    expect((await user.client.rpc("create_organization", args)).error).toBeNull();
  });
});
