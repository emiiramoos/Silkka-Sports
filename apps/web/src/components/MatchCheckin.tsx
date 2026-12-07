import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Card } from "@silkka/ui";
import type { Database } from "@silkka/types";
import { findScannedPlayer, isCurrentCredential, type CheckinItem } from "../lib/credentials.ts";
import { PlayerPhoto } from "./CredentialCard.tsx";
import { CredentialScanner } from "./CredentialScanner.tsx";
import { primeScanFeedback, scanFeedback } from "../lib/scan-feedback.ts";
import "../pages/credentials.css";

export type RosterPlayer = Database["public"]["Functions"]["referee_match_roster"]["Returns"][number] & { downloadedPhoto?: string };
export type Registration = { player_id: string; review_status: string };
export type CheckinResult = { playerId: string; text: string; rejected: boolean };

const searchForm = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es-MX").trim();

export function MatchCheckin({ roster, downloadedAt, registered, results, home, away, teamName, disabled, syncing, pending, onConfirm }: {
  roster: RosterPlayer[];
  downloadedAt: string;
  registered: Registration[];
  results: CheckinResult[];
  home: string;
  away: string;
  teamName: (id: string) => string;
  disabled: boolean;
  pending: number;
  syncing: boolean;
  onConfirm: (player: RosterPlayer, method: CheckinItem["method"]) => boolean;
}) {
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState<{ value: RosterPlayer; method: CheckinItem["method"] }>();
  const [search, setSearch] = useState("");
  const [feedback, setFeedback] = useState("");
  const [flash, setFlash] = useState<"ok" | "error" | null>(null);
  const result = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Al leer un QR, lleva la vista a la tarjeta con la foto para comparar la cara sin deslizar.
    if (!scanned || scanned.method !== "qr") return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    result.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }, [scanned]);
  const signal = useCallback((ok: boolean) => {
    scanFeedback(ok);
    setFlash(ok ? "ok" : "error");
    window.setTimeout(() => setFlash(null), 900);
  }, []);
  const read = useCallback((value: string) => {
    setScanning(false);
    setFeedback("Validando código QR…");
    void findScannedPlayer(value, roster).then((player) => {
      if (!player) {
        signal(false);
        setFeedback("El código QR no pertenece a la plantilla descargada de este partido.");
        return;
      }
      signal(true);
      setScanned({ value: player, method: "qr" });
      setFeedback(`Código leído para ${player.display_name}.`);
    }).catch(() => {
      signal(false);
      setFeedback("No se pudo validar el QR en este dispositivo. Usa el registro manual.");
    });
  }, [roster, signal]);

  const player = scanned?.value;
  const current = isCurrentCredential(player?.credential_valid_until);
  const registration = (id: string) => registered.find((row) => row.player_id === id);
  const query = searchForm(search);
  const manual = query ? roster.filter((row) => !registration(row.player_id) && isCurrentCredential(row.credential_valid_until)
    && (searchForm(row.display_name).includes(query) || String(row.jersey_number) === query)) : [];
  const byTeam = (id: string) => roster.filter((row) => {
    const status = registration(row.player_id)?.review_status;
    return row.team_id === id && status && status !== "rejected";
  });

  return <Card title="Registro de jugadores" className="sk-stack credentials">
    <p>Plantilla descargada a las <time dateTime={downloadedAt}>{new Date(downloadedAt).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" }).replace(/\.$/, "")}</time>.</p>
    <p aria-live="polite">Local {byTeam(home).length} · Visitante {byTeam(away).length}{pending > 0 && ` · ${pending} por sincronizar`}</p>
    {!disabled && <>
      <div><Button aria-expanded={scanning} onClick={() => { primeScanFeedback(); setScanned(undefined); setFeedback(""); setScanning(!scanning); }}>
        {scanning ? "Cerrar escáner" : "Escanear QR"}
      </Button></div>
      {scanning && <CredentialScanner onRead={read} />}
      <label className="sk-stack">Registro manual · busca por nombre o número
        <input type="search" className="sk-input" value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
      {query && !manual.length && <p>No hay coincidencias con credencial vigente.</p>}
      {manual.length > 0 && <ul className="plain-list">
        {manual.map((row) => <li key={row.player_id}>
          <Button onClick={() => {
            setScanning(false);
            setFeedback("");
            setScanned({ value: row, method: "manual" });
          }}>{row.display_name} · N.º {row.jersey_number ?? "—"} · {teamName(row.team_id)}</Button>
        </li>)}
      </ul>}
    </>}
    <div aria-live="polite" ref={result} className="checkin-result">
      {feedback && <p className={flash ? `scan-feedback scan-feedback--${flash}` : undefined}>{feedback}</p>}
      {player && scanned && !disabled && <Card title={player.display_name} className={`sk-stack${flash === "ok" ? " scan-flash" : ""}`}>
        <PlayerPhoto key={player.photo_path} path={player.photo_path} downloaded={player.downloadedPhoto} name={player.display_name} />
        <p>{teamName(player.team_id)} · N.º {player.jersey_number ?? "—"}</p>
        <p>{!current ? "Sin credencial vigente" : player.is_suspended ? "Suspendido" : "Credencial vigente"}</p>
        {current && (scanned.method === "manual" || player.is_suspended) &&
          <Alert tone="warning">El organizador revisará este registro{player.is_suspended ? " por suspensión" : " sin QR"}.</Alert>}
        {current && scanned.method === "qr" && <p>Compara la foto con el jugador antes de confirmar.</p>}
        {registration(player.player_id) && <p>{registration(player.player_id)?.review_status === "rejected" ? "El organizador rechazó este registro." : "Este jugador ya está registrado."}</p>}
        <div className="sk-row">
          <Button disabled={syncing || !current || !!registration(player.player_id)} onClick={() => {
            if (!onConfirm(player, scanned.method)) return;
            navigator.vibrate?.(50);
            setFeedback(`Registro guardado para ${player.display_name}.`);
            setScanned(undefined);
            setSearch("");
          }}>Confirmar registro</Button>
          <Button onClick={() => setScanned(undefined)}>Cancelar</Button>
        </div>
      </Card>}
      {results.length > 0 && <ul>
        {results.map((result) => {
          const status = registration(result.playerId)?.review_status;
          const text = status === "approved" ? "Registro aprobado"
            : status === "rejected" ? "Registro rechazado por el organizador"
            : result.rejected ? `Rechazado: ${result.text}` : result.text;
          return <li key={result.playerId}>{roster.find((row) => row.player_id === result.playerId)?.display_name ?? "Jugador"} · {text}</li>;
        })}
      </ul>}
    </div>
    {[home, away].map((id) => <section key={id}>
      <h3>{teamName(id)}</h3>
      <ul className="plain-list">{byTeam(id).map((row) => {
        const status = registered.find((item) => item.player_id === row.player_id)?.review_status;
        return <li key={row.player_id}>N.º {row.jersey_number ?? "—"} · {row.display_name}
          {status === "pending" && " · Pendiente de revisión"}{status === "queued" && " · Por sincronizar"}</li>;
      })}</ul>
      {!byTeam(id).length && <p>Sin jugadores registrados.</p>}
    </section>)}
  </Card>;
}
