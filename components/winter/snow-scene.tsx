/* eslint-disable @next/next/no-img-element -- pre-sized decorative artwork */

/** Snowy range, drifting mist and firs that the page ends on. */
export function SnowScene() {
  return (
    <div className="snow-scene" aria-hidden="true">
      <img
        className="snow-scene__peaks"
        src="/winter/peaks.webp"
        alt=""
        width={1920}
        height={693}
        loading="lazy"
        decoding="async"
      />
      <div className="snow-scene__mist" />
      <img
        className="snow-scene__firs"
        src="/winter/firs.webp"
        alt=""
        width={1920}
        height={560}
        loading="lazy"
        decoding="async"
      />
    </div>
  );
}
