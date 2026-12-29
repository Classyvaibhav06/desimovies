import type { MovieSummary, SearchResult } from "@/lib/tmdb";

type MediaType = "movie" | "tv";

export type TitleTarget = {
  id: number;
  mediaType: MediaType;
  /** AniList id for anime titles. */
  anilistId?: number;
};

export type TitleEpisode = {
  id: number;
  episode_number: number;
  name: string;
  overview?: string;
  still_path?: string | null;
  runtime?: number | null;
};

export type TitleDetails = SearchResult & {
  similar?: SearchResult[];
  seasonDetails?: TitleEpisode[];
  tmdbFallback?: { id: number; mediaType: MediaType; title?: string } | null;
};

/** What a card already knows, enough to draw the preview straight away. */
export type TitleSeed = MovieSummary | SearchResult;

// Kept outside React so they survive moving between home, title and watch.
const seeds = new Map<string, TitleSeed>();
const loaded = new Map<string, TitleDetails>();

/** Anime are keyed by AniList id, which overlaps numerically with TMDB ids. */
export function titleKey(target: TitleTarget): string {
  return target.anilistId
    ? `anime:${target.anilistId}`
    : `${target.mediaType}:${target.id}`;
}

export function titlePath(target: TitleTarget): string {
  return target.anilistId
    ? `/title/anime/${target.anilistId}`
    : `/title/${target.mediaType}/${target.id}`;
}

export function parseTitlePath(path: string): TitleTarget | null {
  const match = /^\/title\/(movie|tv|anime)\/(\d+)\/?$/.exec(path);
  if (!match) return null;
  const id = Number(match[2]);
  if (match[1] === "anime") return { id, mediaType: "tv", anilistId: id };
  return { id, mediaType: match[1] as MediaType };
}

export type Playback = TitleTarget & {
  season?: number;
  episode?: number;
  sourceId?: string;
  /** Which provider to use for anime: TMDB id (default) or AniList. */
  animeMode?: "tmdb" | "anilist";
};

/** Reads a /watch address the same way the server page does. */
export function parseWatchPath(path: string, search: string): Playback | null {
  const match = /^\/watch\/(movie|tv|anime)\/(\d+)\/?$/.exec(path);
  if (!match) return null;
  const params = new URLSearchParams(search);
  const positive = (name: string) => {
    const value = Number(params.get(name));
    return Number.isFinite(value) && value > 0 ? value : 1;
  };
  const id = Number(match[2]);
  const isAnime = match[1] === "anime";
  return {
    id,
    mediaType: isAnime ? "tv" : (match[1] as MediaType),
    anilistId: isAnime ? id : undefined,
    season: positive("season"),
    episode: positive("episode"),
    sourceId: params.get("source") ?? undefined,
    animeMode: params.get("src") === "anilist" ? "anilist" : "tmdb",
  };
}

export function rememberSeed(movie: TitleSeed) {
  seeds.set(titleKey(movie), movie);
}

export function getSeed(key: string): TitleSeed | undefined {
  return seeds.get(key);
}

export function getLoadedDetails(key: string): TitleDetails | undefined {
  return loaded.get(key);
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

export async function fetchSeason(
  tmdbId: number,
  season: number,
): Promise<TitleEpisode[]> {
  const data = await getJson<TitleDetails>(
    `/api/movies/details?id=${tmdbId}&type=tv&season=${season}`,
  );
  return data.seasonDetails ?? [];
}

/** Episodes come from the matching TMDB show, never from the AniList id. */
async function fetchAnimeEpisodes(anime: TitleDetails): Promise<TitleEpisode[]> {
  if (anime.tmdbFallback?.mediaType === "tv") {
    const episodes = await fetchSeason(anime.tmdbFallback.id, 1).catch(() => []);
    if (episodes.length > 0) return episodes;
  }
  return Array.from({ length: anime.episodes ?? 0 }, (_, index) => ({
    id: index + 1,
    episode_number: index + 1,
    name: `Episode ${index + 1}`,
  }));
}

/**
 * Loads everything the card did not know. `onUpdate` may run twice for anime:
 * once with the details, then again with the episode list.
 */
export async function loadTitleDetails(
  target: TitleTarget,
  seed: TitleSeed | undefined,
  onUpdate: (details: TitleDetails) => void,
) {
  const data = await getJson<TitleDetails>(
    target.anilistId
      ? `/api/anime/${target.anilistId}`
      : `/api/movies/details?id=${target.id}&type=${target.mediaType}&season=1`,
  );

  // Keep the artwork already on screen so it doesn't swap under the viewer.
  let details: TitleDetails = {
    ...data,
    posterPath: seed?.posterPath ?? data.posterPath,
    backdropPath: seed?.backdropPath ?? data.backdropPath,
  };

  if (target.anilistId) {
    onUpdate(details);
    details = { ...details, seasonDetails: await fetchAnimeEpisodes(details) };
  }

  if (details.mediaType === "movie" || details.seasonDetails?.length) {
    loaded.set(titleKey(target), details);
  }
  onUpdate(details);
}
