import { Goal } from "lucide-react";

type EventKind = "goal" | "penalty_goal" | "own_goal" | "yellow_card" | "red_card";

/** Ícono de jugada sin emojis: portería para goles y tarjeta de color para amonestaciones. */
export function EventIcon({ type }: { type: EventKind | string }) {
  if (type === "yellow_card" || type === "red_card") return <span className={`event-card event-card--${type === "red_card" ? "red" : "yellow"}`} aria-hidden="true" />;
  return <Goal className="event-goal" size={15} aria-hidden />;
}
