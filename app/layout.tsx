import type { Metadata, Viewport } from "next";
import { Bebas_Neue, Inter } from "next/font/google";
import Script from "next/script";
import { SmoothScrollProvider } from "@/components/smooth-scroll";
import { AdsterraAds } from "@/components/adsterra";
import { WinterSnow } from "@/components/winter/snowfall";
import { SITE_TITLE, SITE_URL } from "@/lib/site";
import "lenis/dist/lenis.css";
import "./globals.css";

const headingFont = Bebas_Neue({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-heading",
});

const bodyFont = Inter({
  subsets: ["latin"],
  variable: "--font-body",
});

const SITE_DESCRIPTION =
  "Browse movies, series and anime in one place, from Desi picks to this week's Top 10.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    siteName: "DesiMovies",
    type: "website",
    images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "DesiMovies" }],
  },
  twitter: { card: "summary_large_image" },
  verification: {
    // Multiple properties (desimovies.vercel.app + the Worker URL) each get
    // their own token from Search Console; keep them all so both stay verified.
    google: [
      "oorAc53NsjHZ29qHc0zxqc7PSAZcNpuWgapitMBoYjw",
      "SC_DP1xALR_PKwHtpUHJ3IemdSvaF1ky0OmVyRMa_5w",
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#0a121c",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${headingFont.variable} ${bodyFont.variable}`}
      suppressHydrationWarning
    >
      <body className="font-[var(--font-body)]" suppressHydrationWarning>
        {/* Northern lights behind every page */}
        <div className="aurora" aria-hidden="true" />
        <SmoothScrollProvider>{children}</SmoothScrollProvider>
        {/* Winter update — decorative snowfall above content, below the player */}
        <WinterSnow />
        {/* Adsterra ads (no-op until a real key is set in lib/ads.ts) */}
        <AdsterraAds />
        {/* Cloudflare Web Analytics */}
        <Script
          src="https://static.cloudflareinsights.com/beacon.min.js"
          data-cf-beacon='{"token": "0b7930b7d8354f0689c6c60866da9a58"}'
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
