import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: "#e50914",
          hi: "#ff4651",
        },
        // Channel values live in app/globals.css (:root).
        ink: {
          950: "rgb(var(--c-ink-950) / <alpha-value>)",
          900: "rgb(var(--c-ink-900) / <alpha-value>)",
          850: "rgb(var(--c-ink-850) / <alpha-value>)",
          800: "rgb(var(--c-ink-800) / <alpha-value>)",
          700: "rgb(var(--c-ink-700) / <alpha-value>)",
          400: "rgb(var(--c-ink-400) / <alpha-value>)",
          300: "rgb(var(--c-ink-300) / <alpha-value>)",
          100: "rgb(var(--c-ink-100) / <alpha-value>)",
        },
        frost: {
          DEFAULT: "rgb(var(--c-frost) / <alpha-value>)",
          hi: "rgb(var(--c-frost-hi) / <alpha-value>)",
        },
        ink2: "#06121c",
        reef: "#0f2f47",
        saffron: "#f3b54a",
        coral: "#ff8448"
      },
      fontFamily: {
        sans: ["var(--font-body)", "Inter", "system-ui", "sans-serif"],
        display: ["var(--font-heading)", "Impact", "sans-serif"],
      },
      boxShadow: {
        glow: "0 20px 60px rgba(0, 0, 0, 0.35)"
      }
    }
  },
  plugins: []
};

export default config;
