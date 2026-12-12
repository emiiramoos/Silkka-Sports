/**
 * D-08 · Escudos de equipo en Storage (migración 2600).
 * Bucket público de lectura; escritura solo con sports.manage en la organización dueña del equipo.
 * Solo datos y bytes ficticios.
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { API_URL, ORG, anon, email, service, signIn } from "./env.ts";

const svc = service();
const BUCKET = "team-logos";
// PNG mínimo ficticio (cabecera válida).
const bytes = () => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])], { type: "image/png" });
const name = () => `${randomUUID().replaceAll("-", "")}.png`;

let owner: SupabaseClient;
let foreign: SupabaseClient;
let referee: SupabaseClient;
let org = "";
let team = "";
let otherTeam = "";

beforeAll(async () => {
  const orgs = await svc.from("organizations").select("id, slug").eq("slug", ORG.valle).single();
  org = orgs.data!.id as string;
  const teams = await svc.from("teams").select("id").eq("organization_id", org).order("name").limit(2);
  [team, otherTeam] = (teams.data ?? []).map((t) => t.id as string) as [string, string];
  owner = await signIn(email("owner", ORG.valle));
  foreign = await signIn(email("owner", ORG.cumbres));
  referee = await signIn(email("arbitro", ORG.valle));
});

const upload = (client: SupabaseClient, path: string, blob = bytes()) =>
  client.storage.from(BUCKET).upload(path, blob, { contentType: blob.type, upsert: false });

describe("escudos de equipo", () => {
  it("el bucket es público, limitado a 300 KB y sin SVG", async () => {
    const { data, error } = await svc.storage.getBucket(BUCKET);
    expect(error).toBeNull();
    expect(data!.public).toBe(true);
    expect(data!.file_size_limit).toBe(307200);
    expect(data!.allowed_mime_types).not.toContain("image/svg+xml");
  });

  it("el organizador sube el escudo, lo guarda en el equipo y cualquiera lo ve por URL pública", async () => {
    const path = `${org}/${team}/${name()}`;
    expect((await upload(owner, path)).error).toBeNull();
    expect((await owner.from("teams").update({ logo_path: path }).eq("id", team)).error).toBeNull();
    const row = await anon().from("teams").select("logo_path").eq("id", team).single();
    expect(row.data?.logo_path).toBe(path);
    const url = anon().storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    expect(url.startsWith(API_URL)).toBe(true);
    expect((await fetch(url)).status).toBe(200);
  });

  it("NO acepta una ruta de otro equipo ni un archivo que no se subió", async () => {
    const elsewhere = `${org}/${otherTeam}/${name()}`;
    expect((await upload(owner, elsewhere)).error).toBeNull();
    const wrong = await owner.from("teams").update({ logo_path: elsewhere }).eq("id", team);
    expect(wrong.error?.hint).toBe("logo_path_invalid");
    const missing = await owner.from("teams").update({ logo_path: `${org}/${team}/${name()}` }).eq("id", team);
    expect(missing.error?.hint).toBe("logo_missing");
  });

  it("NO deja subir escudos a otra organización, al árbitro ni a un visitante", async () => {
    expect((await upload(foreign, `${org}/${team}/${name()}`)).error).not.toBeNull();
    expect((await upload(referee, `${org}/${team}/${name()}`)).error).not.toBeNull();
    expect((await upload(anon(), `${org}/${team}/${name()}`)).error).not.toBeNull();
  });

  it("NO acepta rutas fuera del formato ni tipos no permitidos", async () => {
    expect((await upload(owner, `${org}/${team}/escudo.png`)).error).not.toBeNull();
    expect((await upload(owner, `${org}/${randomUUID()}/${name()}`)).error).not.toBeNull();
    const svg = new Blob(["<svg xmlns='http://www.w3.org/2000/svg'/>"], { type: "image/svg+xml" });
    expect((await upload(owner, `${org}/${team}/${randomUUID().replaceAll("-", "")}.svg`, svg)).error).not.toBeNull();
  });

  it("otra organización no puede listar ni borrar escudos ajenos", async () => {
    expect((await foreign.storage.from(BUCKET).list(`${org}/${team}`)).data ?? []).toHaveLength(0);
    const path = `${org}/${team}/${name()}`;
    expect((await upload(owner, path)).error).toBeNull();
    await foreign.storage.from(BUCKET).remove([path]);
    expect((await svc.storage.from(BUCKET).list(`${org}/${team}`)).data?.some((f) => path.endsWith(f.name))).toBe(true);
  });
});
