"use client";

import { useEffect, useRef, useState } from "react";
import { SNOW_LEVELS, useSnowLevel } from "./snow-level";

/**
 * Winter update — a decorative snowfall layer for the whole site.
 *
 * Rendering notes:
 * - Starts `false` on the server and on the first client render, so hydration
 *   never mismatches; flakes only appear after `useEffect` runs.
 * - Mounted once in the root layout at `z-35`, which sits above page content
 *   (rows are `z-30`) but below the player (`z-40`), the search overlay
 *   (`z-60`) and the nav (`z-100`), so it never interferes with playback.
 * - `pointer-events-none` + `aria-hidden` keep it inert for mouse and screen
 *   readers alike.
 * - Honours `prefers-reduced-motion` by rendering nothing at all.
 *
 * - All flakes share one canvas, drawn at 30 frames a second. As separate
 *   animated elements they were two compositor layers each, which dropped the
 *   whole page to around 10 frames a second on integrated graphics.
 *
 * Flake design (modelled on the reference site's winter theme):
 * - Each flake is a hand-drawn snowflake *crystal*: one SVG "arm" rotated
 *   six times around the centre, rasterised once and stamped from then on.
 * - Two depth layers: small, slow, translucent flakes behind and larger,
 *   faster, brighter ones in front, so the fall reads as 3D.
 * - Every flake carries its own wind (sideways travel over the fall), drift
 *   sway and spin, and starts mid-fall so the screen is already full of snow
 *   on first paint.
 * - Density scales with viewport area (38–90 flakes), matching the ref, then
 *   with the amount the visitor picked (see snow-level.ts).
 */

/** Inner SVG markup for one crystal arm; rotated 6× to form the flake. */
const ARM_PATHS: string[] = [
  // Classic: long stem with three shrinking barb pairs.
  '<path d="M0 0V-45M0-12l-9-8M0-12l9-8M0-23l-11-10M0-23l11-10M0-34l-7-7M0-34l7-7"/>',
  // Sparse: one wide barb pair and a forked tip.
  '<path d="M0 0V-45M0-20l-13-10M0-20l13-10M0-45l-7-7M0-45l7-7"/>',
  // Dotted: barb pair with a soft pearl at the tip.
  '<path d="M0 0V-40M0-18l-10-9M0-18l10-9"/><circle cy="-45" r="4.5" fill="#fff" stroke="none"/>',
  // Chevron: two arrowheads riding the stem.
  '<path d="M0 0V-45M-12-16L0-25L12-16M-9-33L0-40L9-33"/>',
  // Fork: the stem splits into a Y partway up.
  '<path d="M0 0V-26M0-26l-12-14M0-26l12-14M0-14l-8-7M0-14l8-7"/>',
  // Diamond tip: barbs low, a lozenge crowning the stem.
  '<path d="M0 0V-34M0-16l-11-9M0-16l11-9M0-46L6-40L0-34L-6-40Z"/>',
];

/** Size a crystal is rasterised at; the largest flake on a sharp screen. */
const SPRITE = 64;

/** Wrap one arm in six rotations and inline it as an image address. */
function makeCrystal(arm: string, strokeWidth = 4.4): string {
  const spins = [0, 60, 120, 180, 240, 300]
    .map((deg) => `<g transform="rotate(${deg})">${arm}</g>`)
    .join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SPRITE}" height="${SPRITE}" viewBox="-50 -50 100 100">` +
    `<g fill="none" stroke="#fff" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${spins}</g>` +
    "</svg>";
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** The last one has a bolder stroke, for big front flakes that read best crisp. */
const CRYSTALS = [
  ...ARM_PATHS.map((arm) => makeCrystal(arm)),
  makeCrystal(ARM_PATHS[0], 6),
];
const BOLD_CRYSTAL = ARM_PATHS.length;

const FRAME_MS = 1000 / 30;
/** How far above the screen a flake starts, in px. */
const START_ABOVE = 40;

type Flake = {
  /** Left edge, as a fraction of the screen width. */
  x: number;
  /** Diameter in px. */
  size: number;
  opacity: number;
  /** Seconds for the full drop — bigger flakes fall faster. */
  fall: number;
  /** Seconds into the drop at the start. */
  offset: number;
  /** Seconds for one side-to-side sway. */
  drift: number;
  /** Radians of spin accumulated over one sway. */
  turn: number;
  /** Horizontal px travelled by the time the flake lands. */
  wind: number;
  crystal: number;
};

