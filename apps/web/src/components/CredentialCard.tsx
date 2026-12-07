import { useEffect, useState } from "react";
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

export function PlayerPhoto({ path, name, downloaded }: { path: string | null; name: string; downloaded?: string }) {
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
    : <span className="credential-photo credential-photo--empty">Sin foto</span>;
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
