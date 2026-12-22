#!/usr/bin/env node
// Restaura un respaldo en una base NUEVA que ya tiene las migraciones y ningún dato de clientes.
//   DATABASE_URL=... RESPALDO_CLAVE=... SUPABASE_URL=... SUPABASE_SECRET_KEY=... node scripts/respaldo/restaurar.mjs archivo.tar.gpg
//   … restaurar.mjs archivo.tar.gpg --archivos   (la base ya quedó y se cortó la subida de fotos: solo las repite)
// Los datos se comparan tabla por tabla ANTES de guardarse: si algo no coincide, la base queda como estaba.
// Cada foto se vuelve a descargar y se compara byte por byte. El sitio se abre hasta que diga «Restauración comprobada».
// No es para «regresar» una base en uso: si encuentra datos, se detiene sin tocar nada.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { api, correr, gpg, huella, literal, psql, ruta, sha, storage } from "./comun.mjs";

const [archivo, ...opciones] = process.argv.slice(2);
if (!archivo || archivo.startsWith("--") || opciones.some((o) => o !== "--archivos")) throw new Error("Uso: restaurar.mjs archivo.tar.gpg [--archivos]");
const soloArchivos = opciones.includes("--archivos");

// Una instalación limpia trae catálogos (planes, textos…), pero ni una cuenta, organización, mensaje o foto.
// Las filas que dejan las propias migraciones (bitácora, ajustes) no llevan organización, persona ni correo.
const ocupada = () => {
  const tablas = psql(`select format('%I.%I', n.nspname, c.relname) || '|' || string_agg(format('%I is not null', a.attname), ' or ') from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname in ('organization_id', 'user_id', 'email') and not a.attisdropped
    where c.relkind = 'r' and n.nspname in ('public', 'app') group by n.nspname, c.relname order by 1`).split("\n").map((l) => l.split("|"));
  return psql([...tablas, ...["app.stripe_events", "public.organizations", "auth.users", "storage.objects"].map((t) => [t, "true"])]
    .map(([t, donde]) => `select '${t}' where exists (select from ${t} where ${donde})`).join(" union all "));
};

const dir = mkdtempSync(join(tmpdir(), "silkka-"));
for (const s of ["SIGINT", "SIGTERM"]) process.once(s, () => { rmSync(dir, { recursive: true, force: true }); process.exit(1); });
try {
  gpg(["--decrypt", "--output", join(dir, "todo.tar"), archivo]);
  correr("tar", ["-C", dir, "--no-same-owner", "-xf", join(dir, "todo.tar")]);
  const indice = JSON.parse(readFileSync(join(dir, "indice.json"), "utf8"));
  if (indice.version !== 2) throw new Error("Este respaldo es de una versión anterior del script");
  if (indice.archivos.length && !api) throw new Error("El respaldo trae fotos: faltan SUPABASE_URL y SUPABASE_SECRET_KEY");
  const tablas = Object.keys(indice.tablas);
  // Lo que no coincide con el respaldo. La lista de fotos se compara aparte: cambia al volver a subirlas.
  const distintas = (cuales) => `select string_agg(e.tabla, ', ') from (values ${cuales.map((t) => `(${[t, ...indice.tablas[t].split("|")].map(literal).join(", ")})`).join(", ")}) e(tabla, filas, huella)
      left join (${huella(cuales)}) a on a.tabla = e.tabla and a.filas::text = e.filas and a.huella = e.huella where a.tabla is null`;

  if (soloArchivos) {
    if (!indice.archivos.length) throw new Error("Este respaldo no trae archivos");
    if (psql(distintas(tablas.filter((t) => t !== "storage.objects"))) || psql(`select count(*) from storage.objects where bucket_id || '/' || name in (${indice.archivos.map((a) => literal(a.ruta)).join(", ")})`) !== String(indice.archivos.length)) {
      throw new Error("Esta base no es la que se restauró con este respaldo, o ya cambió");
    }
  } else {
    const datos = ocupada();
    if (datos) throw new Error(`Esta base ya tiene datos (${datos.split("\n").slice(0, 3).join(", ")}). Restaura en una base nueva.`);
    const aplicadas = psql("select string_agg(version, ',' order by version) from supabase_migrations.schema_migrations");
    if (aplicadas !== indice.migraciones.join(",")) throw new Error("La base nueva no tiene las mismas migraciones que el respaldo");

    // Las migraciones dejan catálogos: se vacían para que mande el respaldo.
    const propias = tablas.filter((t) => /^(public|app)\./.test(t));
    const lista = join(dir, "carga.sql");
    correr("pg_restore", ["--data-only", "--no-owner", "-f", lista, join(dir, "datos.dump")]);
    const comprobar = join(dir, "comprobar.sql");
    writeFileSync(comprobar, `do $comprobar$ declare v text; begin
      v := (${distintas(tablas)});
      if v is not null then raise exception 'No coinciden: %', v; end if; end $comprobar$;`);
    correr("psql", ["-Xq", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=terse", "--single-transaction",
      "-c", "set session_replication_role = replica", "-c", `truncate ${propias.join(", ")}`,
      "-c", "delete from storage.objects; delete from storage.buckets", "-f", lista, "-c", "set search_path = ''", "-f", comprobar]);
    console.log("Datos restaurados y comprobados.");
  }

  for (const [i, a] of indice.archivos.entries()) {
    const bytes = readFileSync(join(dir, "archivos", String(i)));
    if (sha(bytes) !== a.sha) throw new Error("Un archivo del respaldo está dañado");
    const res = await storage(ruta(a.ruta), { method: "PUT", body: bytes, headers: { "content-type": a.tipo, "x-upsert": "true" } });
    const copia = res.ok && await storage(`authenticated/${ruta(a.ruta)}`, { cache: "no-store" });
    if (!copia?.ok || sha(Buffer.from(await copia.arrayBuffer())) !== a.sha) {
      throw new Error(`No quedó bien el archivo ${i + 1} de ${indice.archivos.length} (${(copia || res).status}). Los datos ya están: repite con --archivos.`);
    }
  }
  const filas = Object.values(indice.tablas).reduce((n, v) => n + Number(v.split("|")[0]), 0);
  const falta = indice.soloDatos && indice.esperados;
  console.log(`${falta ? "Datos comprobados, pero el respaldo NO traía sus" : "Restauración comprobada:"} ${falta ? `${indice.esperados} archivos: las fotos y escudos no se ven.` : `${tablas.length} tablas y ${filas} filas idénticas, ${indice.archivos.length} archivos iguales byte por byte.`}`);
  if (indice.tablas["storage.objects"] !== "0|0") console.log("Vuelve a subir los videos del sitio: node scripts/hosted/upload-media.mjs");
  if (falta) process.exitCode = 2;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
