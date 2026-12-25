"use client";

import { useEffect, useRef } from "react";

import { scrollToProgress } from "@/components/dom/SmoothScroll";
import { ACT_LABELS, ACT_STOP_PROGRESS, sceneStore } from "@/state/sceneStore";

/**
 * Fixed HUD chrome for the landing page.
 * All values are written directly to the DOM inside requestAnimationFrame: zero React state.
 */
export default function HudChrome() {
  const progressRef = useRef<HTMLDivElement>(null);
  const counterRef = useRef<HTMLSpanElement>(null);
  const stopsRef = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    let raf = 0;
    let lastAct = -1;

    const loop = () => {
      const progress = sceneStore.smoothProgress;
      if (progressRef.current) {
        progressRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
      }

      const act = sceneStore.activeAct;
      if (act !== lastAct) {
        lastAct = act;
        if (counterRef.current) {
          counterRef.current.textContent = `0${act + 1} / 04 — ${ACT_LABELS[act]}`;
        }
        for (let i = 0; i < stopsRef.current.length; i += 1) {
          const stop = stopsRef.current[i];
          if (!stop) continue;
          stop.setAttribute("data-active", i === act ? "true" : "false");
          if (i === act) stop.setAttribute("aria-current", "step");
          else stop.removeAttribute("aria-current");
        }
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <>
      {/* Top hairline progress line */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[2px] bg-white/5">
        <div
          ref={progressRef}
          className="h-full w-full origin-left bg-amber-400"
          style={{ transform: "scaleX(0)" }}
        />
      </div>

      {/* Bottom-left act counter */}
      <div className="pointer-events-none fixed bottom-4 left-4 z-20 hidden sm:block">
        <p className="tnum rounded-full border border-white/10 bg-ink/75 px-3 py-1.5 font-mono text-[11px] tracking-wide text-slate-300 backdrop-blur">
          <span ref={counterRef}>01 / 04 — {ACT_LABELS[0]}</span>
        </p>
      </div>

      {/* Right-edge 4-stop Route Rail */}
      <nav aria-label="Act quick navigation" className="fixed right-1 top-1/2 z-30 -translate-y-1/2 sm:right-3">
        <ol className="flex flex-col items-center gap-1">
          {ACT_LABELS.map((label, index) => (
            <li key={label}>
              <button
                ref={(el) => {
                  stopsRef.current[index] = el;
                }}
                type="button"
                onClick={() => scrollToProgress(ACT_STOP_PROGRESS[index])}
                aria-label={`Go to act ${index + 1}: ${label}`}
                data-active={index === 0 ? "true" : "false"}
                className="rail-stop group flex h-11 w-11 items-center justify-center rounded-full"
              >
                <span
                  aria-hidden="true"
                  className="rail-dot block h-1.5 w-1.5 rounded-full bg-slate-500 transition-all duration-200 group-hover:bg-amber-300 group-focus-visible:bg-amber-300"
                />
              </button>
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}
