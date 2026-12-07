export interface CheckinItem {
  client_checkin_id: string;
  player_id: string;
  method: "qr" | "manual";
  checked_in_at: string;
}

export function parseCredentialQr(value: string): string | null {
  return /^SLK1\.[A-Za-z0-9+/]{24}$/.test(value) && value.length === 29 ? value.slice(5) : null;
}

export async function findScannedPlayer<T extends { token_sha256: string }>(value: string, roster: readonly T[]) {
  const token = parseCredentialQr(value);
  if (!token) return undefined;
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return roster.find((player) => player.token_sha256 === hash);
}

export function enqueueCheckin(items: readonly CheckinItem[], item: CheckinItem): CheckinItem[] {
  return items.some((entry) => entry.client_checkin_id === item.client_checkin_id) ? [...items] : [...items, item];
}

export function isCurrentCredential(until: string | null | undefined, now = Date.now()): boolean {
  return !!until && Date.parse(until) > now;
}

export function readLocal<T>(key: string): T | undefined {
  try {
    const value = localStorage.getItem(key);
    return value === null ? undefined : JSON.parse(value) as T;
  } catch {
    return undefined;
  }
}

export function writeLocal(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function credentialDate(until: string) {
  return new Intl.DateTimeFormat("es-MX", { dateStyle: "long" }).format(new Date(until));
}

export function localPhotoPath(path: string | null) {
  if (!path?.startsWith("/") || path.startsWith("//") || /[\\\s]/.test(path)) return undefined;
  return path;
}
