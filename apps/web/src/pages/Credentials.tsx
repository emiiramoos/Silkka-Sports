import type { Database } from "@silkka/types";
import { BackLink } from "../components/BackLink.tsx";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { ChevronDown, Search } from "lucide-react";
import { Alert, Button, Card } from "@silkka/ui";
import { payOrRun, useBillingInfo } from "../lib/billing.ts";
import { BillingNotice } from "../components/BillingNotice.tsx";
import { formatMXN } from "@silkka/shared";
import { inStoreApp } from "../lib/install.ts";
import { PlayerPhoto, SilkkaPass } from "../components/CredentialCard.tsx";
import { MyHistory } from "../components/MyHistory.tsx";
import { credentialDate, isCurrentCredential, readLocal, writeLocal } from "../lib/credentials.ts";
import { inIosApp, printPage, showingCredential } from "../lib/native.ts";
import { removePlayerPhoto, uploadPlayerPhoto } from "../lib/player-photos.ts";
import { useSession } from "../lib/session.tsx";
import { friendlyError, supabase } from "../lib/supabase.ts";
import { must, useAsync } from "../lib/useAsync.ts";
import { useTournamentScope } from "../components/TournamentFilters.tsx";
import { competitionDirectory } from "../lib/competition-directory.ts";
import "./credentials.css";
import { BrandLoader } from "../components/BrandLoader.tsx";

const preview = import.meta.env.VITE_PREVIEW === "1";
const days30 = 30 * 24 * 60 * 60 * 1000;

async function pages<T>(load: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const items: T[] = [];
  for (let start = 0; ; start += 500) {
    const page = must(await load(start, start + 499));
    items.push(...page);
    if (page.length < 500) return items;
  }
}

async function loadCredentials(orgId: string) {
  if (preview) return (await import("../preview/credentials.ts")).credentialDirectory;
  const permissions = must(await supabase.rpc("my_permissions", { p_org: orgId }));
  const manage = permissions.includes("sports.manage");
  const finance = permissions.includes("finance.manage");
  if (!manage && !permissions.includes("finance.view")) throw new Error("No tienes acceso a credenciales de esta organización.");
  const [balance, players, periods, directory] = await Promise.all([
    supabase.rpc("credential_balance", { p_org: orgId }).then((result) => must(result)[0]),
    manage ? pages((from, to) => supabase.from("players").select("id, first_name, last_name, jersey_number, photo_path, team:teams!players_organization_id_team_id_fkey(id, name)")
      .eq("organization_id", orgId).eq("status", "active").order("id").range(from, to)) : [],
    manage ? pages((from, to) => supabase.from("player_credentials").select("player_id, starts_at, expires_at")
      .eq("organization_id", orgId)
      .gt("expires_at", new Date().toISOString()).order("id").range(from, to)) : [],
    manage ? competitionDirectory(orgId) : { competitions: [], categories: [] },
  ]);
  const expires = new Map<string, string>();
  const renewed = new Map<string, string>();
  for (const period of periods) {
    const map = Date.parse(period.starts_at) > Date.now() ? renewed : expires;
    const previous = map.get(period.player_id);
    if (!previous || Date.parse(previous) < Date.parse(period.expires_at)) map.set(period.player_id, period.expires_at);
  }
  return { balance, manage, finance, directory, players: players.map((player) => ({
    id: player.id, name: `${player.first_name} ${player.last_name}`, number: player.jersey_number, photo: player.photo_path,
    team: player.team?.name ?? "Sin equipo", teamId: player.team?.id ?? "", until: expires.get(player.id) ?? null, renewedUntil: renewed.get(player.id) ?? null,
  })) };
}

