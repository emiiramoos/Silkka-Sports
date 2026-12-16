import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../../packages/types/src/database.ts";
import { legacyOrganization, confirmedFixture, service, licenseTeams } from "./env.ts";

type Client = SupabaseClient<Database>;
const svc = service() as Client;
const address = () => `admin.ficticio.${randomUUID()}@demo.silkka.test`;

function must<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (error || data == null) throw new Error(error?.message ?? "Faltan datos ficticios");
  return data;
}

async function user(organizer = false) {
  const mail = address();
  const fixture = await confirmedFixture(mail);
  const client = fixture.client as Client;
  const docs = must(await client.rpc("my_pending_legal", { p_organizer: organizer }));
  expect((await client.rpc("accept_current_legal", {
    p_organizer: organizer, p_document_ids: docs.map(({ id }) => id),
  })).error).toBeNull();
  return { client, id: fixture.id, mail };
}

async function newOrg(owner: Client) {
  const org = must(await legacyOrganization(owner, {
    p_name: "Organización ficticia de delegación", p_slug: `delegacion-${randomUUID()}`, p_plan_id: "organizador",
  }));
  const league = must(await svc.from("leagues").insert({
    organization_id: org, slug: "liga-ficticia", name: "Liga ficticia", is_public: false,
  }).select("id").single()).id;
  return { org, league };
}

