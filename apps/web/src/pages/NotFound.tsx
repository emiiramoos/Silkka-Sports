import { ArrowRight } from "lucide-react";
import { PageLink } from "../components/PageLink.tsx";
import { LedBoard } from "../components/site/LedBoard.tsx";
import { MatchObject } from "../components/site/MatchObject.tsx";

export function NotFound() {
  return <div className="night offside">
    <div className="night-wrap">
      <div>
        <p><LedBoard value="404" /> <span>Página no encontrada</span></p>
        <h1>Fuera de lugar</h1>
        <div className="h-actions">
          <PageLink className="h-btn h-btn--volt" to="/">Inicio <ArrowRight size={18} aria-hidden /></PageLink>
          <PageLink className="h-btn h-btn--line" to="/contacto">Contacto</PageLink>
        </div>
      </div>
      <div className="offside-cards" aria-hidden="true"><MatchObject name="tarjetas" /></div>
    </div>
  </div>;
}
