import { expect, it } from "vitest";
import { bulkRefereeTargets, splitSameKickoff } from "./bulk-referee.ts";

it("elige los partidos programados de la jornada en orden de hora y permite incluir los ya asignados", () => {
  const base = { competition_id: "copa-ficticia", round: 8, status: "scheduled", referee_id: null };
  const early = { ...base, scheduled_at: "2026-12-20T14:00:00Z" };
  const late = { ...base, scheduled_at: "2026-12-20T10:00:00-06:00" };
  const assigned = { ...early, scheduled_at: "2026-12-20T15:00:00Z", referee_id: "arbitro-ficticio" };
  const undated = { ...base, scheduled_at: null };
  const matches = Object.freeze([undated, late, assigned, { ...early, round: 9 }, { ...early, status: "suspended" },
    { ...early, competition_id: "otra-copa-ficticia" }, { ...early, playoff_round: 1 }, { ...early, round: null }, early]);

  expect(bulkRefereeTargets(matches, base.competition_id, 8, true)).toEqual([early, late, undated]);
  expect(bulkRefereeTargets(matches, base.competition_id, 8, false)).toEqual([early, assigned, late, undated]);
});

it("aparta los partidos que empiezan a la misma hora que otro de la lista", () => {
  const at = (iso: string | null) => ({ competition_id: "c", round: 1, status: "scheduled", referee_id: null, scheduled_at: iso });
  const a = at("2026-12-20T16:00:00Z"), b = at("2026-12-20T10:00:00-06:00"), c = at("2026-12-20T18:00:00Z"), d = at(null), e = at(null);
  expect(splitSameKickoff([a, b, c, d, e])).toEqual({ assign: [a, c, d, e], clash: [b] });
});