function PlayerPhotoControl({ orgId, playerId, name, photo, disabled, onChanged }: {
  orgId: string; playerId: string; name: string; photo: string | null; disabled: boolean;
  onChanged: (message: string, failed: boolean) => void;
}) {
  const [working, setWorking] = useState(false);
  async function change(file: File | undefined) {
    if (!file) return;
    setWorking(true);
    try {
      await uploadPlayerPhoto(orgId, playerId, file, photo);
      onChanged(`Foto guardada para ${name}.`, false);
    } catch (cause) {
      onChanged(cause instanceof Error ? cause.message : "No se pudo guardar la foto.", true);
    } finally {
      setWorking(false);
    }
  }
  async function remove() {
    setWorking(true);
    try {
      await removePlayerPhoto(playerId, photo);
      onChanged(`Foto eliminada para ${name}.`, false);
    } catch (cause) {
      onChanged(cause instanceof Error ? cause.message : "No se pudo quitar la foto.", true);
    } finally {
      setWorking(false);
    }
  }
  return <div className="credential-photo-control">
    <PlayerPhoto key={photo} path={photo} name={name} />
    <label className={`sk-btn sk-btn--ghost credential-photo-input${disabled || working ? " is-disabled" : ""}`}>
      <input type="file" accept="image/*" disabled={disabled || working} aria-label={`${photo ? "Cambiar" : "Agregar"} foto de ${name}`}
        onChange={(event) => { void change(event.target.files?.[0]); event.target.value = ""; }} />
      <span>{working ? "Guardando…" : photo ? "Cambiar foto" : "Agregar foto"}</span>
    </label>
    {photo && <Button variant="ghost" disabled={disabled || working} onClick={() => void remove()} aria-label={`Quitar foto de ${name}`}>Quitar</Button>}
  </div>;
}

export function OrganizerCredentials() {
  const { orgId = "" } = useParams();
  return <CredentialDirectory key={orgId} orgId={orgId} />;
}

