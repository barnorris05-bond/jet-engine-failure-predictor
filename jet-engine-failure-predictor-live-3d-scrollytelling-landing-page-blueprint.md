# Jet Engine Failure Predictor — Exhaustive Live 3D Scrollytelling Landing Page Blueprint

> **Purpose:** Dedicated, drop-in specification (`AGENTS.md` / `.cursorrules`) exclusively for the **public landing page (`/`)** of the **Jet Engine Failure Predictor** (NASA C-MAPSS Turbofan Degradation).
>
> **Architecture Synthesis:** Combines the **Autonomous Multi-Mode WebGL & Scrollytelling Architecture** (zero-re-render `sceneStore`, Lenis + GSAP `ScrollTrigger`, selective HDR `<Bloom />`, adaptive GPU tiering, preloader shader warmup) with a **domain-authentic, aerospace-grade procedural 3D Axial Turbofan Engine**—delivering a real **live 3D scroll effect** (continuous axial dolly, exploded subsystem separation, and scroll-swept thermal X-ray scanline) at **\$0 external asset cost**, while keeping the mature, human-crafted **Machined Titanium & Aviation Amber** visual identity.

---

## 1. Autonomous Mode Classification Report (Jet Engine Failure Predictor)

| Signal | Classification |
| :--- | :--- |
| **Domain & Subject** | Aerospace Prognostics & Health Management (PHM) — NASA C-MAPSS turbofan engine run-to-failure telemetry (`FD001`). |
| **Temporal / State Dimension** | **Axial Internal Structure + Degradation State** (healthy assembled engine $\rightarrow$ exploded internal compressor/turbine stages $\rightarrow$ thermal X-ray scanline revealing drifting sensors `s_4`, `s_11`, `s_12`). |
| **Selected Archetype** | **Hybrid Mode 2 + Mode 5 (Procedural WebGL)** — *Live 3D Exploded Axial Turbofan + Laser Thermal X-Ray Scanner* (100% procedural Three.js/R3F, zero external `.mp4`/`.webp` assets required). |
| **Portal Integration** | Public 4-act scrollytelling landing page on **`/`**, with one-click navigation (**`Open console →`**) to the dedicated **`/console`** diagnostic workbench. |
| **Color & Typography Theme** | **Machined Titanium Dark** (`#080b0f` void, `#11161e` slate, `#d99b43` aviation amber, `#d96055` thermal coral, `#6ca6a2` sage-teal, `#93b4d4` instrument steel) + `Instrument Serif` (italic accent) + `Space Grotesk` + `IBM Plex Mono`. |

---

## 2. Non-Negotiable Engineering Guardrails

Every coding agent implementing this landing page **must** obey these 8 rules:

1. **Zero React State on Scroll or Pointer Move:** NEVER store `scrollProgress`, `smoothProgress`, `scrollVelocity`, `activeAct`, or `pointer` in `useState` or React Context. Mutate `frontend/src/state/sceneStore.ts` directly and read inside `useFrame` / `requestAnimationFrame`.
2. **Pre-Allocated Three.js Math Objects:** NEVER call `new THREE.Vector3()`, `new THREE.Matrix4()`, `new THREE.Object3D()`, or `new THREE.Color()` inside `useFrame`. Pre-allocate all math objects at module scope.
3. **Clean Disposal & Context Loss Recovery:** Dispose all `BufferGeometry`, `ShaderMaterial`, and `InstancedMesh` instances on unmount. Wrap GSAP timelines in `gsap.context()` and call `ctx.revert()`. Handle `webglcontextlost` with a crisp static SVG turbofan blueprint fallback.
4. **HDR Selective Bloom:** Use `<Bloom mipmapBlur luminanceThreshold={1.0} intensity={0.42} />`. Only elements with `toneMapped={false}` and linear RGB $> 1.0$ (the thermal scan plane and active critical sensor rings) should glow—never the wireframe chassis or typography.
5. **Directional Copy Scrims (WCAG AA `>= 4.5:1`):** Every narrative act overlays a seamless directional dark scrim behind its text column so copy remains razor-sharp regardless of where the 3D engine rotates.
6. **Zero Fake Telemetry:** Every metric displayed on `/` (`RMSE 13.8419`, `MAE 10.2586`, `R² 0.8890`, `NASA Score 258.6736`, `±21.9788` 90% conformal interval) must come dynamically from `/api/backend/model/metrics` with exact locked hold-out fallbacks.
7. **Low-Power & Mobile GPU Tiering:** Scale particle counts by `0.35x`, clamp `dpr` to `[1, 1.5]`, and simplify post-processing on viewports `< 768px` or `navigator.hardwareConcurrency <= 4`.
8. **Strict `prefers-reduced-motion` Support:** When active, disable Lenis inertia (`lerp: 1`), pause auto-rotation and camera banking, and jump instantaneously between acts via the right-edge Route Rail.

