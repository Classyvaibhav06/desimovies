"use client";

import { Snowflake } from "lucide-react";
import { SNOW_LEVELS, setSnowLevel, useSnowLevel } from "./snow-level";

/** Lets visitors pick how much it snows; the choice is remembered. */
export function SnowControl() {
  const active = useSnowLevel();

  return (
    <div className="px-3 pb-2 pt-3">
      <p className="mb-2 flex items-center gap-2 text-[13px] font-medium text-ink-300">
        <Snowflake className="h-3.5 w-3.5 text-frost" aria-hidden="true" />
        Snowfall
      </p>
      <div
        role="group"
        aria-label="Snowfall"
        className="grid grid-cols-4 gap-0.5 rounded-xl bg-white/[0.05] p-0.5"
      >
        {SNOW_LEVELS.map((level) => (
          <button
            key={level.key}
            type="button"
            aria-pressed={active === level.key}
            onClick={() => setSnowLevel(level.key)}
            className={`rounded-[10px] py-1.5 text-[11px] font-semibold transition-colors ${
              active === level.key
                ? "bg-frost text-ink-950"
                : "text-ink-300 hover:text-white"
            }`}
          >
            {level.label}
          </button>
        ))}
      </div>
    </div>
  );
}