function CredentialDirectory({ orgId }: { orgId: string }) {
  const state = useAsync(() => loadCredentials(orgId), [orgId]);
  const billing = useBillingInfo();
  const [selected, select] = useState<string[]>([]);
  const [pack, setPack] = useState<number>();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [rotate, setRotate] = useState<string>();
  const [buying, setBuying] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "missing" | "current">("all");
  const directory = state.data && "directory" in state.data ? state.data.directory : undefined;
  const scope = useTournamentScope(directory?.competitions.filter((c) => c.active) ?? [], directory?.categories ?? []);
  const balance = state.data?.balance;
  const quantity = pack ?? balance?.pack_sizes[0] ?? 0;
  const unit = balance && (balance.purchased_last_year + quantity >= balance.bulk_threshold ? balance.bulk_price_cents : balance.unit_price_cents);
  const shortfall = balance ? Math.max(0, selected.length - balance.available) : 0;

  async function run(request: () => PromiseLike<{ data: unknown; error: { message: string; hint?: string } | null } | undefined>, success: (data: unknown) => string) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await request();
      if (!response) return;
      if (response.error) throw new Error(response.error.hint === "credentials_insufficient" ? response.error.message : (friendlyError(response.error) ?? response.error.message));
      setMessage(success(response.data));
      state.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo completar la operación.");
      state.reload();
    } finally {
      setBusy(false);
    }
  }

  const grouped = new Map<string, NonNullable<typeof state.data>["players"]>();
  const inScope = (teamId: string) => scope.category ? scope.category.ids.has(teamId) && (!scope.team || scope.team === teamId) : !scope.tournament;
  for (const player of state.data?.players ?? []) {
    if (!inScope(player.teamId)) continue;
    const group = grouped.get(player.teamId) ?? [];
    group.push(player);
    grouped.set(player.teamId, group);
  }

  const needle = query.trim().toLocaleLowerCase("es-MX");
  const statusOf = (player: { until?: string | null }) => player.until && isCurrentCredential(player.until) ? "current" : "missing";
  const included = balance ? Math.max(0, balance.included_total - balance.included_used) : 0;
  const purchased = balance ? Math.max(0, balance.purchased_total - balance.purchased_used) : 0;
  function openPurchase() {
    setBuying(true);
    requestAnimationFrame(() => document.getElementById("comprar-credenciales")?.scrollIntoView({ block: "center" }));
  }

  return <div className="sk-container section sk-stack credentials">
    <BackLink fallback={`/panel/${orgId}`} />
    <h1>Credenciales</h1>
    {state.error && <Alert tone="danger">{state.error}</Alert>}
    {state.loading && !state.data && <BrandLoader />}
    <div aria-live="polite">{message && <Alert>{message}</Alert>}</div>
    {error && <div role="alert"><Alert tone="danger">{error}</Alert></div>}
    {balance && <section className="cred-balance" aria-label="Saldo de credenciales">
      <div className="cred-balance__stat"><strong>{included}</strong><span>incluidas libres de {balance.included_total}</span></div>
      <div className="cred-balance__stat"><strong>{purchased}</strong><span>{purchased} {billing.closed ? "disponibles" : "compradas disponibles"}</span></div>
      {state.data?.finance && !inStoreApp() && <Button variant={buying ? "ghost" : "accent"} aria-expanded={buying} onClick={() => buying ? setBuying(false) : openPurchase()}>{buying ? "Cerrar" : billing.closed ? "Pedir más" : "Comprar más"}</Button>}
      {balance.included_per_competition > 0 && <p className="sk-help">Tu plan incluye {balance.included_per_competition} por torneo en curso o jugado en los últimos 12 meses ({balance.competitions_counted} ahora).</p>}
    </section>}
    {balance && state.data?.finance && buying && <section id="comprar-credenciales"><Card title={billing.closed ? "Más credenciales" : "Comprar paquete"} className="sk-stack">
      <BillingNotice billing={billing}><p>Pago simulado. Total en MXN.</p></BillingNotice>
      {!billing.closed && <><label className="sk-stack">Paquete
        <select className="sk-input" value={quantity} disabled={busy} onChange={(event) => { setPack(Number(event.target.value)); setConfirm(false); }}>
          {balance.pack_sizes.map((size) => <option key={size} value={size}>{size} credenciales</option>)}
        </select>
      </label>
      {unit !== undefined && <p>{formatMXN(unit)} por credencial · Total {formatMXN(unit * quantity)}</p>}
      {confirm ? <div className="sk-row">
        <Button disabled={preview || busy || state.loading || !billing.ready} onClick={() => void run(
          () => {
            const params = { p_org: orgId, p_quantity: quantity };
            return payOrRun("credentials", params, () => supabase.rpc("purchase_credentials", params));
          },
          () => { setConfirm(false); setBuying(false); return "Compra simulada confirmada."; },
        )}>{billing.mode === "stripe_test" ? "Ir a pagar" : "Confirmar compra simulada"}</Button>
        <Button disabled={busy} onClick={() => setConfirm(false)}>Cancelar</Button>
      </div> : <Button disabled={preview || busy || !quantity || !billing.ready} onClick={() => setConfirm(true)}>Comprar paquete</Button>}</>}
    </Card></section>}
    {state.data?.manage && directory && directory.competitions.length > 0 && <div className="sk-stack">{scope.filters}
      {scope.tournament && !scope.category && <p className="sk-help">Elige una categoría para ver sus equipos y credenciales.</p>}</div>}
    {state.data?.manage && <section className="sk-stack" aria-label="Credenciales por equipo">
      <div className="cred-filters">
        <label className="stage-search"><Search size={17} aria-hidden /><span className="sk-visually-hidden">Buscar jugador</span>
          <input type="search" className="sk-input" placeholder="Buscar jugador o número" aria-label="Buscar jugador" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <div className="chip-tabs" role="group" aria-label="Filtrar credenciales">
          {([["all", "Todos"], ["missing", "Sin credencial"], ["current", "Vigentes"]] as const).map(([key, label]) =>
            <button key={key} type="button" className="chip-tab" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}
        </div>
      </div>
      {!grouped.size && !(scope.tournament && !scope.category) && <p>{scope.category ? "No hay jugadores activos en esta categoría." : "No hay jugadores activos."}</p>}
      {[...grouped].sort(([, a], [, b]) => (a[0]?.team ?? "").localeCompare(b[0]?.team ?? "", "es-MX")).map(([id, all]) => {
        const players = all.filter((player) => (filter === "all" || statusOf(player) === filter)
          && (!needle || player.name.toLocaleLowerCase("es-MX").includes(needle) || String(player.number ?? "") === needle));
        if (!players.length && (needle || filter !== "all")) return null;
        const withCredential = all.filter((player) => statusOf(player) === "current").length;
        return <details key={id} className="cred-team" open={Boolean(needle) || scope.team === id || undefined}>
          <summary>
            <span className="cred-team__name">{all[0]?.team}</span>
            <span className="cred-team__count">{withCredential}/{all.length} con credencial</span>
            <ChevronDown size={18} aria-hidden />
          </summary>
          <ul className="plain-list cred-grid">
            {players.sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity) || a.name.localeCompare(b.name, "es-MX")).map((player) => {
              const current = player.until && isCurrentCredential(player.until) ? player.until : null;
              const soon = current && !isCurrentCredential(player.until, Date.now() + days30);
              return <li key={player.id} className={`credential-row cred-card${selected.includes(player.id) ? " is-selected" : ""}`}>
                <label className="credential-select">
                  <input type="checkbox" checked={selected.includes(player.id)} disabled={preview || busy || (current && !soon) || !!player.renewedUntil}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      select((ids) => checked ? [...ids, player.id] : ids.filter((value) => value !== player.id));
                    }} />
                  <span className="cred-card__who">
                    <strong>{player.name}</strong>
                    <small>{player.number !== null ? `N.º ${player.number}` : "Sin número"}</small>
                  </span>
                  <span className={`cred-status cred-status--${current ? (soon ? "soon" : "ok") : "none"}`}>
                    {current ? `${soon ? "Vence pronto" : "Vigente"} · ${credentialDate(current)}` : "Sin credencial vigente"}
                  </span>
                  {player.renewedUntil && <small className="cred-card__renew">Renovación programada hasta el {credentialDate(player.renewedUntil)}</small>}
                </label>
                <PlayerPhotoControl orgId={orgId} playerId={player.id} name={player.name} photo={player.photo ?? null}
                  disabled={preview || busy} onChanged={(text, failed) => {
                    if (failed) { setMessage(""); setError(text); } else { setError(""); setMessage(text); state.reload(); }
                  }} />
                {current && <div className="cred-card__actions">
                  {rotate === player.id ? <>
                    <Button disabled={preview || busy} onClick={() => void run(
                      () => supabase.rpc("rotate_player_credential", { p_player: player.id }),
                      () => { setRotate(undefined); return `QR reemitido para ${player.name}.`; },
                    )}>Confirmar reemisión</Button>
                    <Button variant="ghost" disabled={busy} onClick={() => setRotate(undefined)}>Cancelar</Button>
                  </> : <Button variant="ghost" disabled={preview || busy} onClick={() => setRotate(player.id)}>Reemitir QR</Button>}
                  <Link className="sk-btn sk-btn--ghost" to={`/panel/${orgId}/credenciales/${player.id}/imprimir`}>Imprimir credencial</Link>
                </div>}
              </li>;
            })}
          </ul>
        </details>;
      })}
      {selected.length > 0 && <div className="cred-activate" role="region" aria-label="Activar credenciales">
        <span>{selected.length} seleccionad{selected.length === 1 ? "o" : "os"}
          {shortfall > 0 && <> · te faltan {shortfall}. {state.data.finance && !inStoreApp() && <button type="button" className="link-btn" onClick={openPurchase}>Comprar credenciales</button>}</>}
          {selected.length > 500 && " · máximo 500 por operación"}</span>
        <Button disabled={preview || busy || state.loading || selected.length > 500 || !balance || shortfall > 0} onClick={() => void run(
          () => supabase.rpc("activate_player_credentials", { p_org: orgId, p_players: selected }),
          (data) => {
            select([]);
            const result = data as { activated: number; skipped: number };
            return `Activadas: ${result.activated}. Omitidas por vigencia: ${result.skipped}.`;
          },
        )}>Activar seleccionadas ({selected.length})</Button>
        <Button variant="ghost" onClick={() => select([])}>Quitar selección</Button>
      </div>}
    </section>}
  </div>;
}

