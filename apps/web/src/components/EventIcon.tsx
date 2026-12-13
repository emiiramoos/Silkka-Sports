import { Football, RectangleVertical } from "lucide-react";

type EventKind = "goal" | "penalty_goal" | "own_goal" | "yellow_card" | "red_card";

/** Ícono de jugada sin emojis: portería para goles y tarjeta de color para amonestaciones. */
export function EventIcon({ type }: { type: EventKind | string }) {
  if (type === "yellow_card" || type === "red_card") return <RectangleVertical size={14} className={`event-card event-card--${type === "red_card" ? "red" : "yellow"}`} aria-hidden="true" />;
  return <Football className="event-goal" size={15} aria-hidden />;
}
