import type { RosterPlayer } from "../components/MatchCheckin.tsx";
import { localPhotoPath } from "./credentials.ts";
import { downloadPhoto, isStoragePhoto } from "./player-photos.ts";

const PHOTO_LIMIT = 120 * 1024;
const ROSTER_LIMIT = 2 * 1024 * 1024;

export async function downloadRosterPhotos(roster: RosterPlayer[], previous: RosterPlayer[]) {
  const byPath = new Map(previous.filter((player) => player.downloadedPhoto).map((player) => [player.photo_path, player.downloadedPhoto]));
  let bytes = 0;
  return Promise.all(roster.map(async (player) => {
    const stored = isStoragePhoto(player.photo_path) ? player.photo_path : undefined;
    const path = stored ?? localPhotoPath(player.photo_path);
    if (!path) return player;
    try {
      let downloadedPhoto = byPath.get(player.photo_path);
      if (!downloadedPhoto) {
        let photo: Blob | undefined;
        if (stored) {
          photo = await downloadPhoto(stored);
        } else {
          const response = await fetch(path, { mode: "same-origin", redirect: "error", signal: AbortSignal.timeout(4000) });
          if (response.ok) photo = await response.blob();
        }
        if (!photo) return player;
        if (!/^image\/(?:jpeg|png|webp|avif)$/.test(photo.type) || photo.size > PHOTO_LIMIT) return player;
        downloadedPhoto = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(photo);
        });
      }
      if (bytes + downloadedPhoto.length > ROSTER_LIMIT) return player;
      bytes += downloadedPhoto.length;
      return { ...player, downloadedPhoto };
    } catch {
      return player;
    }
  }));
}