export function PrintableCredential() {
  const { orgId = "", playerId = "" } = useParams();
  return <PrintCard key={`${orgId}:${playerId}`} orgId={orgId} playerId={playerId} />;
}

function PrintCard({ orgId, playerId }: { orgId: string; playerId: string }) {
  const state = useAsync(async () => {
    if (preview) return (await import("../preview/credentials.ts")).printCredential(playerId);
    const permissions = must(await supabase.rpc("my_permissions", { p_org: orgId }));
    if (!permissions.includes("sports.manage")) throw new Error("No tienes permiso para imprimir esta credencial.");
    const [player, periods, organization] = await Promise.all([
      supabase.from("players").select("first_name, last_name, jersey_number, photo_path, credential_token, team:teams!players_organization_id_team_id_fkey(name)")
        .eq("organization_id", orgId).eq("id", playerId).eq("status", "active").single(),
      supabase.from("player_credentials").select("expires_at").eq("organization_id", orgId).eq("player_id", playerId)
        .lte("starts_at", new Date().toISOString()).gt("expires_at", new Date().toISOString()).order("expires_at", { ascending: false }).limit(1),
      supabase.from("organizations").select("name").eq("id", orgId).single(),
    ]);
    const p = must(player);
    return { name: `${p.first_name} ${p.last_name}`, team: p.team?.name ?? null, number: p.jersey_number,
      photo: p.photo_path, token: p.credential_token, until: must(periods)[0]?.expires_at ?? null, organization: must(organization).name };
  }, [orgId, playerId]);
  const player = state.data;
  return <div className="sk-container section sk-stack credentials credential-print">
    <BackLink className="credential-print__actions" fallback={`/panel/${orgId}/credenciales`} />
    <h1 className="credential-print__actions">Credencial imprimible</h1>
    {state.loading ? <BrandLoader /> : state.error ? <Alert tone="danger">{state.error}</Alert> : player && <>
      <SilkkaPass organization={player.organization} name={player.name} playerId={playerId} team={player.team}
        number={player.number} until={player.until} photo={player.photo}
        token={isCurrentCredential(player.until) ? player.token : null} />
      <div className="credential-print__actions credential-print__command"><Button onClick={() => void printPage()}>Imprimir o guardar como PDF</Button></div>
    </>}
  </div>;
}

