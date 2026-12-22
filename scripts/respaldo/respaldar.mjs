#!/usr/bin/env node
// Respaldo cifrado de Silkka: datos, cuentas, fotos y escudos en un solo archivo .tar.gpg.
//   DATABASE_URL=... RESPALDO_CLAVE=... SUPABASE_URL=... SUPABASE_SECRET_KEY=... node scripts/respaldo/respaldar.mjs [carpeta]
//   … respaldar.mjs [carpeta] --solo-datos     (sin fotos: hay que pedirlo, para que nunca falten sin saberlo)
// Sin RESPALDO_CLAVE el archivo no se puede abrir: guárdala fuera de GitHub y de Supabase.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { api, ARCHIVOS, correr, gpg, huella, leerHuella, pgEnv, psql, ruta, sha, storage, TABLAS } from "./comun.mjs";

const args = process.argv.slice(2);
const soloDatos = args.includes("--solo-datos");
const raras = args.filter((a) => a.startsWith("--") && a !== "--solo-datos");
if (raras.length) throw new Error(`Opción desconocida: ${raras.join(", ")}`);
if (!api && !soloDatos) throw new Error("Faltan SUPABASE_URL y SUPABASE_SECRET_KEY para copiar fotos y escudos (o usa --solo-datos)");
const salida = resolve(args.find((a) => !a.startsWith("--")) ?? ".");

const dir = mkdtempSync(join(tmpdir(), "silkka-"));
for (const s of ["SIGINT", "SIGTERM"]) process.once(s, () => { rmSync(dir, { recursive: true, force: true }); process.exit(1); });
try {
  const tablas = psql(TABLAS).split("\n");
  // Una sola fotografía de la base: la huella y la copia ven exactamente los mismos datos aunque alguien esté guardando.
  const foto = spawn("psql", ["-XqAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=terse"], { env: pgEnv, stdio: ["pipe", "pipe", "ignore"] });
  const lineas = createInterface({ input: foto.stdout })[Symbol.asyncIterator]();
  const leer = async () => { const { value, done } = await lineas.next(); if (done) throw new Error("Se cortó la conexión con la base"); return value; };
  foto.stdin.write("begin isolation level repeatable read read only;\nselect pg_export_snapshot();\n");
  const snapshot = await leer();
  foto.stdin.write(`${huella(tablas)};\n${ARCHIVOS};\nselect string_agg(version, ',' order by version) from supabase_migrations.schema_migrations;\n\\echo FIN\n`);
  const filas = [];
  for (let l = await leer(); l !== "FIN"; l = await leer()) filas.push(l);
  const migraciones = filas.pop().split(",");
  const esperados = filas.slice(tablas.length);
  correr("pg_dump", ["-Fc", "--data-only", "--no-owner", "--no-privileges", `--snapshot=${snapshot}`, ...tablas.flatMap((t) => ["-t", t]),
    "-t", "public.*", "-t", "app.*", "-T", "app.admin_step_up", "-f", join(dir, "datos.dump")]);
  foto.stdin.end("rollback;\n");

  // Cada archivo se guarda por número: su ruta, tipo y huella van en el índice y se comprueban al restaurar.
  const archivos = [];
  if (!soloDatos) {
    mkdirSync(join(dir, "archivos"));
    for (const archivo of esperados) {
      const res = await storage(ruta(archivo));
      if (!res.ok) {
        // Si alguien cambió su foto mientras se copiaba, los datos ya leídos apuntan a la anterior: la copia no sirve.
        if ([400, 404].includes(res.status)) throw new Error("Se cambió o borró una foto mientras se copiaba. El respaldo no se guardó: repítelo.");
        const [bucket] = archivo.split("/");
        throw new Error(`No se pudo copiar un archivo de ${bucket} (${res.status}). El respaldo no se guardó.`);
      }
      const bytes = Buffer.from(await res.arrayBuffer());
      writeFileSync(join(dir, "archivos", String(archivos.length)), bytes);
      archivos.push({ ruta: archivo, tipo: res.headers.get("content-type") ?? "application/octet-stream", bytes: bytes.length, sha: sha(bytes) });
    }
  }
  writeFileSync(join(dir, "indice.json"), JSON.stringify({ version: 2, fecha: new Date().toISOString(), migraciones, tablas: leerHuella(filas.slice(0, tablas.length).join("\n")), soloDatos, esperados: esperados.length, archivos }));
  mkdirSync(salida, { recursive: true });
  const tar = join(dir, "todo.tar");
  correr("tar", ["-C", dir, "--exclude=todo.tar", "-cf", tar, "."]);
  const final = join(salida, `silkka-${new Date().toISOString().slice(0, 19).replaceAll(":", "")}-${randomBytes(2).toString("hex")}.tar.gpg`);
  gpg(["--symmetric", "--cipher-algo", "AES256", "--output", final, tar]);
  console.log(`Respaldo listo: ${final} (${(statSync(final).size / 1024).toFixed(0)} KB, ${tablas.length} tablas, ${soloDatos ? `SIN sus ${esperados.length} archivos` : `${archivos.length} archivos`})`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
