"use client";

import { useEffect, useMemo, useState } from "react";

/**
 * Winter update — a decorative snowfall layer for the whole site.
 *
 * Rendering notes:
 * - Starts `null` on the server and on the first client render, so hydration
 *   never mismatches; flakes only appear after `useEffect` runs.
 * - Mounted once in the root layout at `z-35`, which sits above page content
 *   (rows are `z-30`) but below the player (`z-40`), the search overlay
 *   (`z-60`) and the nav (`z-100`), so it never interferes with playback.
 * - `pointer-events-none` + `aria-hidden` keep it inert for mouse and screen
 *   readers alike.
 * - Honours `prefers-reduced-motion` by rendering nothing at all.
 */
const FLAKE_COUNT = 44;

type Flake = {
  id: number;
  left: number;
  size: number;
  drift: number;
  duration: number;
  delay: number;
  opacity: number;
};

function makeFlakes(count: number): Flake[] {
  return Array.from({ length: count }, (_, id) => ({
    id,
    left: Math.random() * 100,
    size: 2 + Math.random() * 5,
    // Horizontal sway applied through the `--drift` custom property.
    drift: (Math.random() - 0.5) * 160,
    duration: 13 + Math.random() * 18,
    // Negative delay so flakes are already mid-fall on first paint.
    delay: -Math.random() * 24,
    opacity: 0.25 + Math.random() * 0.55,
  }));
}

export function WinterSnow() {
  const [enabled, setEnabled] = useState(false);
  const flakes = useMemo(() => makeFlakes(FLAKE_COUNT), []);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setEnabled(!query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  if (!enabled) return null;

  return (
    <div
      aria-hidden="true"
      className="snowfall pointer-events-none fixed inset-0 z-[35] overflow-hidden"
    >
      {flakes.map((flake) => (
        <span
          key={flake.id}
          className="snowflake"
          style={
            {
              left: `${flake.left}%`,
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              opacity: flake.opacity,
              animationDuration: `${flake.duration}s`,
              animationDelay: `${flake.delay}s`,
              "--drift": `${flake.drift}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
