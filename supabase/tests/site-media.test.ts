/**
 * T-49 · Bucket site-media (migración 4500): lectura pública, sin escritura para usuarios.
 * Solo bytes ficticios.
 */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { API_URL, ORG, anon, email, service, signIn } from "./env.ts";

const svc = service();
const BUCKET = "site-media";
const jpg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1])], { type: "image/jpeg" });

describe("medios del sitio", () => {
  it("el bucket es público, limitado a 25 MB, solo MP4 y JPG", async () => {
    const { data, error } = await svc.storage.getBucket(BUCKET);
    expect(error).toBeNull();
    expect(data!.public).toBe(true);
    expect(data!.file_size_limit).toBe(26214400);
    expect([...data!.allowed_mime_types!].sort()).toEqual(["image/jpeg", "video/mp4"]);
  });

  it("cualquiera lee un archivo publicado por el despliegue", async () => {
    const path = `pruebas/${randomUUID()}.jpg`;
    expect((await svc.storage.from(BUCKET).upload(path, jpg(), { contentType: "image/jpeg" })).error).toBeNull();
    const url = anon().storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    expect(url.startsWith(API_URL)).toBe(true);
    expect((await fetch(url)).status).toBe(200);
    await svc.storage.from(BUCKET).remove([path]);
  });

  it("NO deja subir, reemplazar ni borrar a anónimos ni a usuarios con sesión", async () => {
    const path = `pruebas/${randomUUID()}.jpg`;
    expect((await svc.storage.from(BUCKET).upload(path, jpg(), { contentType: "image/jpeg" })).error).toBeNull();
    const owner = await signIn(email("owner", ORG.valle));
    for (const client of [anon(), owner]) {
      expect((await client.storage.from(BUCKET).upload(`pruebas/${randomUUID()}.jpg`, jpg(), { contentType: "image/jpeg" })).error).not.toBeNull();
      await client.storage.from(BUCKET).upload(path, jpg(), { contentType: "image/jpeg", upsert: true });
      await client.storage.from(BUCKET).remove([path]);
    }
    const still = await svc.storage.from(BUCKET).list("pruebas", { search: path.split("/")[1] });
    expect(still.data?.length).toBe(1);
    await svc.storage.from(BUCKET).remove([path]);
  });
});