---

## 3. Landing Page File Structure (`frontend/src/`)

```text
frontend/src/
├── state/
│   └── sceneStore.ts                        # Mutable non-React store (scrollProgress, smoothProgress, pointer, activeAct)
├── utils/
│   └── math.ts                              # Frame-rate independent damp(), lerp(), clamp(), smoothstep()
├── components/
│   ├── canvas/
│   │   ├── SceneCanvas.tsx                  # Fixed R3F <Canvas>, adaptive DPR, ErrorBoundary, static SVG fallback
│   │   ├── SceneDirector.tsx                # Scroll-driven camera spline, FOV reactivity & subtle mouse parallax
│   │   ├── PostEffects.tsx                  # Restrained selective <Bloom /> + subtle <Vignette />
│   │   ├── TurbofanEngine3D.tsx             # Procedural multi-stage axial turbofan (Fan, LPC, HPC, Combustor, HPT, LPT)
│   │   ├── ThermalScanPlane.tsx             # Scroll-swept GLSL laser X-ray plane highlighting drifting subsystems
│   │   └── AirflowTelemetryPoints.tsx       # 1,800 instanced airflow particles streaming axially through the core
│   └── dom/
│       ├── SmoothScroll.tsx                 # Lenis inertial scroll synced directly to GSAP ScrollTrigger & sceneStore
│       ├── Preloader.tsx                    # Clean aerospace boot loader (00% -> 100%) + gl.compile() shader warmup
│       ├── HudNavbar.tsx                    # Anchored top bar, TURBOFAN // PHM mark, live API pill, Open console -> /console
│       ├── HudChrome.tsx                    # Bottom telemetry bar, right-edge 4-stop Route Rail, top hairline progress bar
│       ├── EditorialReveal.tsx              # Dignified masked vertical slide + opacity settle (cubic-bezier(0.22,1,0.36,1))
│       ├── ScrollSections.tsx               # 560vh scroll track with 4 choreographed acts + real metrics + colophon
│       └── InfoModal.tsx                    # Accessible ML Model Card modal (Esc close, role="dialog", aria-modal="true")
└── app/
    ├── globals.css                          # Machined titanium tokens, tabular-nums, directional copy scrims, grain <= 0.015
    ├── layout.tsx                           # Space Grotesk, IBM Plex Mono, Instrument Serif, OG metadata, favicon
    └── page.tsx                             # Master landing page mounting SceneCanvas + HudChrome + ScrollSections
```

---

## 4. Scroll Choreography Matrix (560vh Track — 4 Continuous Acts)

Every element responds continuously to `sceneStore.smoothProgress` (`0.00 → 1.00`):

| Scroll Window | Act | Camera Position & Target | 3D Turbofan State (`TurbofanEngine3D.tsx`) | Thermal Scan & Airflow | Editorial Copy Column |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`0.00 – 0.24`** | **01 — Propulsion Overview (Hero)** | Wide 3/4 profile `[5.6, 1.4, 7.2]` looking at `[0.6, 0, 0]` (engine framed cleanly on the right) | Assembled cutaway, calm axial rotation (`0.35 rad/s`), steel wireframe + subtle amber HPC ring | Gentle laminar airflow particles (`sage-teal`) passing through fan & core | **Left-aligned:** Eyebrow, *"Remaining useful life, `explained`"*, 2-sentence summary, **`Open console →`** + **`Read model card`**, 3-metric proof strip (`RMSE`, `NASA Score`, `90% Interval`) |
| **`0.24 – 0.50`** | **02 — Sensor Degradation & Features** | Slow dolly in `[2.8, 0.9, 4.6]` focusing on the **HPC & LPT** midsection | **Exploded axial disassembly begins:** Fan, LPC, HPC, Combustor, HPT, and LPT rings separate smoothly along the X-axis (`spread = 0 → 1.0`) | Core airflow turns warm **aviation amber** through the HPC stage | **Right-aligned (over right scrim):** Rolling window trend explanation (`w = 5, 15, 30`), sensor subsystem mapping, compact **Model Comparison Table** (Ridge → RF → **LightGBM `13.84` RMSE**) |
| **`0.50 – 0.76`** | **03 — Asymmetric Risk & Thermal X-Ray** | Elevated flank view `[-3.2, 2.2, 5.2]` looking along the combustor & LPT core | Engine holds wide exploded geometry so internal pressure/thermal rings are clearly legible | **Laser X-Ray Scan Plane** sweeps across `x = -4.2 → +4.2`, illuminating `s_4 (T50)` and `s_11 (Ps30)` in muted **thermal coral** | **Left-aligned:** Interactive **NASA PHM08 Asymmetric Penalty Curve** SVG ($d < 0$ vs $d \ge 0$), plain-language explanation of late-prediction risk and TreeSHAP attribution |
| **`0.76 – 1.00`** | **04 — Locked Hold-Out Validation** | Pulls back cleanly `[0, 1.1, 8.8]` looking at `[0, -0.3, 0]` (calm symmetrical silhouette) | Stages smoothly re-converge halfway (`spread = 0.25`) into a poised, balanced silhouette | Calm steady-state airflow; ambient dust dims gracefully | **Centered:** Executive hold-out summary (`100 unseen engines`, `90.0% conformal coverage`), CTAs to **`Open diagnostic console →`** (`/console`), **`Model card`**, **`API docs`**, and quiet NASA attribution footer |

