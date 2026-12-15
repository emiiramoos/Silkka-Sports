import { supabase } from "./supabase.ts";

export const LOGO_BUCKET = "team-logos";
const STORAGE_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[A-Za-z0-9_-]{8,64}\.(webp|png|jpg)$/;
const SIZE = 256;

export const isStorageLogo = (path: string | null | undefined): path is string => !!path && STORAGE_PATH.test(path);

/** URL pública del escudo (el bucket es público). Rutas locales "/…" se usan tal cual. */
export function teamLogoUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith("/") && !path.startsWith("//") && !/[\\\s]/.test(path)) return path;
  if (!isStorageLogo(path)) return null;
  return supabase.storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl;
}

/**
 * Ajusta el escudo dentro de un cuadrado de 256 px sin recortarlo y conserva la transparencia.
 * Queda en WebP (o PNG si el navegador no lo soporta): unos 10–40 KB.
 */
export async function prepareLogo(file: Blob): Promise<{ blob: Blob; ext: "webp" | "png" }> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Elige una imagen PNG, JPG o WebP.");
  if (file.size > 8 * 1024 * 1024) throw new Error("La imagen pesa más de 8 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(SIZE / bitmap.width, SIZE / bitmap.height, 1);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Este navegador no puede procesar la imagen.");
    context.drawImage(bitmap, (SIZE - width) / 2, (SIZE - height) / 2, width, height);
    const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));
    const webp = await encode("image/webp");
    if (webp?.type === "image/webp") return { blob: webp, ext: "webp" };
    const png = await encode("image/png");
    if (!png) throw new Error("No se pudo procesar la imagen.");
    return { blob: png, ext: "png" };
  } finally {
    bitmap.close();
  }
}

const random = () => crypto.randomUUID().replaceAll("-", "");

/** Sube el escudo, lo guarda en el equipo y borra el anterior. Devuelve la ruta nueva. */
export async function uploadTeamLogo(orgId: string, teamId: string, file: Blob, previous: string | null) {
  const { blob, ext } = await prepareLogo(file);
  const path = `${orgId}/${teamId}/${random()}.${ext}`;
  const uploaded = await supabase.storage.from(LOGO_BUCKET).upload(path, blob, { contentType: blob.type, upsert: false });
  if (uploaded.error) throw new Error(logoError(uploaded.error.message));
  const saved = await supabase.from("teams").update({ logo_path: path }).eq("id", teamId);
  if (saved.error) {
    await supabase.storage.from(LOGO_BUCKET).remove([path]);
    throw new Error(saved.error.message);
  }
  if (isStorageLogo(previous) && previous !== path) await supabase.storage.from(LOGO_BUCKET).remove([previous]);
  return path;
}

export async function removeTeamLogo(teamId: string, previous: string | null) {
  const saved = await supabase.from("teams").update({ logo_path: null }).eq("id", teamId);
  if (saved.error) throw new Error(saved.error.message);
  if (isStorageLogo(previous)) await supabase.storage.from(LOGO_BUCKET).remove([previous]);
}

function logoError(message: string) {
  return /row-level security|unauthorized|403/i.test(message) ? "No tienes permiso para cambiar los escudos de esta liga." : message;
}
