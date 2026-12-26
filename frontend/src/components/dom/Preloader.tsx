"use client";

import { useEffect, useRef } from "react";

import { sceneStore } from "@/state/sceneStore";

/**
 * Aerospace boot loader (000% -> 100%).
 * Finishes when SceneCanvas has compiled its shaders (sceneStore.isLoaded).
 * A safety timeout guarantees the page is never trapped behind the overlay.
 */
export default function Preloader() {
  const rootRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const pctRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    let raf = 0;
    let display = 0;
    let finished = false;
    let last = performance.now();
    let hideTimer = 0;
    let safetyTimer = 0;

    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      sceneStore.loadProgress = 100;
      sceneStore.isLoaded = true;
      if (barRef.current) barRef.current.style.transform = "scaleX(1)";
      if (pctRef.current) pctRef.current.textContent = "100%";
      document.body.style.overflow = previousOverflow;
      if (root) root.setAttribute("data-done", "true");
      hideTimer = window.setTimeout(() => {
        if (root) root.style.display = "none";
      }, 700);
    };

    const loop = () => {
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      if (sceneStore.isLoaded) {
        display = Math.min(100, display + dt * 280);
      } else {
        display = Math.min(90, display + dt * 70);
      }

      const pct = Math.round(display);
      if (barRef.current) barRef.current.style.transform = `scaleX(${(display / 100).toFixed(3)})`;
      const label = `${String(pct).padStart(3, "0")}%`;
      if (pctRef.current && pctRef.current.textContent !== label) pctRef.current.textContent = label;

      if (display >= 100) {
        finish();
        return;
      }
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    safetyTimer = window.setTimeout(finish, 6500);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(hideTimer);
      clearTimeout(safetyTimer);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className="preloader"
      role="status"
      aria-live="polite"
      aria-label="Loading the 3D turbofan scene"
    >
      <div className="flex flex-col items-center gap-4 px-6 text-center">
        <p className="font-mono text-xs uppercase tracking-[0.32em] text-[#38BDF8]">
          TURBOFAN <span className="text-slate-300">{"//"}</span> PHM
        </p>
        <p className="font-serif text-3xl italic text-[#F1F5F9] sm:text-4xl">Warming the turbine stage</p>
        <div className="mt-2 h-px w-56 overflow-hidden bg-slate-400/20 sm:w-72">
          <div ref={barRef} className="h-full origin-left bg-[#38BDF8]" style={{ transform: "scaleX(0)" }} />
        </div>
        <p className="tnum font-mono text-[11px] tracking-[0.2em] text-slate-300">
          COMPILING SHADERS · <span ref={pctRef}>000%</span>
        </p>
      </div>
    </div>
  );
}
