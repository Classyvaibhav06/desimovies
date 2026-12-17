/**
 * Adsterra integration.
 *
 * Paste the exact code Adsterra generated for your site into
 * `ADSTERRA_SNIPPET` below — verbatim, no edits. It is injected in document
 * order so the `atOptions` config always runs before the `invoke.js` loader,
 * which is what Adsterra requires.
 *
 * The ads switch on automatically as soon as a real key replaces the
 * placeholder, so you never have to remember to flip a flag.
 */

const PLACEHOLDER_KEY = "YOUR_ADSTERRA_KEY_HERE";

/**
 * Where Adsterra asked you to put the code. Adsterra's guidance:
 *   - popunder / "Social Bar" → "head"
 *   - banner / iframe units   → "body"
 */
export const ADSTERRA_POSITION: "head" | "body" = "body";

export const ADSTERRA_SNIPPET = `
<script type="text/javascript">
    atOptions = {
        'key' : '${PLACEHOLDER_KEY}',
        'format' : 'iframe',
        'height' : 50,
        'width' : 320,
        'params' : {}
    };
</script>
<script type="text/javascript" src="//www.highperformanceformat.com/${PLACEHOLDER_KEY}/invoke.js"></script>
`;

/** True once a real Adsterra key has been pasted into `ADSTERRA_SNIPPET`. */
export const isAdsterraConfigured = !ADSTERRA_SNIPPET.includes(PLACEHOLDER_KEY);
