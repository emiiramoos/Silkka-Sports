import { useRef, useState } from "react";
import { PlayCircle } from "lucide-react";
import { bucketMedia } from "../lib/media-origin.ts";
import "./tutorials.css";

export const TUTORIALS = [
  { id: "01-crear-torneo", title: "Crea tu torneo y activa la licencia", who: "Organizador", time: "1:48" },
  { id: "02-equipos-jugadores", title: "Agrega equipos y jugadores", who: "Organizador", time: "1:33" },
  { id: "03-calendario-arbitros", title: "Arma el calendario y asigna árbitros", who: "Organizador", time: "1:10" },
  { id: "04-arbitro", title: "El árbitro el día del partido", who: "Árbitro", time: "1:25" },
  { id: "05-resultados-portal", title: "Resultados, tabla y portal público", who: "Organizador y afición", time: "1:07" },
] as const;

// Local: archivos de public/. Sitio de pruebas: bucket público site-media (el Worker gratuito no
// admite archivos tan pesados). VITE_MEDIA_BASE permite apuntar a otro origen.
const base = import.meta.env.VITE_MEDIA_BASE as string | undefined
  ?? (bucketMedia ? `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/site-media/tutoriales` : `${import.meta.env.BASE_URL}videos/tutoriales`);
// Sube el número al reemplazar un video: el bucket guarda caché un día.
const src = (id: string, ext: "mp4" | "jpg") => `${base}/${id}.${ext}?v=2`;

export function Tutorials() {
  const [current, setCurrent] = useState(0);
  const [picked, setPicked] = useState(false);
  const tutorial = TUTORIALS[current]!;
  const player = useRef<HTMLVideoElement>(null);
  const pick = (index: number) => {
    if (index === current) void player.current?.play().catch(() => {});
    setCurrent(index);
    setPicked(true);
  };
  return <div className="sk-tutorials">
    <figure>
      <video ref={player} key={tutorial.id} controls playsInline autoPlay={picked} preload={picked ? "auto" : "none"} poster={src(tutorial.id, "jpg")}
        aria-label={`Tutorial ${current + 1} de ${TUTORIALS.length}: ${tutorial.title}`}>
        <source src={src(tutorial.id, "mp4")} type="video/mp4" />
      </video>
      <figcaption aria-live="polite">Tutorial {current + 1} de {TUTORIALS.length} · {tutorial.title} · Datos ficticios</figcaption>
    </figure>
    <ol aria-label="Lista de tutoriales">
      {TUTORIALS.map((t, index) => <li key={t.id}>
        <button type="button" aria-current={index === current ? "true" : undefined} onClick={() => pick(index)}>
          <img src={src(t.id, "jpg")} alt="" width="128" height="72" loading="lazy" />
          <span><small>{t.who} · {t.time}</small>{t.title}</span>
          <PlayCircle size={20} aria-hidden />
        </button>
      </li>)}
    </ol>
  </div>;
}
