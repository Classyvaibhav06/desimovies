/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  readCatalogue,
  runInBackground,
  writeCatalogue,
  type CachedCatalogue,
} from "@/lib/catalogue-cache";
import {
  buildSearchVariants,
  scoreSearchResult,
} from "./search-utils";
import {
  getPopularAnime,
  getTrendingAnime,
  type AnimeSummary,
} from "./anilist";
export type MovieSummary = {
  id: number;
  title: string;
  overview: string;
  posterPath: string | null;
  backdropPath: string | null;
  releaseDate: string;
  rating: number;
  mediaType: "movie" | "tv";
  genreIds?: number[];
  /** AniList id — anime are keyed by AniList, not TMDB. */
  anilistId?: number;
  episodes?: number;
  format?: string;
};

export type CategoryWithMovies = {
  key: string;
  label: string;
  mediaType: "movie" | "tv";
  movies: MovieSummary[];
};

export type SearchResult = {
  id: number;
  title: string;
  overview: string;
  posterPath: string | null;
  backdropPath: string | null;
  releaseDate: string;
  rating: number;
  mediaType: "movie" | "tv";
  genres?: string[];
  runtime?: number;
  tagline?: string;
  /** AniList id — anime are keyed by AniList, not TMDB. */
  anilistId?: number;
  /** TMDB's current popularity, used to order titles with the same name. */
  popularity?: number;
  episodes?: number;
  numberOfSeasons?: number;
  seasons?: Array<{
    seasonNumber: number;
    episodeCount: number;
  }>;
};

type TmdbResponse = {
  results: Array<{
    id: number;
    title: string;
    overview: string;
    poster_path: string | null;
    backdrop_path: string | null;
    release_date: string;
    vote_average: number;
  }>;
};

type FanartMovieResponse = {
  movieposter?: Array<{
    url: string;
    lang?: string;
    likes?: string;
  }>;
};

type FanartTvResponse = {
  tvposter?: Array<{
    url: string;
    lang?: string;
    likes?: string;
  }>;
};

const TMDB_BASE_URL = "https://api.tmdb.org/3";
const FANART_BASE_URL = "https://webservice.fanart.tv/v3";

const fanartPosterCache = new Map<number, string | null>();
const fanartTvPosterCache = new Map<number, string | null>();
const tmdbTvdbIdCache = new Map<number, number | null>();

type CategoryConfig = {
  key: string;
  label: string;
  /** `{today}` becomes the current date. */
  endpoint: string;
  mediaType: "movie" | "tv";
  /** Second page, for a row that mostly repeats the ones above it. */
  moreEndpoint?: string;
};

/**
 * Popular, already released films in one Indian language. The minimum vote
 * count drops listings nobody has seen, which otherwise fill these rows.
 */
function indianFilms(key: string, label: string, language: string, votes: number): CategoryConfig {
  return {
    key,
    label,
    endpoint:
      `/discover/movie?with_origin_country=IN&with_original_language=${language}` +
      `&vote_count.gte=${votes}&primary_release_date.lte={today}&sort_by=popularity.desc`,
    mediaType: "movie",
  };
}

/** Rows whose key starts with "desi-" also lead the banners. */
const CATEGORY_CONFIGS: CategoryConfig[] = [
  { key: "trending", label: "Trending Now", endpoint: "/trending/all/day", mediaType: "movie" },
  {
    key: "desi-picks",
    label: "Desi Picks",
    endpoint: "/discover/movie?with_origin_country=IN&vote_count.gte=10&primary_release_date.lte={today}&sort_by=popularity.desc",
    mediaType: "movie"
  },
  { key: "top-10-movies", label: "Top 10 Movies Today", endpoint: "/trending/movie/day", mediaType: "movie" },
  indianFilms("desi-hindi", "Hindi Movies", "hi", 10),
  {
    // Without news (10763) and talk shows (10767). The rating keeps decades of
    // daily soaps from filling the row.
    key: "desi-shows",
    label: "Desi Shows",
    endpoint: "/discover/tv?with_origin_country=IN&without_genres=10763,10767&vote_count.gte=20&vote_average.gte=7&first_air_date.lte={today}&sort_by=popularity.desc",
    mediaType: "tv"
  },
  indianFilms("desi-tamil", "Tamil Movies", "ta", 10),
  indianFilms("desi-telugu", "Telugu Movies", "te", 10),
  { key: "top-10-tv", label: "Top 10 Shows Today", endpoint: "/trending/tv/day", mediaType: "tv" },
  { key: "popular-movies", label: "Popular Movies", endpoint: "/movie/popular?page=1", moreEndpoint: "/movie/popular?page=2", mediaType: "movie" },
  indianFilms("desi-malayalam", "Malayalam Movies", "ml", 10),
  indianFilms("desi-punjabi", "Punjabi Movies", "pa", 3),
  { key: "popular-tv", label: "Popular TV Shows", endpoint: "/tv/popular?page=1", mediaType: "tv" },
  { key: "new-movies", label: "New on DesiMovies", endpoint: "/movie/now_playing?page=1", mediaType: "movie" },
  { key: "new-tv", label: "New TV Series", endpoint: "/tv/on_the_air?page=1", mediaType: "tv" },
  { key: "top-rated", label: "Top Rated Movies", endpoint: "/movie/top_rated?page=1", mediaType: "movie" },
  { key: "upcoming", label: "Coming Soon", endpoint: "/movie/upcoming?page=2", mediaType: "movie" },
];

