/**
 * D-17b · El superadmin ve una organización por dentro, solo lectura (migración 5200).
 * Datos del seed ficticio.
 */
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { anon, email, ORG, signIn } from "./env.ts";

const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (query: string) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" }).trim();
const orgId = (slug: string) => sql(`select id from public.organizations where slug = '${slug}'`);

type Overview = {
  organization: { id: string; name: string };
  subscription: { plan_id: string; status: string } | null;
  staff: Array<{ role: string; email: string }>;
  totals: Record<string, number>;
  leagues: Array<{ name: string; teams: number; players: number; tournaments: Array<{ name: string; categories: Array<Record<string, unknown>> }> }>;
};

describe("admin_org_overview", () => {
  it("devuelve la foto de la organización y conteos que cuadran con la BD", async () => {
    const admin = await signIn("superadmin@demo.silkka.test");
    const org = orgId(ORG.valle);
    const { data, error } = await admin.rpc("admin_org_overview", { p_org: org });
    expect(error).toBeNull();
    const view = data as Overview;
    expect(view.organization.id).toBe(org);
    expect(view.subscription?.plan_id).toBeTruthy();
    expect(view.staff.some((s) => s.role === "owner" && s.email === email("owner", ORG.valle))).toBe(true);
    expect(view.totals.teams).toBe(Number(sql(`select count(*) from public.teams where organization_id = '${org}' and status = 'active'`)));
    expect(view.totals.players).toBe(Number(sql(`select count(*) from public.players where organization_id = '${org}' and status = 'active'`)));
    expect(view.leagues.length).toBe(Number(sql(`select count(*) from public.leagues where organization_id = '${org}'`)));
    expect(view.leagues.reduce((sum, l) => sum + l.teams, 0)).toBe(view.totals.teams);
  });

  it("no entrega datos personales de jugadores", async () => {
    const admin = await signIn("superadmin@demo.silkka.test");
    const org = orgId(ORG.valle);
    const { data } = await admin.rpc("admin_org_overview", { p_org: org });
    const text = JSON.stringify(data);
    const sample = sql(`select coalesce(email, '') || '|' || last_name from public.players where organization_id = '${org}' and email is not null limit 1`);
    const [playerEmail] = sample.split("|");
    if (playerEmail) expect(text).not.toContain(playerEmail);
    expect(text).not.toMatch(/birthdate|credential_token|guardian/);
  });

  it("deja registro en la bitácora de cada consulta", async () => {
    const admin = await signIn("superadmin@demo.silkka.test");
    const org = orgId(ORG.cumbres);
    const before = Number(sql(`select count(*) from public.audit_log where organization_id = '${org}' and action = 'admin_view_organization'`));
    const { error } = await admin.rpc("admin_org_overview", { p_org: org });
    expect(error).toBeNull();
    const after = Number(sql(`select count(*) from public.audit_log where organization_id = '${org}' and action = 'admin_view_organization' and actor_is_platform_admin`));
    expect(after).toBe(before + 1);
  });

  it("solo el superadmin puede usarla, ni siquiera el dueño de la propia organización", async () => {
    const owner = await signIn(email("owner", ORG.valle));
    const own = await owner.rpc("admin_org_overview", { p_org: orgId(ORG.valle) });
    expect(own.error?.code).toBe("42501");
    const other = await owner.rpc("admin_org_overview", { p_org: orgId(ORG.cumbres) });
    expect(other.error?.code).toBe("42501");
    const visitor = await anon().rpc("admin_org_overview", { p_org: orgId(ORG.valle) });
    expect(visitor.error).not.toBeNull();
    expect(visitor.data).toBeNull();
  });

  it("una organización inexistente da error claro", async () => {
    const admin = await signIn("superadmin@demo.silkka.test");
    const { error } = await admin.rpc("admin_org_overview", { p_org: "00000000-0000-4000-8000-000000000000" });
    expect(error?.code).toBe("P0002");
  });
});
