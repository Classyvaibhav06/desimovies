"use client";

import { useEffect, useRef } from "react";
import { activeAdUnits, type AdUnit } from "@/lib/ads";

/**
 * Adds a unit's snippet to `target` and returns the element holding it.
 *
 * Scripts parsed through `innerHTML` never run, so each one is re-created as a
 * fresh element, in order, which preserves the sequence the unit depends on.
 */
function injectUnit(unit: AdUnit, target: HTMLElement) {
  if (document.getElementById(unit.id)) return null;

  const scratch = document.createElement("div");
  scratch.innerHTML = unit.code;

  const host = document.createElement("div");
  host.id = unit.id;

  for (const node of Array.from(scratch.childNodes)) {
    if (node instanceof HTMLScriptElement) {
      const script = document.createElement("script");
      for (const attr of Array.from(node.attributes)) {
        script.setAttribute(attr.name, attr.value);
      }
      script.text = node.text;
      host.appendChild(script);
    } else {
      host.appendChild(document.importNode(node, true));
    }
  }

  target.appendChild(host);
  return host;
}

/** Sitewide units (popunder, social bar), added once the page hydrates. */
export function AdsterraAds() {
  useEffect(() => {
    for (const unit of activeAdUnits) {
      if (unit.position === "inline") continue;
      injectUnit(unit, unit.position === "head" ? document.head : document.body);
    }
  }, []);

  return null;
}

/** The native banner, shown where it is placed in the page. */
export function NativeBanner() {
  const slot = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unit = activeAdUnits.find((item) => item.position === "inline");
    if (!unit || !slot.current) return;
    const host = injectUnit(unit, slot.current);
    return () => host?.remove();
  }, []);

  return (
    <aside className="native-ad" aria-label="Advertisement">
      <div ref={slot} />
    </aside>
  );
}
