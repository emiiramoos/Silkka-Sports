import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { email, ORG, service, signIn } from "./env.ts";

describe("Credenciales ficticias de Academia Cumbres", () => {
  it("mantiene las tres reglas de demostración y cubre a todos los jugadores de Cumbres", async () => {
    const svc = service();
    const orgs = await svc.from("organizations").select("id, slug").in("slug", Object.values(ORG));
    expect(orgs.error).toBeNull();
    for (const org of orgs.data ?? []) {
      const leagues = await svc.from("leagues").select("settings").eq("is_public", true).eq("organization_id", org.id).eq("status", "active");
      expect(leagues.error).toBeNull();
      expect(leagues.data).toHaveLength(1);
      expect(leagues.data?.[0]?.settings.require_checkin).toBe(org.slug === ORG.cumbres);
      if (org.slug !== ORG.cumbres) continue;
      const players = await svc.from("players").select("id").eq("organization_id", org.id);
      const credentials = await svc.from("player_credentials").select("player_id").eq("organization_id", org.id)
        .eq("source", "included").lte("starts_at", new Date().toISOString()).gt("expires_at", new Date().toISOString());
      expect(players.error).toBeNull();
      expect(credentials.error).toBeNull();
      expect(players.data).toHaveLength(360);
      expect(new Set(credentials.data?.map(({ player_id }) => player_id))).toEqual(new Set(players.data?.map(({ id }) => id)));
    }
    expect(orgs.data).toHaveLength(3);
  });

  it("entrega el QR a su dueña y solo su huella al árbitro asignado al próximo partido", async () => {
    const svc = service();
    const [player, referee, otherReferee] = await Promise.all([
      signIn("jugadora.credencial@demo.silkka.test"), signIn(email("arbitro", ORG.cumbres)), signIn(email("arbitro", ORG.valle)),
    ]);
    const own = await player.rpc("my_credentials");
    expect(own.error).toBeNull();
    expect(own.data).toHaveLength(1);
    const row = own.data?.[0];
    expect(row?.display_name).toBe("Camila Credencial Ficticia");
    // D-12e: la credencial muestra nombre completo y la ruta de la foto (Storage la protege).
    expect(row?.full_name).toBe("Camila Credencial Ficticia");
    expect(row && "photo_path" in row).toBe(true);
    const refUser = await referee.auth.getUser();
    const assignment = await svc.from("referees").select("id").eq("user_id", refUser.data.user?.id).single();
    expect(assignment.error).toBeNull();
    const match = await svc.from("matches").select("id").eq("referee_id", assignment.data?.id).eq("status", "scheduled")
      .eq("round", 7).eq("home_team_id", (await svc.from("players").select("team_id").eq("id", row?.player_id).single()).data?.team_id)
      .single();
    expect(match.error).toBeNull();
    const roster = await referee.rpc("referee_match_roster", { p_match: match.data?.id });
    expect(roster.error).toBeNull();
    const identity = roster.data?.find((item: { player_id: string }) => item.player_id === row?.player_id);
    expect(identity).toMatchObject({
      require_checkin: true, token_sha256: createHash("sha256").update(row.credential_token).digest("hex"),
    });
    expect(identity).not.toHaveProperty("credential_token");
    expect((await otherReferee.rpc("referee_match_roster", { p_match: match.data?.id })).error?.code).toBe("42501");
    expect((await referee.rpc("my_credentials")).data).toEqual([]);
  });
});