---

## 5. Core Reference Implementations

### 5.1 Mutable Non-React Scene Store (`frontend/src/state/sceneStore.ts`)

```ts
export interface SceneStore {
  scrollProgress: number;     // Raw 0.0 -> 1.0
  smoothProgress: number;     // Damped 0.0 -> 1.0 read by Three.js & HUD rAF loops
  scrollVelocity: number;     // Instantaneous Lenis velocity
  activeAct: number;          // 0, 1, 2, or 3
  pointer: { x: number; y: number }; // NDC (-1 to +1)
  isLoaded: boolean;
  loadProgress: number;       // 0 -> 100
  isMobile: boolean;
  prefersReducedMotion: boolean;
}

export const sceneStore: SceneStore = {
  scrollProgress: 0,
  smoothProgress: 0,
  scrollVelocity: 0,
  activeAct: 0,
  pointer: { x: 0, y: 0 },
  isLoaded: false,
  loadProgress: 0,
  isMobile: false,
  prefersReducedMotion: false,
};
```

### 5.2 Procedural Multi-Stage Axial Turbofan (`frontend/src/components/canvas/TurbofanEngine3D.tsx`)

Generates 6 anatomically inspired, scroll-explodable propulsion stages (**Fan**, **LPC**, **HPC**, **Combustor**, **HPT**, **LPT**) using concentric wireframe rings, anodized titanium torus frames, and radial blade spokes:

