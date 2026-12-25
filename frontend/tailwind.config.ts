import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0c1016",
        void: "#080b0f",
        panel: "#11161e",
        surface: "#161d27",
        hairline: "rgba(226,232,240,0.10)",
        // Machined titanium ink scale (slate remapped to the aerospace palette).
        slate: {
          50: "#f4f6f9",
          100: "#eef2f6",
          200: "#d3dae3",
          300: "#b3bdca",
          400: "#8f9bae",
          500: "#76839a",
          600: "#566274",
          700: "#3d4859",
          800: "#27303d",
          900: "#181f29",
          950: "#0d1219",
        },
        // Aviation amber accent (primary interactive tone).
        sky: {
          50: "#fbf3e6",
          100: "#f5e3c6",
          200: "#edd0a2",
          300: "#d9a45a",
          400: "#c98f3e",
          500: "#b3792f",
          600: "#8f5f24",
          700: "#6b471b",
        },
        // Calm sage-teal: healthy / RUL-extending.
        emerald: {
          50: "#eef6f5",
          100: "#d7eae8",
          200: "#a9cfcb",
          300: "#84b7b3",
          400: "#6ca6a2",
          500: "#548b87",
          600: "#3f6d6a",
          700: "#2f5350",
        },
        // Thermal coral: critical / RUL-reducing.
        rose: {
          50: "#fceeed",
          100: "#f6d3d0",
          200: "#efb0aa",
          300: "#e58d85",
          400: "#d96055",
          500: "#bf4a40",
          600: "#9b3a32",
          700: "#762c26",
        },
        // Aviation amber semantic tones: watchlist.
        amber: {
          50: "#faf1e0",
          100: "#f5e3c6",
          200: "#edd0a2",
          300: "#e0ad63",
          400: "#d99b43",
          500: "#b97f30",
          600: "#8f6124",
          700: "#6b491b",
        },
        steel: "#93b4d4",
        sage: "#6ca6a2",
        coral: "#d96055",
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
