#!/usr/bin/env node
// Restaura un respaldo en una base NUEVA que ya tiene las migraciones y ninguna cuenta. Al final compara tabla por tabla.
//   DATABASE_URL=... RESPALDO_CLAVE=... [SUPABASE_URL=... SUPABASE_SECRET_KEY=...] node scripts/respaldo/restaurar.mjs archivo.tar.gpg
// No es para «regresar» una base en uso: si encuentra cuentas, se detiene sin tocar nada.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { api, gpg, huella, leerHuella, llave, pgEnv, psql, ruta, storage } from "./comun.mjs";

const dir = mkdtempSync(join(tmpdir(), "silkka-"));
try {
  gpg(["--decrypt", "--output", join(dir, "todo.tar"), process.argv[2]]);
  execFileSync("tar", ["-C", dir, "--no-same-owner", "-xf", join(dir, "todo.tar")]);
  const indice = JSON.parse(readFileSync(join(dir, "indice.json"), "utf8"));
  if (psql("select (select count(*) from auth.users) + (select count(*) from public.organizations)") !== "0") {
    throw new Error("Esta base ya tiene cuentas u organizaciones. Restaura en una base nueva.");
  }
  const aplicadas = psql("select string_agg(version, ',' order by version) from supabase_migrations.schema_migrations");
  if (aplicadas !== indice.migraciones.join(",")) throw new Error("La base nueva no tiene las mismas migraciones que el respaldo");

  // Las migraciones dejan catálogos (planes, textos legales…): se vacían para que mande el respaldo.
  const propias = Object.keys(indice.tablas).filter((t) => /^(public|app)\./.test(t));
  const lista = join(dir, "carga.sql");
  execFileSync("pg_restore", ["--data-only", "--no-owner", "-f", lista, join(dir, "datos.dump")]);
  execFileSync("psql", ["-Xq", "-v", "ON_ERROR_STOP=1", "--single-transaction",
    "-c", "set session_replication_role = replica", "-c", `truncate ${propias.join(", ")}`,
    "-c", "delete from storage.objects; delete from storage.buckets", "-f", lista], { env: pgEnv, stdio: ["ignore", "ignore", "inherit"] });

  let subidos = 0;
  const raiz = join(dir, "archivos");
  if (existsSync(raiz) && api && llave) for (const entrada of readdirSync(raiz, { recursive: true, withFileTypes: true })) {
    if (!entrada.isFile() || entrada.name.endsWith(".tipo")) continue;
    const path = join(entrada.parentPath, entrada.name);
    const res = await storage(ruta(relative(raiz, path)), { method: "PUT", body: readFileSync(path), headers: { "content-type": readFileSync(`${path}.tipo`, "utf8"), "x-upsert": "true" } });
    if (!res.ok) throw new Error(`No se pudo subir un archivo (${res.status})`);
    subidos += 1;
  }

  // Subir archivos actualiza su registro en storage.objects: ahí solo se compara el número de filas.
  const ahora = leerHuella(psql(huella(Object.keys(indice.tablas))));
  const igual = (t) => t === "storage.objects" && subidos ? ahora[t].split("|")[0] === indice.tablas[t].split("|")[0] : ahora[t] === indice.tablas[t];
  const distintas = Object.keys(indice.tablas).filter((t) => !igual(t));
  if (distintas.length) throw new Error(`No coinciden: ${distintas.join(", ")}`);
  const filas = Object.values(indice.tablas).reduce((n, v) => n + Number(v.split("|")[0]), 0);
  console.log(`Restauración comprobada: ${Object.keys(indice.tablas).length} tablas y ${filas} filas idénticas, ${subidos} de ${indice.archivos} archivos.`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
