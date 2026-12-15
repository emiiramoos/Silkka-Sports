import { useState } from "react";
import "./avatar.css";

/** El contorno y la tipografía comparten la escala, incluso en las tablas compactas. */
export function Avatar({ name, src, className = "", short, photo = false }: {
  name: string; src?: string | null; className?: string; short?: string | null; photo?: boolean;
}) {
  const [failed, setFailed] = useState<string>();
  const letters = (short?.trim() || name.split(/[\s@.]+/).filter(Boolean).slice(0, 2)
    .map((part) => Array.from(part)[0]).join("") || "?").toLocaleUpperCase("es-MX").slice(0, 3);
  if (src && src !== failed) return <img className={`avatar-image ${className}`} src={src}
    alt={photo ? `Foto de ${name}` : ""} loading="lazy" decoding="async" onError={() => setFailed(src)} />;
  return <span className={`avatar-star ${className}`} aria-hidden="true" data-initials={letters} data-length={letters.length}>
    <svg viewBox="0 0 100 100" focusable="false"><path fill="currentColor" d="M50 0C54 19 81 46 100 50C81 54 54 81 50 100C46 81 19 54 0 50C19 46 46 19 50 0Z" /></svg>
  </span>;
}
