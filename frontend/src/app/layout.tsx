import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Instrument_Serif, Space_Grotesk } from "next/font/google";

import "./globals.css";

const sans = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

const serif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Jet Engine Failure Predictor — NASA C-MAPSS RUL Diagnostics",
  description:
    "Aerospace prognostics observatory: remaining useful life forecasts for turbofan engines from NASA C-MAPSS telemetry, scored with the asymmetric NASA PHM08 function and explained with TreeSHAP.",
  keywords: [
    "NASA C-MAPSS",
    "remaining useful life",
    "predictive maintenance",
    "turbofan",
    "PHM08",
    "TreeSHAP",
  ],
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
  },
  openGraph: {
    title: "Jet Engine Failure Predictor — NASA C-MAPSS RUL Diagnostics",
    description:
      "Zero-leakage RUL forecasting for turbofan engines with asymmetric NASA PHM08 scoring, conformal intervals and TreeSHAP attributions.",
    type: "website",
    siteName: "Jet Engine Failure Predictor",
  },
  twitter: {
    card: "summary_large_image",
    title: "Jet Engine Failure Predictor",
    description: "RUL forecasting and diagnostics for NASA C-MAPSS turbofan engines.",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#06080b",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <body
        className={`${sans.variable} ${mono.variable} ${serif.variable} min-h-screen bg-ink font-sans text-slate-50 antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
