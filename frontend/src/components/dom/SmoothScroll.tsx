"use client";

import { useEffect } from "react";
import type Lenis from "lenis";

import { actForProgress, sceneStore } from "@/state/sceneStore";
import { clamp, damp } from "@/utils/math";

let activeLenis: Lenis | null = null;

/**
 * Smooth-scrolls the 600vh narration track to a normalised progress value (0..1).
 * Used by the right-edge Route Rail and the top navigation.
 * Honours prefers-reduced-motion by jumping instantly.
 */
export function scrollToProgress(target: number) {
  if (typeof window === "undefined") return;
  const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const y = clamp(target, 0, 1) * max - (target >= 0.99 ? 2 : 0);
  if (activeLenis && !sceneStore.prefersReducedMotion) {
    activeLenis.scrollTo(y, { duration: 1.25, force: true });
  } else {
    window.scrollTo({ top: Math.max(0, y), behavior: sceneStore.prefersReducedMotion ? "auto" : "smooth" });
  }
}

/**
 * Lenis inertial scroll synced to GSAP ScrollTrigger, the mutable sceneStore and the pointer.
 * This component renders nothing. It must stay mounted on the landing page only.
 */
export default function SmoothScroll() {
  useEffect(() => {
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mobileQuery = window.matchMedia("(max-width: 767px)");

    const syncEnvironment = () => {
      sceneStore.prefersReducedMotion = motionQuery.matches;
      sceneStore.isMobile = mobileQuery.matches;
    };
    syncEnvironment();

    const updateFromScroll = () => {
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const p = clamp(window.scrollY / max, 0, 1);
      sceneStore.scrollProgress = p;
      sceneStore.scrollVelocity = activeLenis ? activeLenis.velocity : 0;
      sceneStore.activeAct = actForProgress(p);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (sceneStore.prefersReducedMotion) {
        sceneStore.pointer.x = 0;
        sceneStore.pointer.y = 0;
        return;
      }
      sceneStore.pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
      sceneStore.pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
    };

    let lastTick = performance.now();
    const dampTick = () => {
      const now = performance.now();
      const dt = Math.min((now - lastTick) / 1000, 0.25);
      lastTick = now;
      if (sceneStore.prefersReducedMotion) {
        sceneStore.smoothProgress = sceneStore.scrollProgress;
      } else {
        sceneStore.smoothProgress = damp(sceneStore.smoothProgress, sceneStore.scrollProgress, 6, dt);
      }
    };

    motionQuery.addEventListener("change", syncEnvironment);
    mobileQuery.addEventListener("change", syncEnvironment);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("scroll", updateFromScroll, { passive: true });
    window.addEventListener("resize", updateFromScroll);
    updateFromScroll();

    let disposed = false;
    let cleanupLenis: (() => void) | null = null;

    (async () => {
      const [{ default: LenisCtor }, gsapModule, scrollTriggerModule] = await Promise.all([
        import("lenis"),
        import("gsap"),
        import("gsap/ScrollTrigger"),
      ]);
      if (disposed) return;

      const gsap = gsapModule.default;
      const ScrollTrigger = scrollTriggerModule.ScrollTrigger;
      gsap.registerPlugin(ScrollTrigger);

      const lenis = new LenisCtor({
        lerp: sceneStore.prefersReducedMotion ? 1 : 0.08,
        smoothWheel: !sceneStore.prefersReducedMotion,
        wheelMultiplier: 1,
        touchMultiplier: 1.2,
      });
      activeLenis = lenis;
      lenis.on("scroll", ScrollTrigger.update);
      lenis.on("scroll", updateFromScroll);

      const lenisTick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(lenisTick);
      gsap.ticker.add(dampTick);
      gsap.ticker.lagSmoothing(0);

      const ctx = gsap.context(() => {
        ScrollTrigger.refresh();
      });

      updateFromScroll();

      cleanupLenis = () => {
        gsap.ticker.remove(lenisTick);
        gsap.ticker.remove(dampTick);
        lenis.destroy();
        ctx.revert();
        activeLenis = null;
      };
    })();

    return () => {
      disposed = true;
      cleanupLenis?.();
      motionQuery.removeEventListener("change", syncEnvironment);
      mobileQuery.removeEventListener("change", syncEnvironment);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("scroll", updateFromScroll);
      window.removeEventListener("resize", updateFromScroll);
    };
  }, []);

  return null;
}
