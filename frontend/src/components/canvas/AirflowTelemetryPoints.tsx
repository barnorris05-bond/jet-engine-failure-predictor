"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";

import { sceneStore } from "@/state/sceneStore";
import { clamp, lerp } from "@/utils/math";

// Pre-allocated scratch objects (no per-frame allocations).
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

type Particle = {
  x: number;
  radius: number;
  angle: number;
  speed: number;
  scale: number;
};

/** Sage-teal at the intake -> aviation amber through the HPC -> thermal coral at the turbine. */
function heatColor(heat: number, out: THREE.Color) {
  if (heat < 0.5) {
    const t = heat / 0.5;
    out.setRGB(lerp(0.42, 0.85, t), lerp(0.65, 0.62, t), lerp(0.64, 0.36, t));
  } else {
    const t = (heat - 0.5) / 0.5;
    out.setRGB(lerp(0.85, 0.85, t), lerp(0.62, 0.38, t), lerp(0.36, 0.33, t));
  }
}

export default function AirflowTelemetryPoints() {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  // 1,600 desktop particles, scaled to 0.35x on mobile or low-power GPUs.
  const count = useMemo(() => {
    if (typeof window === "undefined") return 900;
    const lowPower = (navigator.hardwareConcurrency ?? 8) <= 4;
    const base = 1600;
    return window.innerWidth < 768 || lowPower ? Math.round(base * 0.35) : base;
  }, []);

  const particles = useMemo<Particle[]>(
    () =>
      Array.from({ length: count }, () => ({
        x: (Math.random() - 0.5) * 14,
        radius: 0.35 + Math.random() * 1.45,
        angle: Math.random() * Math.PI * 2,
        speed: 1.8 + Math.random() * 2.6,
        scale: 0.018 + Math.random() * 0.028,
      })),
    [count],
  );

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      heatColor(clamp((p.x + 3.5) / 7.5, 0, 1), _color);
      mesh.setColorAt(i, _color);

      _dummy.position.set(p.x, Math.cos(p.angle) * p.radius, Math.sin(p.angle) * p.radius);
      _dummy.scale.set(p.scale * 4.5, p.scale, p.scale);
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
    const speedMult = 1 + sceneStore.smoothProgress * 0.9;

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      p.x += p.speed * speedMult * dt;
      if (p.x > 7.2) p.x = -7.2;

      _dummy.position.set(p.x, Math.cos(p.angle) * p.radius, Math.sin(p.angle) * p.radius);
      _dummy.scale.set(p.scale * 4.5, p.scale, p.scale);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]} position={[0.9, 0, 0]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0.55} toneMapped={false} depthWrite={false} />
    </instancedMesh>
  );
}
