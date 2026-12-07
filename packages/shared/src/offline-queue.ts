/**
 * Cola offline para el panel arbitral.
 * Cada evento lleva un client_event_id (UUID generado en el dispositivo).
 * - Encolar el mismo evento dos veces no lo duplica.
 * - El servidor tiene UNIQUE(match_id, client_event_id), por lo que reenviar
 *   tras un corte de red es seguro (upsert con ignoreDuplicates).
 */
import type { MatchEvent } from "./stats.ts";

export interface QueueStorage {
  load(): MatchEvent[];
  save(events: MatchEvent[]): void;
}

export class MemoryStorage implements QueueStorage {
  private data: MatchEvent[] = [];
  load(): MatchEvent[] {
    return [...this.data];
  }
  save(events: MatchEvent[]): void {
    this.data = [...events];
  }
}

export type SendBatch = (events: MatchEvent[]) => Promise<{ acceptedIds: string[] }>;

export class OfflineEventQueue {
  constructor(private readonly storage: QueueStorage) {}

  enqueue(event: MatchEvent): boolean {
    const pending = this.storage.load();
    if (pending.some((e) => e.matchId === event.matchId && e.clientEventId === event.clientEventId)) return false;
    pending.push(event);
    this.storage.save(pending);
    return true;
  }

  pending(): MatchEvent[] {
    return this.storage.load();
  }

  /**
   * Envía en lote. Solo retira de la cola los eventos confirmados.
   * Si `send` lanza (sin red), la cola queda intacta para reintentar.
   */
  async flush(send: SendBatch): Promise<{ sent: number; remaining: number }> {
    const pending = this.storage.load();
    if (pending.length === 0) return { sent: 0, remaining: 0 };
    const { acceptedIds } = await send(pending);
    const accepted = new Set(acceptedIds);
    const remaining = this.storage.load().filter((e) => !accepted.has(e.clientEventId));
    this.storage.save(remaining);
    return { sent: pending.filter((e) => accepted.has(e.clientEventId)).length, remaining: remaining.length };
  }
}
