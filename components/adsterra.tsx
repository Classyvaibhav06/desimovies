"use client";

import { useEffect } from "react";
import { activeAdUnits, type AdUnit } from "@/lib/ads";

/**
 * Injects the Adsterra units into the page once the client bundle hydrates.
 *
 * Each snippet is split apart with a throwaway container and every `<script>`
 * is then re-created from scratch. Scripts parsed into a detached container
 * (or via `innerHTML`) never run on their own, so building fresh elements is
 * what guarantees they execute — and doing it in a single ordered pass
 * preserves the sequence each unit depends on.
 *
 * Units are grouped by position so `head` units land in `<head>` and `body`
 * units land in `<body>`, matching Adsterra's placement guidance.
 */
export function AdsterraAds() {
  useEffect(() => {
    if (!activeAdUnits.length) return;

    const inject = (unit: AdUnit, target: HTMLElement) => {
      if (document.getElementById(unit.id)) return;

      const scratch = document.createElement("div");
      scratch.innerHTML = unit.code;

      const host = document.createElement("div");
      host.id = unit.id;
      host.setAttribute("aria-hidden", "true");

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
    };

    for (const unit of activeAdUnits) {
      inject(unit, unit.position === "head" ? document.head : document.body);
    }
  }, []);

  return null;
}
