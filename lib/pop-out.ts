import { useSyncExternalStore } from "react";
import { isVidyOrigin } from "@/lib/vidy";

/**
 * Plays the film in its own small window, so it can be watched while the
 * visitor uses another app. It lives outside React: it keeps playing when the
 * player overlay closes or the visitor moves about the site.
 *
 * Chrome and Edge keep the window above every other app. Other computer
 * browsers get an ordinary small window. Closing this tab closes it too.
 */
type PictureInPicture = {
  requestWindow(options: { width: number; height: number }): Promise<Window>;
};

const WIDTH = 640;
const HEIGHT = 360;
const PERMISSIONS = "encrypted-media; autoplay *; fullscreen *; picture-in-picture *";

let current: { host: Window } | null = null;
const listeners = new Set<() => void>();

function setCurrent(next: typeof current) {
  current = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** True while the film is playing in the pop-out window. */
export function usePoppedOut(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => current !== null,
    () => false,
  );
}

const noSubscription = () => () => {};

/** Phones have no small windows; their browsers offer their own. */
export function useCanPopOut(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => window.matchMedia("(hover: hover) and (pointer: fine)").matches,
    () => false,
  );
}

async function openWindow(): Promise<Window | null> {
  const pip = (window as { documentPictureInPicture?: PictureInPicture })
    .documentPictureInPicture;
  if (pip) {
    try {
      return await pip.requestWindow({ width: WIDTH, height: HEIGHT });
    } catch {
      // Turned off in this browser: use an ordinary window.
    }
  }
  const left = window.screenX + window.outerWidth - WIDTH - 24;
  const top = window.screenY + window.outerHeight - HEIGHT - 80;
  return window.open(
    "",
    "desimovies-player",
    `popup,width=${WIDTH},height=${HEIGHT},left=${left},top=${top}`,
  );
}

/**
 * Must be called from a click. Resolves to false if the browser refused.
 * The embed's progress messages are passed on to this page, so the place
 * the viewer reached is still saved.
 */
export async function popOut(src: string, title: string): Promise<boolean> {
  closePopOut();
  const host = await openWindow();
  if (!host) return false;

  const { document: page } = host;
  page.title = title;
  page.body.replaceChildren();
  page.documentElement.style.height = "100%";
  page.body.style.cssText = "margin:0;height:100%;background:#000;overflow:hidden";

  const frame = page.createElement("iframe");
  frame.title = title;
  frame.allow = PERMISSIONS;
  frame.allowFullscreen = true;
  frame.referrerPolicy = "no-referrer";
  frame.style.cssText = "display:block;width:100%;height:100%;border:0";
  frame.src = src;
  page.body.append(frame);

  host.addEventListener("message", (event: MessageEvent) => {
    if (!isVidyOrigin(event.origin)) return;
    window.dispatchEvent(
      new MessageEvent("message", { data: event.data, origin: event.origin }),
    );
  });
  host.addEventListener("pagehide", () => {
    if (current?.host === host) setCurrent(null);
  });

  setCurrent({ host });
  return true;
}

/** Brings the film back to the page, or closes the window if it is open. */
export function closePopOut() {
  const host = current?.host;
  if (!host) return;
  setCurrent(null);
  host.close();
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", closePopOut);
}
