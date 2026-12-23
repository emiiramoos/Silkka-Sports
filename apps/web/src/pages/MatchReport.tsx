import { BackLink } from "../components/BackLink.tsx";
import { useLocation, useParams } from "react-router";
import { Alert } from "@silkka/ui";
import { MatchReportView } from "../components/MatchReportView.tsx";
import { loadMatchReport } from "../lib/match-report.ts";
import { useAsync } from "../lib/useAsync.ts";
import { BrandLoader } from "../components/BrandLoader.tsx";

/** Resumen de un partido para el organizador, el árbitro asignado y los entrenadores. */
export function MatchReportPage() {
  const { matchId = "" } = useParams();
  const logos = useLocation().state;
  const state = useAsync(() => loadMatchReport(matchId), [matchId]);
  return (
    <div className="sk-container sk-stack match-stage">
      <header className="stage-heading">
        <h1>Resumen del partido</h1>
        <BackLink className="sk-btn sk-btn--ghost" fallback="/inicio" />
      </header>
      {state.loading ? <BrandLoader /> : state.error || !state.data ? <Alert tone="danger">{state.error ?? "No disponible"}</Alert>
        : <MatchReportView report={{ ...state.data,
          home: { ...state.data.home, logo_path: state.data.home.logo_path ?? logos?.homeLogo },
          away: { ...state.data.away, logo_path: state.data.away.logo_path ?? logos?.awayLogo },
        }} timezone={state.data.timezone} />}
    </div>
  );
}
