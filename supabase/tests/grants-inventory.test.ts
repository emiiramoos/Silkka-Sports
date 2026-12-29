/**
 * S-05 / S-06 · Inventario de permisos. Si algo de esto cambia, la prueba obliga a revisarlo.
 * - Toda tabla de `public` tiene RLS.
 * - El rol anónimo no puede escribir en ninguna tabla de `public` ni de `app`.
 *   Por eso las ramas `auth.uid() is null` de los disparadores solo las alcanzan el backend
 *   (service_role / postgres) y las RPC SECURITY DEFINER, no un visitante.
 * - Las señales internas (`silkka.result_rpc`, `silkka.playoff_rpc`, `app.registration_athlete`)
 *   no se pueden encender desde la API: `set_config` no está expuesta.
 * - Lista cerrada de funciones públicas que un visitante anónimo puede ejecutar.
 */
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { anon } from "./env.ts";

const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const rows = (query: string) => execFileSync("psql", [DB, "-q", "-v", "ON_ERROR_STOP=1", "-Atc", query], { encoding: "utf8" })
  .split("\n").map((l) => l.trim()).filter(Boolean);

/** Cada función de esta lista se revisó: no revela datos privados y valida su entrada. */
const ANON_RPC = [
  // L5: dice solo sí o no, para un vigilante externo.
  "health",
  "preview_invitation",
  "preview_team_registration",
  "public_player_history",
  "registration_full_message",
  // L5: guarda una falla de pantalla sin datos personales, con límite por conexión.
  "report_client_error",
  "store_price_quote",
  // T-11b: la llama el Worker con el aviso de Stripe; sin firma HMAC válida no hace nada (stripe-test).
  "stripe_webhook",
  "submit_contact_message",
  // L8: con el link completo (256 bits) dice si sigue disponible y qué incluye; nunca de quién es ni quién lo usó.
  "trial_link",
];

describe("inventario de permisos", () => {
  it("el visitante lee los comunicados sin saber quién los escribió", async () => {
    expect((await anon().from("announcements").select("id, title, body, published_at").limit(1)).error).toBeNull();
    expect((await anon().from("announcements").select("created_by").limit(1)).error?.code).toBe("42501");
  });

  it("todas las tablas de public tienen RLS", () => {
    expect(rows(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity`)).toEqual([]);
  });

  it("anon no tiene permisos de escritura en public ni en app", () => {
    expect(rows(`select table_schema || '.' || table_name || ':' || privilege_type from information_schema.role_table_grants
      where grantee in ('anon', 'PUBLIC') and table_schema in ('public', 'app')
        and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE') order by 1`)).toEqual([]);
    expect(rows(`select schemaname || '.' || tablename || ':' || policyname from pg_policies
      where schemaname in ('public', 'app') and cmd <> 'SELECT'
        and (roles::text like '%anon%' or roles::text like '%public%') order by 1`)).toEqual([]);
  });

  it("solo las RPC revisadas se pueden ejecutar sin sesión", () => {
    expect(rows(`select distinct p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') order by 1`)).toEqual(ANON_RPC);
  });

  it("las señales internas no se pueden encender desde la API", async () => {
    const client = anon();
    for (const name of ["set_config", "pg_catalog.set_config"]) {
      const r = await client.rpc(name, { setting_name: "silkka.result_rpc", new_value: "on", is_local: false });
      expect(r.error).not.toBeNull();
    }
    // Ninguna función expuesta recibe el nombre de un ajuste para cambiarlo.
    expect(rows(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosrc ~* 'set_config\\([^'']' order by 1`)).toEqual([]);
  });
});
