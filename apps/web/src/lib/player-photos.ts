import { supabase } from "./supabase.ts";

export const PHOTO_BUCKET = "player-photos";
const uuid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const STORAGE_PATH = new RegExp(`^(?:reg/)?${uuid}/${uuid}/[A-Za-z0-9_-]{8,64}\\.(webp|jpg)$`);
const SIZE = 320;

export const isStoragePhoto = (path: string | null | undefined): path is string => !!path && STORAGE_PATH.test(path);

/** Recorta al centro en cuadrado y reduce a 320 px: ~20 KB, suficiente para reconocer la cara. */
export async function preparePhoto(file: Blob): Promise<{ blob: Blob; ext: "webp" | "jpg" }> {
  if (!file.type.startsWith("image/")) throw new Error("Elige una imagen.");
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Este navegador no puede procesar la foto.");
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
    const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.82));
    const webp = await encode("image/webp");
    if (webp?.type === "image/webp") return { blob: webp, ext: "webp" };
    const jpeg = await encode("image/jpeg");
    if (!jpeg) throw new Error("No se pudo procesar la foto.");
    return { blob: jpeg, ext: "jpg" };
  } finally {
    bitmap.close();
  }
}

const random = () => crypto.randomUUID().replaceAll("-", "");

export async function uploadPlayerPhoto(orgId: string, playerId: string, file: Blob, previous: string | null) {
  const { blob, ext } = await preparePhoto(file);
  const path = `${orgId}/${playerId}/${random()}.${ext}`;
  const uploaded = await supabase.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: blob.type, upsert: false });
  if (uploaded.error) throw new Error(photoError(uploaded.error.message));
  const saved = await supabase.from("players").update({ photo_path: path }).eq("id", playerId);
  if (saved.error) {
    await supabase.storage.from(PHOTO_BUCKET).remove([path]);
    throw new Error(saved.error.hint === "guardian_consent_required" ? consentMessage : saved.error.message);
  }
  if (isStoragePhoto(previous) && previous !== path) await supabase.storage.from(PHOTO_BUCKET).remove([previous]);
  urls.delete(previous ?? "");
  return path;
}

export async function removePlayerPhoto(playerId: string, previous: string | null) {
  const saved = await supabase.from("players").update({ photo_path: null }).eq("id", playerId);
  if (saved.error) throw new Error(saved.error.message);
  if (isStoragePhoto(previous)) await supabase.storage.from(PHOTO_BUCKET).remove([previous]);
  urls.delete(previous ?? "");
}

const consentMessage = "Para guardar la foto registra una fecha de nacimiento de mayor de edad o el consentimiento del tutor.";
function photoError(message: string) {
  return /row-level security|unauthorized|403/i.test(message) ? `${consentMessage} También necesitas permiso para editar jugadores.` : message;
}

const urls = new Map<string, Promise<string | undefined>>();
export function clearPhotoUrls() { urls.clear(); }

/** URL firmada de 10 minutos, reutilizada mientras la pantalla siga abierta. */
export function signedPhotoUrl(path: string) {
  let url = urls.get(path);
  if (!url) {
    url = supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, 600).then(({ data }) => data?.signedUrl, () => undefined);
    urls.set(path, url);
    setTimeout(() => { if (urls.get(path) === url) urls.delete(path); }, 9 * 60 * 1000);
  }
  return url;
}

/** Descarga la foto como blob (para guardarla en el teléfono del árbitro sin señal). */
export async function downloadPhoto(path: string): Promise<Blob | undefined> {
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).download(path);
  return error ? undefined : data ?? undefined;
}
