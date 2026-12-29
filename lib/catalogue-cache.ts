import { getCloudflareContext } from "@opennextjs/cloudflare";
import animeSnapshot from "@/lib/anime-snapshot.json";

/**
 * Shared catalogue cache in Workers KV, so visitors read ready-made data
 * instead of each waiting on dozens of TMDB requests.
 *
 * We cache this data rather than turning on OpenNext's page cache because the
 * page cache would also store what was prerendered at build time — which is
 * the "TMDB unavailable" fallback on any machine building without a key.
 *
 * Every function degrades to a no-op where there is no Worker (next dev,
 * next build, other hosts).
 */
export type CachedCatalogue<T> = { at: number; data: T };

type KvNamespace = {
  get(
    key: string,
    options: { type: "json"; cacheTtl?: number },
  ): Promise<unknown>;
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number },
  ): Promise<void>;
};

const RETENTION_SECONDS = 7 * 24 * 60 * 60;
/** How long an edge location may reuse a KV read. 60s is KV's minimum. */
const EDGE_READ_SECONDS = 60;

function worker() {
  try {
    const { env, ctx } = getCloudflareContext();
    const kv = (env as unknown as { NEXT_CACHE?: KvNamespace }).NEXT_CACHE;
    return kv ? { kv, ctx } : null;
  } catch {
    return null;
  }
}

/**
 * Entries point at anime artwork that each build replaces, so data from an
 * older snapshot must not be reused. Bump v1 if CategoryWithMovies changes.
 */
const CACHE_KEY = `catalogue:v1:${animeSnapshot.fetchedAt}`;

export async function readCatalogue<T>(): Promise<CachedCatalogue<T> | null> {
  try {
    const entry = await worker()?.kv.get(CACHE_KEY, {
      type: "json",
      cacheTtl: EDGE_READ_SECONDS,
    });
    return (entry as CachedCatalogue<T> | null | undefined) ?? null;
  } catch (error) {
    console.error("Catalogue cache read failed:", error);
    return null;
  }
}

export async function writeCatalogue<T>(entry: CachedCatalogue<T>) {
  try {
    await worker()?.kv.put(CACHE_KEY, JSON.stringify(entry), {
      expirationTtl: RETENTION_SECONDS,
    });
  } catch (error) {
    console.error("Catalogue cache write failed:", error);
  }
}

/** Finish `task` after the response is sent. Returns false if we can't. */
export function runInBackground(task: () => Promise<unknown>): boolean {
  const current = worker();
  if (!current) return false;
  current.ctx.waitUntil(
    task().catch((error) => console.error("Background task failed:", error)),
  );
  return true;
}
