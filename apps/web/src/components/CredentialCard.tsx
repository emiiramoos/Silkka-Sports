import { useEffect, useState, type ReactNode } from "react";
import { BrandMark } from "@silkka/ui";
import { useAsync } from "../lib/useAsync.ts";
import { credentialDate, localPhotoPath } from "../lib/credentials.ts";
import { isStoragePhoto, signedPhotoUrl } from "../lib/player-photos.ts";

export function CredentialQr({ token }: { token: string }) {
  const qr = useAsync(async () => {
    const { encode } = await import("uqr");
    const { size, data } = encode(`SLK1.${token}`, { border: 4, ecc: "M" });
    return {
      size,
      path: data.flatMap((row, y) => row.map((dark, x) => dark ? `M${x} ${y}h1v1h-1z` : "")).join(""),
    };
  }, [token]);
  if (qr.error) return <p role="alert">No se pudo generar el código QR.</p>;
  if (qr.loading || !qr.data) return <p role="status">Preparando código QR…</p>;
  return <svg className="credential-qr" role="img" aria-label="Código QR de la credencial"
    viewBox={`0 0 ${qr.data.size} ${qr.data.size}`} shapeRendering="crispEdges">
    <rect width={qr.data.size} height={qr.data.size} fill="#fff" />
    <path d={qr.data.path} fill="#000" />
  </svg>;
}

export function PlayerPhoto({ path, name, downloaded, fallback }: { fallback?: ReactNode; path: string | null; name: string; downloaded?: string }) {
  const [failed, setFailed] = useState(false);
  const [signed, setSigned] = useState<string>();
  useEffect(() => {
    let alive = true;
    if (!downloaded && isStoragePhoto(path)) void signedPhotoUrl(path).then((url) => { if (alive) setSigned(url); });
    return () => { alive = false; };
  }, [path, downloaded]);
  // Orden: copia descargada en el teléfono (sin señal) → URL firmada de Storage → ruta local heredada.
  const src = downloaded ?? signed ?? localPhotoPath(path);
  return src && !failed
    ? <img className="credential-photo" src={src} alt={`Foto de ${name}`} onError={() => setFailed(true)} />
    : fallback ?? <span className="credential-photo credential-photo--empty">Sin foto</span>;
}

/** Sin ruta privada ni permiso de Storage siempre se ven las iniciales. */
export function PlayerAvatar({ name, path }: { name: string; path?: string | null }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
  return <span className="player-avatar" aria-hidden="true">{path
    ? <PlayerPhoto key={path} name={name} path={path} fallback={initials} /> : initials}</span>;
}

export function CredentialIdentity({ name, team, number, until }: {
  name: string; team: string | null; number: number | null; until: string | null;
}) {
  return <>
    <h2>{name}</h2>
    <p>{team ?? "Sin equipo"}{number !== null && ` · N.º ${number}`}</p>
    <p>{until ? `Vigente hasta el ${credentialDate(until)}` : "Sin credencial vigente"}</p>
  </>;
}

const passCode = (id: string) => id.replace(/-/g, "").slice(0, 8).toUpperCase();

/** Credencial D-12: negra con verde Silkka, foto, nombre completo, ID de jugador y QR. */
export function SilkkaPass({ organization, name, nickname, playerId, team, number, until, photo, token, downloaded }: {
  organization: string; name: string; nickname?: string | null; playerId: string; team: string | null;
  number: number | null; until: string | null; photo: string | null | undefined; token: string | null; downloaded?: string;
}) {
  return <article className="silkka-pass" aria-label={`Credencial de ${name}`}>
    <header className="silkka-pass__top">
      <span className="silkka-pass__icon" aria-hidden="true" />
      <BrandMark className="silkka-pass__brand" />
      <span className="silkka-pass__org">{organization}</span>
    </header>
    <div className="silkka-pass__body">
      <div className="silkka-pass__photo"><PlayerPhoto key={photo ?? "none"} path={photo ?? null} name={name} downloaded={downloaded} /></div>
      <div className="silkka-pass__who">
        <span className="silkka-pass__label">Jugador</span>
        <h2 className="silkka-pass__name">{name}</h2>
        {nickname && nickname !== name && <span className="silkka-pass__nick">“{nickname}”</span>}
        <dl className="silkka-pass__facts">
          <div><dt>ID de jugador</dt><dd>{passCode(playerId)}</dd></div>
          {number !== null && <div><dt>N.º</dt><dd className="silkka-pass__number">{number}</dd></div>}
          <div className="silkka-pass__team"><dt>Equipo</dt><dd>{team ?? "Sin equipo"}</dd></div>
        </dl>
      </div>
    </div>
    {token && <div className="silkka-pass__qr"><CredentialQr key={token} token={token} /></div>}
    <footer className={until ? "silkka-pass__foot" : "silkka-pass__foot is-expired"}>
      <span className="silkka-pass__dot" aria-hidden="true" />
      {until ? <>Vigente hasta el <strong>{credentialDate(until)}</strong></> : "Sin credencial vigente"}
    </footer>
  </article>;
}
