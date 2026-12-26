"use client";

import { useEffect, useRef } from "react";

import { scrollToProgress } from "@/components/dom/SmoothScroll";
import { ACT_LABELS, ACT_STOP_PROGRESS, STAGE_CALLOUTS, sceneStore } from "@/state/sceneStore";

const ACCENT_DOT: Record<(typeof STAGE_CALLOUTS)[number]["accent"], string> = {
  mach: "bg-[#38BDF8]",
  cobalt: "bg-[#818CF8]",
  signal: "bg-[#F43F5E]",
  cryo: "bg-[#2DD4BF]",
};

const ACCENT_BORDER: Record<(typeof STAGE_CALLOUTS)[number]["accent"], string> = {
  mach: "border-[#38BDF8]/45",
  cobalt: "border-[#818CF8]/45",
  signal: "border-[#F43F5E]/45",
  cryo: "border-[#2DD4BF]/45",
};

/**
 * Fixed HUD chrome for the landing page.
 * All scroll progress, velocity telemetry, act counter and 3D-to-2D stage callout pins
 * are written directly to the DOM inside requestAnimationFrame: zero React state.
 */
export default function HudChrome() {
  const progressRef = useRef<HTMLDivElement>(null);
  const counterRef = useRef<HTMLSpanElement>(null);
  const velocityRef = useRef<HTMLSpanElement>(null);
  const stopsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const pinRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    let raf = 0;
    let lastAct = -1;
    let lastVelLabel = "";

    const loop = () => {
      const progress = sceneStore.smoothProgress;
      if (progressRef.current) {
        progressRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
      }

      const act = sceneStore.activeAct;
      if (act !== lastAct) {
        lastAct = act;
        if (counterRef.current) {
          counterRef.current.textContent = `0${act + 1} / 04 · ${ACT_LABELS[act]}`;
        }
        for (let i = 0; i < stopsRef.current.length; i += 1) {
          const stop = stopsRef.current[i];
          if (!stop) continue;
          stop.setAttribute("data-active", i === act ? "true" : "false");
          if (i === act) stop.setAttribute("aria-current", "step");
          else stop.removeAttribute("aria-current");
        }
      }

      if (velocityRef.current) {
        const mach = Math.min(1.4, Math.abs(sceneStore.scrollVelocity) * 0.025);
        const label = `M ${mach.toFixed(2)}`;
        if (label !== lastVelLabel) {
          lastVelLabel = label;
          velocityRef.current.textContent = label;
        }
      }

      // Sync projected 3D-to-2D engineering callout pins cleanly via transform3d.
      const pinOpacity = Math.min(1, Math.max(0, (sceneStore.explodeSpread - 0.35) * 2.2));
      for (let i = 0; i < STAGE_CALLOUTS.length; i += 1) {
        const el = pinRefs.current[i];
        const pin = sceneStore.stagePins[i];
        if (!el || !pin) continue;
        if (!pin.visible || pinOpacity <= 0.02) {
          if (el.style.opacity !== "0") {
            el.style.opacity = "0";
          }
          continue;
        }
        el.style.transform = `translate3d(${pin.x.toFixed(1)}px, ${pin.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
        el.style.opacity = pinOpacity.toFixed(2);
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <>
      {/* Top hairline progress line (Mach Cyan -> Electric Cobalt) */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[2px] bg-slate-400/10">
        <div
          ref={progressRef}
          className="h-full w-full origin-left bg-gradient-to-r from-[#38BDF8] to-[#818CF8]"
          style={{ transform: "scaleX(0)" }}
        />
      </div>

      {/* Floating 3D-to-2D engineering callout pins (visible on desktop during Acts 02-03 explosion) */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-20 hidden overflow-hidden md:block">
        {STAGE_CALLOUTS.map((stage, idx) => (
          <div
            key={stage.id}
            ref={(el) => {
              pinRefs.current[idx] = el;
            }}
            className="absolute left-0 top-0 flex flex-col items-center will-change-transform"
            style={{ opacity: 0, transition: "opacity 180ms ease-out" }}
          >
            <div
              className={`flex items-center gap-2 rounded-md border bg-[#0B1324]/90 px-2.5 py-1 backdrop-blur-md ${ACCENT_BORDER[stage.accent]}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${ACCENT_DOT[stage.accent]}`} />
              <span className="font-mono text-[10px] font-semibold tracking-wider text-[#F1F5F9]">{stage.code}</span>
              <span className="font-mono text-[10px] text-slate-300">{stage.sensor}</span>
            </div>
            <span className="h-4 w-px bg-[#38BDF8]/35" />
          </div>
        ))}
      </div>

      {/* Bottom-left act counter + Mach-style scroll velocity telemetry */}
      <div className="pointer-events-none fixed bottom-4 left-4 z-20 hidden items-center gap-2 sm:flex">
        <p className="tnum rounded-full border border-slate-400/20 bg-[#0B1324]/85 px-3.5 py-1.5 font-mono text-[11px] tracking-wide text-slate-200 backdrop-blur-md">
          <span ref={counterRef}>01 / 04 · {ACT_LABELS[0]}</span>
        </p>
        <p className="tnum rounded-full border border-[#38BDF8]/30 bg-[#0B1324]/85 px-2.5 py-1.5 font-mono text-[10px] tracking-wider text-[#38BDF8] backdrop-blur-md">
          <span ref={velocityRef}>M 0.00</span>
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
                  className="rail-dot block h-1.5 w-1.5 rounded-full bg-slate-500 transition-all duration-200 group-hover:bg-[#38BDF8] group-focus-visible:bg-[#38BDF8]"
                />
              </button>
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}
