import { titleKey, type TitleSeed, type TitleTarget } from "@/lib/title-details";
import { watchPositionKey, type WatchPosition } from "@/lib/vidy";

const HISTORY_LIMIT = 10;

/** A title in Continue Watching, with the episode last opened. */
export type HistoryEntry = TitleSeed & { season?: number; episode?: number };

type Positions = Record<string, WatchPosition>;

export function addToHistory(
  history: HistoryEntry[],
  movie: TitleSeed,
  season: number,
  episode: number,
): HistoryEntry[] {
  return [
    { ...movie, season, episode },
    ...removeFromHistory(history, movie),
  ].slice(0, HISTORY_LIMIT);
}

export function removeFromHistory(
  history: HistoryEntry[],
  target: TitleTarget,
): HistoryEntry[] {
  const key = titleKey(target);
  return history.filter((entry) => titleKey(entry) !== key);
}

/** Notes the episode now playing, without changing the order. */
export function setHistoryEpisode(
  history: HistoryEntry[],
  target: TitleTarget,
  season: number,
  episode: number,
): HistoryEntry[] {
  const key = titleKey(target);
  return history.map((entry) =>
    titleKey(entry) === key ? { ...entry, season, episode } : entry,
  );
}

/** The episode to reopen. */
export function resumeEpisode(
  entry: HistoryEntry,
  positions: Positions,
): { season: number; episode: number } {
  if (entry.mediaType === "movie") return { season: 1, episode: 1 };
  if (entry.season && entry.episode)
    return { season: entry.season, episode: entry.episode };

  // Saved before episodes were noted: use the one played most recently.
  const prefix = `tv-${entry.id}-`;
  const latest = Object.entries(positions)
    .filter(([key]) => key.startsWith(prefix))
    .sort((a, b) => b[1].updatedAt - a[1].updatedAt)[0]?.[0];
  const [season, episode] = (latest ?? "")
    .slice(prefix.length)
    .split("-")
    .map(Number);
  return { season: season || 1, episode: episode || 1 };
}

/** What to show on the card. `percent` is 0 when the player never told us. */
export function describeProgress(
  entry: HistoryEntry,
  positions: Positions,
): { label: string; percent: number } {
  const { season, episode } = resumeEpisode(entry, positions);
  const saved =
    positions[watchPositionKey(entry.mediaType, entry.id, season, episode)];
  const parts: string[] = [];
  let percent = 0;

  if (entry.mediaType === "tv")
    parts.push(entry.anilistId ? `Episode ${episode}` : `S${season} E${episode}`);

  if (saved?.duration) {
    percent = Math.min(
      100,
      Math.max(0, Math.round((saved.currentTime / saved.duration) * 100)),
    );
    const minutes = Math.ceil((saved.duration - saved.currentTime) / 60);
    const hours = Math.floor(minutes / 60);
    if (minutes > 0)
      parts.push(
        hours ? `${hours}h ${minutes % 60}m left` : `${minutes} min left`,
      );
  }
  return { label: parts.join(" • ") || "Recently played", percent };
}
