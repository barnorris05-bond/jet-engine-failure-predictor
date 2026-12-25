"use client";

import { Component, useEffect, useState, type ReactNode } from "react";
import { Canvas, useThree } from "@react-three/fiber";

import AirflowTelemetryPoints from "@/components/canvas/AirflowTelemetryPoints";
import PostEffects from "@/components/canvas/PostEffects";
import SceneDirector from "@/components/canvas/SceneDirector";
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

/** Crisp static SVG turbofan blueprint used when WebGL is unavailable or lost. */
function StaticTurbofanFallback() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center" aria-hidden="true">
      <svg viewBox="0 0 900 520" className="h-full w-full max-w-[1100px] opacity-75" fill="none">
        <defs>
          <radialGradient id="turbine-fallback-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#d99b43" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#080b0f" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="490" cy="260" rx="380" ry="210" fill="url(#turbine-fallback-glow)" />
        <line x1="110" y1="260" x2="850" y2="260" stroke="#93b4d4" strokeOpacity="0.35" strokeWidth="2" />
        <g className="turbine-fallback-spin">
          <circle cx="490" cy="260" r="150" stroke="#93b4d4" strokeOpacity="0.45" strokeWidth="1.4" />
          <circle cx="490" cy="260" r="118" stroke="#93b4d4" strokeOpacity="0.22" strokeWidth="1" />
          <circle cx="490" cy="260" r="74" stroke="#d99b43" strokeOpacity="0.5" strokeWidth="1.2" />
          <circle cx="490" cy="260" r="40" stroke="#d96055" strokeOpacity="0.45" strokeWidth="1" />
          {Array.from({ length: 18 }, (_, i) => {
            const a = (i / 18) * Math.PI * 2;
            const amber = i % 6 === 0;
            return (
              <line
                key={i}
                x1={490 + Math.cos(a) * 40}
                y1={260 + Math.sin(a) * 40}
                x2={490 + Math.cos(a + 0.34) * 150}
                y2={260 + Math.sin(a + 0.34) * 150}
                stroke={amber ? "#d99b43" : "#93b4d4"}
                strokeOpacity={amber ? 0.55 : 0.28}
                strokeWidth="1.2"
              />
            );
          })}
        </g>
        <circle cx="490" cy="260" r="22" fill="#0c1016" stroke="#d99b43" strokeOpacity="0.7" strokeWidth="1.2" />
        <circle cx="490" cy="260" r="5" fill="#d99b43" />
        <line x1="180" y1="260" x2="330" y2="260" stroke="#93b4d4" strokeOpacity="0.3" strokeWidth="1.4" />
        <line x1="650" y1="260" x2="810" y2="260" stroke="#93b4d4" strokeOpacity="0.3" strokeWidth="1.4" />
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
          camera={{ position: [5.6, 1.5, 7.8], fov: 36, near: 0.1, far: 80 }}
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

          <ambientLight intensity={0.8} color="#c7d2e0" />
          <directionalLight position={[6, 8, 7]} intensity={2.0} color="#eef2f6" />
          <directionalLight position={[-7, -4, -6]} intensity={0.7} color="#93b4d4" />
          <pointLight position={[3.2, 0.8, 0.4]} intensity={18} distance={7} decay={2} color="#d99b43" />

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
