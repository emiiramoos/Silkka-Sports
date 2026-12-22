import { useRef, useState } from "react";
import { Trophy } from "lucide-react";
import { Whistle } from "../Stadium.tsx";
import { KitArt } from "./KitArt.tsx";
import { media, useInView } from "./Stage.tsx";

const ratios = { copa: "601/730", playera: "787/814", tarjetas: "699/609", silbato: "714/513" };

/** Mantiene la composición si un render aún no está publicado o no se puede decodificar. */
export function MatchObject({ name, className }: { name: "silbato" | "copa" | "tarjetas" | "playera"; className?: string }) {
  const image = useRef<HTMLImageElement>(null);
  const needed = useInView(image, true);
  const [failed, setFailed] = useState(false);
  if (!failed) return <img ref={image} className={className} style={{ aspectRatio: ratios[name] }} alt=""
    src={needed ? media(name + ".webp") : undefined} onError={() => setFailed(true)} />;
  if (name === "playera") return <KitArt name="playera" className={className ?? ""} />;
  if (name === "silbato") return <Whistle />;
  if (name === "copa") return <Trophy className={className} strokeWidth={1} aria-hidden />;
  return <span className="red-card" />;
}
