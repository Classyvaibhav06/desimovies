/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @next/next/no-img-element */
"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import type {
  CategoryWithMovies,
  SearchResult,
  MovieSummary,
} from "@/lib/tmdb";
import { HeroTrailer } from "@/components/hero-trailer";
import { NativeBanner } from "@/components/adsterra";
import { SnowControl } from "@/components/winter/snow-control";
import { SnowScene } from "@/components/winter/snow-scene";
import {
  addToHistory,
  describeProgress,
  removeFromHistory,
  resumeEpisode,
  setHistoryEpisode,
  type HistoryEntry,
} from "@/lib/watch-history";
import { MovieCard, MovieRow, PosterImage } from "@/components/movie-card";
import { normalizeSearchText } from "@/lib/search-utils";
import { pageTitle, SITE_TITLE } from "@/lib/site";
import { useSmoothScroll } from "@/components/smooth-scroll";
import { backdropUrl, posterUrl } from "@/lib/media-urls";
import {
  fetchSeason,
  getLoadedDetails,
  getSeed,
  loadTitleDetails,
  parseTitlePath,
  parseWatchPath,
  rememberSeed,
  titleKey,
  titlePath,
  type Playback,
  type TitleDetails,
  type TitleSeed,
  type TitleTarget,
} from "@/lib/title-details";
import {
  buildVidyAnimeUrl,
  buildVidyUrl,
  isVidyOrigin,
  parseVidyPayload,
  readWatchPositions,
  watchPositionKey,
  writeWatchPosition,
} from "@/lib/vidy";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Info,
  Search as SearchIcon,
  Bookmark,
  X,
  ArrowLeft,
  SlidersHorizontal,
  ShieldCheck,
  ShieldOff,
  ChevronRight,
  ChevronLeft,
  Loader2,
  Home as HomeIcon,
  Clapperboard,
  Tv as TvIcon,
  Sparkles,
  Menu,
  MoreHorizontal,
  Snowflake,
  Star,
} from "lucide-react";

type StreamDashboardProps = {
  categories: CategoryWithMovies[];
  fallbackMovieId: number;
  initialPlayback?: Playback;
  initialDetail?: TitleTarget;
};

type MediaType = "movie" | "tv";

type SectionKey =
  | "home"
  | "tv"
  | "movies"
  | "anime"
  | "new-popular"
  | "my-list"
  | "categories"
  | "sports";

const GENRE_NAMES: Record<number, string> = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Sci-Fi",
  53: "Thriller",
  10752: "War",
  37: "Western",
  10759: "Action & Adventure",
  10762: "Kids",
  10765: "Sci-Fi & Fantasy",
  10768: "War & Politics",
};

const PRIMARY_NAV = [
  { key: "home", label: "Home", icon: HomeIcon },
  { key: "movies", label: "Movies", icon: Clapperboard },
  { key: "tv", label: "Shows", icon: TvIcon },
  { key: "anime", label: "Anime", icon: Sparkles },
] as const;

const MORE_NAV = [
  { key: "new-popular", label: "New & Popular" },
  { key: "categories", label: "Categories" },
  { key: "my-list", label: "My List" },
  { key: "sports", label: "Live Sports" },
] as const;

/**
 * `blockAds` marks sources that tolerate a sandboxed iframe. Sandboxing is
 * what stops the embed from opening popup/popunder ads or navigating our tab
 * away — but some providers detect it and refuse to play (Vidy does), so
 * those opt out here.
 */
const EMBED_SOURCES = [
  {
    id: "vidy",
    name: "Vidy (HD Player)",
    url: "https://www.vidy.st",
    blockAds: false,
  },
  {
    id: "vidsrc_wiki",
    name: "Source 1 (VidSrc Wiki)",
    url: "https://vidsrc.wiki",
    blockAds: true,
  },
  {
    id: "cinesrc",
    name: "Source 2 (CineSrc)",
    url: "https://cinesrc.st",
    blockAds: true,
  },
  {
    id: "vidsrc_su",
    name: "Source 3 (VidSrc SU)",
    url: "https://vidsrc.su",
    blockAds: true,
  },
  {
    id: "autoembed",
    name: "Source 4 (AutoEmbed)",
    url: "https://autoembed.co",
    blockAds: true,
  },
];

/**
 * Sandboxing tokens for the ad/redirect guard.
 *
 * Deliberately omitted:
 *   - allow-popups              → blocks popup / popunder ad tabs
 *   - allow-top-navigation      → blocks the embed redirecting our tab
 *
 * Everything the player legitimately needs is kept (scripts, its own
 * storage, forms, autoplay/fullscreen/PiP via the `allow` attribute).
 */
const ADGUARD_SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-presentation allow-downloads allow-modals";

/**
 * Builds a TMDB-namespace embed URL.
 *
 * Every provider handled here (cinesrc, vidsrc.su, autoembed, vidsrc.wiki)
 * resolves the id against TMDB. Only Vidy understands AniList ids, and only
 * on its dedicated /anime/ route.
 */
function buildTmdbEmbedUrl(
  mediaType: "movie" | "tv",
  tmdbId: number,
  season: number,
  episode: number,
  sourceId: string,
): string {
  if (sourceId === "cinesrc") {
    return mediaType === "tv"
      ? `https://cinesrc.st/embed/tv/${tmdbId}/${season}/${episode}`
      : `https://cinesrc.st/embed/movie/${tmdbId}`;
  }

  if (sourceId === "vidsrc_su") {
    return mediaType === "tv"
      ? `https://vidsrc.su/embed/tv/${tmdbId}/${season}/${episode}`
      : `https://vidsrc.su/embed/movie/${tmdbId}`;
  }

  if (sourceId === "autoembed") {
    return mediaType === "tv"
      ? `https://autoembed.co/tv/tmdb/${tmdbId}-${season}-${episode}`
      : `https://autoembed.co/movie/tmdb/${tmdbId}`;
  }

  // Default to vidsrc_wiki
  return mediaType === "tv"
    ? `https://vidsrc.wiki/embed/tv/${tmdbId}/${season}/${episode}/`
    : `https://vidsrc.wiki/embed/movie/${tmdbId}/`;
}

function buildEmbedUrl(
  mediaType: MediaType,
  tmdbId: number,
  season: number,
  episode: number,
  sourceId: string = "vidy",
  progressSeconds: number = 0,
  anilistId?: number,
  tmdbFallback?: { id: number; mediaType: "movie" | "tv"; title: string },
  animeMode: "tmdb" | "anilist" = "tmdb",
): string {
  // ---- Anime ----
  // Anime are keyed by AniList id in this app, but `tmdbId` here is still
  // the AniList id. Handing that to a TMDB-namespace provider resolves a
  // *different* title (AniList and TMDB ids overlap numerically) or an
  // empty player, so anime must never fall through to the TMDB branches
  // without a real TMDB id.
  if (anilistId) {
    // Vidy understands AniList ids directly.
    if (sourceId === "vidy_anime") {
      return buildVidyAnimeUrl({
        anilistId,
        episode,
        progressSeconds,
      });
    }

    // Every other provider needs a TMDB id. Without a TMDB equivalent for
    // this title, Vidy/AniList is the only source that can work at all.
    if (!tmdbFallback || animeMode === "anilist") {
      return buildVidyAnimeUrl({
        anilistId,
        episode,
        progressSeconds,
      });
    }

    // Prefer the TMDB id: it uses the movie/series provider, which has
    // working streams (the AniList provider is frequently empty).
    const tmdbMediaType = tmdbFallback.mediaType;
    const tmdbSeason = 1;
    const tmdbEpisode = tmdbMediaType === "tv" ? episode : 1;

    if (sourceId === "vidy") {
      return buildVidyUrl({
        mediaType: tmdbMediaType,
        tmdbId: tmdbFallback.id,
        season: tmdbSeason,
        episode: tmdbEpisode,
        progressSeconds,
      });
    }

    return buildTmdbEmbedUrl(
      tmdbMediaType,
      tmdbFallback.id,
      tmdbSeason,
      tmdbEpisode,
      sourceId,
    );
  }

  // ---- Everything else is TMDB-namespace ----
  if (sourceId === "vidy") {
    return buildVidyUrl({
      mediaType,
      tmdbId,
      season,
      episode,
      progressSeconds,
    });
  }

  return buildTmdbEmbedUrl(mediaType, tmdbId, season, episode, sourceId);
}

function buildWatchPath(
  mediaType: MediaType,
  tmdbId: number,
  season: number,
  episode: number,
  sourceId: string,
  anilistId?: number,
  animeMode: "tmdb" | "anilist" = "tmdb",
): string {
  // Anime have their own route so the AniList id is never confused with TMDB
  if (anilistId) {
    const animeParams = new URLSearchParams();
    animeParams.set("episode", String(episode));
    if (animeMode === "anilist") animeParams.set("src", "anilist");
    return `/watch/anime/${anilistId}?${animeParams.toString()}`;
  }

  const params = new URLSearchParams();
  if (mediaType === "tv") {
    params.set("season", String(season));
    params.set("episode", String(episode));
  }
  if (sourceId && sourceId !== "vidy") {
    params.set("source", sourceId);
  }
  const query = params.toString();
  return `/watch/${mediaType}/${tmdbId}${query ? `?${query}` : ""}`;
}

/** Banner titles for the main sections: Indian and trending ones in turn. */
function mixDesiTitles(
  categories: CategoryWithMovies[],
  section: string,
): MovieSummary[] {
  const ready = (key: string) =>
    (categories.find((c) => c.key === key)?.movies ?? []).filter(
      (m) => m.backdropPath && m.overview && m.rating > 0,
    );
  const films = ready("desi-picks");
  const shows = ready("desi-shows");

  const rows: Record<string, [MovieSummary[], MovieSummary[]]> = {
    home: [
      films.flatMap((film, i) => (shows[i] ? [film, shows[i]] : [film])),
      ready("trending"),
    ],
    movies: [films, ready("top-10-movies")],
    tv: [shows, ready("top-10-tv")],
  };
  const [desi, trending] = rows[section] ?? [[], []];
  if (desi.length === 0) return [];

  const picked = new Map<string, MovieSummary>();
  for (let i = 0; i < 6; i++) {
    for (const movie of [desi[i], trending[i]]) {
      if (movie && !picked.has(titleKey(movie)))
        picked.set(titleKey(movie), movie);
    }
  }
  return [...picked.values()].slice(0, 6);
}

/** Shown until the live channel list arrives. */
const DEFAULT_SPORTS_CHANNEL = {
  channel_id: "49",
  channel_name: "Sony Ten 3 HD",
  logo_url: undefined as string | undefined,
};

/** Where the viewer left off, or 0 if they barely started. */
function storedPosition(
  mediaType: MediaType,
  id: number,
  season: number,
  episode: number,
): number {
  const stored =
    readWatchPositions()[watchPositionKey(mediaType, id, season, episode)];
  return stored?.currentTime && stored.currentTime > 30 ? stored.currentTime : 0;
}

/** Puts titles already on the page first, then whatever the search added. */
function mergeResults(
  first: SearchResult[],
  second: SearchResult[],
): SearchResult[] {
  const seen = new Set(first.map(titleKey));
  return [...first, ...second.filter((item) => !seen.has(titleKey(item)))].slice(
    0,
    20,
  );
}