```tsx
"use client";

import React, { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { sceneStore } from "@/state/sceneStore";
import { smoothstep } from "@/utils/math";

interface StageSpec {
  id: string;
  baseX: number;
  explodeOffset: number;
  radius: number;
  depth: number;
  blades: number;
  color: string;
  emissive?: string;
  emissiveIntensity?: number;
  spinFactor: number;
}

const STAGES: StageSpec[] = [
  { id: "fan",       baseX: -2.4, explodeOffset: -2.1, radius: 1.85, depth: 0.35, blades: 18, color: "#93b4d4", spinFactor: 0.55 },
  { id: "lpc",       baseX: -1.4, explodeOffset: -1.1, radius: 1.38, depth: 0.42, blades: 24, color: "#7d9db8", spinFactor: 0.90 },
  { id: "hpc",       baseX: -0.3, explodeOffset: -0.1, radius: 1.08, depth: 0.58, blades: 28, color: "#d99b43", emissive: "#d99b43", emissiveIntensity: 0.45, spinFactor: 1.35 },
  { id: "combustor", baseX:  0.7, explodeOffset:  0.7, radius: 1.02, depth: 0.48, blades: 12, color: "#d96055", emissive: "#d96055", emissiveIntensity: 1.25, spinFactor: 0.10 },
  { id: "hpt",       baseX:  1.6, explodeOffset:  1.6, radius: 1.18, depth: 0.42, blades: 24, color: "#d99b43", emissive: "#d99b43", emissiveIntensity: 0.55, spinFactor: 1.35 },
  { id: "lpt",       baseX:  2.6, explodeOffset:  2.5, radius: 1.56, depth: 0.52, blades: 22, color: "#6ca6a2", spinFactor: 0.72 },
];

export function TurbofanEngine3D() {
  const rootRef = useRef<THREE.Group>(null);
  const stageRefs = useRef<(THREE.Group | null)[]>([]);
  const rotorRefs = useRef<(THREE.Group | null)[]>([]);

  const bladeAngles = useMemo(
    () => STAGES.map((s) => Array.from({ length: s.blades }, (_, i) => (i / s.blades) * Math.PI * 2)),
    []
  );

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const p = sceneStore.smoothProgress;
    const reduced = sceneStore.prefersReducedMotion;

    // Explode smoothly during Act 02 (0.20 -> 0.48), hold during Act 03, partially reconverge in Act 04
    const explodeIn = smoothstep(0.18, 0.46, p);
    const settleOut = smoothstep(0.76, 0.96, p) * 0.72;
    const spread = Math.max(0, explodeIn - settleOut);

    // Subtle pointer tilt on entire engine assembly
    if (rootRef.current) {
      const targetRotY = reduced ? 0.18 : 0.18 + sceneStore.pointer.x * 0.14;
      const targetRotX = reduced ? 0.06 : 0.06 - sceneStore.pointer.y * 0.09;
      rootRef.current.rotation.y = THREE.MathUtils.lerp(rootRef.current.rotation.y, targetRotY, 0.05);
      rootRef.current.rotation.x = THREE.MathUtils.lerp(rootRef.current.rotation.x, targetRotX, 0.05);
    }

    STAGES.forEach((stage, idx) => {
      const g = stageRefs.current[idx];
      if (g) {
        g.position.x = stage.baseX + stage.explodeOffset * spread;
      }
      const r = rotorRefs.current[idx];
      if (r && !reduced) {
        r.rotation.x += dt * stage.spinFactor * (0.45 + p * 0.65);
      }
    });

    // Optional subtle breathing oscillation on clock
    if (rootRef.current && !reduced) {
      rootRef.current.position.y = Math.sin(clock.getElapsedTime() * 0.55) * 0.06;
    }
  });

  return (
    <group ref={rootRef} position={[1.1, 0, 0]}>
      {/* Central titanium shaft */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.14, 0.14, 9.2, 24]} />
        <meshStandardMaterial color="#3b4758" metalness={0.85} roughness={0.32} />
      </mesh>

      {/* Outer translucent nacelle wireframe */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[2.05, 1.72, 6.2, 36, 4, true]} />
        <meshBasicMaterial color="#93b4d4" wireframe transparent opacity={0.07} />
      </mesh>

      {STAGES.map((stage, idx) => (
        <group
          key={stage.id}
          ref={(el) => { stageRefs.current[idx] = el; }}
          position={[stage.baseX, 0, 0]}
        >
          {/* Outer casing ring */}
          <mesh rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[stage.radius, 0.032, 12, 64]} />
            <meshStandardMaterial
              color={stage.color}
              emissive={stage.emissive ?? "#000000"}
              emissiveIntensity={stage.emissiveIntensity ?? 0}
              metalness={0.8}
              roughness={0.25}
              toneMapped={!stage.emissive}
            />
          </mesh>

          {/* Secondary structural ring */}
          <mesh rotation={[0, Math.PI / 2, 0]} position={[stage.depth * 0.35, 0, 0]}>
            <torusGeometry args={[stage.radius * 0.94, 0.015, 8, 48]} />
            <meshBasicMaterial color={stage.color} transparent opacity={0.35} />
          </mesh>

          {/* Rotating blade disk */}
          <group ref={(el) => { rotorRefs.current[idx] = el; }}>
            {bladeAngles[idx].map((angle, bIdx) => (
              <mesh
                key={bIdx}
                position={[0, Math.cos(angle) * (stage.radius * 0.55), Math.sin(angle) * (stage.radius * 0.55)]}
                rotation={[angle, 0.22, 0]}
              >
                <boxGeometry args={[stage.depth * 0.55, stage.radius * 0.72, 0.025]} />
                <meshStandardMaterial color={stage.color} metalness={0.82} roughness={0.28} transparent opacity={0.78} />
              </mesh>
            ))}
          </group>
        </group>
      ))}
    </group>
  );
}
```

### 5.3 Scroll-Swept Laser X-Ray Scan Plane (`frontend/src/components/canvas/ThermalScanPlane.tsx`)

Sweeps a crisp, restrained laser ring axially across the turbofan during **Act 03** (`0.46 → 0.78`) to highlight thermal sensor inspection:

