import { describe, expect, it } from "vitest";
import {
  MemoryStorage,
  OfflineEventQueue,
  aggregatePlayerStats,
  can,
  canAdd,
  customersForPayback,
  customersForTargetMargin,
  isWritable,
  marginOnPrice,
  minPriceForMargin,
  nextStatus,
  scoreFromEvents,
  topScorers,
  type MatchEvent,
} from "./index.ts";

const ev = (id: string, type: MatchEvent["type"], teamId: string, playerId: string | null, extra: Partial<MatchEvent> = {}): MatchEvent => ({
  clientEventId: id, matchId: "M1", type, teamId, playerId, ...extra,
});

describe("estadísticas", () => {
  const events = [
    ev("e1", "goal", "H", "p1", { relatedPlayerId: "p2" }),
    ev("e1", "goal", "H", "p1", { relatedPlayerId: "p2" }), // duplicado por resincronización
    ev("e2", "goal", "A", "p9"),
    ev("e3", "own_goal", "A", "p8"),
    ev("e4", "goal", "H", "p1", { voided: true }),
    ev("e5", "yellow_card", "H", "p2"),
  ];

  it("no duplica goles por reenvío y respeta anulaciones", () => {
    const s = aggregatePlayerStats(events);
    expect(s.get("p1")?.goals).toBe(1);
    expect(s.get("p2")).toMatchObject({ assists: 1, yellowCards: 1 });
    expect(s.has("p8")).toBe(false); // autogol no suma al jugador
  });

  it("marcador derivado incluye autogoles para el rival", () => {
    expect(scoreFromEvents(events, "H", "A")).toEqual({ home: 2, away: 1 });
  });

  it("tabla de goleadores ordenada", () => {
    expect(topScorers(events).map((x) => x.playerId)).toEqual(["p1", "p9"]);
  });
});

describe("cola offline", () => {
  it("encolar dos veces el mismo evento no lo duplica", () => {
    const q = new OfflineEventQueue(new MemoryStorage());
    expect(q.enqueue(ev("x", "goal", "H", "p1"))).toBe(true);
    expect(q.enqueue(ev("x", "goal", "H", "p1"))).toBe(false);
    expect(q.pending()).toHaveLength(1);
  });

  it("sin red conserva la cola; al reconectar solo retira confirmados", async () => {
    const q = new OfflineEventQueue(new MemoryStorage());
    q.enqueue(ev("a", "goal", "H", "p1"));
    q.enqueue(ev("b", "goal", "H", "p1"));
    await expect(q.flush(async () => { throw new Error("offline"); })).rejects.toThrow();
    expect(q.pending()).toHaveLength(2);
    const r = await q.flush(async () => ({ acceptedIds: ["a"] }));
    expect(r).toEqual({ sent: 1, remaining: 1 });
  });

  it("conserva eventos agregados mientras el lote anterior se sincroniza", async () => {
    const queue = new OfflineEventQueue(new MemoryStorage());
    queue.enqueue(ev("a", "goal", "H", "p1"));
    const result = await queue.flush(async () => {
      queue.enqueue(ev("b", "yellow_card", "H", "p1"));
      return { acceptedIds: ["a"] };
    });
    expect(result).toEqual({ sent: 1, remaining: 1 });
    expect(queue.pending().map((event) => event.clientEventId)).toEqual(["b"]);
  });
});

describe("suscripciones y límites", () => {
  const limits = { maxActiveLeagues: 1, maxTeams: 20, maxPlayers: 400 };
  it("límites del plan", () => {
    expect(canAdd("leagues", { activeLeagues: 1, teams: 0, players: 0 }, limits)).toBe(false);
    expect(canAdd("teams", { activeLeagues: 1, teams: 19, players: 0 }, limits)).toBe(true);
    expect(canAdd("players", { activeLeagues: 1, teams: 0, players: 400 }, limits)).toBe(false);
  });

  it("suspendida/cancelada = solo lectura; gracia sigue operando", () => {
    expect(isWritable("grace")).toBe(true);
    expect(isWritable("suspended")).toBe(false);
    expect(isWritable("canceled")).toBe(false);
    expect(isWritable("incomplete")).toBe(false);
    const now = new Date("2027-01-10T00:00:00Z");
    expect(nextStatus({ status: "incomplete", paid: false }, now)).toEqual({ status: "incomplete" });
    expect(nextStatus({ status: "incomplete", paid: true }, now)).toEqual({ status: "active" });
  });

  it("ciclo de impago: trial vencido → past_due → grace → suspended; pago → active", () => {
    const now = new Date("2027-02-01T00:00:00Z");
    const past = new Date("2027-01-01T00:00:00Z");
    expect(nextStatus({ status: "trialing", trialEndsAt: past, paid: false }, now).status).toBe("past_due");
    const g = nextStatus({ status: "past_due", paid: false }, now, 7);
    expect(g.status).toBe("grace");
    expect(nextStatus({ status: "grace", graceEndsAt: past, paid: false }, now).status).toBe("suspended");
    expect(nextStatus({ status: "suspended", paid: true }, now).status).toBe("active");
    expect(nextStatus({ status: "canceled", paid: true }, now).status).toBe("canceled");
  });
});

describe("política financiera: margen sobre precio de venta", () => {
  it("precio = costo / 0.70 sin comisiones", () => {
    expect(minPriceForMargin(90_000_00)).toBe(128_571_43);
    expect(marginOnPrice(135_000_00, 90_000_00)).toBeCloseTo(1 / 3, 4);
  });

  it("incorpora comisión porcentual: costo / (1 - 0.30 - 0.05)", () => {
    const p = minPriceForMargin(1_000_00, 0.3, 0.05);
    expect(p).toBe(Math.ceil(1_000_00 / 0.65));
    expect(marginOnPrice(p, 1_000_00, 0.05)).toBeGreaterThanOrEqual(0.3);
  });

  it("escenario $5,999 promedio: clientes para margen ≥30% con opex $7,500 y 5% comisión", () => {
    expect(customersForTargetMargin(7_500_00, 5_999_00, 0.3, 0.05)).toBe(2);
  });

  it("escenario recuperación de $90,000 en 24 meses", () => {
    // (7,500 + 90,000/24) / (5,999 × 0.95) = 11,250 / 5,699.05 → 2 clientes
    expect(customersForPayback(90_000_00, 24, 7_500_00, 5_999_00, 0.05)).toBe(2);
  });
});

describe("matriz de permisos", () => {
  it("coordinador gestiona deporte pero no finanzas", () => {
    expect(can(["coordinator"], "sports.manage")).toBe(true);
    expect(can(["coordinator"], "finance.view")).toBe(false);
  });
  it("árbitro captura resultado pero no aprueba", () => {
    expect(can(["referee"], "match.capture_result")).toBe(true);
    expect(can(["referee"], "match.approve_result")).toBe(false);
  });
});
