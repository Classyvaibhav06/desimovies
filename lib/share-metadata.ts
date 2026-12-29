import type { Metadata } from "next";
import { getAnimeById } from "@/lib/anilist";
import { backdropUrl, posterUrl } from "@/lib/media-urls";
import { pageTitle } from "@/lib/site";
import { titleKey, titlePath, type TitleTarget } from "@/lib/title-details";
import { getCategoryMovies, getMediaByTmdbIds } from "@/lib/tmdb";

async function findTitle(target: TitleTarget) {
  if (target.anilistId) return getAnimeById(target.anilistId);
  // Most shared titles are on the home page already, so no extra request.
  const wanted = titleKey(target);
  const listed = (await getCategoryMovies())
    .flatMap((category) => category.movies)
    .find((movie) => titleKey(movie) === wanted);
  if (listed) return listed;
  const [found] = await getMediaByTmdbIds([target.id], target.mediaType);
  return found ?? null;
}

function shorten(text: string, limit = 180): string {
  if (text.length <= limit) return text;
  return `${text.slice(0, limit).replace(/\s+\S*$/, "")}…`;
}

/** Name, description and artwork for WhatsApp, Google and other previews. */
export async function titleMetadata(
  rawMediaType: string,
  rawId: string,
): Promise<Metadata> {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) return {};
  const target: TitleTarget =
    rawMediaType === "anime"
      ? { id, mediaType: "tv", anilistId: id }
      : { id, mediaType: rawMediaType === "tv" ? "tv" : "movie" };

  // A preview is never worth breaking the page for: fall back to the site's.
  const found = await findTitle(target).catch(() => null);
  if (!found) return {};

  const title = pageTitle(found.title, found.releaseDate);
  const description = found.overview
    ? shorten(found.overview.replace(/\s+/g, " ").trim())
    : `Watch ${found.title} on DesiMovies.`;
  // w780 keeps the file small enough for chat apps to show it.
  const image =
    backdropUrl(found.backdropPath, "w780") ?? posterUrl(found.posterPath, "w500");
  const images = image ? [{ url: image, alt: found.title }] : ["/og.jpg"];
  const path = titlePath(target);

  return {
    title,
    description,
    // Watch pages point here too, so search engines keep one page per title.
    alternates: { canonical: path },
    openGraph: {
      title,
      description,
      url: path,
      siteName: "DesiMovies",
      type: target.mediaType === "tv" ? "video.tv_show" : "video.movie",
      images,
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