```tsx
"use client";

import React, { useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { sceneStore } from "@/state/sceneStore";
import { smoothstep } from "@/utils/math";

export function ThermalScanPlane() {
  const ringRef = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);

  useFrame(() => {
    const mesh = ringRef.current;
    const mat = matRef.current;
    if (!mesh || !mat) return;

    const p = sceneStore.smoothProgress;
    const activeIn = smoothstep(0.42, 0.50, p);
    const activeOut = 1 - smoothstep(0.74, 0.82, p);
    const opacity = activeIn * activeOut * 0.85;

    const scanT = THREE.MathUtils.clamp((p - 0.44) / 0.34, 0, 1);
    mesh.position.x = THREE.MathUtils.lerp(-4.2, 4.2, scanT);
    mat.opacity = opacity;
    mesh.visible = opacity > 0.01;
  });

  return (
    <mesh ref={ringRef} rotation={[0, Math.PI / 2, 0]} position={[0, 0, 0]} visible={false}>
      <ringGeometry args={[1.95, 2.04, 64]} />
      <meshBasicMaterial
        ref={matRef}
        color={new THREE.Color(2.4, 0.62, 0.38)}
        transparent
        opacity={0}
        side={THREE.DoubleSide}
        toneMapped={false}
      />
    </mesh>
  );
}
```

### 5.4 Instanced Airflow Telemetry Particles (`frontend/src/components/canvas/AirflowTelemetryPoints.tsx`)

Lightweight axial particle stream (`1,600` desktop / `560` mobile) shifting from **sage-teal** at the intake fan to **aviation amber / thermal coral** exiting the combustor & turbine:

```tsx
"use client";

import React, { useMemo, useRef, useEffect } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { sceneStore } from "@/state/sceneStore";

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export function AirflowTelemetryPoints() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const count = typeof window !== "undefined" && window.innerWidth < 768 ? 560 : 1600;

  const particles = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        x: (Math.random() - 0.5) * 14,
        radius: 0.35 + Math.random() * 1.45,
        angle: Math.random() * Math.PI * 2,
        speed: 1.8 + Math.random() * 2.6,
        scale: 0.018 + Math.random() * 0.028,
      })),
    [count]
  );

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    particles.forEach((p, i) => {
      const heat = THREE.MathUtils.clamp((p.x + 3.5) / 7.5, 0, 1);
      _color.setRGB(
        THREE.MathUtils.lerp(0.42, 1.35, heat),
        THREE.MathUtils.lerp(0.65, 0.58, heat),
        THREE.MathUtils.lerp(0.64, 0.28, heat)
      );
      mesh.setColorAt(i, _color);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [particles]);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh || sceneStore.prefersReducedMotion) return;
    const dt = Math.min(delta, 0.05);
    const speedMult = 1 + sceneStore.smoothProgress * 0.9;

    for (let i = 0; i < count; i++) {
      const p = particles[i];
      p.x += p.speed * speedMult * dt;
      if (p.x > 7.2) p.x = -7.2;

      const y = Math.cos(p.angle) * p.radius;
      const z = Math.sin(p.angle) * p.radius;
      _dummy.position.set(p.x, y, z);
      _dummy.scale.set(p.scale * 4.5, p.scale, p.scale);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]} position={[1.1, 0, 0]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0.55} toneMapped={false} />
    </instancedMesh>
  );
}
```

---

## 6. Right-Edge Route Rail & HUD Chrome (`HudChrome.tsx`)

* **Top Hairline Progress Line:** `2px` height at `top-0 left-0`, width driven by `sceneStore.smoothProgress * 100%` via `requestAnimationFrame` (zero React state).
* **Bottom-Left Act Counter:** Monospace `tabular-nums` indicator (`01 / 04 — Propulsion Overview` → `04 / 04 — Hold-Out Validation`).
* **Right-Edge 4-Stop Route Rail:** Four quiet clickable nodes allowing direct Lenis smooth-scroll jumps to `0%`, `34%`, `62%`, and `94%` (`pointer-events-auto`), with active amber indicator dot.

---

## 7. Pre-Ship QA Checklist (Landing Page Only)

* \[ \] **Zero React Re-Renders on Scroll:** Scrolling `0% → 100%` produces **0 React re-renders** on `page.tsx`, `SceneCanvas`, and `TurbofanEngine3D`.
* \[ \] **Real 3D Exploded Disassembly Visible:** Scrolling from Act 01 → Act 02 cleanly separates all 6 axial stages (**Fan → LPT**) along the shaft.
* \[ \] **Laser X-Ray Scanline Active:** Act 03 sweeps the coral scan ring across the combustor/turbine stages.
* \[ \] **WCAG AA Legibility:** Every heading, paragraph, and proof-strip metric stays clearly readable over the directional dark scrim at `1440×900`, `1280×720`, `768×1024`, and `390×844`.
* \[ \] **Zero Regressions on `/console`:** All **Open console →** CTAs navigate cleanly to `/console`; `npm run typecheck && npm run lint && npm run build` exits `0`.