/**
 * Winter update — curated holiday classics.
 *
 * Each title is resolved through TMDB search (title + release year) at build
 * time instead of hardcoding ids, so a wrong/renumbered id can never point the
 * row at the wrong film. Search is split into small batches to stay well
 * inside TMDB's per-10s rate limit.
 */
const CHRISTMAS_TITLES: Array<{ title: string; year: number }> = [
  { title: "Home Alone", year: 1990 },
  { title: "Home Alone 2: Lost in New York", year: 1992 },
  { title: "Die Hard", year: 1988 },
  { title: "How the Grinch Stole Christmas", year: 2000 },
  { title: "The Grinch", year: 2018 },
  { title: "Love Actually", year: 2003 },
  { title: "The Holiday", year: 2006 },
  { title: "Elf", year: 2003 },
  { title: "National Lampoon's Christmas Vacation", year: 1989 },
  { title: "The Polar Express", year: 2004 },
  { title: "Klaus", year: 2019 },
  { title: "Red One", year: 2024 },
  { title: "It's a Wonderful Life", year: 1946 },
  { title: "Arthur Christmas", year: 2011 },
  { title: "The Christmas Chronicles", year: 2018 },
  { title: "Home Alone 3", year: 1997 },
];

const FALLBACK_MOVIES_BY_CATEGORY: Record<
  string,
  Array<{ id: number; title: string; posterPath: string | null; releaseDate: string; rating: number }>
> = {
  trending: [
    { id: 1078605, title: "Weapons", posterPath: null, releaseDate: "2025-01-01", rating: 7.2 },
    { id: 603, title: "The Matrix", posterPath: "https://m.media-amazon.com/images/M/MV5BMjhiMzgxZTctNDc1Ni00OTIxLTgwMTUtMTYzOTlhMzExMzkwXkEyXkFqcGdeQXVyNzkwMjQ5NzM@._V1_.jpg", releaseDate: "1999-03-30", rating: 8.7 },
    { id: 155, title: "The Dark Knight", posterPath: "https://m.media-amazon.com/images/M/MV5BMTMxNTMwODM0NF5BMl5BanBnXkFtZTcwODAyMTk2Mw@@._V1_.jpg", releaseDate: "2008-07-16", rating: 9.0 }
  ],
  "popular-movies": [
    { id: 27205, title: "Inception", posterPath: "https://m.media-amazon.com/images/M/MV5BMjAxMzY3NjcxNF5BMl5BanBnXkFtZTcwNTI5OTM0Mw@@._V1_.jpg", releaseDate: "2010-07-15", rating: 8.8 },
    { id: 299536, title: "Infinity War", posterPath: "https://m.media-amazon.com/images/M/MV5BMjMxNjY2MDU1OV5BMl5BanBnXkFtZTgwNzY1MTUwNTM@._V1_.jpg", releaseDate: "2018-04-25", rating: 8.4 },
    { id: 157336, title: "Interstellar", posterPath: "https://m.media-amazon.com/images/M/MV5BZjdkOTU3MDktN2IxOS00OGEyLWFmMjktY2FiMmZkNWIyODZiXkEyXkFqcGdeQXVyMTMxODk2OTU@._V1_.jpg", releaseDate: "2014-11-05", rating: 8.7 }
  ],
  "top-10-movies": [
    { id: 550, title: "Fight Club", posterPath: null, releaseDate: "1999-10-15", rating: 8.4 },
    { id: 680, title: "Pulp Fiction", posterPath: null, releaseDate: "1994-09-10", rating: 8.9 }
  ],
  "top-rated": [
    { id: 238, title: "The Godfather", posterPath: null, releaseDate: "1972-03-14", rating: 9.2 },
    { id: 278, title: "The Shawshank Redemption", posterPath: null, releaseDate: "1994-09-23", rating: 9.3 },
    { id: 240, title: "The Godfather Part II", posterPath: null, releaseDate: "1974-12-20", rating: 9.0 }
  ],
  "popular-tv": [
    { id: 76479, title: "The Boys", posterPath: "https://m.media-amazon.com/images/M/MV5BN2RjZGFhMDEtMzMwZi00YzczLThmNWQtY2E2MjE1OTMxNDI1XkEyXkFqcGdeQXVyMTkxNjUyNQ@@._V1_.jpg", releaseDate: "2019-07-25", rating: 8.5 },
    { id: 124364, title: "From", posterPath: "https://m.media-amazon.com/images/M/MV5BMzYyZGY1YWUtN2I4ZC00MjljLWI4YjQtY2Y0YjZhN2ZkYzUzXkEyXkFqcGdeQXVyMTEyMjM2NDc2._V1_.jpg", releaseDate: "2022-02-20", rating: 8.2 },
    { id: 76054, title: "Dark", posterPath: "https://m.media-amazon.com/images/M/MV5BMTEyNDM5NjgzOTdeQTJeQWpwZ15BbWU4MDgyMzA2NjEx._V1_.jpg", releaseDate: "2017-06-27", rating: 8.4 }
  ],
  "top-10-tv": [
    { id: 1399, title: "Game of Thrones", posterPath: null, releaseDate: "2011-04-17", rating: 9.3 },
    { id: 1396, title: "Breaking Bad", posterPath: "https://m.media-amazon.com/images/M/MV5BMjhiMzgxZTctNDc1Ni00OTIxLTgwMTUtMTYzOTlhMzExMzkwXkEyXkFqcGdeQXVyNzkwMjQ5NzM@._V1_.jpg", releaseDate: "2008-01-20", rating: 9.5 }
  ],
  "new-movies": [
    { id: 822119, title: "Captain America: Brave New World", posterPath: null, releaseDate: "2025-02-14", rating: 7.5 },
    { id: 939243, title: "Sonic the Hedgehog 3", posterPath: null, releaseDate: "2024-12-20", rating: 7.7 }
  ],
  "new-tv": [
    { id: 94605, title: "Arcane", posterPath: null, releaseDate: "2021-11-06", rating: 9.0 },
    { id: 114472, title: "The Last of Us", posterPath: null, releaseDate: "2023-01-15", rating: 8.8 }
  ],
  "upcoming": [
    { id: 533535, title: "Deadpool & Wolverine", posterPath: null, releaseDate: "2024-07-26", rating: 7.8 },
    { id: 693134, title: "Dune: Part Two", posterPath: null, releaseDate: "2024-03-01", rating: 8.5 }
  ],
  "desi-picks": [
    { id: 127538, title: "Kabir Singh", posterPath: "https://m.media-amazon.com/images/M/MV5BMGRjYjQxM2ItYTM2MS00ZmY0LThmZmUtOTI2NTRhYjEwYWZjXkEyXkFqcGdeQXVyNDAzNDk0MTQ@._V1_.jpg", releaseDate: "2019-06-21", rating: 7.1 },
    { id: 20453, title: "3 Idiots", posterPath: "https://m.media-amazon.com/images/M/MV5BMzE1MTM4NTM2Ml5BMl5BanBnXkFtZTgwNTQyNzQxMTE@._V1_.jpg", releaseDate: "2009-12-23", rating: 8.0 },
    { id: 19404, title: "Dilwale Dulhania Le Jayenge", posterPath: "https://m.media-amazon.com/images/M/MV5BMDQ2OWE3NWQtYjU3ZC00Y2IzLThmODQtOTA5YjhiMTgzNjliXkEyXkFqcGdeQXVyMTA0MTM5NjI2._V1_.jpg", releaseDate: "1995-10-20", rating: 8.5 }
  ]
};

