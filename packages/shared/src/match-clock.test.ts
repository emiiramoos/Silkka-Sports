import { describe, expect, it } from "vitest";
import { advance, formatClock, mergeClock, parseClock, readClock, setAddedTime, startMatch } from "./match-clock.ts";
import { MemoryStorage, OfflineEventQueue } from "./offline-queue.ts";

const t0 = new Date("2026-12-12T16:00:00Z");
const after = (minutes: number, seconds = 0) => new Date(t0.getTime() + minutes * 60_000 + seconds * 1000);

describe("reloj del partido", () => {
  it("un partido de 1 hora tiene dos tiempos de 30 y cuenta el minuto de cada evento", () => {
    const clock = startMatch(60, t0);
    expect(clock.half_minutes).toBe(30);
    expect(readClock(clock, after(0, 20))).toMatchObject({ half: 1, minute: 1, askAdded: false, timeUp: false });
    expect(readClock(clock, after(12, 5)).minute).toBe(13);
    expect(formatClock(readClock(clock, after(12, 5)).elapsedMs)).toBe("12:05");
  });

  it("pregunta el tiempo agregado 2 minutos antes y no termina solo", () => {
    let clock = startMatch(60, t0);
    expect(readClock(clock, after(27, 59)).askAdded).toBe(false);
    expect(readClock(clock, after(28)).askAdded).toBe(true);
    clock = setAddedTime(clock, 5);
    expect(readClock(clock, after(28)).askAdded).toBe(false);
    expect(readClock(clock, after(34)).timeUp).toBe(false);
    const late = readClock(clock, after(36));
    expect(late).toMatchObject({ phase: "first_half", timeUp: true, minute: 37 });
    expect(formatClock(late.stoppageMs)).toBe("06:00");
  });

  it("medio tiempo, segundo tiempo y final solo cuando el árbitro lo decide", () => {
    let clock = advance(startMatch(90, t0), after(47));
    expect(readClock(clock, after(52))).toMatchObject({ phase: "halftime", minute: 45 });
    expect(formatClock(readClock(clock, after(52)).elapsedMs)).toBe("05:00");
    clock = advance(clock, after(60));
    expect(readClock(clock, after(61)).minute).toBe(47);
    expect(readClock(clock, after(60 + 43)).askAdded).toBe(true);
    clock = setAddedTime(clock, 0);
    expect(readClock(clock, after(60 + 46)).timeUp).toBe(true);
    clock = advance(clock, after(60 + 49));
    expect(readClock(clock, after(200)).phase).toBe("finished");
    expect(() => advance(clock, after(201))).toThrow();
    expect(() => setAddedTime(clock, 3)).toThrow();
  });

  it("el minuto nunca pasa de 150 aunque se olvide terminar", () => {
    expect(readClock(startMatch(90, t0), after(500)).minute).toBe(150);
  });

  it("gana la fase más avanzada al juntar reloj local y del servidor", () => {
    const local = startMatch(60, t0);
    const server = advance(local, after(31));
    expect(mergeClock(local, server)?.phase).toBe("halftime");
    expect(mergeClock(server, local)?.phase).toBe("halftime");
    expect(mergeClock(null, local)).toBe(local);
    expect(parseClock({ phase: "nada" })).toBeNull();
    expect(parseClock(JSON.parse(JSON.stringify(server)))).toEqual(server);
  });
});

describe("cola offline: quitar un evento sin enviar", () => {
  it("retira solo el evento indicado", () => {
    const queue = new OfflineEventQueue(new MemoryStorage());
    const base = { matchId: "m", type: "goal" as const, teamId: "t", playerId: "p", minute: 3 };
    queue.enqueue({ ...base, clientEventId: "a" });
    queue.enqueue({ ...base, clientEventId: "b" });
    expect(queue.remove("a")).toBe(true);
    expect(queue.remove("a")).toBe(false);
    expect(queue.pending().map((e) => e.clientEventId)).toEqual(["b"]);
  });
});
