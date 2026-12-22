#!/usr/bin/env node
// Respaldo cifrado de Silkka: datos, cuentas y (si hay llave) fotos y escudos, en un solo archivo .tar.gpg.
//   DATABASE_URL=... RESPALDO_CLAVE=... [SUPABASE_URL=... SUPABASE_SECRET_KEY=...] node scripts/respaldo/respaldar.mjs [carpeta]
// Sin RESPALDO_CLAVE el archivo no se puede abrir: guárdala fuera de GitHub y de Supabase.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { api, ARCHIVOS, gpg, huella, leerHuella, llave, pgEnv, psql, ruta, storage, TABLAS } from "./comun.mjs";

const salida = resolve(process.argv[2] ?? ".");
const dir = mkdtempSync(join(tmpdir(), "silkka-"));
try {
  const tablas = psql(TABLAS).split("\n");
  // Una sola fotografía de la base: la huella y la copia ven exactamente los mismos datos aunque alguien esté guardando.
  const foto = spawn("psql", ["-XqAt", "-v", "ON_ERROR_STOP=1"], { env: pgEnv, stdio: ["pipe", "pipe", "inherit"] });
  const lineas = createInterface({ input: foto.stdout })[Symbol.asyncIterator]();
  const leer = async () => { const { value, done } = await lineas.next(); if (done) throw new Error("Se cortó la conexión con la base"); return value; };
  foto.stdin.write("begin isolation level repeatable read read only;\nselect pg_export_snapshot();\n");
  const snapshot = await leer();
  foto.stdin.write(`${huella(tablas)};\n${ARCHIVOS};\nselect string_agg(version, ',' order by version) from supabase_migrations.schema_migrations;\n\\echo FIN\n`);
  const filas = [];
  for (let l = await leer(); l !== "FIN"; l = await leer()) filas.push(l);
  const migraciones = filas.pop().split(",");
  const archivos = filas.slice(tablas.length);
  execFileSync("pg_dump", ["-Fc", "--data-only", "--no-owner", "--no-privileges", `--snapshot=${snapshot}`, ...tablas.flatMap((t) => ["-t", t]),
    "-t", "public.*", "-t", "app.*", "-T", "app.admin_step_up", "-f", join(dir, "datos.dump")], { env: pgEnv, stdio: ["ignore", "ignore", "inherit"] });
  foto.stdin.end("rollback;\n");

  let copiados = 0;
  if (api && llave) for (const archivo of archivos) {
    const res = await storage(ruta(archivo));
    // Borrado entre la fotografía y la descarga: no es una falla del respaldo.
    if (res.status === 404 || res.status === 400) { console.log(`Ya no existe un archivo de ${archivo.split("/")[0]}`); continue; }
    if (!res.ok) throw new Error(`No se pudo copiar un archivo (${res.status})`);
    const destino = join(dir, "archivos", ...archivo.split("/"));
    if (!destino.startsWith(join(dir, "archivos"))) throw new Error("Ruta de archivo no válida");
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, Buffer.from(await res.arrayBuffer()));
    writeFileSync(`${destino}.tipo`, res.headers.get("content-type") ?? "application/octet-stream");
    copiados += 1;
  }
  writeFileSync(join(dir, "indice.json"), JSON.stringify({ fecha: new Date().toISOString(), migraciones, tablas: leerHuella(filas.slice(0, tablas.length).join("\n")), archivos: copiados }));
  mkdirSync(salida, { recursive: true });
  const tar = join(dir, "todo.tar");
  execFileSync("tar", ["-C", dir, "--exclude=todo.tar", "-cf", tar, "."]);
  const final = join(salida, `silkka-${new Date().toISOString().slice(0, 16).replace(":", "")}.tar.gpg`);
  gpg(["--symmetric", "--cipher-algo", "AES256", "--output", final, tar]);
  console.log(`Respaldo listo: ${final} (${(statSync(final).size / 1024).toFixed(0)} KB, ${tablas.length} tablas, ${copiados} de ${archivos.length} archivos)`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
