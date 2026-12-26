"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";

import { sceneStore } from "@/state/sceneStore";
import { clamp, lerp } from "@/utils/math";

// Pre-allocated scratch objects (zero per-frame allocations).
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

type Particle = {
  x: number;
  baseRadius: number;
  angle: number;
  speed: number;
  scale: number;
  swirlSign: number;
};

/**
 * Cryo Teal / Mach Cyan (#2DD4BF / #38BDF8) at intake -> Electric Cobalt (#818CF8) at core -> Signal Rose (#F43F5E) at exhaust.
 */
function heatColor(heat: number, out: THREE.Color) {
  if (heat < 0.35) {
    const t = heat / 0.35;
    out.setRGB(lerp(0.176, 0.22, t), lerp(0.831, 0.741, t), lerp(0.749, 0.973, t));
  } else if (heat < 0.7) {
    const t = (heat - 0.35) / 0.35;
    out.setRGB(lerp(0.22, 0.506, t), lerp(0.741, 0.549, t), lerp(0.973, 0.973, t));
  } else {
    const t = (heat - 0.7) / 0.3;
    out.setRGB(lerp(0.506, 0.957, t), lerp(0.549, 0.247, t), lerp(0.973, 0.369, t));
  }
}

/** Convergent-divergent radial envelope matching intake -> HPC core -> exhaust plume. */
function radialEnvelope(x: number, baseRadius: number): number {
  const corePinch = Math.exp(-Math.pow((x - 0.35) / 2.2, 2)) * 0.34;
  return Math.max(0.28, baseRadius * (1 - corePinch));
}

export default function AirflowTelemetryPoints() {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  // 1,800 desktop particles, scaled to 600 on mobile (< 768px) or low-core (<= 4) devices.
  const count = useMemo(() => {
    if (typeof window === "undefined") return 600;
    const lowPower = (navigator.hardwareConcurrency ?? 8) <= 4;
    const mobile = window.innerWidth < 768;
    return mobile || lowPower ? 600 : 1800;
  }, []);

  const particles = useMemo<Particle[]>(
    () =>
      Array.from({ length: count }, (_, idx) => ({
        x: (Math.random() - 0.5) * 14.4,
        baseRadius: 0.36 + Math.random() * 1.44,
        angle: Math.random() * Math.PI * 2,
        speed: 2.0 + Math.random() * 2.8,
        scale: 0.008 + Math.random() * 0.013,
        swirlSign: idx % 2 === 0 ? 1 : 0.65,
      })),
    [count],
  );

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      const r = radialEnvelope(p.x, p.baseRadius);
      heatColor(clamp((p.x + 2.6) / 5.4, 0, 1), _color);
      mesh.setColorAt(i, _color);

      _dummy.position.set(p.x, Math.cos(p.angle) * r, Math.sin(p.angle) * r);
      _dummy.scale.set(p.scale * 7.5, p.scale, p.scale);
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [particles]);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh || sceneStore.prefersReducedMotion) return;
    const dt = Math.min(delta, 0.05);
    const velBoost = Math.min(2.6, Math.abs(sceneStore.scrollVelocity) * 0.06);
    const speedMult = 1 + sceneStore.smoothProgress * 0.85 + velBoost;
    const swirlSpeed = 0.55 + velBoost * 0.85;
    const streakFactor = 7.2 + velBoost * 3.0;

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      p.x += p.speed * speedMult * dt;
      if (p.x > 7.2) p.x = -7.2;
      p.angle += p.swirlSign * swirlSpeed * dt * (p.x > -0.5 ? 1.25 : 0.45);

      const r = radialEnvelope(p.x, p.baseRadius);
      heatColor(clamp((p.x + 2.6) / 5.4, 0, 1), _color);
      mesh.setColorAt(i, _color);

      _dummy.position.set(p.x, Math.cos(p.angle) * r, Math.sin(p.angle) * r);
      _dummy.scale.set(p.scale * streakFactor, p.scale, p.scale);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]} position={[0.9, 0, 0]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0.48} toneMapped={false} depthWrite={false} />
    </instancedMesh>
  );
}