type TmdbAuthConfig = {
  headers: HeadersInit;
  appendApiKeyToUrl: boolean;
};

/** Placeholder values from .env.local.example must not hit the network. */
function isUsableCredential(value: string | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return !/^(your_|your-|placeholder|changeme|xxx|todo|none)/i.test(trimmed);
}

function getTmdbAuthConfig(): TmdbAuthConfig {
  const apiKey = process.env.TMDB_API_KEY?.trim();
  const readAccessToken = process.env.TMDB_READ_ACCESS_TOKEN?.trim();

  if (isUsableCredential(readAccessToken)) {
    return {
      headers: {
        Authorization: `Bearer ${readAccessToken}`
      },
      appendApiKeyToUrl: false
    };
  }

  if (isUsableCredential(apiKey)) {
    return {
      headers: {},
      appendApiKeyToUrl: true
    };
  }

  throw new Error("Set TMDB_READ_ACCESS_TOKEN or TMDB_API_KEY in your environment.");
}

function toMovieSummary(movie: any, defaultType: "movie" | "tv" = "movie"): MovieSummary {
  const mediaType = movie.media_type || defaultType;
  return {
    id: movie.id,
    title: movie.title ?? movie.name ?? "Untitled",
    overview: movie.overview,
    posterPath: movie.poster_path,
    backdropPath: movie.backdrop_path,
    releaseDate: movie.release_date ?? movie.first_air_date ?? "",
    rating: Number((movie.vote_average ?? 0).toFixed(1)),
    mediaType: mediaType === "tv" ? "tv" : "movie",
    genreIds: movie.genre_ids || []
  };
}

function pickBestFanartPoster(data: FanartMovieResponse): string | null {
  const posters = data.movieposter ?? [];
  if (posters.length === 0) return null;
  const englishPoster = posters.find((poster) => poster.lang === "en")?.url;
  if (englishPoster) return englishPoster;
  const noLangPoster = posters.find((poster) => !poster.lang)?.url;
  if (noLangPoster) return noLangPoster;
  return posters[0]?.url ?? null;
}

function pickBestFanartTvPoster(data: FanartTvResponse): string | null {
  const posters = data.tvposter ?? [];
  if (posters.length === 0) return null;
  const englishPoster = posters.find((poster) => poster.lang === "en")?.url;
  if (englishPoster) return englishPoster;
  const noLangPoster = posters.find((poster) => !poster.lang)?.url;
  if (noLangPoster) return noLangPoster;
  return posters[0]?.url ?? null;
}

