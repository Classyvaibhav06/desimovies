"use client";

import { useSyncExternalStore } from "react";

export const SNOW_LEVELS = [
  { key: "off", label: "Off", density: 0 },
  { key: "light", label: "Light", density: 0.45 },
  { key: "normal", label: "Normal", density: 1 },
  { key: "heavy", label: "Heavy", density: 1.7 },
] as const;

export type SnowLevel = (typeof SNOW_LEVELS)[number]["key"];

const STORAGE_KEY = "snowfall";
const DEFAULT_LEVEL: SnowLevel = "normal";
const listeners = new Set<() => void>();
let current: SnowLevel | null = null;

function readLevel(): SnowLevel {
  if (current) return current;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    current = SNOW_LEVELS.find((level) => level.key === saved)?.key ?? null;
  } catch {
    /* storage disabled */
  }
  return (current ??= DEFAULT_LEVEL);
}

export function setSnowLevel(level: SnowLevel) {
  current = level;
  try {
    window.localStorage.setItem(STORAGE_KEY, level);
  } catch {
    /* storage disabled — it still applies until the page is closed */
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSnowLevel(): SnowLevel {
  return useSyncExternalStore(subscribe, readLevel, () => DEFAULT_LEVEL);
}
