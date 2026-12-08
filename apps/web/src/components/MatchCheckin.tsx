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
  const [phase, setPhase] = useState<"idle" | "loading" | "ok" | "warn" | "error">("idle");
  const [verdict, setVerdict] = useState("");
  const result = useRef<HTMLDivElement>(null);
  const reading = useRef(0);
  useEffect(() => {
    // Al leer un QR, lleva la vista al resultado para comparar la cara sin deslizar.
    if (phase === "idle") return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    result.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }, [phase]);
  const signal = useCallback((ok: boolean) => {
    scanFeedback(ok);
    setFlash(ok ? "ok" : "error");
    window.setTimeout(() => setFlash(null), 900);
  }, []);
  const read = useCallback((value: string) => {
    const id = ++reading.current;
    setScanning(false);
    setScanned(undefined);
    setPhase("loading");
    setFeedback("Verificando credencial…");
    const started = performance.now();
    // Pausa mínima de 1 s: el árbitro ve que se está verificando antes del resultado.
    const settle = () => new Promise((resolve) => window.setTimeout(resolve, Math.max(0, 1000 - (performance.now() - started))));
    void findScannedPlayer(value, roster).then(async (player) => {
      await settle();
      if (id !== reading.current) return;
      if (!player) {
        setPhase("error");
        signal(false);
        setFeedback("El código QR no pertenece a la plantilla descargada de este partido.");
        return;
      }
      // Suspendido o con credencial vencida: aviso ámbar, no palomita verde.
      const problem = player.is_suspended ? "Jugador suspendido"
        : !isCurrentCredential(player.credential_valid_until) ? "Credencial vencida" : "";
      setPhase(problem ? "warn" : "ok");
      setVerdict(problem || "Credencial válida");
      signal(!problem);
      setScanned({ value: player, method: "qr" });
      setFeedback(`Código leído para ${player.display_name}.`);
    }).catch(async () => {
      await settle();
      if (id !== reading.current) return;
      setPhase("error");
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
      <div><Button aria-expanded={scanning} onClick={() => { primeScanFeedback(); reading.current++; setPhase("idle"); setScanned(undefined); setFeedback(""); setScanning(!scanning); }}>
        {scanning ? "Cerrar escáner" : "Escanear QR"}
      </Button></div>
      {scanning && <CredentialScanner onRead={read} />}
      <label className="sk-stack">Registro manual · busca por nombre o número
        <input type="search" className="sk-input" value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
      {query && !manual.length && <p>No hay coincidencias con credencial vigente.</p>}
      {roster.length > 0 && !roster.some((row) => isCurrentCredential(row.credential_valid_until)) && <p className="sk-help" role="note">
        Ningún jugador de este partido tiene credencial vigente, así que no se pueden registrar. El organizador las activa en Panel → Credenciales.
      </p>}
      {manual.length > 0 && <ul className="plain-list">
        {manual.map((row) => <li key={row.player_id}>
          <Button onClick={() => {
            setScanning(false);
            setFeedback("");
            reading.current++;
            setPhase("idle");
            setScanned({ value: row, method: "manual" });
          }}>{row.display_name} · N.º {row.jersey_number ?? "—"} · {teamName(row.team_id)}</Button>
        </li>)}
      </ul>}
    </>}
    <div aria-live="polite" ref={result} className="checkin-result">
      {phase === "loading" && <div className="scan-status" role="status">
        <span className="scan-spinner" aria-hidden="true" />
        <strong>Verificando credencial…</strong>
      </div>}
      {(phase === "ok" || phase === "warn" || phase === "error") && <div className={`scan-status scan-status--${phase}`}>
        <svg className="scan-mark" viewBox="0 0 52 52" aria-hidden="true">
          <circle className="scan-mark__circle" cx="26" cy="26" r="23" />
          {phase === "ok" ? <path className="scan-mark__path" d="M15 27.5l7.5 7.5L38 19" />
            : phase === "warn" ? <path className="scan-mark__path" d="M26 14v15M26 37v.5" />
            : <path className="scan-mark__path" d="M18 18l16 16M34 18L18 34" />}
        </svg>
        <strong>{phase === "error" ? "QR no válido" : verdict}</strong>
      </div>}
      {feedback && phase !== "loading" && <p className={flash ? `scan-feedback scan-feedback--${flash}` : undefined}>{feedback}</p>}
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
            setPhase("idle");
            setSearch("");
          }}>Confirmar registro</Button>
          <Button onClick={() => { setScanned(undefined); setPhase("idle"); setFeedback(""); }}>Cancelar</Button>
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