export function MyCredential() {
  const { session } = useSession();
  return session && <PlayerCredential key={session.user.id} userId={session.user.id} />;
}

function PlayerCredential({ userId }: { userId: string }) {
  const key = `silkka.credentials.${userId}`;
  const [selected, select] = useState("");
  const state = useAsync(async () => {
    if (preview) return { rows: (await import("../preview/credentials.ts")).myDemoCredentials, cached: false };
    const response = navigator.onLine ? await supabase.rpc("my_credentials") : null;
    if (!response || response.error) {
      if (response && response.status !== 0 && navigator.onLine) throw new Error(response.error.message);
      const cached = readLocal<Database["public"]["Functions"]["my_credentials"]["Returns"]>(key);
      if (!cached) throw new Error("Conéctate para descargar tu credencial.");
      return { rows: cached, cached: true };
    }
    const rows = must(response).filter((row) => isCurrentCredential(row.valid_until));
    writeLocal(key, rows);
    return { rows, cached: false };
  }, [key]);
  useEffect(() => {
    if (preview) return;
    const refresh = () => state.reload();
    window.addEventListener("online", refresh);
    return () => window.removeEventListener("online", refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const rows = state.data?.rows.filter((row) => isCurrentCredential(row.valid_until)) ?? [];
  const player = rows.find((row) => row.player_id === selected) ?? rows[0];
  const visible = !!player;
  useEffect(() => {
    if (!visible) return;
    showingCredential(true);
    return () => showingCredential(false);
  }, [visible]);
  return <div className="sk-container section sk-stack credentials">
    <h1>Mi credencial</h1>
    {state.loading ? <BrandLoader /> : state.error ? <Alert tone="danger">{state.error}</Alert> : player ? <>
      {state.data?.cached && <Alert tone="warning">Sin conexión · credencial descargada en este dispositivo</Alert>}
      {rows.length > 1 && <label className="sk-stack">Credencial
        <select className="sk-input" value={player.player_id} onChange={(event) => select(event.target.value)}>
          {rows.map((row) => <option key={row.player_id} value={row.player_id}>{row.organization_name} · {row.team_name ?? "Sin equipo"}</option>)}
        </select>
      </label>}
      <SilkkaPass organization={player.organization_name} name={player.full_name ?? player.display_name} nickname={player.display_name}
        playerId={player.player_id} team={player.team_name} number={player.jersey_number} until={player.valid_until}
        photo={state.data?.cached ? null : player.photo_path} token={player.credential_token} />
      {!inIosApp() && <p className="credential-pass__hint">Sube el brillo de tu pantalla para que el árbitro pueda escanear el QR.</p>}
    </> : <Alert>No tienes una credencial vigente. Consulta con tu organización.</Alert>}
    {!state.data?.cached && <MyHistory />}
  </div>;
}