async function fetchFanartPosterForMovie(movieId: number): Promise<string | null> {
  const apiKey = process.env.FANART_API_KEY?.trim();
  if (!apiKey) return null;
  if (fanartPosterCache.has(movieId)) return fanartPosterCache.get(movieId) ?? null;
  const url = `${FANART_BASE_URL}/movies/${movieId}?api_key=${encodeURIComponent(apiKey)}`;
  try {
    const response = await fetch(url, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(5000) });
    if (!response.ok) { fanartPosterCache.set(movieId, null); return null; }
    const data = (await response.json()) as FanartMovieResponse;
    const posterUrl = pickBestFanartPoster(data);
    fanartPosterCache.set(movieId, posterUrl);
    return posterUrl;
  } catch { fanartPosterCache.set(movieId, null); return null; }
}

async function fetchTvdbIdForTmdbTvShow(tmdbTvId: number): Promise<number | null> {
  if (tmdbTvdbIdCache.has(tmdbTvId)) return tmdbTvdbIdCache.get(tmdbTvId) ?? null;
  const authConfig = getTmdbAuthConfig();
  const endpoint = `/tv/${tmdbTvId}/external_ids`;
  let url = `${TMDB_BASE_URL}${endpoint}`;
  if (authConfig.appendApiKeyToUrl) {
    const apiKey = process.env.TMDB_API_KEY?.trim();
    const separator = endpoint.includes("?") ? "&" : "?";
    url = `${url}${separator}api_key=${apiKey}`;
  }
  try {
    const response = await fetch(url, {
      headers: authConfig.headers,
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) {
      tmdbTvdbIdCache.set(tmdbTvId, null);
      return null;
    }
    const data = (await response.json()) as { tvdb_id?: number | null };
    const tvdbId = Number(data.tvdb_id);
    const finalId = Number.isFinite(tvdbId) && tvdbId > 0 ? tvdbId : null;
    tmdbTvdbIdCache.set(tmdbTvId, finalId);
    return finalId;
  } catch {
    tmdbTvdbIdCache.set(tmdbTvId, null);
    return null;
  }
}

async function fetchFanartPosterForTv(tmdbTvId: number): Promise<string | null> {
  const apiKey = process.env.FANART_API_KEY?.trim();
  if (!apiKey) return null;
  if (fanartTvPosterCache.has(tmdbTvId)) return fanartTvPosterCache.get(tmdbTvId) ?? null;
  const tvdbId = await fetchTvdbIdForTmdbTvShow(tmdbTvId);
  if (!tvdbId) {
    fanartTvPosterCache.set(tmdbTvId, null);
    return null;
  }
  const url = `${FANART_BASE_URL}/tv/${tvdbId}?api_key=${encodeURIComponent(apiKey)}`;
  try {
    const response = await fetch(url, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(5000) });
    if (!response.ok) {
      fanartTvPosterCache.set(tmdbTvId, null);
      return null;
    }
    const data = (await response.json()) as FanartTvResponse;
    const posterUrl = pickBestFanartTvPoster(data);
    fanartTvPosterCache.set(tmdbTvId, posterUrl);
    return posterUrl;
  } catch {
    fanartTvPosterCache.set(tmdbTvId, null);
    return null;
  }
}

async function applyFanartFallbackToMovies(movies: MovieSummary[]): Promise<MovieSummary[]> {
  return Promise.all(movies.map(async (movie) => {
    if (movie.posterPath) return movie;
    const fanartPoster = movie.mediaType === "tv"
      ? await fetchFanartPosterForTv(movie.id)
      : await fetchFanartPosterForMovie(movie.id);
    if (!fanartPoster) return movie;
    return { ...movie, posterPath: fanartPoster };
  }));
}

async function applyFanartFallbackToSearchResults(results: SearchResult[]): Promise<SearchResult[]> {
  return Promise.all(results.map(async (result) => {
    if (result.posterPath) return result;
    const fanartPoster = result.mediaType === "tv"
      ? await fetchFanartPosterForTv(result.id)
      : await fetchFanartPosterForMovie(result.id);
    if (!fanartPoster) return result;
    return { ...result, posterPath: fanartPoster };
  }));
}

function getFallbackMovies(categoryKey: string, mediaType: "movie" | "tv"): MovieSummary[] {
  const fallback = FALLBACK_MOVIES_BY_CATEGORY[categoryKey] ?? [];
  return fallback.map((movie) => ({
    id: movie.id, title: movie.title, overview: "TMDB is currently unavailable. Using fallback picks.",
    posterPath: movie.posterPath, backdropPath: null, releaseDate: movie.releaseDate, rating: movie.rating, mediaType
  }));
}

function toMovieSummaryFromAnime(anime: AnimeSummary): MovieSummary {
  return {
    id: anime.anilistId,
    title: anime.title,
    overview: anime.overview,
    posterPath: anime.posterPath,
    backdropPath: anime.backdropPath,
    releaseDate: anime.releaseDate,
    rating: anime.rating,
    mediaType: "tv",
    anilistId: anime.anilistId,
    episodes: anime.episodes,
    format: anime.format,
  };
}

