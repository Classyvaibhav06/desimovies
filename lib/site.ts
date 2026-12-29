// Public-facing host that serves pages directly (no redirect). Set SITE_URL to
// override if the site later moves to a custom domain.
export const SITE_URL = (
  process.env.SITE_URL || "https://desimovies.ghoshivaibhav12.workers.dev"
).replace(/\/$/, "");

export const SITE_TITLE = "Desi Movies Stream";

/** "Interstellar (2014) | DesiMovies", for the browser tab and link previews. */
export function pageTitle(name: string, releaseDate?: string): string {
  const year = releaseDate?.slice(0, 4);
  return `${name}${year ? ` (${year})` : ""} | DesiMovies`;
}
