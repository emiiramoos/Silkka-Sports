import { preparePhoto } from "./player-photos.ts";
import { supabase } from "./supabase.ts";

/** D-15b · Foto de perfil en el bucket privado «avatars»: solo su dueño la sube y la ve.
 * La ruta vive en profile_contacts (solo su dueño la lee), no en profiles (4400). */
export const AVATAR_BUCKET = "avatars";
const OWN_PATH = /^[0-9a-f-]{36}\/[A-Za-z0-9_-]{8,64}\.(webp|jpg)$/;

export async function uploadAvatar(userId: string, file: Blob, previous: string | null) {
  const { blob, ext } = await preparePhoto(file);
  const path = `${userId}/${crypto.randomUUID().replaceAll("-", "")}.${ext}`;
  const uploaded = await supabase.storage.from(AVATAR_BUCKET).upload(path, blob, { contentType: blob.type, upsert: false });
  if (uploaded.error) throw new Error("No pudimos subir tu foto. Intenta con otra imagen.");
  const saved = await supabase.from("profile_contacts").upsert({ user_id: userId, avatar_path: path });
  if (saved.error) {
    await supabase.storage.from(AVATAR_BUCKET).remove([path]);
    throw new Error("No pudimos guardar tu foto.");
  }
  if (previous && OWN_PATH.test(previous) && previous !== path) await supabase.storage.from(AVATAR_BUCKET).remove([previous]);
  return path;
}

export async function removeAvatar(userId: string, previous: string | null) {
  const saved = await supabase.from("profile_contacts").upsert({ user_id: userId, avatar_path: null });
  if (saved.error) throw new Error("No pudimos quitar tu foto.");
  if (previous && OWN_PATH.test(previous)) await supabase.storage.from(AVATAR_BUCKET).remove([previous]);
}

/** URL firmada de 10 minutos (el bucket es privado). */
export async function avatarUrl(path: string | null | undefined) {
  if (!path || !OWN_PATH.test(path)) return null;
  const { data } = await supabase.storage.from(AVATAR_BUCKET).createSignedUrl(path, 600);
  return data?.signedUrl ?? null;
}
