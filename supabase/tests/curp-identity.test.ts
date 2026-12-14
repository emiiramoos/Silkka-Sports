import { beforeAll, describe, expect, it } from "vitest";
import { anon, service } from "./env.ts";
import { fictitiousCurp, organization, player, value } from "./registration-fixtures.ts";

describe("Identidad por CURP", () => {
  let a: Awaited<ReturnType<typeof organization>>, b: typeof a;
  beforeAll(async () => { [a,b] = await Promise.all([organization(), organization()]); });
  it("valida y enmascara, con unicidad global y mensajes privados", async () => {
    const first = await player(a, null), second = await player(a), other = await player(b);
    const c = fictitiousCurp();
    const masked = c.slice(0,4) + "*".repeat(12) + c.slice(-2);
    const set = (box: typeof a, id: string, s: string) => box.owner.rpc("set_player_curp", { p_player: id, p_curp: s });
    expect((await set(a,first.id,c.slice(1))).error?.hint).toBe("curp_invalid");
    expect((await set(a,first.id,fictitiousCurp("1992-02-31"))).error?.hint).toBe("curp_invalid");
    expect((await set(a,first.id,c.slice(0,-1) + (Number(c.slice(-1))+1)%10)).error?.hint).toBe("curp_invalid");
    expect(value(await set(a,first.id,"\u00a0" + c.toLowerCase()))).toBe(masked);
    const audit = value(await service().from("audit_log").select("data").eq("entity_id", first.id).eq("action", "player.curp_set").single());
    expect(audit.data).toEqual({ athlete: first.athlete_id });
    const atomic = await a.owner.rpc("update_player_with_curp", {
      p_player: second.id, p_data: { first_name: "Cambio ficticio" }, p_curp: c,
    });
    expect(atomic.error?.hint).toBe("curp_taken_here");
    expect(value(await a.owner.from("players").select("first_name").eq("id", second.id).single()).first_name).toBe("Jugador");
    expect(value(await a.owner.rpc("player_curp_status",{p_org:a.org}))).toContainEqual({player_id:first.id,curp_masked:masked});
    expect((await set(a,second.id,c)).error).toMatchObject({hint:"curp_taken_here",message:expect.stringContaining("Jugador Ficticio (Equipo ficticio)")});
    expect((await set(b,other.id,c)).error).toMatchObject({hint:"curp_taken",message:expect.not.stringContaining("Equipo ficticio")});
    expect((await set(a,second.id,fictitiousCurp("1999-01-01"))).error?.hint).toBe("curp_birthdate_mismatch");
    const minor = await player(a, null);
    expect((await set(a,minor.id,fictitiousCurp(new Date().getUTCFullYear() + "-01-01"))).error).toMatchObject({code:"42501",hint:"guardian_consent_required"});
    for (const client of [anon(),b.owner]) {
      expect((await client.from("athletes").select("curp_hash")).error?.code).toBe("42501");
      expect((await client.rpc("set_player_curp",{p_player:first.id,p_curp:c})).error?.code).toBe("42501");
    }
    const uid = (await a.owner.auth.getUser()).data.user!.id;
    value(await service().from("athletes").update({ user_id:uid }).eq("id",first.athlete_id).select("id"));
    expect((await set(a,first.id,c)).error?.hint).toBe("curp_locked");
  });
});
