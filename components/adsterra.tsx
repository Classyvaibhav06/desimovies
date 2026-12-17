"use client";

import { useEffect } from "react";
import { ADSTERRA_POSITION, ADSTERRA_SNIPPET, isAdsterraConfigured } from "@/lib/ads";

/**
 * Injects the Adsterra snippet into the page once the client bundle has
 * hydrated.
 *
 * The snippet is split apart with a throwaway container and every `<script>`
 * is then re-created from scratch. Scripts parsed into a detached container
 * (or via `innerHTML`) never run on their own, so building fresh elements is
 * what guarantees they execute — and doing it in a single pass preserves the
 * order Adsterra requires: `atOptions` set before `invoke.js` loads.
 */
export function AdsterraAds() {
  useEffect(() => {
    if (!isAdsterraConfigured) return;
    if (document.getElementById("adsterra-ads")) return;

    const scratch = document.createElement("div");
    scratch.innerHTML = ADSTERRA_SNIPPET;

    const host = document.createElement("div");
    host.id = "adsterra-ads";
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

    const target = ADSTERRA_POSITION === "head" ? document.head : document.body;
    target.appendChild(host);
  }, []);

  return null;
}
