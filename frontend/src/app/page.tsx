"use client";

import { useState } from "react";

import SceneCanvas from "@/components/canvas/SceneCanvas";
import HudChrome from "@/components/dom/HudChrome";
import HudNavbar from "@/components/dom/HudNavbar";
import InfoModal from "@/components/dom/InfoModal";
import Preloader from "@/components/dom/Preloader";
import ScrollSections from "@/components/dom/ScrollSections";
import SmoothScroll from "@/components/dom/SmoothScroll";
import { useBackend } from "@/hooks/useBackend";

export default function HomePage() {
  const backend = useBackend();
  const [modelCardOpen, setModelCardOpen] = useState(false);

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-sky-300 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink"
      >
        Skip to content
      </a>

      <Preloader />
      <SceneCanvas />
      <SmoothScroll />
      <HudChrome />

      <HudNavbar
        mode="landing"
        status={backend.status}
        onOpenModelCard={() => setModelCardOpen(true)}
      />

      <main id="main" className="relative z-10">
        <ScrollSections
          metrics={backend.metrics}
          status={backend.status}
          error={backend.error}
          onRetry={backend.retry}
          onOpenModelCard={() => setModelCardOpen(true)}
        />
      </main>

      <InfoModal
        open={modelCardOpen}
        onClose={() => setModelCardOpen(false)}
        metrics={backend.metrics}
        health={backend.health}
        status={backend.status}
      />
    </>
  );
}
