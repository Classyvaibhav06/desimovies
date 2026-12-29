"use client";

import { useEffect, useRef, useState } from "react";
import type { TitleTarget } from "@/lib/title-details";
import { titleKey } from "@/lib/title-details";

const PLAYER_ORIGIN = "https://www.youtube-nocookie.com";
/** How long the still picture is shown before a trailer starts loading. */
const STILL_MS = 2500;
/** A silent trailer moves on after this; with sound on it plays to the end. */
const SILENT_SECONDS = 45;

// Each trailer plays once per visit, so an idle page doesn't stream forever.
const alreadyPlayed = new Set<string>();

/**
 * Skips phones, data saver, very slow connections and reduced motion.
 * Browsers call any connection with a slow reply "3g", home broadband too, and
 * YouTube lowers its quality by itself, so only 2g is ruled out.
 */
function trailersWelcome(): boolean {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  return (
    window.matchMedia("(min-width: 768px)").matches &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
    !connection?.saveData &&
    !/2g/.test(connection?.effectiveType ?? "")
  );
}

async function findTrailers(
  target: TitleTarget,
  signal: AbortSignal,
): Promise<string[]> {
  const getJson = async (url: string) => {
    const response = await fetch(url, { signal });
    return response.ok ? response.json() : null;
  };
  let { id, mediaType } = target;
  if (target.anilistId) {
    // Trailers are listed by TMDB id, so anime need their TMDB match first.
    const match = (await getJson(`/api/anime/${target.anilistId}`))?.tmdbFallback;
    if (!match) return [];
    ({ id, mediaType } = match);
  }
  const data = await getJson(`/api/movies/trailer?id=${id}&type=${mediaType}`);
  return Array.isArray(data?.keys) ? data.keys : [];
}

type HeroTrailerProps = {
  target: TitleTarget;
  /** False while something else has the viewer's attention. */
  active: boolean;
  sound: boolean;
  onPlayingChange: (playing: boolean) => void;
  onFinished: () => void;
};

/**
 * A silent trailer behind the banner copy. The picture underneath stays until
 * the video is really playing, so a missing or blocked trailer is never seen.
 *
 * YouTube is driven through postMessage: its helper script would need a wider
 * script policy for the whole site.
 */
export function HeroTrailer({
  target,
  active,
  sound,
  onPlayingChange,
  onFinished,
}: HeroTrailerProps) {
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [keys, setKeys] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isOnScreen, setIsOnScreen] = useState(false);

  const { id, mediaType, anilistId } = target;
  const name = titleKey(target);
  const videoKey = keys[attempt];
  const shouldPlay = active && isOnScreen;

  const latest = useRef({ shouldPlay, sound, onPlayingChange, onFinished });
  useEffect(() => {
    latest.current = { shouldPlay, sound, onPlayingChange, onFinished };
  });

  function send(func: string) {
    frameRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: "command", func, args: [] }),
      PLAYER_ORIGIN,
    );
  }

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let inView = false;
    const update = () => setIsOnScreen(inView && !document.hidden);
    const observer = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting;
        update();
      },
      { threshold: 0.5 },
    );
    observer.observe(box);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  // Look for a trailer once the picture has had its moment.
  const hasKeys = keys.length > 0;
  useEffect(() => {
    if (!shouldPlay || hasKeys || alreadyPlayed.has(name)) return;
    if (!trailersWelcome()) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      findTrailers({ id, mediaType, anilistId }, controller.signal)
        .then((found) => {
          if (!controller.signal.aborted) setKeys(found);
        })
        .catch(() => {});
    }, STILL_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [shouldPlay, hasKeys, name, id, mediaType, anilistId]);

  useEffect(() => {
    if (!videoKey) return;
    let heard = false;
    let started = false;

    // The player only reports back once it has been told someone is listening.
    const hello = window.setInterval(() => {
      if (heard) return window.clearInterval(hello);
      frameRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: "listening", id: 1, channel: "widget" }),
        PLAYER_ORIGIN,
      );
    }, 250);

    const finish = () => {
      alreadyPlayed.add(name);
      setIsPlaying(false);
      setKeys([]);
      latest.current.onPlayingChange(false);
      latest.current.onFinished();
    };

    const onState = (state: number) => {
      if (state === 0 && started) finish();
      if (state !== 1) return;
      if (!latest.current.shouldPlay) return send("pauseVideo");
      if (started) return;
      started = true;
      if (latest.current.sound) send("unMute");
      setIsPlaying(true);
      latest.current.onPlayingChange(true);
    };

    const onMessage = (event: MessageEvent) => {
      if (
        event.origin !== PLAYER_ORIGIN ||
        event.source !== frameRef.current?.contentWindow
      )
        return;
      heard = true;
      let message: { event?: string; info?: unknown };
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.event === "onError") {
        // Often "not allowed on other sites": try the next one, if any.
        setAttempt((value) => value + 1);
        return;
      }
      if (message.event === "onStateChange") onState(Number(message.info));
      const info = message.info as
        | { playerState?: number; currentTime?: number }
        | undefined;
      if (typeof info?.playerState === "number") onState(info.playerState);
      if (
        started &&
        !latest.current.sound &&
        (info?.currentTime ?? 0) >= SILENT_SECONDS
      )
        finish();
    };

    window.addEventListener("message", onMessage);
    return () => {
      window.clearInterval(hello);
      window.removeEventListener("message", onMessage);
      if (started) latest.current.onPlayingChange(false);
    };
  }, [videoKey, name]);

  useEffect(() => {
    if (isPlaying) send(shouldPlay ? "playVideo" : "pauseVideo");
  }, [shouldPlay, isPlaying]);

  useEffect(() => {
    if (isPlaying) send(sound ? "unMute" : "mute");
  }, [sound, isPlaying]);

  return (
    <div
      ref={boxRef}
      aria-hidden="true"
      className={`hero-trailer ${isPlaying ? "hero-trailer--on" : ""}`}
    >
      {videoKey && (
        <iframe
          key={videoKey}
          ref={frameRef}
          title="Trailer"
          tabIndex={-1}
          src={`${PLAYER_ORIGIN}/embed/${videoKey}?enablejsapi=1&autoplay=1&mute=1&controls=0&playsinline=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&cc_load_policy=0&origin=${encodeURIComponent(window.location.origin)}`}
          allow="autoplay; encrypted-media"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      )}
    </div>
  );
}
