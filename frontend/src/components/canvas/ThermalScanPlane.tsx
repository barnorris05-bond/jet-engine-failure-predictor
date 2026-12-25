"use client";

import { useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";

import { sceneStore } from "@/state/sceneStore";
import { clamp, lerp, smoothstep } from "@/utils/math";

// HDR linear colour (> 1.0) so only the scan ring passes the selective Bloom threshold.
const SCAN_COLOR = new THREE.Color(2.4, 0.62, 0.38);

/**
 * Scroll-swept laser X-ray scanline.
 * Sweeps axially across the exploded turbofan during Act 03 (0.46 -> 0.78).
 */
export default function ThermalScanPlane() {
  const ringRef = useRef<THREE.Mesh>(null);
  const discRef = useRef<THREE.Mesh>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const discMatRef = useRef<THREE.MeshBasicMaterial>(null);

  useFrame(() => {
    const ring = ringRef.current;
    const disc = discRef.current;
    const ringMat = ringMatRef.current;
    const discMat = discMatRef.current;
    if (!ring || !disc || !ringMat || !discMat) return;

    const p = sceneStore.smoothProgress;
    const activeIn = smoothstep(0.42, 0.5, p);
    const activeOut = 1 - smoothstep(0.74, 0.82, p);
    const opacity = activeIn * activeOut;

    const scanT = clamp((p - 0.44) / 0.34, 0, 1);
    const x = lerp(-4.6, 4.9, scanT);

    ring.position.x = x;
    disc.position.x = x;

    ringMat.opacity = opacity * 0.9;
    discMat.opacity = opacity * 0.07;
    ring.visible = opacity > 0.01;
    disc.visible = opacity > 0.01;
  });

  return (
    <group>
      <mesh ref={ringRef} rotation={[0, Math.PI / 2, 0]} visible={false}>
        <ringGeometry args={[1.96, 2.04, 64]} />
        <meshBasicMaterial
          ref={ringMatRef}
          color={SCAN_COLOR}
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          toneMapped={false}
          depthWrite={false}
        />
      </mesh>
      <mesh ref={discRef} rotation={[0, Math.PI / 2, 0]} visible={false}>
        <circleGeometry args={[1.96, 64]} />
        <meshBasicMaterial
          ref={discMatRef}
          color={SCAN_COLOR}
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          toneMapped={false}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
}
