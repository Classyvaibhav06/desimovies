"use client";

import { useEffect, useMemo, useState } from "react";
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
 * Flake design (modelled on the reference site's winter theme):
 * - Each flake is a hand-drawn snowflake *crystal*: one SVG "arm" rotated
 *   six times around the centre, inlined as a data-URL so a flake costs a
 *   single background-image instead of a DOM subtree.
 * - Two depth layers: small, slow, translucent flakes behind and larger,
 *   faster, brighter ones in front, so the fall reads as 3D.
 * - Every flake carries its own wind (sideways travel over the fall), drift
 *   sway and spin, and a *negative* delay so the screen is already full of
 *   snow on first paint.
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

/** Wrap one arm in six rotations and inline it as a CSS `url(...)`. */
function makeCrystal(arm: string, strokeWidth = 4.4): string {
  const spins = [0, 60, 120, 180, 240, 300]
    .map((deg) => `<g transform="rotate(${deg})">${arm}</g>`)
    .join("");
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100">' +
    `<g fill="none" stroke="#fff" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${spins}</g>` +
    "</svg>";
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const CRYSTALS = ARM_PATHS.map((arm) => makeCrystal(arm));
/** Bolder stroke for the big front-layer flakes, which read best crisp. */
const CRYSTAL_HERO = makeCrystal(ARM_PATHS[0], 6);

type Flake = {
  id: number;
  /** Left edge, in % of the viewport width. */
  x: number;
  /** Diameter in px. */
  size: number;
  opacity: number;
  /** Seconds for the full drop — bigger flakes fall faster. */
  fall: number;
  /** Negative, so flakes are already mid-flight on first paint. */
  delay: number;
  /** Seconds for one side-to-side sway of the `::before`. */
  drift: number;
  /** Degrees of spin accumulated over one sway. */
  turn: number;
  /** Horizontal px travelled by the time the flake lands. */
  wind: number;
  crystal: string;
};

type SnowLayer = { back: Flake[]; front: Flake[] };

function makeSnow(density: number): SnowLayer {
  const vw = typeof window === "undefined" ? 1440 : window.innerWidth;
  const vh = typeof window === "undefined" ? 900 : window.innerHeight;
  // 38–90 flakes, scaling with viewport area (same density curve as the ref).
  const count = Math.round(
    Math.min(90, Math.max(38, (vw * vh) / 20000)) * density,
  );
  // Small screens keep the same count but lighter flakes.
  const scale = vw < 640 ? 0.72 : 1;
  // Front layer = ~40% of the flakes: bigger, brighter, faster.
  const frontCut = Math.ceil(count * 0.6);

  const back: Flake[] = [];
  const front: Flake[] = [];

  for (let id = 0; id < count; id++) {
    const isFront = id >= frontCut;
    const size = (isFront ? 13 + Math.random() * 13 : 7 + Math.random() * 9) * scale;
    const fall = (isFront ? 9 + Math.random() * 8 : 15 + Math.random() * 11) * (1 / scale);
    const flake: Flake = {
      id,
      x: Math.random() * 100,
      size,
      opacity: isFront ? 0.55 + Math.random() * 0.4 : 0.3 + Math.random() * 0.4,
      fall,
      delay: -Math.random() * fall,
      drift: 3.5 + Math.random() * 4,
      turn: (Math.random() - 0.5) * 240,
      wind: (Math.random() - 0.5) * 140,
      crystal: isFront
        ? Math.random() < 0.25
          ? CRYSTAL_HERO
          : CRYSTALS[id % CRYSTALS.length]
        : CRYSTALS[id % CRYSTALS.length],
    };
    (isFront ? front : back).push(flake);
  }

  return { back, front };
}

function flakeStyle(flake: Flake): React.CSSProperties {
  return {
    left: `${flake.x}%`,
    width: `${flake.size}px`,
    height: `${flake.size}px`,
    "--o": flake.opacity,
    "--size": `${flake.size}px`,
    "--fall": `${flake.fall}s`,
    "--delay": `${flake.delay}s`,
    "--drift": `${flake.drift}s`,
    "--turn": `${flake.turn}deg`,
    "--wind": `${flake.wind}px`,
    "--crystal": flake.crystal,
  } as React.CSSProperties;
}

function Flake({ flake }: { flake: Flake }) {
  return <span className="snowflake" style={flakeStyle(flake)} />;
}

export function WinterSnow() {
  const [enabled, setEnabled] = useState(false);
  const level = useSnowLevel();
  const layers = useMemo(
    () =>
      makeSnow(SNOW_LEVELS.find((item) => item.key === level)?.density ?? 1),
    [level],
  );

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setEnabled(!query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  if (!enabled || level === "off") return null;

  return (
    <div aria-hidden="true" className="snowfall">
      {/* Cold vignette — brightest across the top, a faint lift in the corners. */}
      <div className="snowfall__frost" />
      <div className="snowfall__layer">
        {layers.back.map((flake) => (
          <Flake key={flake.id} flake={flake} />
        ))}
      </div>
      <div className="snowfall__layer snowfall__layer--front">
        {layers.front.map((flake) => (
          <Flake key={flake.id} flake={flake} />
        ))}
      </div>
    </div>
  );
}