export default function StreamDashboard({
  categories,
  fallbackMovieId,
  initialPlayback,
  initialDetail,
}: StreamDashboardProps) {
  const INTRO_POPUP_MS = 1500;
  const INTRO_POPUP_EXPIRY_KEY = "desi_intro_popup_expiry";
  const router = useRouter();
  const pathname = usePathname();
  const { scrollToTop } = useSmoothScroll();
  const isWatchRoute = pathname?.startsWith("/watch/") ?? false;
  const [showIntroPopup, setShowIntroPopup] = useState(true);
  const [selectedMediaType, setSelectedMediaType] = useState<MediaType>(
    initialPlayback?.mediaType ?? "movie",
  );
  const [selectedMovieId, setSelectedMovieId] = useState<number>(
    initialPlayback?.id ?? fallbackMovieId,
  );
  const [season, setSeason] = useState<number>(initialPlayback?.season ?? 1);
  const [episode, setEpisode] = useState<number>(initialPlayback?.episode ?? 1);
  const [selectedMovieDetails, setSelectedMovieDetails] =
    useState<SearchResult | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearchLoading, setIsSearchLoading] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isPlayerOpen, setIsPlayerOpen] = useState(Boolean(initialPlayback));
  const [isPlayerChromeHidden, setIsPlayerChromeHidden] = useState(false);
  // Ad/redirect guard: sandbox the embed so it can't pop tabs or navigate
  // our page away. Toggleable from the player control bar.
  const [isAdGuardOn, setIsAdGuardOn] = useState(true);
  const [activeSection, setActiveSection] = useState<SectionKey>("home");
  const [heroIndex, setHeroIndex] = useState(0);
  const [isHeroPaused, setIsHeroPaused] = useState(false);
  const [isTrailerPlaying, setIsTrailerPlaying] = useState(false);
  const [isTrailerSoundOn, setIsTrailerSoundOn] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string | null>(
    null,
  );
  const [selectedSportsChannel, setSelectedSportsChannel] = useState<any | null>(null);
  
  const [sportsChannels, setSportsChannels] = useState<any[]>([]);
  const [sportsSchedule, setSportsSchedule] = useState<any>({});
  const [isSportsLoading, setIsSportsLoading] = useState(false);
  const [sportsTab, setSportsTab] = useState<"channels" | "schedule">("channels");
  const [selectedSportsSource, setSelectedSportsSource] = useState<string>("watch");

  const getLogoUrl = useCallback((url: string | undefined) => {
    if (!url) return "https://images.unsplash.com/photo-1461896836934-ffe607ba8211?q=80&w=800";
    if (url.startsWith("http")) return url;
    return `https://dlhd.st/${url}`;
  }, []);

  const sportsHero = useMemo(() => {
    const channel = sportsChannels[0] ?? DEFAULT_SPORTS_CHANNEL;
    return {
      id: channel.channel_id,
      title: channel.channel_name,
      category: "Live TV Channel",
      status: "LIVE",
      score: "Broadcasting Now",
      odds: "Select a channel below to watch live streaming coverage",
      backdropPath: getLogoUrl(channel.logo_url),
      embedUrl: `https://dlhd.st/stream/stream-${channel.channel_id}.php`,
    };
  }, [sportsChannels, getLogoUrl]);

  const hasSportsSchedule = Object.keys(sportsSchedule).length > 0;

  const [myList, setMyList] = useState<(MovieSummary | SearchResult)[]>([]);
  const [watchHistory, setWatchHistory] = useState<HistoryEntry[]>([]);
  const [language, setLanguage] = useState("en-US");
  const [detailMovie, setDetailMovie] = useState<TitleSeed | null>(null);
  const [detailData, setDetailData] = useState<TitleDetails | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailSeason, setDetailSeason] = useState(1);
  /** The title and season on show, so late responses for others are ignored. */
  const openDetailRef = useRef<{ key: string; season: number } | null>(null);
  const [selectedGenre, setSelectedGenre] = useState<string | null>(null);
  const [selectedSource, setSelectedSource] = useState<string>(
    initialPlayback?.sourceId ?? "vidy",
  );
  const [resumeAt, setResumeAt] = useState<number>(0);
  const [selectedAnilistId, setSelectedAnilistId] = useState<number | null>(
    initialPlayback?.anilistId ?? null,
  );
  const [animeTmdbFallback, setAnimeTmdbFallback] = useState<{
    /** The anime this fallback was resolved for. */
    anilistId: number;
    id: number;
    mediaType: "movie" | "tv";
    title: string;
  } | null>(null);
  /** Episode count for the selected anime (the watch route has no detail modal). */
  const [animeEpisodeCount, setAnimeEpisodeCount] = useState<number | null>(
    null,
  );

  /**
   * The TMDB fallback only applies to the anime it was resolved for —
   * otherwise switching anime would keep the previous title's TMDB id.
   */
  const animeTmdbFallbackForSelection =
    animeTmdbFallback && animeTmdbFallback.anilistId === selectedAnilistId
      ? animeTmdbFallback
      : null;
  const [animeSourceMode, setAnimeSourceMode] = useState<"tmdb" | "anilist">(
    initialPlayback?.animeMode ?? "tmdb",
  );
  /** The anime whose TMDB lookup has finished, whether or not it found one. */
  const [animeLookupDoneFor, setAnimeLookupDoneFor] = useState<number | null>(
    null,
  );
  /** The title the address bar says is playing. */
  const playingKeyRef = useRef<string | null>(null);
  const [watchPositions, setWatchPositions] = useState<
    Record<string, { currentTime: number; duration: number; updatedAt: number }>
  >({});

  const searchClientCacheRef = useRef<Map<string, SearchResult[]>>(new Map());
  const searchAbortControllerRef = useRef<AbortController | null>(null);
  const searchDebounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const moreNavRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleTouch = () => {};
    document.addEventListener("touchstart", handleTouch, { passive: true });
    return () => {
      document.removeEventListener("touchstart", handleTouch);
    };
  }, []);

  const categoryNavItems = useMemo(() => {
    return categories.map((category) => ({
      key: category.key,
      label: category.label,
      mediaType: category.mediaType,
      count: category.movies.length,
    }));
  }, [categories]);

  const GENRES = useMemo(() => {
    if (activeSection === "movies")
      return [
        { id: "28", name: "Action" },
        { id: "12", name: "Adventure" },
        { id: "16", name: "Animation" },
        { id: "35", name: "Comedy" },
        { id: "80", name: "Crime" },
        { id: "18", name: "Drama" },
        { id: "27", name: "Horror" },
        { id: "10749", name: "Romance" },
        { id: "878", name: "Sci-Fi" },
      ];
    if (activeSection === "tv")
      return [
        { id: "10759", name: "Action & Adventure" },
        { id: "16", name: "Animation" },
        { id: "35", name: "Comedy" },
        { id: "80", name: "Crime" },
        { id: "18", name: "Drama" },
        { id: "9648", name: "Mystery" },
        { id: "10765", name: "Sci-Fi & Fantasy" },
      ];
    return [];
  }, [activeSection]);

  // Load history and list from local storage
  useEffect(() => {
    const now = Date.now();
    let timeoutId: number | undefined;

    try {
      const savedExpiry = Number(
        window.sessionStorage.getItem(INTRO_POPUP_EXPIRY_KEY) ?? "0",
      );
      const expiry = savedExpiry > now ? savedExpiry : now + INTRO_POPUP_MS;

      if (savedExpiry <= now) {
        window.sessionStorage.setItem(INTRO_POPUP_EXPIRY_KEY, String(expiry));
      }

      const remainingMs = Math.max(0, expiry - now);
      if (remainingMs === 0) {
        setShowIntroPopup(false);
        return;
      }

      timeoutId = window.setTimeout(() => {
        setShowIntroPopup(false);
      }, remainingMs);
    } catch {
      timeoutId = window.setTimeout(() => {
        setShowIntroPopup(false);
      }, INTRO_POPUP_MS);
    }

    return () => {
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
    };
  }, []);

  useEffect(() => {
    const savedList = localStorage.getItem("myList");
    if (savedList) setMyList(JSON.parse(savedList));

    const savedHistory = localStorage.getItem("watchHistory");
    if (savedHistory) setWatchHistory(JSON.parse(savedHistory));

    setWatchPositions(readWatchPositions());
  }, []);

  // Save to local storage
  useEffect(() => {
    localStorage.setItem("myList", JSON.stringify(myList));
  }, [myList]);

  useEffect(() => {
    localStorage.setItem("watchHistory", JSON.stringify(watchHistory));
  }, [watchHistory]);

  /**
   * Vidy player integration — the embed posts PLAYER_EVENT payloads to the
   * parent page, which we use to remember the watch position per title so we
   * can resume and render real progress bars.
   */
  const activePositionKey = watchPositionKey(
    selectedMediaType,
    selectedMovieId,
    season,
    episode,
  );

  useEffect(() => {
    if (!isPlayerOpen) return;

    function handleVidyMessage(event: MessageEvent) {
      if (!isVidyOrigin(event.origin)) return;
      const payload = parseVidyPayload(event.data);
      if (!payload || !payload.event) return;

      const currentTime = Number(payload.currentTime) || 0;
      const duration = Number(payload.duration) || 0;

      // Finished the title — clear the saved position so it starts fresh next time
      if (payload.event === "ended") {
        setWatchPositions((prev) => {
          const next = { ...prev };
          delete next[activePositionKey];
          try {
            window.localStorage.setItem(
              "vidy:watch-positions",
              JSON.stringify(next),
            );
          } catch {
            /* storage disabled — ignore */
          }
          return next;
        });
        // A finished film has nothing left to continue. A show may well have.
        if (selectedMediaType === "movie") {
          setWatchHistory((prev) =>
            removeFromHistory(prev, { id: selectedMovieId, mediaType: "movie" }),
          );
        }
        return;
      }

      if (!currentTime) return;

      setWatchPositions((prev) => {
        const next = {
          ...prev,
          [activePositionKey]: {
            currentTime,
            duration: duration || prev[activePositionKey]?.duration || 0,
            updatedAt: Date.now(),
          },
        };
        writeWatchPosition(activePositionKey, next[activePositionKey]);
        return next;
      });
    }

    window.addEventListener("message", handleVidyMessage);
    return () => window.removeEventListener("message", handleVidyMessage);
  }, [isPlayerOpen, activePositionKey, selectedMediaType, selectedMovieId]);

  /** Opens the player in place, using whatever is already known. */
  const startPlayback = useCallback((playback: Playback, movie?: TitleSeed) => {
    const { id, mediaType, anilistId, season = 1, episode = 1 } = playback;
    const key = titleKey(playback);
    const known: TitleDetails | undefined = getLoadedDetails(key) ?? movie;
    const fallback = anilistId ? known?.tmdbFallback : undefined;
    playingKeyRef.current = key;

    setSelectedSportsChannel(null);
    setSelectedMediaType(mediaType);
    setSelectedMovieId(id);
    setSeason(season);
    setEpisode(episode);
    setSelectedSource(playback.sourceId ?? "vidy");
    setSelectedAnilistId(anilistId ?? null);
    setAnimeSourceMode(playback.animeMode ?? "tmdb");
    setAnimeEpisodeCount((anilistId && known?.episodes) || null);
    setAnimeTmdbFallback(
      anilistId && fallback
        ? {
            anilistId,
            id: fallback.id,
            mediaType: fallback.mediaType === "movie" ? "movie" : "tv",
            title: fallback.title ?? "",
          }
        : null,
    );
    // null means it was looked up and there is no match; undefined, not yet.
    setAnimeLookupDoneFor(anilistId && fallback === null ? anilistId : null);
    setSelectedMovieDetails(known ?? null);
    setResumeAt(storedPosition(mediaType, id, season, episode));
    setIsPlayerOpen(true);
  }, []);

  // Resolve the TMDB equivalent of the selected anime.
  //
  // The preview usually knows it already. Playing straight from a card, a deep
  // link (/watch/anime/<anilistId>) or a refresh does not, and every
  // TMDB-namespace source would be handed the AniList id.
  useEffect(() => {
    if (!selectedAnilistId) {
      setAnimeEpisodeCount(null);
      return;
    }
    if (animeTmdbFallbackForSelection) return;
    if (animeLookupDoneFor === selectedAnilistId) return;

    const animeId = selectedAnilistId;
    let isActive = true;

    async function resolveFallback() {
      try {
        const res = await fetch(`/api/anime/${animeId}`, {
          // The player waits for this, so give up and use AniList instead.
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok || !isActive) return;
        const data = await res.json();

        if (isActive && typeof data?.episodes === "number") {
          setAnimeEpisodeCount(data.episodes);
        }

        const fallback = data?.tmdbFallback;
        if (!isActive || !fallback || typeof fallback.id !== "number") return;

        setAnimeTmdbFallback({
          anilistId: animeId,
          id: fallback.id,
          mediaType: fallback.mediaType === "movie" ? "movie" : "tv",
          title: fallback.title ?? "",
        });
      } catch {
        // No TMDB equivalent for this anime — the AniList source is used.
      } finally {
        if (isActive) setAnimeLookupDoneFor(animeId);
      }
    }

    resolveFallback();

    return () => {
      isActive = false;
    };
  }, [selectedAnilistId, animeTmdbFallbackForSelection, animeLookupDoneFor]);

  /** Wait for the lookup rather than load one source and swap to another. */
  const isResolvingAnime =
    !selectedSportsChannel &&
    selectedAnilistId !== null &&
    selectedSource !== "vidy_anime" &&
    animeSourceMode === "tmdb" &&
    !animeTmdbFallbackForSelection &&
    animeLookupDoneFor !== selectedAnilistId;

  /**
   * Shows the preview immediately from what the card already knows, then fills
   * in genres, episodes and similar titles when they arrive.
   */
  const showDetail = useCallback((target: TitleTarget, seed?: TitleSeed) => {
    const opened = { key: titleKey(target), season: 1 };
    openDetailRef.current = opened;
    const isCurrent = () => openDetailRef.current === opened;

    const known = getLoadedDetails(opened.key);
    const placeholder: TitleDetails = {
      id: target.id,
      title: "Loading...",
      overview: "",
      posterPath: null,
      backdropPath: null,
      releaseDate: "",
      rating: 0,
      mediaType: target.mediaType,
      anilistId: target.anilistId,
    };

    setDetailMovie(known ?? seed ?? placeholder);
    setDetailData(known ?? null);
    setDetailSeason(1);
    setIsLoadingDetail(!known && !seed);
    if (known) return;

    // Safety net: never trap the modal behind the spinner
    window.setTimeout(() => {
      if (isCurrent()) setIsLoadingDetail(false);
    }, 6000);

    loadTitleDetails(target, seed, (details) => {
      if (!isCurrent()) return;
      setDetailMovie(details);
      setDetailData(details);
      setIsLoadingDetail(false);
    }).catch(() => {
      if (!isCurrent()) return;
      // Keep whatever the card knew; Play still works without the extras.
      const base = seed ?? { ...placeholder, title: "Title unavailable" };
      setDetailMovie(base);
      setDetailData({ ...base, seasonDetails: [] });
      setIsLoadingDetail(false);
    });
  }, []);

  const hideDetail = useCallback(() => {
    openDetailRef.current = null;
    setDetailMovie(null);
    setDetailData(null);
    setIsLoadingDetail(false);
  }, []);

  // Follow the address bar: shared links, refresh, and back/forward.
  useEffect(() => {
    const { pathname: path, search } = window.location;
    const catalogue = categories.flatMap((category) => category.movies);
    const findSeed = (key: string) =>
      getSeed(key) ?? catalogue.find((movie) => titleKey(movie) === key);

    if (path.startsWith("/watch/")) {
      if (openDetailRef.current) hideDetail();
      const playback = parseWatchPath(path, search) ?? initialPlayback;
      if (!playback || playingKeyRef.current === titleKey(playback)) return;
      startPlayback(playback, findSeed(titleKey(playback)));
      return;
    }

    playingKeyRef.current = null;
    setIsPlayerOpen(false);

    let target = parseTitlePath(path);
    if (!target) {
      if (openDetailRef.current) hideDetail();
      return;
    }
    if (openDetailRef.current?.key === titleKey(target)) return;

    let seed = findSeed(titleKey(target));

    // Old shared links used /title/tv/<AniList id> for anime.
    if (!seed && initialDetail && !target.anilistId) {
      const { id } = target;
      const anime = catalogue.find((movie) => movie.anilistId === id);
      if (anime) {
        seed = anime;
        target = { id, mediaType: "tv", anilistId: id };
      }
    }

    showDetail(target, seed);
  }, [
    pathname,
    categories,
    initialDetail,
    initialPlayback,
    showDetail,
    hideDetail,
    startPlayback,
  ]);

  // Keep the address in step with the season, episode and source pickers.
  useEffect(() => {
    if (!isWatchRoute || !isPlayerOpen) return;
    const { pathname: path, search } = window.location;
    const shown = parseWatchPath(path, search);
    const playing = titleKey({
      id: selectedMovieId,
      mediaType: selectedMediaType,
      anilistId: selectedAnilistId ?? undefined,
    });
    // Mid back/forward the address already names the next title: leave it be.
    if (!shown || titleKey(shown) !== playing) return;

    const nextPath = buildWatchPath(
      selectedMediaType,
      selectedMovieId,
      season,
      episode,
      selectedSource,
      selectedAnilistId ?? undefined,
      animeSourceMode,
    );
    if (nextPath !== `${path}${search}`) {
      window.history.replaceState(null, "", nextPath);
    }
  }, [
    isWatchRoute,
    isPlayerOpen,
    selectedMediaType,
    selectedMovieId,
    season,
    episode,
    selectedSource,
    selectedAnilistId,
    animeSourceMode,
  ]);

  // Name the browser tab after whatever is open.
  const openTitle = isPlayerOpen
    ? (selectedSportsChannel ?? selectedMovieDetails)
    : detailMovie;
  const openName =
    openTitle && openTitle.title !== "Loading..."
      ? pageTitle(openTitle.title, openTitle.releaseDate)
      : null;
  useEffect(() => {
    if (!openName) return;
    document.title = openName;
    return () => {
      document.title = SITE_TITLE;
    };
  }, [openName]);

  // Season and episode counts for the player
  useEffect(() => {
    if (!isPlayerOpen || selectedSportsChannel) return;
    let isActive = true;

    async function fetchDetails() {
      // Anime are keyed by AniList id, but this endpoint is TMDB-namespace.
      // Asking TMDB for an AniList id resolves a different title (or 404s),
      // so an anime must be looked up by its TMDB fallback id instead.
      const isAnime = selectedAnilistId !== null;
      const tmdbId = isAnime ? animeTmdbFallbackForSelection?.id : selectedMovieId;
      const tmdbMediaType = isAnime
        ? animeTmdbFallbackForSelection?.mediaType
        : selectedMediaType;

      // No TMDB equivalent for this anime — the /api/anime detail already
      // carries the episode count, so there is nothing to fetch.
      if (isAnime && !tmdbId) return;

      try {
        const response = await fetch(
          `/api/movies/details?id=${tmdbId}&type=${tmdbMediaType}`,
        );
        if (response.ok) {
          const data = await response.json();
          if (isActive) setSelectedMovieDetails(data);
        }
      } catch (error) {
        console.error("Failed to fetch details:", error);
      }
    }
    fetchDetails();
    return () => {
      isActive = false;
    };
  }, [
    isPlayerOpen,
    selectedSportsChannel,
    selectedMovieId,
    selectedMediaType,
    selectedAnilistId,
    animeTmdbFallbackForSelection,
  ]);

  useEffect(() => {
    if (activeSection === "sports") {
      setIsSportsLoading(true);
      fetch("/api/sports")
        .then((res) => res.json())
        .then((data) => {
          if (data.success) {
            setSportsChannels(data.channels || []);
            setSportsSchedule(data.schedule || {});
          }
        })
        .catch((err) => console.error("Failed to load sports data:", err))
        .finally(() => setIsSportsLoading(false));
    }
  }, [activeSection]);

  const embedUrl = useMemo(
    () => {
      if (selectedSportsChannel) {
        // If the channel has a custom non-dlhd embedUrl (like youtube), use it directly
        if (selectedSportsChannel.embedUrl && !selectedSportsChannel.embedUrl.includes("dlhd.st")) {
          return selectedSportsChannel.embedUrl;
        }
        // Build the sports embed URL dynamically based on the selected server source and channel id
        const channelId = selectedSportsChannel.id || selectedSportsChannel.channel_id;
        return `https://dlhd.st/${selectedSportsSource}/stream-${channelId}.php`;
      }
      return buildEmbedUrl(
        selectedMediaType,
        selectedMovieId,
        season,
        episode,
        selectedSource,
        resumeAt,
        selectedAnilistId ?? undefined,
        animeTmdbFallbackForSelection ?? undefined,
        animeSourceMode,
      );
    },
    [selectedMediaType, selectedMovieId, season, episode, selectedSource, selectedSportsChannel, selectedSportsSource, resumeAt, selectedAnilistId, animeTmdbFallbackForSelection, animeSourceMode],
  );

  // Which sources the ad/redirect guard applies to right now.
  const currentSourceSupportsAdGuard = Boolean(
    EMBED_SOURCES.find((s) => s.id === selectedSource)?.blockAds,
  );
  const adGuardSandbox =
    isAdGuardOn && !selectedSportsChannel && currentSourceSupportsAdGuard
      ? ADGUARD_SANDBOX
      : undefined;

  const heroList = useMemo(() => {
    const mixed = mixDesiTitles(categories, activeSection);
    if (mixed.length >= 3) return mixed;

    const pool =
      activeSection === "my-list"
        ? myList
        : activeSection === "categories"
          ? ((selectedCategoryKey
            ? categories.find((c) => c.key === selectedCategoryKey)?.movies
            : categories[0]?.movies) ?? [])
          : activeSection === "home"
            ? categories.flatMap((c) => c.movies)
            : activeSection === "tv"
              ? categories
                .filter((c) => c.mediaType === "tv")
                .flatMap((c) => c.movies)
              : activeSection === "movies"
                ? categories
                  .filter((c) => c.mediaType === "movie")
                  .flatMap((c) => c.movies)
                : activeSection === "anime"
                  ? (() => {
                      const anime = categories
                        .filter((c) => c.key.startsWith("anime-"))
                        .flatMap((c) => c.movies)
                        .filter((m) => m.anilistId);
                      return anime.length > 0
                        ? anime
                        : categories.flatMap((c) => c.movies);
                    })()
                  : categories
                    .filter((c) =>
                      ["new-movies", "new-tv", "upcoming", "trending"].includes(
                        c.key,
                      ),
                    )
                    .flatMap((c) => c.movies);

    const withBackdrop = pool.filter((m) => m.backdropPath || m.posterPath);
    const seen = new Set<string>();
    return withBackdrop
      .filter((m) => {
        const key = `${m.mediaType}-${m.id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 6);
  }, [categories, activeSection, myList, selectedCategoryKey]);

  const heroMovie = heroList[heroIndex % Math.max(heroList.length, 1)];

  /** Where the banner title really comes from: its rank today, or its row. */
  const heroLabel = useMemo(() => {
    if (!heroMovie) return null;
    const key = titleKey(heroMovie);
    const isShow = heroMovie.mediaType === "tv";
    const position = (row?: CategoryWithMovies) =>
      row?.movies.findIndex((movie) => titleKey(movie) === key) ?? -1;

    const rank = position(
      categories.find((c) => c.key === (isShow ? "top-10-tv" : "top-10-movies")),
    );
    if (rank >= 0)
      return {
        isTop10: true,
        text: `#${rank + 1} in ${isShow ? "shows" : "movies"} today`,
      };
    if (activeSection === "my-list") return { isTop10: false, text: "My List" };
    const row = categories.find((c) => position(c) >= 0);
    return row ? { isTop10: false, text: row.label } : null;
  }, [heroMovie, categories, activeSection]);

  const heroGenres = useMemo<string[]>(() => {
    if (!heroMovie) return [];
    if ("genres" in heroMovie && heroMovie.genres?.length)
      return heroMovie.genres.slice(0, 2);
    const genreIds = "genreIds" in heroMovie ? heroMovie.genreIds ?? [] : [];
    return genreIds
      .map((id) => GENRE_NAMES[id])
      .filter((name): name is string => Boolean(name))
      .slice(0, 2);
  }, [heroMovie]);

  useEffect(() => {
    setHeroIndex(0);
  }, [activeSection, selectedCategoryKey]);

  useEffect(() => {
    if (
      isHeroPaused ||
      isPlayerOpen ||
      isTrailerPlaying ||
      heroList.length < 2 ||
      activeSection === "sports"
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % heroList.length);
    }, 9000);
    return () => window.clearInterval(timer);
  }, [
    isHeroPaused,
    isPlayerOpen,
    isTrailerPlaying,
    heroList.length,
    activeSection,
    // Give every title its full time, also after picking one by hand.
    heroIndex,
  ]);

  function closeSearch() {
    setSearchQuery("");
    setIsSearchOpen(false);
  }

  function goToSection(section: SectionKey) {
    setActiveSection(section);
    closeSearch();
    closePlayer();
    setSelectedGenre(null);
    setIsMobileMenuOpen(false);
    setIsMoreOpen(false);
    if (section === "categories") {
      setSelectedCategoryKey((prev) => prev ?? categories[0]?.key ?? null);
    } else {
      setSelectedCategoryKey(null);
    }
  }

  useEffect(() => {
    if (!isSearchOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setSearchQuery("");
      setIsSearchOpen(false);
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isSearchOpen]);

  useEffect(() => {
    if (!isMoreOpen) return;

    function handlePointerDown(event: MouseEvent | TouchEvent) {
      const target = event.target as Node | null;
      if (target && moreNavRef.current?.contains(target)) return;
      setIsMoreOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsMoreOpen(false);
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMoreOpen]);

  /** Titles already loaded on the page, so typing shows something at once. */
  function searchLoadedTitles(query: string): SearchResult[] {
    const wanted = normalizeSearchText(query);
    if (!wanted) return [];
    const words = wanted.split(" ");
    const found = new Map<string, { movie: SearchResult; rank: number }>();
    for (const movie of categories.flatMap((category) => category.movies)) {
      // The live search returns anime under their TMDB ids; skip duplicates.
      if (movie.anilistId) continue;
      const title = normalizeSearchText(movie.title);
      const titleWords = title.split(" ");
      if (!words.every((w) => titleWords.some((t) => t.startsWith(w)))) continue;
      const rank = title === wanted ? 0 : title.startsWith(wanted) ? 1 : 2;
      found.set(titleKey(movie), { movie, rank });
    }
    return Array.from(found.values())
      .sort((a, b) => a.rank - b.rank)
      .map(({ movie }) => movie)
      .slice(0, 8);
  }

  function handleSearch(q: string) {
    setSearchQuery(q);
    const trimmed = q.trim();
    const isNumeric = /^\d+$/.test(trimmed);

    // Whatever was on its way is for an older query.
    if (searchDebounceTimerRef.current) {
      clearTimeout(searchDebounceTimerRef.current);
    }
    searchAbortControllerRef.current?.abort();

    if (!isNumeric && trimmed.length < 2) {
      setSearchResults([]);
      setIsSearchLoading(false);
      return;
    }

    const cacheKey = `${trimmed.toLowerCase()}:${language}`;
    const cached = searchClientCacheRef.current.get(cacheKey);
    if (cached) {
      setSearchResults(cached);
      setIsSearchLoading(false);
      return;
    }

    const loadedMatches = isNumeric ? [] : searchLoadedTitles(trimmed);
    setSearchResults(loadedMatches);
    setIsSearchLoading(true);

    searchDebounceTimerRef.current = setTimeout(async () => {
      const controller = new AbortController();
      searchAbortControllerRef.current = controller;

      try {
        const response = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}&type=all&lang=${language}`,
          { signal: controller.signal }
        );
        if (!response.ok) {
          if (!controller.signal.aborted) setIsSearchLoading(false);
          return;
        }
        const data = await response.json();

        if (!controller.signal.aborted && data.results) {
          const results = mergeResults(loadedMatches, data.results);
          searchClientCacheRef.current.set(cacheKey, results);
          setSearchResults(results);
          setIsSearchLoading(false);
        }
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          console.error("Search fetch failed:", err);
          setIsSearchLoading(false);
        }
      }
    }, 200);
  }

  // Show the controls again whenever the player (re)opens.
  useEffect(() => {
    if (isPlayerOpen) setIsPlayerChromeHidden(false);
  }, [isPlayerOpen]);

  function closePlayer() {
    setIsPlayerOpen(false);
    setIsPlayerChromeHidden(false);
    setSelectedSportsChannel(null);
    if (window.location.pathname.startsWith("/watch/")) {
      playingKeyRef.current = null;
      window.history.pushState(null, "", "/");
    }
  }

  // Back arrow inside the player: return to the previous step instead of
  // always forcing a redirect home. Falls back to home when there is no
  // in-app history to go back to.
  function handlePlayerBack() {
    if (isWatchRoute && window.history.length > 1) router.back();
    else closePlayer();
  }

  function selectEpisode(nextSeason: number, nextEpisode: number) {
    setSeason(nextSeason);
    setEpisode(nextEpisode);
    setResumeAt(
      storedPosition(selectedMediaType, selectedMovieId, nextSeason, nextEpisode),
    );
    setWatchHistory((prev) =>
      setHistoryEpisode(
        prev,
        {
          id: selectedMovieId,
          mediaType: selectedMediaType,
          anilistId: selectedAnilistId ?? undefined,
        },
        nextSeason,
        nextEpisode,
      ),
    );
  }

  function playSports(channel: any) {
    setSelectedSportsChannel(channel);
    setIsPlayerOpen(true);
    scrollToTop();
  }

  function enterFullscreen() {
    const iframe = document.getElementById("player-iframe");
    if (iframe) {
      try {
        if (iframe.requestFullscreen) {
          iframe.requestFullscreen();
        } else if ((iframe as any).webkitRequestFullscreen) {
          (iframe as any).webkitRequestFullscreen();
        } else if ((iframe as any).mozRequestFullScreen) {
          (iframe as any).mozRequestFullScreen();
        } else if ((iframe as any).msRequestFullscreen) {
          (iframe as any).msRequestFullscreen();
        }
      } catch (e) {
        console.error("Fullscreen request failed:", e);
      }
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  function closeDetail() {
    hideDetail();
    if (window.location.pathname.startsWith("/title/")) {
      window.history.pushState(null, "", "/");
    }
  }

  /** The episode a show was left at, or null if it hasn't been started. */
  function savedEpisode(movie: TitleSeed) {
    const key = titleKey(movie);
    const entry = watchHistory.find((item) => titleKey(item) === key);
    return entry?.mediaType === "tv"
      ? resumeEpisode(entry, watchPositions)
      : null;
  }

  function playMovie(
    movie: TitleSeed,
    options?: { season?: number; episode?: number; sourceId?: string },
  ) {
    const { id, mediaType, anilistId } = movie;
    const { season, episode } = options?.episode
      ? { season: options.season ?? 1, episode: options.episode }
      : (savedEpisode(movie) ?? { season: 1, episode: 1 });
    let sourceId = options?.sourceId ?? selectedSource;
    if (sourceId === "vidy_anime") sourceId = "vidy";

    rememberSeed(movie);
    startPlayback(
      { id, mediaType, anilistId, season, episode, sourceId },
      movie,
    );
    hideDetail();
    scrollToTop();

    // Update watch history
    setWatchHistory((prev) => addToHistory(prev, movie, season, episode));

    window.history.pushState(
      null,
      "",
      buildWatchPath(mediaType, id, season, episode, sourceId, anilistId),
    );
  }

  function openDetail(movie: TitleSeed) {
    rememberSeed(movie);
    showDetail(movie, movie);

    // Changing only the address keeps the page in place. A router.push would
    // make the server rebuild the whole page before anything could appear.
    window.history.pushState(null, "", titlePath(movie));
  }

  async function changeDetailSeason(season: number) {
    const opened = openDetailRef.current;
    if (!opened || !detailMovie) return;
    opened.season = season;
    setDetailSeason(season);
    setDetailData((prev) => prev && { ...prev, seasonDetails: undefined });

    const episodes = await fetchSeason(detailMovie.id, season).catch(() => []);
    if (openDetailRef.current !== opened || opened.season !== season) return;
    setDetailData((prev) => prev && { ...prev, seasonDetails: episodes });
  }

  const savedDetailEpisode = detailMovie && savedEpisode(detailMovie);
  const resumeLabel =
    detailMovie && savedDetailEpisode
      ? detailMovie.anilistId
        ? `Resume episode ${savedDetailEpisode.episode}`
        : `Resume S${savedDetailEpisode.season} E${savedDetailEpisode.episode}`
      : null;

  /** Genre names from the full details, or from the card until they load. */
  const detailGenres = useMemo<string[]>(() => {
    const names = detailData?.genres;
    if (names?.length) return names;
    const ids =
      detailMovie && "genreIds" in detailMovie ? detailMovie.genreIds ?? [] : [];
    return ids.map((id) => GENRE_NAMES[id]).filter(Boolean);
  }, [detailData, detailMovie]);

  const filteredCategories = useMemo(() => {
    let base = categories;
    if (activeSection === "sports") return [];
    if (activeSection === "my-list")
      return [
        {
          key: "my-list",
          label: "My List",
          movies: myList,
          mediaType: "movie",
        },
      ];
    if (activeSection === "categories") {
      if (!selectedCategoryKey) return categories;
      return categories.filter((c) => c.key === selectedCategoryKey);
    }
    if (activeSection === "tv")
      base = categories.filter((c) => c.mediaType === "tv");
    else if (activeSection === "movies")
      base = categories.filter((c) => c.mediaType === "movie");
    else if (activeSection === "anime")
      base = categories
        .filter((category) => category.key.startsWith("anime-"))
        .map((category) => ({
          ...category,
          movies: category.movies.filter((m) => m.anilistId),
        }))
        .filter((c) => c.movies.length > 0);
    if (activeSection === "anime" && base.length === 0) {
      base = [
        {
          key: "anime",
          label: "Anime",
          mediaType: "movie" as const,
          movies: [],
        },
      ];
    }
    else if (activeSection === "new-popular")
      base = categories.filter((c) =>
        ["new-movies", "new-tv", "upcoming", "trending"].includes(c.key),
      );

    if (selectedGenre) {
      return base
        .map((category) => ({
          ...category,
          movies: category.movies.filter((m) =>
            m.genreIds?.includes(Number(selectedGenre)),
          ),
        }))
        .filter((c) => c.movies.length > 0);
    }

    return base;
  }, [categories, activeSection, myList, selectedGenre, selectedCategoryKey]);

  function toggleMyList(movie: MovieSummary | SearchResult) {
    setMyList((prev) => {
      const exists = prev.some(
        (m) => m.id === movie.id && m.mediaType === movie.mediaType,
      );
      return exists
        ? prev.filter(
          (m) => !(m.id === movie.id && m.mediaType === movie.mediaType),
        )
        : [movie, ...prev];
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  function isInMyList(movie: MovieSummary | SearchResult) {
    return myList.some(
      (m) => m.id === movie.id && m.mediaType === movie.mediaType,
    );
  }

  /** How many episodes the player should offer for the current title. */
  const episodeCount = useMemo(() => {
    if (selectedAnilistId) {
      // The watch route never loads the detail modal, so the episode count
      // for anime comes from the /api/anime lookup instead.
      const animeEpisodes =
        animeEpisodeCount ?? (detailData as any)?.episodes;
      if (typeof animeEpisodes === "number" && animeEpisodes > 0) {
        return animeEpisodes;
      }
      return 20;
    }
    return (
      selectedMovieDetails?.seasons?.find((s) => s.seasonNumber === season)
        ?.episodeCount || 20
    );
  }, [
    selectedAnilistId,
    animeEpisodeCount,
    detailData,
    selectedMovieDetails,
    season,
  ]);

  return (
    <div className="relative min-h-screen overflow-x-clip">
      {showIntroPopup && (
        <div className="pointer-events-none fixed bottom-4 left-4 z-[200] sm:bottom-6 sm:left-6">
          <div className="rounded-xl border border-white/10 bg-ink-950/60 px-4 py-2.5 text-left shadow-2xl backdrop-blur-xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand sm:text-sm">
              desi media
            </p>
            <p className="mt-1 text-[9px] uppercase tracking-[0.26em] text-white/60 sm:text-[10px]">
              made by vaibhav ghoshi
            </p>
          </div>
        </div>
      )}

      {/* Navbar — fully transparent, stays transparent while scrolling */}
      <nav className="fixed inset-x-0 top-0 z-[100]">
        <div className="flex w-full items-center justify-between gap-3 px-4 pt-4 sm:px-6 md:px-10 lg:px-14">
          {/* Logo */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => goToSection("home")}
              aria-label="DesiMovies home"
              className="relative shrink-0 select-none drop-shadow-[0_4px_18px_rgba(0,0,0,0.55)]"
            >
              <Image
                src="/desimovies-logo.png"
                alt="DesiMovies"
                width={200}
                height={68}
                priority
                className="h-9 w-auto sm:h-10 lg:h-12"
              />
            </button>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Desktop pill nav */}
            <div className="hidden items-center gap-0.5 rounded-full border border-frost/20 bg-ink-900/75 p-1.5 shadow-[0_18px_55px_rgba(2,8,18,0.6)] backdrop-blur-2xl md:flex">
              {PRIMARY_NAV.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.key;
                return (
                  <button
                    key={item.key}
                    onClick={() => goToSection(item.key)}
                    className={`flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-medium transition-all duration-300 ${
                      isActive
                        ? "bg-frost/20 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
                        : "text-ink-300 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    <Icon className="h-[15px] w-[15px]" strokeWidth={2} />
                    {item.label}
                  </button>
                );
              })}

              {/* More sections */}
              <div className="relative" ref={moreNavRef}>
                <button
                  onClick={() => setIsMoreOpen((prev) => !prev)}
                  aria-label="More sections"
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                    isMoreOpen || MORE_NAV.some((item) => item.key === activeSection)
                      ? "bg-frost/20 text-white"
                      : "text-ink-300 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
                {isMoreOpen && (
                  <>
                    <div className="absolute right-0 top-[calc(100%+14px)] w-56 overflow-hidden rounded-2xl border border-white/10 bg-ink-950/95 p-1.5 shadow-[0_25px_70px_rgba(0,0,0,0.85)] backdrop-blur-2xl">
                      {MORE_NAV.map((item) => (
                        <button
                          key={item.key}
                          onClick={() => goToSection(item.key)}
                          className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[13px] font-medium transition-colors ${
                            activeSection === item.key
                              ? "bg-white/[0.08] text-white"
                              : "text-ink-300 hover:bg-white/5 hover:text-white"
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            {item.label}
                            {item.key === "sports" && (
                              <span className="rounded bg-red-600 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-white">
                                Live
                              </span>
                            )}
                          </span>
                          {item.key === "my-list" && myList.length > 0 && (
                            <span className="rounded-full bg-frost px-1.5 py-0.5 text-[9px] font-bold text-ink-950">
                              {myList.length}
                            </span>
                          )}
                        </button>
                      ))}
                      <div className="mt-1 border-t border-white/10">
                        <SnowControl />
                      </div>
                    </div>
                  </>
                )}
              </div>

              <span className="mx-1.5 h-6 w-px bg-white/10" />

              {/* Search */}
              <div
                className={`flex items-center rounded-full transition-all duration-300 ${
                  isSearchOpen ? "bg-white/[0.07] pl-3" : ""
                }`}
              >
                {isSearchOpen && (
                  <>
                    <SearchIcon className="h-4 w-4 shrink-0 text-ink-300" />
                    <input
                      autoFocus
                      type="text"
                      placeholder="Titles, genres, or TMDB ID"
                      className="w-40 bg-transparent px-2 py-2 text-[13px] text-white placeholder:text-ink-400 focus:outline-none lg:w-52"
                      value={searchQuery}
                      onChange={(e) => handleSearch(e.target.value)}
                    />
                  </>
                )}
                <button
                  onClick={() => {
                    setIsSearchOpen((prev) => !prev);
                    if (isSearchOpen) setSearchQuery("");
                  }}
                  aria-label={isSearchOpen ? "Close search" : "Search"}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-ink-100 transition-colors hover:bg-white/5 hover:text-white"
                >
                  {isSearchOpen ? (
                    <X className="h-4 w-4" />
                  ) : (
                    <SearchIcon className="h-[18px] w-[18px]" />
                  )}
                </button>
              </div>

              {/* My List */}
              <button
                onClick={() => goToSection("my-list")}
                aria-label={
                  myList.length > 0 ? `My List, ${myList.length} saved` : "My List"
                }
                title="My List"
                className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                  activeSection === "my-list"
                    ? "bg-frost/20 text-white"
                    : "text-ink-100 hover:bg-white/5 hover:text-white"
                }`}
              >
                <Bookmark className="h-[18px] w-[18px]" />
                {myList.length > 0 && (
                  <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-frost" />
                )}
              </button>
            </div>

            {/* Mobile actions */}
            <div className="flex items-center gap-1 md:hidden">
              <button
                onClick={() => {
                  setIsSearchOpen((prev) => !prev);
                  if (isSearchOpen) setSearchQuery("");
                }}
                aria-label={isSearchOpen ? "Close search" : "Search"}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-ink-950/50 text-ink-100 backdrop-blur-xl"
              >
                {isSearchOpen ? (
                  <X className="h-[18px] w-[18px]" />
                ) : (
                  <SearchIcon className="h-[18px] w-[18px]" />
                )}
              </button>
              <button
                onClick={() => setIsMobileMenuOpen(true)}
                aria-label="Open menu"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-ink-950/50 text-ink-100 backdrop-blur-xl"
              >
                <Menu className="h-[18px] w-[18px]" />
              </button>
            </div>
          </div>
        </div>

        {/* Mobile search bar */}
        {isSearchOpen && (
          <div className="px-4 pt-3 md:hidden">
            <input
              autoFocus
              type="text"
              placeholder="Titles, genres, or TMDB ID"
              className="w-full rounded-full border border-white/10 bg-ink-950/60 px-4 py-2.5 text-sm text-white placeholder:text-ink-400 backdrop-blur-xl focus:outline-none focus:ring-1 focus:ring-white/20"
              value={searchQuery}
              onChange={(e) => handleSearch(e.target.value)}
            />
          </div>
        )}
      </nav>

      {/* Mobile menu */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-[110] md:hidden">
          <div
            className="absolute inset-0 bg-ink-950/70 backdrop-blur-sm"
            onClick={() => setIsMobileMenuOpen(false)}
          />
          <div className="absolute right-3 top-3 w-[min(20rem,calc(100vw-1.5rem))] overflow-hidden rounded-3xl border border-white/10 bg-ink-950/95 p-2 shadow-[0_30px_80px_rgba(0,0,0,0.9)] backdrop-blur-2xl">
            <div className="flex items-center justify-between px-3 py-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-ink-400">
                Browse
              </span>
              <button
                onClick={() => setIsMobileMenuOpen(false)}
                aria-label="Close menu"
                className="flex h-8 w-8 items-center justify-center rounded-full text-ink-300 hover:bg-white/5 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-0.5">
              {[...PRIMARY_NAV, ...MORE_NAV].map((item) => {
                const Icon = "icon" in item ? item.icon : null;
                const isActive = activeSection === item.key;
                return (
                  <button
                    key={item.key}
                    onClick={() => goToSection(item.key)}
                    className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                      isActive
                        ? "bg-frost/20 text-white"
                        : "text-ink-300 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    {Icon ? (
                      <Icon className="h-4 w-4 shrink-0" />
                    ) : (
                      <span className="h-4 w-4 shrink-0" />
                    )}
                    <span className="flex-1">{item.label}</span>
                    {"key" in item && item.key === "sports" && (
                      <span className="rounded bg-red-600 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-white">
                        Live
                      </span>
                    )}
                    {item.key === "my-list" && myList.length > 0 && (
                      <span className="rounded-full bg-frost px-1.5 py-0.5 text-[9px] font-bold text-ink-950">
                        {myList.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 border-t border-white/10">
              <SnowControl />
            </div>
            <div className="border-t border-white/10 px-3 py-3">
              <p className="font-[var(--font-heading)] text-lg leading-none text-brand">
                DESI MOVIES
              </p>
              <p className="mt-1 text-[9px] uppercase tracking-[0.3em] text-white/40">
                made by vaibhav ghoshi
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Category chips */}
      {activeSection === "categories" && categoryNavItems.length > 0 && (
        <div className="fixed left-0 right-0 top-[76px] z-[90] px-4 md:px-10 lg:px-14">
          <div className="no-scrollbar overflow-x-auto pb-1">
            <div className="flex min-w-max items-center gap-2 rounded-full border border-white/[0.06] bg-ink-950/80 p-1.5 backdrop-blur-xl">
              {categoryNavItems.map((item) => {
                const isActive = selectedCategoryKey === item.key;
                return (
                  <button
                    key={item.key}
                    onClick={() => setSelectedCategoryKey(item.key)}
                    className={`rounded-full px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide transition-colors duration-300 ${
                      isActive
                        ? "bg-frost text-ink-950"
                        : "text-ink-300 hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}


      {/* Hero Banner / Player Overlay */}
      <section className="relative h-[70vh] min-h-[420px] w-full overflow-hidden pt-12 md:h-[85vh] md:pt-0">
        {/* Genre filter for Movies/TV */}
        {!isPlayerOpen &&
          (activeSection === "movies" || activeSection === "tv") && (
            <div className="absolute left-4 top-[78px] z-[45] md:left-12 lg:left-14">
              <div className="relative">
                <select
                  value={selectedGenre || ""}
                  onChange={(e) => setSelectedGenre(e.target.value || null)}
                  aria-label="Filter by genre"
                  className="appearance-none rounded-full border border-white/10 bg-ink-950/55 py-1.5 pl-3.5 pr-8 text-[11px] font-semibold uppercase tracking-wider text-white/85 backdrop-blur-xl transition-colors hover:border-white/30 focus:border-white/40 focus:outline-none"
                >
                  <option value="">All genres</option>
                  {GENRES.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-white/70">
                  <div className="h-0 w-0 border-l-[4px] border-r-[4px] border-t-[6px] border-l-transparent border-r-transparent border-t-white/70" />
                </div>
              </div>
            </div>
          )}
        {isPlayerOpen ? (
          <div
            data-lenis-prevent
            className="fixed inset-0 z-40 flex h-screen w-screen flex-col bg-ink-950 pt-16 md:pt-20"
          >
            <div className="relative flex-grow overflow-auto" style={{ WebkitOverflowScrolling: "touch" }}>
              {isResolvingAnime ? (
                <div className="absolute inset-0 flex items-center justify-center">
                  <Loader2
                    aria-label="Loading the player"
                    className="h-10 w-10 animate-spin text-frost"
                  />
                </div>
              ) : (
              <iframe
                id="player-iframe"
                // A fresh frame per source: changing src in place would add a
                // browser history entry and break the back button.
                key={`${adGuardSandbox ? "adguard" : "plain"}:${embedUrl}`}
                src={embedUrl}
                className="absolute inset-0 h-full w-full border-0"
                scrolling="no"
                allowFullScreen
                allow="encrypted-media; autoplay *; fullscreen *; picture-in-picture *"
                sandbox={adGuardSandbox}
                referrerPolicy="no-referrer"
                style={{ pointerEvents: "auto" }}
              />
              )}

              {/* Back: return to the previous step/page */}
              <button
                onClick={handlePlayerBack}
                className="absolute left-3 top-3 z-50 rounded-full bg-ink-950/60 p-2 text-white transition-all hover:scale-110 hover:bg-ink-950/80 md:left-8 md:top-8"
                title="Go back"
              >
                <ArrowLeft className="h-6 w-6" />
              </button>

              {/* Cross: hides the player controls without leaving the player */}
              {!isPlayerChromeHidden ? (
                <button
                  onClick={() => setIsPlayerChromeHidden(true)}
                  className="absolute right-3 top-3 z-50 rounded-full bg-ink-950/60 p-2 text-white transition-all hover:scale-110 hover:bg-ink-950/80 md:right-8 md:top-8"
                  title="Hide player controls"
                >
                  <X className="h-6 w-6" />
                </button>
              ) : (
                <button
                  onClick={() => setIsPlayerChromeHidden(false)}
                  className="absolute right-3 top-3 z-50 rounded-full bg-ink-950/60 p-2 text-white transition-all hover:scale-110 hover:bg-ink-950/80 md:right-8 md:top-8"
                  title="Show player controls"
                >
                  <SlidersHorizontal className="h-6 w-6" />
                </button>
              )}
            </div>

            <div
              className={`${isPlayerChromeHidden ? "hidden" : "flex"} flex-wrap items-center gap-4 border-t border-white/10 bg-ink-900 px-4 py-4 md:px-12`}
            >
              {selectedSportsChannel && (
                <div className="flex flex-wrap items-end gap-3">
                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">
                      Stream Server
                    </label>
                    <select
                      value={selectedSportsSource}
                      onChange={(e) => setSelectedSportsSource(e.target.value)}
                      className="cursor-pointer rounded-lg border border-white/10 bg-ink-850 px-3 py-1.5 text-sm text-ink-100 outline-none transition-colors focus:border-white/40"
                    >
                      <option value="watch">Server 1 (watch - Mobile OK)</option>
                      <option value="cast">Server 2 (cast - Mobile OK)</option>
                      <option value="stream">Server 3 (stream)</option>
                      <option value="player">Server 4 (player)</option>
                      <option value="plus">Server 5 (plus)</option>
                      <option value="casting">Server 6 (casting)</option>
                    </select>
                  </div>
                  <button
                    onClick={enterFullscreen}
                    className="inline-flex h-[38px] items-center gap-1.5 rounded-lg border border-white/10 bg-ink-850 px-4 text-xs font-semibold text-white transition-colors hover:bg-white/10"
                  >
                    Fullscreen ⛶
                  </button>
                  <a
                    href={embedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-[38px] items-center gap-1.5 rounded-lg bg-frost px-4 text-xs font-semibold text-ink-950 transition-colors hover:bg-frost-hi"
                  >
                    Open in New Tab ↗
                  </a>
                </div>
              )}

              {!selectedSportsChannel && (
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">
                    Source
                  </label>
                  <select
                    value={selectedSource}
                    onChange={(e) => {
                      const value = e.target.value;
                      setSelectedSource(value);
                      if (value === "vidy_anime") setAnimeSourceMode("anilist");
                      else if (value === "vidy") setAnimeSourceMode("tmdb");
                      setResumeAt(
                        storedPosition(
                          selectedMediaType,
                          selectedMovieId,
                          season,
                          episode,
                        ),
                      );
                    }}
                    className="cursor-pointer rounded-lg border border-white/10 bg-ink-850 px-3 py-1.5 text-sm text-ink-100 outline-none transition-colors focus:border-white/40"
                  >
                    {EMBED_SOURCES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                    {selectedAnilistId && (
                      <option value="vidy_anime">Anime (AniList)</option>
                    )}
                  </select>
                </div>
              )}

              {selectedMediaType === "tv" &&
                !selectedSportsChannel &&
                !(selectedAnilistId && animeSourceMode === "anilist") && (
                <>
                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">
                      Season
                    </label>
                    <select
                      value={season}
                      onChange={(e) => selectEpisode(Number(e.target.value), 1)}
                      className="cursor-pointer rounded-lg border border-white/10 bg-ink-850 px-3 py-1.5 text-sm text-ink-100 outline-none transition-colors focus:border-white/40"
                    >
                      {Array.from(
                        { length: selectedMovieDetails?.numberOfSeasons || 1 },
                        (_, i) => i + 1,
                      ).map((s) => (
                        <option key={s} value={s}>
                          Season {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">
                      Episode
                    </label>
                    <div className="flex items-center gap-2">
                      <select
                        value={episode}
                        onChange={(e) =>
                          selectEpisode(season, Number(e.target.value))
                        }
                        className="w-20 rounded-lg border border-white/10 bg-ink-850 px-2 py-1.5 text-sm text-ink-100 outline-none transition-colors focus:border-white/40 sm:w-24 sm:px-3"
                      >
                        {Array.from(
                          { length: episodeCount },
                          (_, i) => i + 1,
                        ).map((e) => (
                          <option key={e} value={e}>
                            Episode {e}
                          </option>
                        ))}
                      </select>
                      <div className="flex gap-1">
                        <button
                          onClick={() =>
                            selectEpisode(season, Math.max(1, episode - 1))
                          }
                          className="bg-ink-800 p-1.5 rounded hover:bg-ink-700 disabled:opacity-30"
                          disabled={episode <= 1}
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => {
                            if (episode < episodeCount)
                              selectEpisode(season, episode + 1);
                          }}
                          className="bg-ink-800 p-1.5 rounded hover:bg-ink-700 disabled:opacity-30"
                          disabled={episode >= episodeCount}
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {!selectedSportsChannel && (
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">
                    Ad Guard
                  </label>
                  <button
                    onClick={() => setIsAdGuardOn((v) => !v)}
                    disabled={!currentSourceSupportsAdGuard}
                    title={
                      currentSourceSupportsAdGuard
                        ? isAdGuardOn
                          ? "Blocking popup ads and page redirects — click to allow them"
                          : "Popup ads and redirects are allowed — click to block them"
                        : "This source detects sandboxed frames and refuses to play with the guard on"
                    }
                    className={`inline-flex h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-4 text-xs font-semibold transition-colors ${
                      !currentSourceSupportsAdGuard
                        ? "cursor-not-allowed border-white/5 bg-ink-900 text-ink-400"
                        : isAdGuardOn
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
                          : "border-white/10 bg-ink-850 text-ink-300 hover:bg-white/10"
                    }`}
                  >
                    {isAdGuardOn && currentSourceSupportsAdGuard ? (
                      <ShieldCheck className="h-4 w-4" />
                    ) : (
                      <ShieldOff className="h-4 w-4" />
                    )}
                    {currentSourceSupportsAdGuard
                      ? isAdGuardOn
                        ? "Guard On"
                        : "Guard Off"
                      : "Unsupported"}
                  </button>
                </div>
              )}

              <div className="w-full sm:ml-auto sm:w-auto">
                <p className="text-sm font-medium text-white truncate max-w-xs">
                  Playing: {selectedSportsChannel ? selectedSportsChannel.title : selectedMovieDetails?.title}
                </p>
                {selectedMediaType === "tv" && !selectedSportsChannel && (
                  <p className="text-xs text-ink-300">
                    S{season} E{episode}
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : (
          (activeSection === "sports" ? sportsHero : heroMovie) && (
            <>
              <div key={activeSection === "sports" ? "sports" : heroMovie.id} className="hero-art absolute inset-0 z-0">
                <Image
                  src={
                    activeSection === "sports"
                      ? sportsHero.backdropPath
                      : (backdropUrl(heroMovie.backdropPath) ||
                        posterUrl(heroMovie.posterPath)!)
                  }
                  alt={activeSection === "sports" ? sportsHero.title : heroMovie.title}
                  fill
                  className="object-cover object-[center_28%] animate-fade-in"
                  priority
                  unoptimized={String(
                    activeSection === "sports"
                      ? sportsHero.backdropPath
                      : backdropUrl(heroMovie.backdropPath) || posterUrl(heroMovie.posterPath),
                  ).startsWith("/")}
                />
                {activeSection !== "sports" && (
                  <HeroTrailer
                    target={heroMovie}
                    active={
                      !isHeroPaused &&
                      !detailMovie &&
                      !searchQuery &&
                      !isMobileMenuOpen
                    }
                    sound={isTrailerSoundOn}
                    onPlayingChange={setIsTrailerPlaying}
                    onFinished={() =>
                      setHeroIndex((prev) => (prev + 1) % heroList.length)
                    }
                  />
                )}
                {/* cinematic overlays */}
                <div className="absolute inset-0 z-10 bg-[linear-gradient(90deg,rgba(5,9,15,0.95)_0%,rgba(5,9,15,0.72)_34%,rgba(5,9,15,0.18)_64%,rgba(5,9,15,0)_100%)]" />
                <div className="absolute inset-0 z-10 bg-[linear-gradient(180deg,rgba(5,9,15,0.72)_0%,rgba(5,9,15,0)_24%,rgba(5,9,15,0)_60%,rgba(5,9,15,0.4)_100%)]" />
              </div>

              <div className="hero-frost" aria-hidden="true" />
              <div className="hero-mist" aria-hidden="true" />

              {/* z-36 lifts the copy over the snowfall (z-35) so flakes pass behind
                  it. This layer overlaps the first row, so only its content
                  takes clicks. */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[36] px-6 pb-16 md:px-10 md:pb-[14vh] lg:px-14">
                <div
                  key={`hero-copy-${activeSection === "sports" ? "sports" : heroMovie.id}`}
                  className="pointer-events-auto max-w-[560px] animate-banner-text"
                >
                  {activeSection === "sports" ? (
                    <>
                      <div className="mb-4 flex w-max items-center gap-2 rounded-full bg-red-600/90 px-3 py-1 text-[10px] font-black uppercase tracking-[0.18em] text-white shadow-lg">
                        <span className="h-1.5 w-1.5 animate-ping rounded-full bg-white" />
                        Live now
                      </div>
                      <h1 className="font-[var(--font-body)] text-[2.25rem] font-bold uppercase leading-none tracking-[-0.035em] hero-title md:text-[3.5rem]">
                        {sportsHero.title}
                      </h1>
                    </>
                  ) : (
                    <>
                      {heroLabel && (
                        <div className="mb-4 flex items-center gap-2.5 text-sm font-semibold text-white">
                          {heroLabel.isTop10 && (
                            <span className="flex h-6 w-6 flex-col items-center justify-center rounded-[3px] bg-frost text-[7px] font-extrabold leading-[0.92] tracking-[0.06em] text-ink-950">
                              <span>TOP</span>
                              <span className="text-[12px] tracking-[-0.02em]">10</span>
                            </span>
                          )}
                          <span className="text-white/95">{heroLabel.text}</span>
                        </div>
                      )}

                      <h1 className="font-[var(--font-body)] text-[2.25rem] font-bold uppercase leading-none tracking-[-0.035em] hero-title md:text-[3.5rem]">
                        {heroMovie.title}
                      </h1>

                      <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] font-medium text-white/85 sm:text-sm">
                        <span className="flex items-center gap-1.5 text-white">
                          <Star className="h-3.5 w-3.5 fill-frost text-frost" />
                          {heroMovie.rating ? heroMovie.rating.toFixed(1) : "N/A"}
                        </span>
                        <span className="text-white/30">•</span>
                        <span>{heroMovie.releaseDate?.slice(0, 4) || "TBA"}</span>
                        <span className="text-white/30">•</span>
                        <span>{heroMovie.mediaType === "tv" ? "Show" : "Movie"}</span>
                        {heroGenres.map((genre) => (
                          <span key={genre} className="flex items-center gap-2.5">
                            <span className="text-white/30">•</span>
                            <span>{genre}</span>
                          </span>
                        ))}
                      </div>

                      <p className="mt-4 line-clamp-3 max-w-xl text-sm leading-relaxed text-white/80 sm:text-[15px]">
                        {heroMovie.overview ||
                          "No synopsis available for this title yet."}
                      </p>
                    </>
                  )}

                  {activeSection === "sports" && (
                    <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] font-medium text-white/85">
                      <span className="font-extrabold text-frost">
                        {sportsHero.category}
                      </span>
                      <span className="text-white/30">•</span>
                      <span>{sportsHero.score}</span>
                    </div>
                  )}

                  <div className="mt-7 flex flex-wrap items-center gap-3">
                    <button
                      onClick={() => {
                        if (activeSection === "sports") {
                          playSports(sportsHero);
                        } else {
                          playMovie(heroMovie);
                        }
                      }}
                      className="flex items-center gap-2.5 rounded-[10px] bg-white px-6 py-3 text-sm font-bold text-ink-950 shadow-[0_10px_30px_rgba(0,0,0,0.35)] transition-all hover:scale-[1.03] hover:bg-white/90 sm:px-8"
                    >
                      <Play className="h-[18px] w-[18px] fill-ink-950" />
                      Play
                    </button>
                    {activeSection !== "sports" && (
                    <button
                      onClick={() => openDetail(heroMovie)}
                      className="flex items-center gap-2.5 rounded-[10px] border border-white/10 bg-white/[0.14] px-6 py-3 text-sm font-semibold text-white backdrop-blur-md transition-all hover:bg-white/[0.22] sm:px-8"
                    >
                      <Info className="h-[18px] w-[18px]" />
                      More info
                    </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Carousel controls */}
              {activeSection !== "sports" && heroList.length > 0 && (
                <div className="absolute bottom-6 right-4 z-20 flex items-center gap-4 sm:bottom-8 sm:right-6 md:right-12 lg:right-14">
                  <div className="flex items-center gap-0.5">
                    {heroList.map((movie, index) => (
                      <button
                        key={`${movie.mediaType}-${movie.id}-dot`}
                        onClick={() => setHeroIndex(index)}
                        aria-label={`Show featured title ${index + 1}`}
                        className={`hero-marker ${
                          index === heroIndex % heroList.length
                            ? "hero-marker--active"
                            : ""
                        }`}
                      />
                    ))}
                  </div>

                  {isTrailerPlaying && (
                    <button
                      onClick={() => setIsTrailerSoundOn((prev) => !prev)}
                      aria-label={
                        isTrailerSoundOn
                          ? "Turn trailer sound off"
                          : "Turn trailer sound on"
                      }
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-ink-950/35 text-white backdrop-blur-md transition-colors hover:border-white/50"
                    >
                      {isTrailerSoundOn ? (
                        <Volume2 className="h-4 w-4" />
                      ) : (
                        <VolumeX className="h-4 w-4" />
                      )}
                    </button>
                  )}

                  <button
                    onClick={() => setIsHeroPaused((prev) => !prev)}
                    aria-label={isHeroPaused ? "Resume slideshow" : "Pause slideshow"}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-ink-950/35 text-white backdrop-blur-md transition-colors hover:border-white/50"
                  >
                    {isHeroPaused ? (
                      <Play className="h-4 w-4 fill-white" />
                    ) : (
                      <Pause className="h-4 w-4 fill-white" />
                    )}
                  </button>
                </div>
              )}
            </>
          )
        )}
      </section>

      {/* Rows & Footer (Hidden when player is open for distraction-free viewing) */}
      {!isPlayerOpen && (
        <>
          <div className="relative z-30 -mt-10 space-y-2 pb-20 md:-mt-16">
            {/* Continue Watching Section (Only in Home) */}
            {activeSection === "home" && watchHistory.length > 0 && (
              <div className="scroll-row">
                <h2 className="row-heading">Continue Watching</h2>
                <div className="no-scrollbar flex gap-3 overflow-x-auto overflow-y-hidden px-6 py-4 md:px-10 lg:px-14">
                  {watchHistory.map((movie) => {
                    const { label, percent } = describeProgress(
                      movie,
                      watchPositions,
                    );
                    const image =
                      backdropUrl(movie.backdropPath) ||
                      posterUrl(movie.posterPath);
                    return (
                      <div
                        key={`continue-${titleKey(movie)}`}
                        className="continue-card group relative aspect-video w-[200px] flex-shrink-0 overflow-hidden rounded-[10px] border border-white/[0.06] bg-ink-900 transition-all duration-300 hover:z-40 hover:scale-[1.03] hover:border-white/25 md:w-[280px]"
                      >
                        <PosterImage
                          src={image}
                          title={movie.title}
                          fill
                          sizes="(max-width: 768px) 200px, 280px"
                          className="object-cover transition-transform duration-500 group-hover:scale-105"
                          unoptimized={String(image).startsWith("/")}
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[rgba(5,9,15,0.95)] via-[rgba(5,9,15,0.35)] to-transparent" />
                        <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
                          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-ink-950/70 text-white">
                            <Play className="h-4 w-4 fill-white" />
                          </span>
                        </div>
                        <div className="absolute inset-x-3 bottom-3">
                          <p className="truncate text-sm font-semibold text-white">
                            {movie.title}
                          </p>
                          <p className="mt-0.5 text-xs text-ink-300">{label}</p>
                          {percent > 0 && (
                            <div className="mt-2 h-[3px] overflow-hidden rounded-full bg-white/25">
                              <div
                                className="h-full rounded-full bg-frost"
                                style={{ width: `${percent}%` }}
                              />
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => playMovie(movie)}
                          aria-label={`Continue ${movie.title}, ${label}`}
                          className="absolute inset-0 z-[2] h-full w-full cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setWatchHistory((prev) =>
                              removeFromHistory(prev, movie),
                            )
                          }
                          aria-label={`Remove ${movie.title} from Continue Watching`}
                          title="Remove"
                          className="continue-card__remove"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeSection === "sports" && (
              <div className="space-y-6 px-6 md:px-10 lg:px-14">
                <div className="flex flex-col gap-4 border-b border-white/10 pb-4 md:flex-row md:items-end md:justify-between">
                  <div className="space-y-2">
                    <h2 className="flex items-center gap-2 text-[22px] font-semibold tracking-[-0.33px] text-ink-100">
                      Live Sports & TV
                      <span className="brand-chip px-2 py-1 text-[10px] uppercase tracking-[0.08em]">
                        Live
                      </span>
                    </h2>
                    <p className="text-sm text-ink-400">
                      {hasSportsSchedule
                        ? "Live events, today's schedule and TV channels."
                        : "Live sports TV channels."}
                    </p>
                  </div>

                  {/* Tabs: only worth showing when there is a schedule */}
                  {hasSportsSchedule && (
                  <div className="flex self-start rounded-full border border-white/[0.06] bg-ink-900 p-1">
                    <button
                      onClick={() => setSportsTab("channels")}
                      className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                        sportsTab === "channels"
                          ? "bg-white text-ink-950"
                          : "text-ink-300 hover:text-white"
                      }`}
                    >
                      TV Channels
                    </button>
                    <button
                      onClick={() => setSportsTab("schedule")}
                      className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                        sportsTab === "schedule"
                          ? "bg-white text-ink-950"
                          : "text-ink-300 hover:text-white"
                      }`}
                    >
                      Live Schedule
                    </button>
                  </div>
                  )}
                </div>

                {isSportsLoading ? (
                  <div className="flex h-64 items-center justify-center">
                    <div className="h-8 w-8 animate-spin rounded-full border-4 border-frost border-t-transparent" />
                  </div>
                ) : sportsTab === "channels" || !hasSportsSchedule ? (
                  /* Channels Grid */
                  sportsChannels.length === 0 ? (
                    <div className="text-center py-12 text-ink-300">No channels available at the moment.</div>
                  ) : (
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                      {sportsChannels.map((channel) => (
                        <div
                          key={channel.channel_id}
                          onClick={() =>
                            playSports({
                              id: channel.channel_id,
                              title: channel.channel_name,
                              embedUrl: `https://dlhd.st/stream/stream-${channel.channel_id}.php`,
                            })
                          }
                          className="group cursor-pointer rounded-xl border border-white/[0.06] bg-ink-900 p-4 text-center transition-all duration-300 hover:-translate-y-0.5 hover:border-white/25"
                        >
                          <div className="relative mx-auto mb-3 flex aspect-square w-14 items-center justify-center overflow-hidden rounded-[10px] border border-white/[0.06] bg-ink-950/40 p-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={getLogoUrl(channel.logo_url)}
                              alt={channel.channel_name}
                              className="max-h-full max-w-full object-contain"
                              onError={(e) => {
                                (e.target as HTMLImageElement).src =
                                  "https://images.unsplash.com/photo-1461896836934-ffe607ba8211?q=80&w=800";
                              }}
                            />
                          </div>
                          <h3 className="line-clamp-2 text-[13px] font-medium leading-snug text-ink-300 transition-colors group-hover:text-ink-100">
                            {channel.channel_name}
                          </h3>
                        </div>
                      ))}
                    </div>
                  )
                ) : (
                  /* Schedule Lists */
                    <div className="space-y-8">
                      {Object.keys(sportsSchedule).map((dayKey) => (
                        <div key={dayKey} className="space-y-4">
                          <h3 className="border-b border-white/[0.06] pb-2 text-[18px] font-semibold tracking-[-0.3px] text-ink-100">{dayKey}</h3>
                          
                          {Object.keys(sportsSchedule[dayKey]).map((categoryKey) => (
                            <div key={categoryKey} className="space-y-3 pl-2">
                              <h4 className="w-fit rounded-full bg-ink-850 px-3 py-1 text-xs font-semibold text-ink-300">
                                {categoryKey}
                              </h4>
                              
                              <div className="space-y-2">
                                {sportsSchedule[dayKey][categoryKey].map((event: any, idx: number) => (
                                  <div
                                    key={`${event.event}-${idx}`}
                                    className="flex flex-col gap-4 rounded-xl border border-white/[0.06] bg-ink-900 p-4 transition-colors hover:border-white/20 sm:flex-row sm:items-center sm:justify-between"
                                  >
                                    <div className="space-y-1">
                                      <span className="inline-block rounded bg-frost/15 px-2 py-0.5 text-[10px] font-bold text-frost">
                                        {event.time} GMT
                                      </span>
                                      <h5 className="text-sm font-semibold text-ink-100 sm:text-base">{event.event}</h5>
                                    </div>
                                    
                                    {/* Event Channels Badges */}
                                    <div className="flex flex-wrap gap-2">
                                      {event.channels?.map((chan: any) => (
                                        <button
                                          key={chan.channel_id}
                                          onClick={() =>
                                            playSports({
                                              id: chan.channel_id,
                                              title: `${event.event} (${chan.channel_name})`,
                                              embedUrl: `https://dlhd.st/stream/stream-${chan.channel_id}.php`,
                                            })
                                          }
                                          className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-ink-300 transition-all hover:border-white/30 hover:bg-white/10 hover:text-white"
                                        >
                                          <img
                                            src={getLogoUrl(chan.logo_url)}
                                            alt={chan.channel_name}
                                            className="h-4 w-4 object-contain rounded-sm"
                                            onError={(e) => {
                                              (e.target as HTMLImageElement).src =
                                                "https://images.unsplash.com/photo-1461896836934-ffe607ba8211?q=80&w=800";
                                            }}
                                          />
                                          {chan.channel_name}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                )}
              </div>
            )}

            {filteredCategories.flatMap((category, index) => {
              // Filtered by genre it is no longer the top 10, so no numbers.
              const isTop10 =
                category.key.startsWith("top-10") && !selectedGenre;
              const row = (
                <MovieRow
                  key={category.key}
                  title={category.label}
                  movies={category.movies}
                  isTop10={isTop10}
                  className={
                    category.key === "christmas" ? "scroll-row--winter" : undefined
                  }
                  onOpen={openDetail}
                  onToggleList={toggleMyList}
                  isInList={isInMyList}
                />
              );
              return index === 2 ? [row, <NativeBanner key="ad" />] : [row];
            })}
          </div>

          {/* Footer */}
          <SnowScene />
          <footer className="snow-footer relative px-6 pb-12 pt-2 md:px-10 lg:px-14">
            <div className="mb-8 flex items-center gap-3">
              <span className="font-[var(--font-heading)] text-3xl leading-none tracking-tighter text-brand">
                D
              </span>
              <span className="text-[11px] uppercase tracking-[0.26em] text-ink-400">
                Desi Movies
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-[13px] text-ink-300">
              {[
                { href: "/help", label: "Get help" },
                { href: "/legal/terms", label: "Terms" },
                { href: "/legal/privacy", label: "Privacy" },
                { href: "/legal/dmca", label: "DMCA" },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-[4px] transition-colors duration-200 hover:text-white"
                >
                  {item.label}
                </Link>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <p className="text-[11px] text-ink-400">
                © 2026 DesiMovies. All rights reserved.
              </p>
              <p className="flex items-center gap-1.5 text-[11px] text-sky-200/70">
                <Snowflake className="h-3 w-3" aria-hidden="true" />
                Happy holidays from the DesiMovies crew
              </p>
            </div>
          </footer>
        </>
      )}

      {/* Search Results Overlay */}
      {searchQuery && (
        <div
          data-lenis-prevent
          className="fixed inset-0 z-[60] overflow-y-auto bg-ink-950"
        >
          {/* The navbar above holds the only search box; this shades results
              as they scroll beneath it. */}
          <div className="pointer-events-none sticky top-0 z-10 h-32 bg-gradient-to-b from-ink-950 via-ink-950/90 to-transparent md:h-24" />

          <div className="px-6 pb-20 pt-2 md:px-10 lg:px-14">
            <h2 className="mb-6 text-[22px] font-semibold tracking-[-0.33px] text-ink-100">
              Showing results for{" "}
              <span className="text-ink-300">&quot;{searchQuery}&quot;</span>
              {isSearchLoading && searchResults.length > 0 && (
                <Loader2
                  aria-label="Finding more"
                  className="ml-3 inline h-5 w-5 animate-spin text-frost"
                />
              )}
            </h2>

            {isSearchLoading && searchResults.length === 0 ? (
              <div className="col-span-full py-20 flex flex-col items-center justify-center text-center">
                <Loader2 className="h-10 w-10 animate-spin text-frost mb-4" />
                <p className="text-lg font-medium text-ink-300">
                  Searching movies &amp; TV shows...
                </p>
              </div>
            ) : searchResults.length > 0 ? (
              <div className="card-grid grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 sm:gap-4 md:grid-cols-6 lg:grid-cols-8">
                {searchResults.map((movie) => (
                  <MovieCard
                    key={titleKey(movie)}
                    movie={movie}
                    onOpen={(item) => {
                      playMovie(item);
                      closeSearch();
                    }}
                  />
                ))}
              </div>
            ) : (
              <div className="col-span-full py-20 text-center">
                <SearchIcon className="h-16 w-16 text-ink-700 mx-auto mb-4" />
                <p className="text-xl text-ink-400 font-medium">
                  No results found for &quot;{searchQuery}&quot;
                </p>
                <p className="text-sm text-ink-400 mt-2">
                  Try checking your spelling or searching for a different
                  title.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {detailMovie && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center p-2 sm:p-4 md:p-8"
          onClick={closeDetail}
        >
          {/* Backdrop blur */}
          <div className="absolute inset-0 bg-ink-950/70 backdrop-blur-md" />

          {/* Modal Card */}
          <div
            key={`${detailMovie.mediaType}-${detailMovie.id}`}
            data-lenis-prevent
            className="relative z-10 max-h-[92vh] w-full max-w-[860px] overflow-y-auto rounded-2xl border border-white/[0.06] bg-ink-900 shadow-[0_40px_120px_rgba(0,0,0,0.85)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Backdrop image header */}
            <div className="relative h-52 w-full overflow-hidden sm:h-64 md:h-80">
              {/* The card's poster is already downloaded: show it, blurred,
                  until the wide picture arrives. */}
              {posterUrl(detailMovie.posterPath) && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 scale-110 bg-cover bg-center opacity-60 blur-xl"
                  style={{
                    backgroundImage: `url("${posterUrl(detailMovie.posterPath)}")`,
                  }}
                />
              )}
              {backdropUrl((detailData ?? detailMovie).backdropPath) ||
                posterUrl((detailData ?? detailMovie).posterPath) ? (
                <Image
                  src={
                    backdropUrl((detailData ?? detailMovie).backdropPath) ||
                    posterUrl((detailData ?? detailMovie).posterPath)!
                  }
                  alt={(detailData ?? detailMovie).title}
                  fill
                  className="object-cover"
                  unoptimized={String(
                    backdropUrl((detailData ?? detailMovie).backdropPath) ||
                      posterUrl((detailData ?? detailMovie).posterPath),
                  ).startsWith("/")}
                />
              ) : (
                <div className="h-full w-full bg-ink-800 flex items-center justify-center">
                  <p className="text-ink-400 text-xl font-bold">
                    {detailMovie.title}
                  </p>
                </div>
              )}
              {/* Gradient over image */}
              <div className="absolute inset-0 bg-gradient-to-t from-ink-900 via-ink-900/40 to-transparent" />

              {/* Close button */}
              <button
                onClick={closeDetail}
                aria-label="Close"
                className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-ink-950/70 text-white backdrop-blur-md transition-colors hover:border-white/40"
              >
                <X className="h-5 w-5" />
              </button>

              {/* Title over image */}
              <div className="absolute bottom-4 left-5 right-5">
                <h2 className="text-[28px] font-bold leading-tight tracking-[-0.035em] text-white md:text-[34px]">
                  {(detailData ?? detailMovie).title}
                </h2>
              </div>
            </div>

            {/* Info section */}
            <div className="relative space-y-6 p-4 sm:p-6">
              {isLoadingDetail && (
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-ink-900/70 backdrop-blur-[2px]">
                  <div className="h-10 w-10 animate-spin rounded-full border-4 border-frost border-t-transparent" />
                </div>
              )}

              <div className="grid grid-cols-1 gap-8 md:grid-cols-[1fr_210px]">
                <div className="space-y-4">
                  {/* Meta row */}
                  <div className="flex flex-wrap items-center gap-3 text-[13px] text-ink-300">
                    {(detailData ?? detailMovie).rating > 0 && (
                      <span className="flex items-center gap-1.5 font-semibold text-ink-100">
                        <svg
                          viewBox="0 0 24 24"
                          className="h-3.5 w-3.5 fill-frost text-frost"
                          aria-hidden="true"
                        >
                          <path d="M12 2l2.9 6.26L21.5 9.3l-4.8 4.4 1.3 6.5L12 16.9 6 20.2l1.3-6.5L2.5 9.3l6.6-1.04L12 2z" />
                        </svg>
                        {(detailData ?? detailMovie).rating.toFixed(1)}
                      </span>
                    )}
                    {(detailData ?? detailMovie).releaseDate && (
                      <span>
                        {(detailData ?? detailMovie).releaseDate.slice(0, 4)}
                      </span>
                    )}
                    <span className="rounded border border-white/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-300">
                      {detailMovie.mediaType === "tv" ? "Series" : "Movie"}
                    </span>
                    {detailGenres.slice(0, 3).map((g) => (
                      <span key={g} className="font-medium text-ink-300">
                        {g}
                      </span>
                    ))}
                  </div>

                  {/* Overview */}
                  {(detailData ?? (detailMovie as any)).overview && (
                    <p className="text-sm leading-relaxed text-ink-300">
                      {(detailData ?? (detailMovie as any)).overview}
                    </p>
                  )}

                  {/* Action buttons */}
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      onClick={() => playMovie(detailMovie)}
                      className="flex items-center gap-2 rounded-lg bg-white px-6 py-2.5 text-sm font-bold text-ink-950 transition-all duration-200 hover:bg-white/90"
                    >
                      <Play className="h-4 w-4 fill-ink-950" />{" "}
                      {resumeLabel ?? "Play"}
                    </button>
                    <button
                      onClick={() => toggleMyList(detailMovie)}
                      className={`flex h-10 w-10 items-center justify-center rounded-full border transition-all duration-200 hover:scale-105 ${
                        isInMyList(detailMovie)
                          ? "border-white bg-white text-ink-950"
                          : "border-white/25 bg-transparent text-white hover:border-white"
                      }`}
                      title={
                        isInMyList(detailMovie)
                          ? "In My List"
                          : "Add to My List"
                      }
                    >
                      <span className="text-xl leading-none">
                        {isInMyList(detailMovie) ? "✓" : "+"}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="space-y-4 text-xs">
                  <div>
                    <span className="text-ink-400">Genres: </span>
                    <span className="text-ink-300">
                      {detailGenres.join(", ") || (detailData ? "N/A" : "Loading…")}
                    </span>
                  </div>
                  {(detailData as SearchResult)?.tagline && (
                    <div>
                      <span className="text-ink-400">Tagline: </span>
                      <span className="italic text-ink-300">
                        {(detailData as SearchResult).tagline}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Episodes Section for TV */}
              {detailMovie.mediaType === "tv" && (
                <div className="space-y-4 border-t border-white/[0.06] pt-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-[22px] font-semibold tracking-[-0.33px] text-ink-100">
                      Episodes
                    </h3>
                    <select
                      value={detailSeason}
                      onChange={(e) =>
                        void changeDetailSeason(Number(e.target.value))
                      }
                      className="cursor-pointer rounded-lg border border-white/10 bg-ink-850 px-3 py-1.5 text-sm text-ink-100 outline-none transition-colors focus:border-white/40"
                    >
                      {Array.from(
                        {
                          length:
                            detailData?.numberOfSeasons ||
                            (detailMovie as SearchResult).numberOfSeasons ||
                            1,
                        },
                        (_, i) => i + 1,
                      ).map((s) => (
                        <option key={s} value={s}>
                          Season {s}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    {detailData?.seasonDetails ? (
                      detailData.seasonDetails.length === 0 ? (
                        <p className="py-4 text-sm text-ink-400">
                          The episode list isn&apos;t available right now.
                        </p>
                      ) : (
                      detailData.seasonDetails.map((ep) => (
                        <div
                          key={ep.id}
                          className="group/ep flex cursor-pointer flex-col items-start gap-3 rounded-xl border border-transparent p-3 transition-colors hover:border-white/[0.06] hover:bg-ink-850 sm:flex-row sm:items-center sm:gap-4 sm:p-4"
                          onClick={() =>
                            playMovie(detailMovie, {
                              season: detailSeason,
                              episode: ep.episode_number,
                            })
                          }
                        >
                          <span className="w-6 text-xl font-semibold text-ink-400">
                            {ep.episode_number}
                          </span>
                          <div className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-lg bg-ink-850">
                            {ep.still_path ? (
                              <Image
                                src={`https://image.tmdb.org/t/p/w300${ep.still_path}`}
                                alt={ep.name}
                                fill
                                className="object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <Play className="h-6 w-6 text-ink-400" />
                              </div>
                            )}
                            <div className="absolute inset-0 bg-ink-950/20 transition-colors group-hover/ep:bg-ink-950/0" />
                          </div>
                          <div className="flex-grow">
                            <h4 className="text-sm font-semibold text-ink-100">
                              {ep.name}
                            </h4>
                            <p className="mt-1 line-clamp-2 text-xs text-ink-400">
                              {ep.overview || "No description available."}
                            </p>
                          </div>
                          <div className="whitespace-nowrap text-xs font-medium text-ink-400">
                            {ep.runtime ? `${ep.runtime} min` : null}
                          </div>
                        </div>
                      ))
                      )
                    ) : (
                      <div className="flex flex-col gap-3">
                        {[1, 2, 3].map((i) => (
                          <div
                            key={i}
                            className="h-20 w-full animate-pulse bg-ink-800 rounded-lg"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Similar Media Section */}
              {detailData?.similar && detailData.similar.length > 0 && (
                <div className="space-y-4 border-t border-white/[0.06] pt-6">
                  <h3 className="text-[22px] font-semibold tracking-[-0.33px] text-ink-100">
                    More Like This
                  </h3>
                  <div className="card-grid grid grid-cols-3 gap-3 sm:grid-cols-4 sm:gap-4">
                    {detailData.similar.slice(0, 8).map((item) => (
                      <MovieCard
                        key={`${item.mediaType}-${item.id}`}
                        movie={item}
                        onOpen={openDetail}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
