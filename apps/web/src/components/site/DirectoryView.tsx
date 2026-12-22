import { ArrowUpRight } from "lucide-react";
import { Alert, Skeleton } from "@silkka/ui";
import { Avatar } from "../Avatar.tsx";
import { PageLink } from "../PageLink.tsx";
import { StageHeader } from "./Stage.tsx";

type League = {
  name: string; to: string; organization: string; city: string | null; categories: string[];
};

export function DirectoryView({ rows, loading, error }: { rows?: League[]; loading?: boolean; error?: string | null }) {
  return <div className="night directory">
    <StageHeader name="trofeo">
      <h1>Descubre ligas</h1>
      <p>Encuentra el calendario, los resultados y la tabla de tu liga.</p>
    </StageHeader>
    <section className="night-section" aria-label="Ligas públicas">
      <div className="night-wrap">
        {loading ? <Skeleton lines={4} /> : error ? <Alert tone="danger">{error}</Alert> : !rows?.length ?
          <div className="empty-leagues">
            <h2>Aún no hay ligas públicas</h2>
            <p>Cuando los organizadores publiquen sus ligas, podrás consultar aquí los resultados sin iniciar sesión.</p>
            <PageLink className="h-link" to="/como-funciona#aficionado">Conoce el portal de la liga</PageLink>
          </div> :
          <ul className="league-list">{rows.map(({ name, to, organization, city, categories }) =>
            <li key={to}><PageLink to={to} aria-label={name}>
              {/* El bucket de escudos de liga es privado. Cada liga lleva sus propias iniciales. */}
              <Avatar name={name} />
              <div><strong>{name}</strong><small>{organization}{city && ` · ${city}`}</small></div>
              <span>{categories.join(" · ") || "Sin categorías publicadas"}</span>
              <ArrowUpRight aria-hidden />
            </PageLink></li>)}</ul>}
      </div>
    </section>
  </div>;
}