async function fetchTmdb(endpoint: string, mediaType: "movie" | "tv"): Promise<MovieSummary[]> {
  const authConfig = getTmdbAuthConfig();
  let url = `${TMDB_BASE_URL}${endpoint}`;
  if (authConfig.appendApiKeyToUrl) {
    const apiKey = process.env.TMDB_API_KEY?.trim();
    const separator = endpoint.includes("?") ? "&" : "?";
    url = `${url}${separator}api_key=${apiKey}`;
  }
  const response = await fetch(url, {
    headers: authConfig.headers,
    next: { revalidate: 1800 },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`TMDB request failed for ${endpoint} with status ${response.status}`);
  const data = (await response.json()) as TmdbResponse;
  return data.results.map((m) => toMovieSummary(m, mediaType));
}

/** Indian rows skip titles without a poster instead of looking elsewhere for
    one: a page load may only make so many requests on Workers. */
async function fetchCategory({ key, endpoint, mediaType, moreEndpoint }: CategoryConfig): Promise<MovieSummary[]> {
  const today = new Date().toISOString().slice(0, 10);
  const movies = await fetchTmdb(endpoint.replace("{today}", today), mediaType);
  if (key.startsWith("desi-")) return movies.filter((movie) => movie.posterPath);
  if (moreEndpoint) {
    const more = await fetchTmdb(moreEndpoint, mediaType);
    // The pages shift while TMDB updates them, so one title can be on both.
    const unique = new Map([...movies, ...more].map((movie) => [movie.id, movie]));
    return [...unique.values()].filter((movie) => movie.posterPath);
  }
  return applyFanartFallbackToMovies(movies.slice(0, 16));
}

/** How long one Worker instance reuses its own copy before asking KV. */
const CATEGORY_MEMORY_TTL_MS = 5 * 60 * 1000;
/** Past this age visitors still get the copy at once; it refreshes behind them. */
const CATEGORY_FRESH_MS = 30 * 60 * 1000;
/** Retry soon after a failed load instead of sitting on fallback picks. */
const CATEGORY_RETRY_MS = 30 * 1000;

let categoryCache: { until: number; data: CategoryWithMovies[] } | null = null;
// A timestamp, not a shared promise: Workers forbid one request from awaiting
// I/O that another request started.
let refreshStartedAt = 0;

async function refreshCategories(): Promise<CategoryWithMovies[]> {
  const { categories, complete } = await loadCategoryMovies();
  const now = Date.now();

  if (complete) {
    categoryCache = { until: now + CATEGORY_MEMORY_TTL_MS, data: categories };
    await writeCatalogue({ at: now, data: categories });
  } else if (!categoryCache || categoryCache.until <= now) {
    // Never share fallback picks, and never let them replace real data.
    const data = categoryCache?.data ?? categories;
    categoryCache = { until: now + CATEGORY_RETRY_MS, data };
    return data;
  }
  return categoryCache.data;
}

export async function getCategoryMovies(): Promise<CategoryWithMovies[]> {
  const now = Date.now();
  if (categoryCache && now < categoryCache.until) return categoryCache.data;

  const cached: CachedCatalogue<CategoryWithMovies[]> | null =
    await readCatalogue();
  if (!cached) return refreshCategories();

  const isFresh = now - cached.at < CATEGORY_FRESH_MS;
  categoryCache = {
    until: now + (isFresh ? CATEGORY_MEMORY_TTL_MS : CATEGORY_RETRY_MS),
    data: cached.data,
  };

  if (!isFresh && now - refreshStartedAt > CATEGORY_RETRY_MS) {
    refreshStartedAt = now;
    runInBackground(refreshCategories);
  }
  return cached.data;
}

/**
 * Resolves the curated holiday list into real TMDB movies, two small batches
 * at a time. A title is only accepted when the returned release year is within
 * a year of the expected one, so a fuzzy search match can never masquerade as
 * the film we asked for. Failures are swallowed per-title; the caller simply
 * drops the rail if too little survives.
 */
async function fetchChristmasMovies(): Promise<MovieSummary[]> {
  const results: MovieSummary[] = [];
  const seen = new Set<number>();

  for (let i = 0; i < CHRISTMAS_TITLES.length; i += 8) {
    const batch = CHRISTMAS_TITLES.slice(i, i + 8);
    const found = await Promise.all(
      batch.map(async ({ title, year }) => {
        const endpoint =
          `/search/movie?query=${encodeURIComponent(title)}` +
          `&primary_release_year=${year}&include_adult=false`;
        try {
          const movies = await fetchTmdb(endpoint, "movie");
          const [match] = await applyFanartFallbackToMovies(movies.slice(0, 1));
          if (!match) return null;
          const releaseYear = Number(match.releaseDate.slice(0, 4));
          if (releaseYear && Math.abs(releaseYear - year) > 1) return null;
          return match;
        } catch {
          return null;
        }
      }),
    );

    for (const movie of found) {
      if (!movie || seen.has(movie.id)) continue;
      seen.add(movie.id);
      results.push(movie);
    }
  }

  return results;
}

async function loadCategoryMovies(): Promise<{
  categories: CategoryWithMovies[];
  /** False when any TMDB row had to use fallback picks. */
  complete: boolean;
}> {
  let complete = true;
  const seenMovieIds = new Set<number>();
  const seenTvIds = new Set<number>();

  // Kick off the holiday rail alongside the standard catalogue so it costs no
  // extra wall-clock time on a cold cache.
  const christmasPromise = fetchChristmasMovies();

  const rawCategories = await Promise.all(CATEGORY_CONFIGS.map(async (category) => {
    try {
      const movies = await fetchCategory(category);
      // A quiet day for one language is not a failed load; the row is left out.
      if (movies.length === 0 && !category.key.startsWith("desi-")) complete = false;
      return {
        key: category.key,
        label: category.label,
        mediaType: category.mediaType,
        movies: movies.length > 0 ? movies : getFallbackMovies(category.key, category.mediaType)
      };
    } catch {
      complete = false;
      return {
        key: category.key,
        label: category.label,
        mediaType: category.mediaType,
        movies: getFallbackMovies(category.key, category.mediaType)
      };
    }
  }));

  // Anime comes from AniList (Vidy plays anime by AniList id)
  const animeCategories = await Promise.all([
    getPopularAnime(16).then((anime) => ({
      key: "anime-popular",
      label: "Popular Anime",
      mediaType: "tv" as const,
      movies: anime.map(toMovieSummaryFromAnime),
    })),
    getTrendingAnime(16).then((anime) => ({
      key: "anime-trending",
      label: "Trending Anime",
      mediaType: "tv" as const,
      movies: anime.map(toMovieSummaryFromAnime),
    })),
  ]);
  rawCategories.push(...animeCategories);

  // Winter update — holiday rail sits right under Trending and Desi Picks so it
  // reads as the first themed row without taking over the hero rotation.
  const christmasMovies = await christmasPromise;
  if (christmasMovies.length >= 3) {
    rawCategories.splice(2, 0, {
      key: "christmas",
      label: "Christmas Movie Specials",
      mediaType: "movie" as const,
      movies: christmasMovies,
    });
  }

  // Filter out duplicates across categories so every row showcases unique recommendations
  const categories = rawCategories.map((category) => {
    const seenSet = category.mediaType === "tv" ? seenTvIds : seenMovieIds;
    // A ranking has to keep every title, or its numbers would be wrong.
    const isTop10 = category.key.startsWith("top-10");
    let filteredMovies = isTop10
      ? category.movies
      : category.movies.filter((m) => !seenSet.has(m.id));

    // Fallback to original items if deduplication leaves fewer than 5 items
    if (filteredMovies.length < 5) {
      filteredMovies = category.movies;
    }

    const limit = isTop10 ? 10 : 16;
    const finalMovies = filteredMovies.slice(0, limit);
    finalMovies.forEach((m) => seenSet.add(m.id));

    return {
      key: category.key,
      label: category.label,
      mediaType: category.mediaType,
      movies: finalMovies
    };
  });

  return {
    categories: categories.filter((category) => category.movies.length > 0),
    complete,
  };
}

type TmdbSearchResponse = {
  results: Array<{
    id: number; title?: string; name?: string; overview: string; poster_path: string | null; backdrop_path: string | null;
    release_date?: string; first_air_date?: string; vote_average: number; popularity?: number;
  }>;
};

type TmdbDetailsResponse = {
  id: number; title?: string; name?: string; overview?: string; poster_path: string | null; backdrop_path: string | null;
  release_date?: string; first_air_date?: string; vote_average: number;
  genres?: Array<{ id: number; name: string }>; runtime?: number; tagline?: string;
  number_of_seasons?: number;
  seasons?: Array<{ season_number: number; episode_count: number }>;
};

const SEARCH_RESULT_LIMIT = 10;
const SEARCH_VARIANT_LIMIT = 4;
const MIN_PRIMARY_RESULTS_FOR_NO_VARIANTS = 6;

const FALLBACK_SEARCH_RESULTS: Record<"movie" | "tv", SearchResult[]> = {
  movie: [
    { id: 315635, title: "Spider-Man: Homecoming", overview: "Peter Parker balances high school life with being Spider-Man.", posterPath: "https://m.media-amazon.com/images/M/MV5BNTk4ODQ1MzY5NF5BMl5BanBnXkFtZTgwNjcxMTU4OTE@._V1_.jpg", backdropPath: null, releaseDate: "2017-07-05", rating: 7.3, mediaType: "movie" },
    { id: 157336, title: "Interstellar", overview: "A team travels through a wormhole in search of humanity's future.", posterPath: "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg", backdropPath: null, releaseDate: "2014-11-05", rating: 8.7, mediaType: "movie" }
  ],
  tv: [
    { id: 124364, title: "From", overview: "Unravel the mystery of a city in middle America that traps all those who enter.", posterPath: "https://m.media-amazon.com/images/M/MV5BMzYyZGY1YWUtN2I4ZC00MjljLWI4YjQtY2Y0YjZhN2ZkYzUzXkEyXkFqcGdeQXVyMTEyMjM2NDc2._V1_.jpg", backdropPath: null, releaseDate: "2022-02-20", rating: 8.2, mediaType: "tv" },
    { id: 1396, title: "Breaking Bad", overview: "A chemistry teacher turns to making meth after a diagnosis.", posterPath: "https://m.media-amazon.com/images/M/MV5BMjhiMzgxZTctNDc1Ni00OTIxLTgwMTUtMTYzOTlhMzExMzkwXkEyXkFqcGdeQXVyNzkwMjQ5NzM@._V1_.jpg", backdropPath: null, releaseDate: "2008-01-20", rating: 9.5, mediaType: "tv" }
  ]
};

export function getFallbackSearchResults(query: string, mediaType: "movie" | "tv"): SearchResult[] {
  const q = query.trim();
  if (!q) return [];
  return FALLBACK_SEARCH_RESULTS[mediaType]
    .map((item) => ({ item, score: scoreSearchResult(item, q) }))
    .filter(({ score }) => score >= 0.15)
    .sort((left, right) => right.score - left.score)
    .map(({ item }) => item)
    .slice(0, SEARCH_RESULT_LIMIT);
}

function rankAndDedupeResults(results: SearchResult[], query: string): SearchResult[] {
  const byId = new Map<number, SearchResult>();
  for (const result of results) {
    const existing = byId.get(result.id);
    if (!existing || scoreSearchResult(result, query) > scoreSearchResult(existing, query)) {
      byId.set(result.id, result);
    }
  }
  return Array.from(byId.values()).sort((left, right) => scoreSearchResult(right, query) - scoreSearchResult(left, query)).slice(0, SEARCH_RESULT_LIMIT);
}

async function fetchTmdbSearchResults(authConfig: TmdbAuthConfig, mediaType: "movie" | "tv", query: string, language: string = "en-US"): Promise<SearchResult[]> {
  const encodedQuery = encodeURIComponent(query);
  const endpoint = `/search/${mediaType}?query=${encodedQuery}&include_adult=false&language=${language}&page=1`;
  let url = `${TMDB_BASE_URL}${endpoint}`;
  if (authConfig.appendApiKeyToUrl) {
    const apiKey = process.env.TMDB_API_KEY?.trim();
    const separator = endpoint.includes("?") ? "&" : "?";
    url = `${url}${separator}api_key=${apiKey}`;
  }
  const response = await fetch(url, { headers: authConfig.headers, next: { revalidate: 1200 }, signal: AbortSignal.timeout(4000) });
  if (!response.ok) throw new Error(`TMDB request failed for ${endpoint} with status ${response.status}`);
  const data = (await response.json()) as TmdbSearchResponse;
  return data.results.slice(0, SEARCH_RESULT_LIMIT).map((item) => ({
    id: item.id, title: item.title ?? item.name ?? "Untitled", overview: item.overview,
    posterPath: item.poster_path, backdropPath: item.backdrop_path, releaseDate: item.release_date ?? item.first_air_date ?? "",
    rating: Number(item.vote_average.toFixed(1)), mediaType, popularity: item.popularity ?? 0
  }));
}

async function fetchTmdbDetailsById(authConfig: TmdbAuthConfig, mediaType: "movie" | "tv", tmdbId: number): Promise<SearchResult | null> {
  const endpoint = `/${mediaType}/${tmdbId}?language=en-US`;
  let url = `${TMDB_BASE_URL}${endpoint}`;
  if (authConfig.appendApiKeyToUrl) {
    const apiKey = process.env.TMDB_API_KEY?.trim();
    const separator = endpoint.includes("?") ? "&" : "?";
    url = `${url}${separator}api_key=${apiKey}`;
  }
  try {
    const response = await fetch(url, { headers: authConfig.headers, next: { revalidate: 3600 }, signal: AbortSignal.timeout(4000) });
    if (!response.ok) return null;
    const data = (await response.json()) as TmdbDetailsResponse;
    return {
      id: data.id, title: data.title ?? data.name ?? "Untitled", overview: data.overview ?? "",
      posterPath: data.poster_path, backdropPath: data.backdrop_path, releaseDate: data.release_date ?? data.first_air_date ?? "",
      rating: Number((data.vote_average ?? 0).toFixed(1)), mediaType, genres: data.genres?.map((g) => g.name),
      runtime: data.runtime, tagline: data.tagline, numberOfSeasons: data.number_of_seasons,
      seasons: data.seasons?.map((s) => ({ seasonNumber: s.season_number, episodeCount: s.episode_count }))
    };
  } catch { return null; }
}

export async function getSimilarMedia(mediaType: "movie" | "tv", tmdbId: number): Promise<SearchResult[]> {
  const authConfig = getTmdbAuthConfig();
  const endpoint = `/${mediaType}/${tmdbId}/recommendations?language=en-US&page=1`;
  let url = `${TMDB_BASE_URL}${endpoint}`;
  if (authConfig.appendApiKeyToUrl) {
    const apiKey = process.env.TMDB_API_KEY?.trim();
    const separator = endpoint.includes("?") ? "&" : "?";
    url = `${url}${separator}api_key=${apiKey}`;
  }
  try {
    const response = await fetch(url, { headers: authConfig.headers, next: { revalidate: 3600 }, signal: AbortSignal.timeout(4000) });
    if (!response.ok) return [];
    const data = (await response.json()) as TmdbSearchResponse;
    const results = data.results.slice(0, 12).map((item) => ({
      id: item.id, title: item.title ?? item.name ?? "Untitled", overview: item.overview,
      posterPath: item.poster_path, backdropPath: item.backdrop_path, releaseDate: item.release_date ?? item.first_air_date ?? "",
      rating: Number(item.vote_average.toFixed(1)), mediaType
    }));
    return applyFanartFallbackToSearchResults(results);
  } catch { return []; }
}

type TmdbVideo = {
  key: string; name?: string; site: string; type: string; official?: boolean; iso_639_1?: string | null; published_at?: string;
};

const TRAILER_LANGUAGES = "en,hi,ta,te,ml,kn,pa,ja,ko,null";
const trailerCache = new Map<string, string[]>();

/** YouTube ids for a title, best first. More than one, as some block embedding. */
export async function getTrailerKeys(mediaType: "movie" | "tv", tmdbId: number): Promise<string[]> {
  const cacheKey = `${mediaType}:${tmdbId}`;
  const cached = trailerCache.get(cacheKey);
  if (cached) return cached;

  const authConfig = getTmdbAuthConfig();
  let url = `${TMDB_BASE_URL}/${mediaType}/${tmdbId}/videos?language=en-US&include_video_language=${TRAILER_LANGUAGES}`;
  if (authConfig.appendApiKeyToUrl) url = `${url}&api_key=${process.env.TMDB_API_KEY?.trim()}`;
  const response = await fetch(url, { headers: authConfig.headers, next: { revalidate: 86400 }, signal: AbortSignal.timeout(4000) });
  if (!response.ok) throw new Error(`TMDB videos failed with status ${response.status}`);

  const data = (await response.json()) as { results?: TmdbVideo[] };
  // English before dubs of the same trailer; a title without one keeps its own language.
  const score = (video: TmdbVideo) =>
    (video.type === "Trailer" ? 4 : 0) + (video.official ? 2 : 0) + (video.iso_639_1 === "en" ? 1 : 0);
  const keys = (data.results ?? [])
    .filter((video) => video.site === "YouTube" && /^[\w-]{6,20}$/.test(video.key) && ["Trailer", "Teaser"].includes(video.type))
    .filter((video) => !/\b(fan[\s-]?(edit|made|trailer)|concept)\b/i.test(video.name ?? ""))
    .sort((a, b) => score(b) - score(a) || (b.published_at ?? "").localeCompare(a.published_at ?? ""))
    .slice(0, 3)
    .map((video) => video.key);
  trailerCache.set(cacheKey, keys);
  return keys;
}

export async function getMediaByTmdbIds(ids: number[], mediaType: "movie" | "tv"): Promise<SearchResult[]> {
  if (ids.length === 0) return [];
  const authConfig = getTmdbAuthConfig();
  const uniqueIds = Array.from(new Set(ids.filter((id) => Number.isFinite(id) && id > 0)));
  const results = await Promise.all(uniqueIds.slice(0, SEARCH_RESULT_LIMIT).map((id) => fetchTmdbDetailsById(authConfig, mediaType, id)));
  const filteredResults = results.filter((item): item is SearchResult => item !== null);
  return applyFanartFallbackToSearchResults(filteredResults);
}

export async function getSeasonDetails(tmdbId: number, seasonNumber: number): Promise<any[]> {
  const authConfig = getTmdbAuthConfig();
  const endpoint = `/tv/${tmdbId}/season/${seasonNumber}?language=en-US`;
  let url = `${TMDB_BASE_URL}${endpoint}`;
  if (authConfig.appendApiKeyToUrl) {
    const apiKey = process.env.TMDB_API_KEY?.trim();
    const separator = endpoint.includes("?") ? "&" : "?";
    url = `${url}${separator}api_key=${apiKey}`;
  }
  try {
    const response = await fetch(url, { headers: authConfig.headers, next: { revalidate: 3600 }, signal: AbortSignal.timeout(4000) });
    if (!response.ok) return [];
    const data = await response.json();
    return data.episodes || [];
  } catch { return []; }
}

async function safeFetchTmdbSearchResults(authConfig: TmdbAuthConfig, mediaType: "movie" | "tv", query: string, language: string = "en-US"): Promise<SearchResult[]> {
  try { return await fetchTmdbSearchResults(authConfig, mediaType, query, language); } catch { return []; }
}

export async function searchMediaByTitle(query: string, mediaType: "movie" | "tv", language: string = "en-US"): Promise<SearchResult[]> {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) return [];
  const authConfig = getTmdbAuthConfig();
  // Looser wordings go out alongside the real query, so a thin first answer
  // doesn't cost a second round trip. They are ignored when it is good enough.
  const looserResults = Promise.all(
    buildSearchVariants(trimmedQuery)
      .filter((variant) => variant !== trimmedQuery.toLowerCase())
      .slice(0, SEARCH_VARIANT_LIMIT)
      .map((variant) => safeFetchTmdbSearchResults(authConfig, mediaType, variant))
  );
  const primaryResults = await fetchTmdbSearchResults(authConfig, mediaType, trimmedQuery, language)
    // Retry once on an error only: an empty answer would just come back empty.
    .catch(() => safeFetchTmdbSearchResults(authConfig, mediaType, trimmedQuery, language));
  const mergedResults = primaryResults.length < MIN_PRIMARY_RESULTS_FOR_NO_VARIANTS
    ? [...primaryResults, ...(await looserResults).flat()]
    : primaryResults;
  if (mergedResults.length === 0) return getFallbackSearchResults(trimmedQuery, mediaType);
  // Search results already carry everything a card shows. Fetching full details
  // for each one meant up to 20 more requests, and Workers only runs six at a
  // time, so it mostly waited three seconds and then gave up.
  return rankAndDedupeResults(mergedResults, trimmedQuery);
}