function makeSnow(density: number, width: number, height: number): Flake[] {
  // 38–90 flakes, scaling with viewport area (same density curve as the ref).
  const count = Math.round(
    Math.min(90, Math.max(38, (width * height) / 20000)) * density,
  );
  // Small screens keep the same count but lighter flakes.
  const scale = width < 640 ? 0.72 : 1;
  // The last 40% are the front layer: bigger, brighter, faster, drawn on top.
  const frontCut = Math.ceil(count * 0.6);

  return Array.from({ length: count }, (_, id) => {
    const isFront = id >= frontCut;
    const fall =
      (isFront ? 9 + Math.random() * 8 : 15 + Math.random() * 11) / scale;
    return {
      x: Math.random(),
      size:
        (isFront ? 13 + Math.random() * 13 : 7 + Math.random() * 9) * scale,
      opacity: isFront ? 0.55 + Math.random() * 0.4 : 0.3 + Math.random() * 0.4,
      fall,
      offset: Math.random() * fall,
      drift: 3.5 + Math.random() * 4,
      turn: ((Math.random() - 0.5) * 4 * Math.PI) / 3,
      wind: (Math.random() - 0.5) * 140,
      crystal:
        isFront && Math.random() < 0.25 ? BOLD_CRYSTAL : id % ARM_PATHS.length,
    };
  });
}

/** Keeps snow falling on the canvas; returns a function that stops it. */
function startSnow(canvas: HTMLCanvasElement, density: number): () => void {
  const context = canvas.getContext("2d");
  if (!context) return () => {};

  let width = 0;
  let height = 0;
  let ratio = 1;
  let flakes: Flake[] = [];
  const resize = () => {
    // Phones resize whenever the address bar hides: keep the flakes then.
    const isNewWidth = window.innerWidth !== width;
    width = window.innerWidth;
    height = window.innerHeight;
    ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    if (isNewWidth) flakes = makeSnow(density, width, height);
  };
  resize();
  window.addEventListener("resize", resize);

  // Copied to small canvases, so the SVG isn't rendered again on every stamp.
  const sprites: (HTMLCanvasElement | undefined)[] = [];
  CRYSTALS.forEach((address, index) => {
    const image = new Image();
    image.onload = () => {
      const sprite = document.createElement("canvas");
      sprite.width = SPRITE;
      sprite.height = SPRITE;
      sprite.getContext("2d")?.drawImage(image, 0, 0, SPRITE, SPRITE);
      sprites[index] = sprite;
    };
    image.src = address;
  });

  let request = 0;
  let last = 0;
  const draw = (now: number) => {
    request = requestAnimationFrame(draw);
    if (now - last < FRAME_MS - 2) return;
    last = now;
    const seconds = now / 1000;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (const flake of flakes) {
      const sprite = sprites[flake.crystal];
      if (!sprite) continue;
      const fallen = ((seconds + flake.offset) / flake.fall) % 1;
      // 0 → 1 → 0, easing at both ends.
      const sway =
        0.5 - 0.5 * Math.cos((Math.PI * (seconds + flake.offset)) / flake.drift);
      const x =
        flake.x * width + flake.size / 2 + flake.wind * fallen + 18 * sway - 9;
      const y = (height + START_ABOVE) * fallen - START_ABOVE + flake.size / 2;
      const scale = (flake.size / SPRITE) * ratio;
      const cos = Math.cos(flake.turn * sway) * scale;
      const sin = Math.sin(flake.turn * sway) * scale;
      // Fades over the last stretch.
      const landing = Math.max(0, (fallen - 0.55) / 0.45);
      context.globalAlpha = flake.opacity + (0.12 - flake.opacity) * landing;
      context.setTransform(cos, sin, -sin, cos, x * ratio, y * ratio);
      context.drawImage(sprite, -SPRITE / 2, -SPRITE / 2);
    }
  };
  request = requestAnimationFrame(draw);

  return () => {
    cancelAnimationFrame(request);
    window.removeEventListener("resize", resize);
  };
}

export function WinterSnow() {
  const [enabled, setEnabled] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const level = useSnowLevel();
  const density = SNOW_LEVELS.find((item) => item.key === level)?.density ?? 1;
  const isSnowing = enabled && density > 0;

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setEnabled(!query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!isSnowing || !canvasRef.current) return;
    return startSnow(canvasRef.current, density);
  }, [isSnowing, density]);

  if (!isSnowing) return null;

  return (
    <div aria-hidden="true" className="snowfall">
      {/* Cold vignette — brightest across the top, a faint lift in the corners. */}
      <div className="snowfall__frost" />
      <canvas ref={canvasRef} className="snowfall__flakes" />
    </div>
  );
}
