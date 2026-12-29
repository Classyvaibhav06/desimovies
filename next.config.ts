import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // TMDB/anime images are already served at the right size; routing them
    // through the optimizer burned the Cloudflare Image Transformations quota.
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "image.tmdb.org",
        pathname: "/t/p/**"
      },
      {
        protocol: "https",
        hostname: "assets.fanart.tv",
        pathname: "/**"
      },
      {
        protocol: "https",
        hostname: "m.media-amazon.com",
        pathname: "/images/M/**"
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/**"
      },
      {
        protocol: "https",
        hostname: "imgs.search.brave.com",
        pathname: "/**"
      },
      {
        protocol: "https",
        hostname: "s4.anilist.co",
        pathname: "/**"
      },
      {
        protocol: "https",
        hostname: "cdn.anilist.co",
        pathname: "/**"
      }
    ]
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              // Any https script or style: the Adsterra units (lib/ads.ts) load further
              // files from addresses that change, so they can't be listed.
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https:",
              "style-src 'self' 'unsafe-inline' https:",
              "font-src 'self' https:",
              "img-src 'self' data: blob: https: https://image.tmdb.org https://assets.fanart.tv https://m.media-amazon.com https://images.unsplash.com https://imgs.search.brave.com https://*.anilist.co",
              "media-src 'self' blob: https:",
              "frame-src 'self' blob: data: https: https://www.vidy.st https://vidy.st https://*.vidy.st https://users.vidy.st https://*.vidsrc.wiki https://vidsrc.wiki https://*.cinesrc.st https://cinesrc.st https://*.vidsrc.su https://vidsrc.su https://*.autoembed.co https://autoembed.co https://vidlink.pro https://*.vidlink.pro https://embed.su https://www.vidking.net https://vidsrc.me https://vidsrc.to https://vidsrc.xyz https://vidsrc-embed.ru https://vidsrc-embed.su https://vidsrcme.su https://vsrc.su https://dlhd.st https://*.dlhd.st https://www.youtube.com https://peachify.pro https://*.peachify.pro",
              "connect-src 'self' https://api.themoviedb.org https:",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
