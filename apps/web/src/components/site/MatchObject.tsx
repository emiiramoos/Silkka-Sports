import { useState } from "react";
import { Trophy } from "lucide-react";
import { Whistle } from "../Stadium.tsx";
import { KitArt } from "./KitArt.tsx";
import { media } from "./Stage.tsx";

/** Mantiene la composición si un render aún no está publicado o no se puede decodificar. */
export function MatchObject({ name, className }: { name: "silbato" | "copa" | "tarjetas" | "playera"; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!failed) return <img className={className} alt="" loading="lazy" src={media(name + ".webp")} onError={() => setFailed(true)} />;
  if (name === "playera") return <KitArt name="playera" className={className ?? ""} />;
  if (name === "silbato") return <Whistle />;
  if (name === "copa") return <Trophy className={className} strokeWidth={1} aria-hidden />;
  return <span className="red-card" />;
}
