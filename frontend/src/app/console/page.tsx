"use client";

import { useState } from "react";

import EngineConsole from "@/components/dom/EngineConsole";
import HudNavbar from "@/components/dom/HudNavbar";
import InfoModal from "@/components/dom/InfoModal";
import { useBackend } from "@/hooks/useBackend";

export default function ConsolePage() {
  const backend = useBackend();
  const [modelCardOpen, setModelCardOpen] = useState(false);

  return (
    <div className="min-h-screen bg-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-sky-300 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink"
      >
        Skip to content
      </a>
      <HudNavbar
        mode="console"
        status={backend.status}
        onOpenModelCard={() => setModelCardOpen(true)}
        onRetry={backend.retry}
      />
      <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <EngineConsole backend={backend} />
      </main>
      <InfoModal
        open={modelCardOpen}
        onClose={() => setModelCardOpen(false)}
        metrics={backend.metrics}
        health={backend.health}
        status={backend.status}
      />
    </div>
  );
}
