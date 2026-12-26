"use client";

import { useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";

import { sceneStore } from "@/state/sceneStore";
import { clamp, lerp, smoothstep } from "@/utils/math";

// HDR linear colours (> 1.0) so only the scan ring passes the selective Bloom threshold.
// Mach Cyan primary inspection ring (#38BDF8) + Signal Rose hot-zone outer edge (#F43F5E).
const SCAN_RING_COLOR = new THREE.Color(0.38, 1.55, 2.35);
const SCAN_HOT_EDGE_COLOR = new THREE.Color(2.25, 0.34, 0.62);

/**
 * Scroll-swept precision thermal X-ray inspection plane.
 * Glides axially across the exploded stages during Act 03 (0.46 -> 0.78),
 * dynamically illuminating HPC (s_11) and LPT (s_4) as it passes.
 */
export default function ThermalScanPlane() {
  const groupRef = useRef<THREE.Group>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const outerRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const discMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const scanLightRef = useRef<THREE.PointLight>(null);

  useFrame(() => {
    const group = groupRef.current;
    const ringMat = ringMatRef.current;
    const outerRingMat = outerRingMatRef.current;
    const discMat = discMatRef.current;
    const scanLight = scanLightRef.current;
    if (!group || !ringMat || !outerRingMat || !discMat) return;

    const p = sceneStore.smoothProgress;
    const activeIn = smoothstep(0.43, 0.49, p);
    const activeOut = 1 - smoothstep(0.74, 0.81, p);
    const opacity = activeIn * activeOut;

    const scanT = clamp((p - 0.46) / 0.32, 0, 1);
    const x = lerp(-4.5, 4.9, scanT);
    group.position.x = x;

    ringMat.opacity = opacity * 0.95;
    outerRingMat.opacity = opacity * 0.78;
    discMat.opacity = opacity * 0.08;
    group.visible = opacity > 0.01;

    if (scanLight) {
      scanLight.intensity = opacity * 6.8;
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh rotation={[0, Math.PI / 2, 0]}>
        <ringGeometry args={[1.92, 1.98, 72]} />
        <meshBasicMaterial
          ref={ringMatRef}
          color={SCAN_RING_COLOR}
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          toneMapped={false}
          depthWrite={false}
        />
      </mesh>
      <mesh rotation={[0, Math.PI / 2, 0]}>
        <ringGeometry args={[2.04, 2.08, 72]} />
        <meshBasicMaterial
          ref={outerRingMatRef}
          color={SCAN_HOT_EDGE_COLOR}
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          toneMapped={false}
          depthWrite={false}
        />
      </mesh>
      <mesh rotation={[0, Math.PI / 2, 0]}>
        <circleGeometry args={[1.92, 64]} />
        <meshBasicMaterial
          ref={discMatRef}
          color={SCAN_RING_COLOR}
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          toneMapped={false}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <pointLight ref={scanLightRef} position={[0, 0, 0.8]} intensity={0} distance={4.4} decay={2} color="#38BDF8" />
    </group>
  );
}
