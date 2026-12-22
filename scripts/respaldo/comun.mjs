// Piezas compartidas por respaldar.mjs y restaurar.mjs. Las claves llegan por variables de entorno y nunca se imprimen.
import { execFileSync } from "node:child_process";

export const { DATABASE_URL: base, RESPALDO_CLAVE: clave, SUPABASE_URL: api, SUPABASE_SECRET_KEY: llave } = process.env;
if (!base) throw new Error("Falta DATABASE_URL");
if (!clave || clave.length < 20) throw new Error("Falta RESPALDO_CLAVE (20 letras o más)");

// La contraseña de la base viaja por PG* y no como argumento: los argumentos se ven en la lista de procesos.
const url = new URL(base);
export const pgEnv = {
  ...process.env, PGHOST: url.hostname, PGPORT: url.port || "5432", PGUSER: decodeURIComponent(url.username),
  PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: url.pathname.slice(1) || "postgres",
  PGSSLMODE: url.searchParams.get("sslmode") ?? (["127.0.0.1", "localhost"].includes(url.hostname) ? "prefer" : "require"),
  PGTZ: "UTC", PGOPTIONS: "-c client_min_messages=warning",
};
export const psql = (query, env = {}) => execFileSync("psql", ["-XqAt", "-v", "ON_ERROR_STOP=1", "-c", query],
  { env: { ...pgEnv, ...env }, encoding: "utf8", maxBuffer: 1 << 28 }).trim();
export const gpg = (args) => execFileSync("gpg", ["--batch", "--yes", "--quiet", "--pinentry-mode", "loopback", "--passphrase-fd", "0", ...args],
  { input: clave, stdio: ["pipe", "ignore", "inherit"] });

// Lo que se respalda: todos los datos de Silkka, las cuentas y la lista de archivos. La estructura sale de las migraciones.
// Los códigos de verificación, sesiones y llaves de Vault no se copian: al restaurar se vuelven a poner.
export const FUERA = ["app.admin_step_up"];
export const TABLAS = `select format('%I.%I', n.nspname, c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'r' and (n.nspname in ('public', 'app') or (n.nspname, c.relname) in (('auth','users'), ('auth','identities'), ('storage','buckets'), ('storage','objects')))
    and format('%I.%I', n.nspname, c.relname) <> all (array[${FUERA.map((t) => `'${t}'`).join(",")}])
  order by 1`;
/** Conteo y huella de cada tabla, sin importar el orden de las filas. */
export const huella = (tablas) => tablas.map((t) =>
  `select '${t}' as tabla, count(*) as filas, coalesce(sum(hashtextextended(x::text, 0)), 0)::text as huella from ${t} x`).join("\nunion all\n");
export const leerHuella = (texto) => Object.fromEntries(texto.split("\n").filter(Boolean).map((l) => {
  const [tabla, filas, suma] = l.split("|");
  return [tabla, `${filas}|${suma}`];
}));
export const storage = (path, init = {}) => fetch(`${api}/storage/v1/object/${path}`, {
  ...init, headers: { apikey: llave, ...(llave.startsWith("sb_secret_") ? {} : { authorization: `Bearer ${llave}` }), ...init.headers },
});
// Los videos del sitio ya están en el repositorio.
export const ARCHIVOS = `select bucket_id || '/' || name from storage.objects where bucket_id <> 'site-media' order by 1`;
export const ruta = (archivo) => archivo.split("/").map(encodeURIComponent).join("/");
