"use client";

import { useEffect, useState } from "react";
import { Snowflake } from "lucide-react";

/**
 * Winter update — live countdown to the next New Year, modelled on the
 * "One more movie before midnight?" card from the reference site.
 *
 * The target is always the upcoming January 1st, so the card stays correct
 * year after year without a redeploy. On New Year's Day itself the countdown
 * rolls straight on to the following year rather than showing a negative or
 * frozen timer.
 */
type Parts = { days: number; hours: number; minutes: number; seconds: number };

function targetNewYear(from: Date): { date: Date; year: number } {
  const year = from.getFullYear();
  const januaryFirst = new Date(year, 0, 1);
  const targetYear = from >= januaryFirst ? year + 1 : year;
  return { date: new Date(targetYear, 0, 1), year: targetYear };
}

function partsUntil(target: Date): Parts {
  const diff = Math.max(0, target.getTime() - Date.now());
  return {
    days: Math.floor(diff / 86_400_000),
    hours: Math.floor(diff / 3_600_000) % 24,
    minutes: Math.floor(diff / 60_000) % 60,
    seconds: Math.floor(diff / 1000) % 60,
  };
}

const UNITS: Array<{ key: keyof Parts; label: string }> = [
  { key: "days", label: "Days" },
  { key: "hours", label: "Hours" },
  { key: "minutes", label: "Minutes" },
  { key: "seconds", label: "Seconds" },
];

export function NewYearCountdown() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Nothing to render until hydration completes — avoids a server/client
  // flash of a different timer value.
  if (!now) return null;

  const { date, year } = targetNewYear(now);
  const parts = partsUntil(date);

  return (
    <section
      data-lenis-prevent
      aria-label={`Countdown to New Year ${year}`}
      className="winter-countdown mx-6 mb-2 rounded-2xl border border-white/[0.08] bg-[#12161c]/90 px-5 py-6 backdrop-blur-xl md:mx-10 lg:mx-14"
    >
      <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/25 bg-sky-400/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-sky-100">
            <Snowflake className="h-3 w-3" aria-hidden="true" />
            New Year {year}
          </span>
          <h2 className="text-[22px] font-semibold tracking-[-0.33px] text-[#f2f2f2] md:text-[26px]">
            One more movie before midnight?
          </h2>
          <p className="text-sm text-[#8a8a8a]">
            The holiday marathon ends when the clock strikes twelve.
          </p>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {UNITS.map((unit) => (
            <div
              key={unit.key}
              className="winter-countdown__unit flex min-w-[64px] flex-col items-center rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 sm:min-w-[78px]"
            >
              <span className="font-[var(--font-heading)] text-[26px] leading-none tabular-nums text-white sm:text-[32px]">
                {String(parts[unit.key]).padStart(2, "0")}
              </span>
              <span className="mt-1.5 text-[9px] font-bold uppercase tracking-[0.14em] text-[#7a7a7a] sm:text-[10px]">
                {unit.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
