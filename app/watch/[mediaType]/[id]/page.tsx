import type { Metadata } from "next";
import StreamDashboard from "@/components/stream-dashboard";
import { titleMetadata } from "@/lib/share-metadata";
import { getCategoryMovies } from "@/lib/tmdb";

const defaultMovieId = 1078605;

type PageProps = {
  params: Promise<{ mediaType: string; id: string }>;
  searchParams?: Promise<{
    season?: string;
    episode?: string;
    source?: string;
    src?: string;
  }>;
};

function parseMediaType(value: string) {
  return value === "tv" ? "tv" : "movie";
}

function parseNumber(value: string | undefined, fallback: number) {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue) || numberValue <= 0) return fallback;
  return numberValue;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { mediaType, id } = await params;
  return titleMetadata(mediaType, id);
}

export default async function WatchPage({ params, searchParams }: PageProps) {
  try {
    const categories = await getCategoryMovies();
    const firstMovieId =
      categories.find((category) => category.movies.length > 0)?.movies[0]
        ?.id ?? defaultMovieId;

    const { mediaType: rawMediaType, id: rawId } = await params;
    const isAnime = rawMediaType === "anime";
    const sp: {
      season?: string;
      episode?: string;
      source?: string;
      src?: string;
    } = searchParams ? await searchParams : {};
    const mediaType = isAnime ? "tv" : parseMediaType(rawMediaType);
    const id = parseNumber(rawId, firstMovieId);
    const season = parseNumber(sp.season, 1);
    const episode = parseNumber(sp.episode, 1);
    const sourceId = sp.source;
    const anilistId = isAnime ? id : undefined;
    const animeMode = sp.src === "anilist" ? "anilist" : "tmdb";

    return (
      <StreamDashboard
        categories={categories}
        fallbackMovieId={firstMovieId}
        initialPlayback={{
          id,
          mediaType,
          season,
          episode,
          sourceId,
          anilistId,
          animeMode,
        }}
      />
    );
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";

    return (
      <main className="mx-auto flex min-h-screen w-full max-w-3xl items-center justify-center p-6">
        <div className="rounded-3xl border border-rose-300/40 bg-rose-950/40 p-6 text-rose-100">
          <h1 className="mb-2 text-2xl font-semibold">TMDB Setup Needed</h1>
          <p className="text-sm text-rose-100/90">
            Add your TMDB API key to .env.local as TMDB_API_KEY and restart the
            server.
          </p>
          <p className="mt-2 text-xs text-rose-200/80">{errorMessage}</p>
        </div>
      </main>
    );
  }
}
