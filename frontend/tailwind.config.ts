import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#090c11",
        void: "#06080b",
        panel: "#0f141c",
        surface: "#161d28",
        hairline: "rgba(226,232,240,0.08)",
        // Machined titanium ink scale (slate remapped to the aerospace palette).
        slate: {
          50: "#f1f5f9",
          100: "#e2e8f0",
          200: "#cbd5e1",
          300: "#a6b1c2",
          400: "#8a97aa",
          500: "#667488",
          600: "#505d70",
          700: "#394455",
          800: "#242c39",
          900: "#151b24",
          950: "#0b0f15",
        },
        // Aviation amber accent (primary interactive tone).
        sky: {
          50: "#fbf3e6",
          100: "#f5e3c6",
          200: "#edd0a2",
          300: "#d99b43",
          400: "#c98b35",
          500: "#b37628",
          600: "#8f5d20",
          700: "#6b4518",
        },
        // Calm sage-teal: healthy / RUL-extending.
        emerald: {
          50: "#eef6f5",
          100: "#d7eae8",
          200: "#a9cfcb",
          300: "#7eb8b3",
          400: "#5fa8a3",
          500: "#4c8e89",
          600: "#3b6e6a",
          700: "#2c5350",
        },
        // Thermal coral: critical / RUL-reducing.
        rose: {
          50: "#fceeed",
          100: "#f6d3d0",
          200: "#efb0aa",
          300: "#e58a82",
          400: "#d95d52",
          500: "#bf483e",
          600: "#9b3830",
          700: "#762a24",
        },
        // Aviation amber semantic tones: watchlist.
        amber: {
          50: "#faf1e0",
          100: "#f5e3c6",
          200: "#edd0a2",
          300: "#e2ab5c",
          400: "#d99b43",
          500: "#b97f30",
          600: "#8f6124",
          700: "#6b491b",
        },
        steel: "#92b4d4",
        sage: "#5fa8a3",
        coral: "#d95d52",
        ochre: "#d99b43",
      },
      fontFamily: {
        sans: [
          "var(--font-sans)",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        serif: ["var(--font-serif)", "Georgia", "Cambria", "serif"],
        mono: [
          "var(--font-mono)",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Consolas",
          "Liberation Mono",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
