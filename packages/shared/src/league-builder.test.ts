import { describe, expect, it } from "vitest";
import { competitionFixtures } from "./competition-fixtures.ts";
import { assignSlots, groupRoundRobin, roundRobin, type CalendarOptions } from "./scheduler.ts";

const opts: CalendarOptions = {
  firstDate: "2026-12-05", lastDate: "2026-12-05", durationMinutes: 60,
  timezone: "America/Mexico_City",
  venues: [{ id: "sede", fields_count: 2, availability: [{ weekday: 6, starts_at: "09:00", ends_at: "11:00" }] }],
};
const games = [
  { round: 1, home: "a", away: "b" },
  { round: 1, home: "c", away: "d" },
  { round: 1, home: "a", away: "e" },
];

describe("Calendario con duración y disponibilidad", () => {
  it("usa canchas en paralelo y evita que un equipo juegue a la vez", () => {
    const out = assignSlots(games, opts);
    expect(out.map((match) => [match.fieldNumber, match.scheduledAt])).toEqual([
      [1, "2026-12-05T15:00:00.000Z"],
      [2, "2026-12-05T15:00:00.000Z"],
      [1, "2026-12-05T16:00:00.000Z"],
    ]);
  });

  it("rechaza el traslape en la misma cancha y excluye un inicio que no deja terminar", () => {
    expect(() => assignSlots(games, {
      ...opts, kickoffTimes: ["09:00", "09:30", "10:01"], venues: [{ ...opts.venues[0]!, fields_count: 1 }],
    })).toThrow(/Faltan 2 partidos.*horarios o canchas/);
  });

  it("parte de la hora en que se libera una sede reservada sin cancha numerada", () => {
    const out = assignSlots(games.slice(0, 2), {
      ...opts,
      bookings: [{ venue: "sede", fieldNumber: null, home: "x", away: "y",
        scheduledAt: "2026-12-05T14:30:00Z", durationMinutes: 60 }],
    });
    expect(out.map((match) => match.scheduledAt)).toEqual(["2026-12-05T15:30:00.000Z", "2026-12-05T15:30:00.000Z"]);
  });

  it("salta fechas bloqueadas y días sin disponibilidad hasta el siguiente horario", () => {
    expect(assignSlots(games.slice(0, 1), {
      ...opts, lastDate: "2026-12-12", blackoutDates: ["2026-12-05"],
    })[0]?.scheduledAt).toBe("2026-12-12T15:00:00.000Z");
  });

  it("conserva la hora local al cambiar el horario de verano en Tijuana", () => {
    const weeks = roundRobin(["a", "b"], { doubleRound: true });
    expect(assignSlots(weeks, {
      ...opts, firstDate: "2026-03-07", lastDate: "2026-03-14", timezone: "America/Tijuana",
    }).map((match) => match.scheduledAt)).toEqual(["2026-03-07T17:00:00.000Z", "2026-03-14T16:00:00.000Z"]);
    expect(assignSlots(weeks, {
      ...opts, firstDate: "2026-03-07", lastDate: "2026-03-14",
    }).map((match) => match.scheduledAt)).toEqual(["2026-03-07T15:00:00.000Z", "2026-03-14T15:00:00.000Z"]);
    expect(assignSlots(weeks.slice(0, 1), {
      ...opts, firstDate: "2026-07-04", lastDate: "2026-07-04",
    })[0]?.scheduledAt).toBe("2026-07-04T15:00:00.000Z");
  });

  it("descarta los horarios inexistentes en el cambio de hora", () => {
    expect(() => assignSlots(games.slice(0, 1), {
      ...opts, firstDate: "2026-03-08", lastDate: "2026-03-08", timezone: "America/Tijuana",
      venues: [{ id: "sede", fields_count: 1, availability: [{ weekday: 0, starts_at: "02:00", ends_at: "03:00" }] }],
    })).toThrow("Falta 1 partido");
  });
});

describe("Grupos", () => {
  it("reparte en serpentina de forma reproducible y genera cruces solo dentro de cada grupo", () => {
    const teams = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const groups = groupRoundRobin(teams, 3, 5);
    expect(groups.map((group) => group.teams.length)).toEqual([3, 3, 2]);
    expect(groups).toEqual(groupRoundRobin(teams, 3, 5));
    expect(groups).not.toEqual(groupRoundRobin(teams, 3, 6));
    expect(groups.flatMap((group) => group.teams).sort()).toEqual(teams);
    for (const group of groups) {
      expect(group.fixtures).toHaveLength(group.teams.length * (group.teams.length - 1) / 2);
      for (const match of group.fixtures) expect(group.teams).toEqual(expect.arrayContaining([match.home, match.away]));
    }
    expect(() => groupRoundRobin(teams, 5, 0)).toThrow("al menos dos equipos");
  });
});

describe("Formatos del armador", () => {
  it("programa los cruces definidos de la eliminatoria y conserva plazas pendientes", () => {
    const draw = competitionFixtures(["a", "b", "c", "d", "e"], "knockout", 1);
    expect(draw.fixtures.map((match) => match.round)).toEqual([1, 2]);
    expect(draw.bracket?.filter((match) => match.isBye)).toHaveLength(3);
    expect(draw.bracket?.find((match) => match.round === 3)).toMatchObject({ home: null, away: null });
  });

  it("mantiene los cruces invertidos de la vuelta", () => {
    expect(competitionFixtures(["a", "b"], "double_round_robin", 1).fixtures).toEqual([
      { round: 1, home: "a", away: "b", stage: "regular" },
      { round: 2, home: "b", away: "a", stage: "regular" },
    ]);
  });
});
