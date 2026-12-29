/**
 * Adsterra integration.
 *
 * Each unit below holds the exact code Adsterra generated — verbatim, no
 * edits. They are injected in document order so scripts run in the sequence
 * Adsterra expects.
 *
 * `position` follows Adsterra's placement guidance:
 *   - Popunder    → "head" (before </head>)
 *   - Social Bar  → "body" (before </body>)
 *   - Native Banner → "inline", shown wherever <NativeBanner /> is placed
 *
 * Set `enabled: false` on any unit to switch it off without deleting the code.
 */

export type AdUnit = {
  /** Stable key, also used as the DOM id of the injected host. */
  id: string;
  /** Human-readable name for the dashboard/console. */
  name: string;
  position: "head" | "body" | "inline";
  /** Raw Adsterra snippet, exactly as handed over. */
  code: string;
  enabled: boolean;
};

export const AD_UNITS: AdUnit[] = [
  {
    id: "adsterra-popunder",
    name: "Popunder",
    position: "head",
    // Off: it lays an invisible link over the page, so the first tap anywhere,
    // Play included, opened an ad instead.
    enabled: false,
    code: `<script data-cfasync="false" src="https://aarems.org/1/b2ee00097fd439befcd63b236a1d6cdf"></script>`,
  },
  {
    id: "adsterra-social-bar",
    name: "Social Bar",
    position: "body",
    enabled: true,
    code: `<script data-cfasync="false" src="https://bancadeltempoidea.org/14/32723cbb8c9031d3c284dbcaa65755eb"></script>`,
  },
  {
    id: "adsterra-native-banner",
    name: "Native Banner",
    position: "inline",
    enabled: true,
    code: `<script async fetchpriority="high" data-cfasync="false" src="https://bancadeltempoidea.org/21/49011cf899a2f4d33a485068d593ebf6"></script>
<div id="container-49011cf899a2f4d33a485068d593ebf6"></div>`,
  },
];

/**
 * Smartlink is a monetised *URL*, not an embeddable script — pointing an
 * outbound link at it earns on the click. Kept here so it isn't lost; wire it
 * into a "Download"/external link when you want to use it.
 */
export const ADSTERRA_SMARTLINK =
  "https://directyp.org/4/83f53698126b013d271a5b20f8a42c28";

/** Units that should actually be injected. */
export const activeAdUnits = AD_UNITS.filter((unit) => unit.enabled);
