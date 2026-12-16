/**
 * D-15b · Perfil de la cuenta (migración 4000): teléfono privado y foto en bucket privado.
 * Ni siquiera alguien de la misma organización ve el teléfono o la foto de otro usuario.
 * Solo datos y bytes ficticios.
 */
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { ORG, anon, email, service, signIn } from "./env.ts";

const svc = service();
const BUCKET = "avatars";
const bytes = () => new Blob([new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])], { type: "image/webp" });
const file = () => `${randomUUID().replaceAll("-", "")}.webp`;

let owner: SupabaseClient;
let colleague: SupabaseClient;
let ownerId = "";
let colleagueId = "";

beforeAll(async () => {
  owner = await signIn(email("owner", ORG.valle));
  colleague = await signIn(email("coordinador", ORG.valle));
  ownerId = (await owner.auth.getUser()).data.user!.id;
  colleagueId = (await colleague.auth.getUser()).data.user!.id;
});

const upload = (client: SupabaseClient, path: string) =>
  client.storage.from(BUCKET).upload(path, bytes(), { contentType: "image/webp", upsert: false });

describe("teléfono de la cuenta", () => {
  it("solo su dueño lo guarda y lo lee; un colega de la misma liga no lo ve", async () => {
    const saved = await owner.from("profile_contacts").upsert({ user_id: ownerId, phone: "5500000001" });
    expect(saved.error).toBeNull();
    expect((await owner.from("profile_contacts").select("phone").eq("user_id", ownerId).single()).data?.phone).toBe("5500000001");
    // El colega sí ve el nombre del perfil (comparten organización), pero no el teléfono.
    expect((await colleague.from("profiles").select("display_name").eq("id", ownerId).single()).error).toBeNull();
    expect((await colleague.from("profile_contacts").select("phone").eq("user_id", ownerId)).data).toEqual([]);
    expect((await anon().from("profile_contacts").select("phone")).data ?? []).toEqual([]);
  });

  it("nadie escribe el teléfono de otro y el formato se valida", async () => {
    const foreign = await colleague.from("profile_contacts").insert({ user_id: ownerId, phone: "5500000002" });
    expect(foreign.error).not.toBeNull();
    await colleague.from("profile_contacts").update({ phone: "5500000003" }).eq("user_id", ownerId);
    expect((await svc.from("profile_contacts").select("phone").eq("user_id", ownerId).single()).data?.phone).toBe("5500000001");
    const bad = await colleague.from("profile_contacts").upsert({ user_id: colleagueId, phone: "55-ABC" });
    expect(bad.error?.code).toBe("23514");
  });
});

describe("foto de perfil", () => {
  it("el bucket es privado, de 300 KB y solo webp/jpg", async () => {
    const { data } = await svc.storage.getBucket(BUCKET);
    expect(data!.public).toBe(false);
    expect(data!.file_size_limit).toBe(307200);
    expect(data!.allowed_mime_types).toEqual(["image/webp", "image/jpeg"]);
  });

  it("el dueño sube su foto, la guarda en su perfil y solo él la puede leer", async () => {
    const path = `${ownerId}/${file()}`;
    expect((await upload(owner, path)).error).toBeNull();
    expect((await owner.from("profiles").update({ avatar_path: path }).eq("id", ownerId)).error).toBeNull();
    expect((await owner.storage.from(BUCKET).createSignedUrl(path, 60)).error).toBeNull();
    expect((await colleague.storage.from(BUCKET).createSignedUrl(path, 60)).error).not.toBeNull();
    expect((await colleague.storage.from(BUCKET).download(path)).error).not.toBeNull();
    // Limpieza.
    expect((await owner.from("profiles").update({ avatar_path: null }).eq("id", ownerId)).error).toBeNull();
    expect((await owner.storage.from(BUCKET).remove([path])).error).toBeNull();
  });

  it("no se sube a la carpeta de otro ni se apunta a una foto ajena o inexistente", async () => {
    expect((await upload(colleague, `${ownerId}/${file()}`)).error).not.toBeNull();
    expect((await upload(colleague, `otra/${file()}`)).error).not.toBeNull();
    const ownerPath = `${ownerId}/${file()}`;
    expect((await upload(owner, ownerPath)).error).toBeNull();
    const stolen = await colleague.from("profiles").update({ avatar_path: ownerPath }).eq("id", colleagueId);
    expect(stolen.error?.hint).toBe("avatar_invalid");
    const missing = await owner.from("profiles").update({ avatar_path: `${ownerId}/${file()}` }).eq("id", ownerId);
    expect(missing.error?.hint).toBe("avatar_invalid");
    expect((await colleague.storage.from(BUCKET).remove([ownerPath])).data ?? []).toEqual([]);
    expect((await svc.storage.from(BUCKET).list(ownerId)).data?.some((o) => ownerPath.endsWith(o.name))).toBe(true);
    await owner.storage.from(BUCKET).remove([ownerPath]);
  });
});
