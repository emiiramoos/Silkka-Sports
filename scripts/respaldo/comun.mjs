// Piezas compartidas por respaldar.mjs y restaurar.mjs. Las claves llegan por variables de entorno y nunca se imprimen.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

export const { DATABASE_URL: base, RESPALDO_CLAVE: clave, SUPABASE_URL: api, SUPABASE_SECRET_KEY: llave } = process.env;
if (!base) throw new Error("Falta DATABASE_URL");
if (!clave || clave.length < 20) throw new Error("Falta RESPALDO_CLAVE (20 letras o más)");
if (Boolean(api) !== Boolean(llave)) throw new Error("SUPABASE_URL y SUPABASE_SECRET_KEY van juntas");

const leerUrl = (texto, nombre) => {
  // El error de Node trae la dirección completa, con contraseña: aquí no se repite.
  try { return new URL(texto); } catch { throw new Error(`${nombre} no es una dirección válida`); }
};
const url = leerUrl(base, "DATABASE_URL");
const LOCAL = ["127.0.0.1", "localhost"];

// La base y los archivos tienen que ser del mismo proyecto: si no, se copiarían (o pisarían) fotos de otro sitio.
if (api) {
  const host = leerUrl(api, "SUPABASE_URL").hostname;
  const ref = /^([a-z]{20})\.supabase\.co$/.exec(host)?.[1];
  const mismo = LOCAL.includes(host) ? LOCAL.includes(url.hostname)
    : ref && (url.hostname === `db.${ref}.supabase.co` || (url.hostname.endsWith(".pooler.supabase.com") && decodeURIComponent(url.username).endsWith(`.${ref}`)));
  if (!mismo) throw new Error("DATABASE_URL y SUPABASE_URL no son del mismo proyecto");
}

// Cada programa recibe solo lo que usa: ni la clave del respaldo ni la llave de Supabase pasan a los demás.
const minimo = Object.fromEntries(["PATH", "HOME", "LANG", "TMPDIR"].filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
// La contraseña de la base viaja por PG* y no como argumento: los argumentos se ven en la lista de procesos.
export const pgEnv = {
  ...minimo, PGHOST: url.hostname, PGPORT: url.port || "5432", PGUSER: decodeURIComponent(url.username),
  PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: url.pathname.slice(1) || "postgres",
  PGSSLMODE: url.searchParams.get("sslmode") ?? (LOCAL.includes(url.hostname) ? "prefer" : "require"),
  PGTZ: "UTC", PGOPTIONS: "-c client_min_messages=warning",
};
/** Corre un programa sin dejar salir sus errores tal cual: los de Postgres pueden traer filas con datos de personas. */
export const correr = (programa, args, opciones = {}) => {
  try {
    return execFileSync(programa, args, { env: programa.startsWith("p") ? pgEnv : minimo, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["pipe", "pipe", "pipe"], ...opciones });
  } catch (error) {
    const linea = String(error.stderr ?? "").split("\n").find((l) => /error|fatal/i.test(l)) ?? "";
    throw new Error(`${programa} falló${linea ? `: ${linea.replace(/"[^"]*"/g, "[…]").slice(0, 200)}` : ""}`);
  }
};
export const psql = (query) => correr("psql", ["-XqAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=terse", "-c", query]).trim();
// Sin --yes: nunca escribe encima de una copia que ya existe.
export const gpg = (args) => correr("gpg", ["--batch", "--quiet", "--pinentry-mode", "loopback", "--passphrase-fd", "0", ...args], { input: clave });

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
export const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
// Los videos del sitio ya están en el repositorio: se vuelven a subir con scripts/hosted/upload-media.mjs.
export const ARCHIVOS = `select bucket_id || '/' || name from storage.objects where bucket_id <> 'site-media' order by 1`;
export const ruta = (archivo) => archivo.split("/").map(encodeURIComponent).join("/");
export const literal = (valor) => `'${String(valor).replaceAll("'", "''")}'`;
