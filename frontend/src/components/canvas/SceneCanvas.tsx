"use client";

import { Component, useEffect, useState, type ReactNode } from "react";
import { Canvas, useThree } from "@react-three/fiber";

import AirflowTelemetryPoints from "@/components/canvas/AirflowTelemetryPoints";
import PostEffects from "@/components/canvas/PostEffects";
import SceneDirector from "@/components/canvas/SceneDirector";
import StudioLighting from "@/components/canvas/StudioLighting";
import ThermalScanPlane from "@/components/canvas/ThermalScanPlane";
import TurbofanEngine3D from "@/components/canvas/TurbofanEngine3D";
import { sceneStore } from "@/state/sceneStore";

function markReady() {
  sceneStore.loadProgress = 100;
  sceneStore.isLoaded = true;
}

/** Compiles all shaders once and signals the Preloader after the first presented frame. */
function ShaderWarmup() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);

  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    try {
      gl.compile(scene, camera);
    } catch {
      // Non-fatal: rendering continues even if the warm-up compile is rejected.
    }
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        markReady();
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [gl, scene, camera]);

  return null;
}

/** Crisp static SVG axial turbofan blueprint used when WebGL is unavailable or lost. */
function StaticTurbofanFallback() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center" aria-hidden="true">
      <svg viewBox="0 0 960 540" className="h-full w-full max-w-[1160px] opacity-80" fill="none">
        <defs>
          <radialGradient id="turbine-fallback-glow" cx="56%" cy="50%" r="48%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.18" />
            <stop offset="55%" stopColor="#818CF8" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#040812" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="520" cy="270" rx="400" ry="220" fill="url(#turbine-fallback-glow)" />
        {/* Axial centerline */}
        <line x1="90" y1="270" x2="870" y2="270" stroke="#94A3B8" strokeOpacity="0.32" strokeWidth="1.5" strokeDasharray="6 6" />
        {/* Nacelle cutaway outline */}
        <path d="M 240 120 Q 520 96 760 155" stroke="#94A3B8" strokeOpacity="0.35" strokeWidth="1.6" />
        <path d="M 240 420 Q 520 444 760 385" stroke="#94A3B8" strokeOpacity="0.35" strokeWidth="1.6" />
        {/* Rotating fan disc */}
        <g className="turbine-fallback-spin">
          <circle cx="520" cy="270" r="154" stroke="#94A3B8" strokeOpacity="0.45" strokeWidth="1.4" />
          <circle cx="520" cy="270" r="118" stroke="#94A3B8" strokeOpacity="0.22" strokeWidth="1" />
          <circle cx="520" cy="270" r="78" stroke="#38BDF8" strokeOpacity="0.55" strokeWidth="1.2" />
          <circle cx="520" cy="270" r="44" stroke="#F43F5E" strokeOpacity="0.5" strokeWidth="1.1" />
          {Array.from({ length: 22 }, (_, i) => {
            const a = (i / 22) * Math.PI * 2;
            const accent = i % 7 === 0;
            return (
              <path
                key={i}
                d={`M ${520 + Math.cos(a) * 38} ${270 + Math.sin(a) * 38} Q ${520 + Math.cos(a + 0.16) * 96} ${
                  270 + Math.sin(a + 0.16) * 96
                } ${520 + Math.cos(a + 0.34) * 154} ${270 + Math.sin(a + 0.34) * 154}`}
                stroke={accent ? "#38BDF8" : "#94A3B8"}
                strokeOpacity={accent ? 0.62 : 0.3}
                strokeWidth="1.3"
              />
            );
          })}
        </g>
        <circle cx="520" cy="270" r="24" fill="#040812" stroke="#38BDF8" strokeOpacity="0.78" strokeWidth="1.4" />
        <circle cx="520" cy="270" r="5" fill="#38BDF8" />
      </svg>
    </div>
  );
}

class SceneErrorBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn("3D scene failed; showing the static turbofan blueprint.", error);
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function SceneCanvas() {
  const [mounted, setMounted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [highTier, setHighTier] = useState(false);

  useEffect(() => {
    setMounted(true);

    const mobile = window.innerWidth < 768 || window.matchMedia("(max-width: 767px)").matches;
    const lowPower = (navigator.hardwareConcurrency ?? 8) <= 4;
    sceneStore.isMobile = mobile;
    sceneStore.prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setHighTier(!mobile && !lowPower);

    let webglOk = false;
    try {
      const probe = document.createElement("canvas");
      webglOk = Boolean(probe.getContext("webgl2") || probe.getContext("webgl"));
    } catch {
      webglOk = false;
    }
    if (!webglOk) {
      setFailed(true);
      markReady();
    }
  }, []);

  if (!mounted) {
    return <div className="fixed inset-0 z-0 bg-void" aria-hidden="true" />;
  }

  if (failed) {
    return <StaticTurbofanFallback />;
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
      <SceneErrorBoundary
        onError={() => {
          setFailed(true);
          markReady();
        }}
      >
        <Canvas
          dpr={[1, 1.5]}
          gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
          camera={{ position: [5.4, 1.35, 7.6], fov: 36, near: 0.1, far: 80 }}
          onCreated={({ gl }) => {
            gl.setClearColor(0x000000, 0);
            gl.domElement.addEventListener(
              "webglcontextlost",
              (event) => {
                event.preventDefault();
                setFailed(true);
                markReady();
              },
              false,
            );
          }}
        >
          <ShaderWarmup />
          <SceneDirector />
          <StudioLighting />

          <TurbofanEngine3D />
          <group position={[0.9, 0, 0]}>
            <ThermalScanPlane />
          </group>
          <AirflowTelemetryPoints />

          <PostEffects enabled={highTier} />
        </Canvas>
      </SceneErrorBoundary>
    </div>
  );
}