describe("Administradores delegados", () => {
  let owner: Client;
  let staff: Client;
  let member: string;
  let org: string;
  let league: string;
  let team: string;
  let coordinator: Client;
  let finance: Client;

  beforeAll(async () => {
    owner = (await user(true)).client;
    ({ org, league } = await newOrg(owner));
    const [delegate, sports, accounts] = await Promise.all([user(), user(), user()]);
    staff = delegate.client;
    coordinator = sports.client;
    finance = accounts.client;
    const token = must(await owner.rpc("create_invitation", {
      p_org: org, p_email: delegate.mail, p_role: "league_admin", p_permissions: [],
    }));
    expect(must(await staff.rpc("accept_invitation", { p_token: token }))).toEqual([{ organization_id: org, role: "league_admin" }]);
    member = must(await svc.from("memberships").select("id").eq("organization_id", org).eq("user_id", delegate.id).single()).id;
    expect((await svc.from("memberships").insert([
      { organization_id: org, user_id: sports.id, role: "coordinator" },
      { organization_id: org, user_id: accounts.id, role: "finance" },
    ])).error).toBeNull();
    await licenseTeams(org, [], undefined, false, league); // D-16b/4400: la liga ya pagó una categoría.
    team = must(await owner.from("teams").insert({
      organization_id: org, league_id: league, name: "Equipo ficticio",
    }).select("id").single()).id;
    expect((await owner.from("finance_entries").insert({
      organization_id: org, kind: "income", category: "other", amount_cents: 12000,
    })).error).toBeNull();
    expect((await owner.from("sponsors").insert({
      organization_id: org, name: "Patrocinio ficticio", amount_cents: 25000,
    })).error).toBeNull();
  }, 30_000);

  async function assign(...p_permissions: string[]) {
    expect((await owner.rpc("set_admin_permissions", { p_membership: member, p_permissions })).error).toBeNull();
  }

  function invite(client: Client, p_role: Database["public"]["Enums"]["org_role"], extra = {}) {
    return client.rpc("create_invitation", { p_org: org, p_role, p_email: address(), ...extra });
  }

  it("cuenta membresías acotadas y reservas vigentes al invitar, insertar y aceptar", async () => {
    const reserved = await user();
    const direct = await user();
    const { org: sandbox, league: limitedLeague } = await newOrg(owner);
    const auth = (p_email: string, p_league?: string) => owner.rpc("create_invitation", {
      p_org: sandbox, p_role: "league_admin", p_email, p_league, p_permissions: ["finance.view"],
    });
    const token = must(await auth(reserved.mail));
    must(await auth(address(), limitedLeague));
    const simultaneous = await Promise.all([auth(address()), auth(address())]);
    expect(simultaneous.filter((result) => result.error === null)).toHaveLength(1);
    expect(simultaneous.find((result) => result.error)?.error?.message)
      .toBe("Tu plan permite 3 administradores. Quita uno para invitar a otro.");
    expect((await svc.from("memberships").insert({
      organization_id: sandbox, user_id: direct.id, role: "league_admin", league_id: limitedLeague,
    })).error?.message).toBe("Tu plan permite 3 administradores. Quita uno para invitar a otro.");
    expect((await reserved.client.rpc("accept_invitation", { p_token: token })).error).toBeNull();
    expect((await reserved.client.rpc("accept_invitation", { p_token: token })).error).toBeNull();
    expect(must(await reserved.client.rpc("my_permissions", { p_org: sandbox }))).toEqual(["finance.view"]);
    const pending = must(await owner.rpc("list_pending_invitations", { p_org: sandbox }));
    expect((await owner.rpc("revoke_invitation", { p_id: pending[0]!.id })).error).toBeNull();
    const legacy = must(await svc.from("memberships").insert({
      organization_id: sandbox, user_id: direct.id, role: "league_admin", league_id: limitedLeague,
    }).select("permissions").single());
    expect(legacy.permissions).toHaveLength(7);
    expect(must(await direct.client.rpc("my_permissions", { p_org: sandbox }))).toEqual(["members.manage"]);
    expect(must(await direct.client.from("finance_entries").select("id").eq("organization_id", sandbox))).toEqual([]);
  }, 30_000);

  it("usa finance.view para el libro financiero y los importes de patrocinio", async () => {
    for (const client of [staff, finance, coordinator]) {
      expect(must(await client.from("finance_entries").select("amount_cents").eq("organization_id", org))).toEqual([]);
      expect(must(await client.from("sponsor_contracts").select("amount_cents").eq("organization_id", org))).toEqual([]);
    }
    await assign("finance.view");
    expect(must(await staff.from("finance_entries").select("amount_cents").eq("organization_id", org))).toEqual([{ amount_cents: 12000 }]);
    expect(must(await staff.from("sponsor_contracts").select("amount_cents").eq("organization_id", org))).toEqual([{ amount_cents: 25000 }]);
    expect((await staff.from("finance_entries").insert({
      organization_id: org, kind: "expense", category: "other", amount_cents: 100,
    })).error?.code).toBe("42501");
    await assign("finance.view", "finance.manage");
    expect((await staff.from("finance_entries").insert({
      organization_id: org, kind: "expense", category: "other", amount_cents: 100,
    })).error).toBeNull();
    expect((await staff.from("sponsors").insert({ organization_id: org, name: "Sin publicar" })).error?.code).toBe("42501");
    expect((await staff.from("sponsors").update({ amount_cents: 26000 }).eq("organization_id", org)).error).toBeNull();
    expect(must(await staff.from("sponsor_contracts").select("amount_cents").eq("organization_id", org))).toEqual([{ amount_cents: 26000 }]);
    await assign("communications.publish");
    expect((await staff.from("sponsors").update({ name: "Nombre público ficticio" }).eq("organization_id", org)).error).toBeNull();
    expect(must(await staff.from("finance_entries").select("id").eq("organization_id", org))).toEqual([]);
    expect((await staff.from("sponsors").update({ amount_cents: 26000 }).eq("organization_id", org)).error?.code).toBe("42501");
    await assign();
  });

  it("lee equipos sin permiso de escritura y pierde la edición al retirarlo", async () => {
    const row = { organization_id: org, league_id: league, name: "Otro equipo ficticio" };
    expect(must(await staff.from("teams").select("id").eq("id", team))).toEqual([{ id: team }]);
    expect((await staff.from("teams").insert(row)).error?.code).toBe("42501");
    expect(must(await staff.from("teams").update({ name: "Sin permiso" }).eq("id", team).select("id"))).toEqual([]);
    await assign("sports.manage");
    expect((await staff.from("teams").insert(row)).error).toBeNull();
    expect(must(await staff.from("teams").update({ name: "Equipo ficticio editado" }).eq("id", team).select("id"))).toEqual([{ id: team }]);
    await assign();
    expect(must(await staff.from("teams").update({ name: "Sin permiso" }).eq("id", team).select("id"))).toEqual([]);
    expect(must(await staff.from("teams").select("name").eq("id", team).single())).toEqual({ name: "Equipo ficticio editado" });
    const audit = must(await owner.from("audit_log").select("data").eq("entity", "memberships").eq("entity_id", member).eq("action", "update"));
    expect(audit).toContainEqual({ data: expect.objectContaining({
      old: expect.objectContaining({ permissions: ["sports.manage"] }),
      new: expect.objectContaining({ permissions: [] }),
    }) });
  });

  it("reserva la asignación al dueño y limita las invitaciones de members.manage", async () => {
    expect((await invite(staff, "referee")).error?.code).toBe("42501");
    expect((await staff.rpc("set_admin_permissions", { p_membership: member, p_permissions: ["members.manage"] })).error?.code).toBe("42501");
    expect((await owner.rpc("set_admin_permissions", { p_membership: member, p_permissions: ["no.existe"] })).error?.code).toBe("22023");
    expect((await invite(owner, "league_admin", { p_permissions: ["no.existe"] })).error?.code).toBe("22023");
    await assign("members.manage");
    for (const role of ["coordinator", "referee", "player", "coach"] as const) {
      expect((await invite(staff, role, role === "coach" || role === "player" ? { p_team: team } : {})).error).toBeNull();
    }
    for (const role of ["owner", "league_admin", "finance"] as const) {
      expect((await invite(staff, role)).error?.code).toBe("42501");
    }
    expect((await invite(owner, "owner")).error?.message).toBe("La transferencia de propiedad se hará con soporte de Silkka");
    const other = await user();
    const otherMember = must(await svc.from("memberships").insert({
      organization_id: org, user_id: other.id, role: "league_admin", permissions: [],
    }).select("id").single()).id;
    expect((await staff.rpc("set_admin_permissions", { p_membership: otherMember, p_permissions: ["finance.view"] })).error?.code).toBe("42501");
    await assign();
    expect((await invite(staff, "referee")).error?.code).toBe("42501");
  });

  it("separa la reprogramación y las RPC de resultados del calendario base", async () => {
    const season = must(await owner.from("seasons").insert({
      organization_id: org, league_id: league, name: "Temporada ficticia",
    }).select("id").single()).id;
    // D-16b: el plan admite un torneo en curso; se usa el de la categoría ya pagada.
    void season;
    const competition = (await licenseTeams(org, [], undefined, false, league)).competition_id;
    const away = must(await owner.from("teams").insert({
      organization_id: org, league_id: league, name: "Visitante ficticio",
    }).select("id").single()).id;
    await licenseTeams(org, [team, away]);
    const match = {
      organization_id: org, competition_id: competition, home_team_id: team, away_team_id: away, round: 1,
    };
    await assign("sports.manage");
    const id = must(await staff.from("matches").insert(match).select("id").single()).id;
    const schedule = { scheduled_at: new Date(Date.now() + 7 * 86400000).toISOString() }; // dentro del torneo ficticio
    expect((await staff.from("matches").update(schedule).eq("id", id)).error?.code).toBe("42501");
    expect((await staff.rpc("submit_match_result", { p_match: id, p_home: 1, p_away: 0 })).error?.code).toBe("42501");
    await assign("results.manage");
    expect((await staff.from("matches").insert(match)).error?.code).toBe("42501");
    expect((await staff.from("matches").update({ round: 2 }).eq("id", id)).error?.code).toBe("42501");
    expect(must(await staff.from("matches").update(schedule).eq("id", id).select("id"))).toEqual([{ id }]);
    expect(must(await staff.rpc("submit_match_result", { p_match: id, p_home: 1, p_away: 0 }))).toBe("submitted");
    expect((await staff.rpc("approve_match_result", { p_match: id })).error).toBeNull();
    await assign();
  });

  it("mantiene los permisos existentes de coordinación y finanzas", async () => {
    expect(must(await coordinator.rpc("my_permissions", { p_org: org })).sort())
      .toEqual(["communications.publish", "results.manage", "sports.manage"]);
    expect((await coordinator.from("leagues").insert({
      organization_id: org, slug: "otra-liga-ficticia", name: "Otra liga ficticia", status: "archived",
    })).error?.code).toBe("42501");
    expect(must(await coordinator.from("teams").update({ name: "Equipo ficticio de coordinación" }).eq("id", team).select("id"))).toEqual([{ id: team }]);
    expect((await coordinator.from("announcements").insert({ organization_id: org, title: "Aviso ficticio", body: "Aviso de prueba" })).error).toBeNull();
    expect((await coordinator.from("sponsors").insert({ organization_id: org, name: "Sin permiso de patrocinio" })).error?.code).toBe("42501");
    expect(must(await finance.rpc("my_permissions", { p_org: org })).sort()).toEqual(["finance.view", "store.quotes"]);
    expect(must(await finance.from("finance_entries").select("id").eq("organization_id", org))).toEqual([]);
    expect(must(await finance.from("sponsor_contracts").select("id").eq("organization_id", org))).toEqual([]);
    expect((await finance.from("teams").insert({ organization_id: org, league_id: league, name: "Sin permiso deportivo" })).error?.code).toBe("42501");
    const category = must(await svc.from("benefit_categories").select("id").eq("is_active", true).limit(1).single());
    expect((await finance.rpc("create_quote_request", { p_org: org, p_category: category.id, p_quantity: 100 })).error).toBeNull();
    expect((await staff.rpc("create_quote_request", { p_org: org, p_category: category.id, p_quantity: 100 })).error?.code).toBe("42501");
  });
});
