"use client";

import { useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";

import { sceneStore } from "@/state/sceneStore";
import { damp, lerp, smoothstep } from "@/utils/math";

type CameraKey = {
  p: number;
  pos: THREE.Vector3;
  tgt: THREE.Vector3;
  fov: number;
};

// Scroll-driven 4-act camera choreography (engine root sits at [0.9, 0, 0], intake at -X, exhaust at +X).
const CAMERA_KEYS: CameraKey[] = [
  // Act 01 (Hero): front-right 3/4 view showcasing the spiral spinner cone, 22 fan blades, and cutaway core on the right.
  { p: 0.0, pos: new THREE.Vector3(-5.6, 1.45, 8.6), tgt: new THREE.Vector3(-1.05, -0.05, 0.0), fov: 36 },
  // Act 02 (Exploded Subsystems): dolly in, framing the 6 separated stages + guide rails on the left of right-hand copy.
  { p: 0.34, pos: new THREE.Vector3(-1.6, 1.05, 7.6), tgt: new THREE.Vector3(2.85, 0.0, 0.0), fov: 36 },
  // Act 03 (Thermal X-Ray): elevated reverse flank view watching the coral laser ring sweep across the combustor & LPT.
  { p: 0.62, pos: new THREE.Vector3(3.8, 1.85, 6.4), tgt: new THREE.Vector3(-0.75, -0.05, 0.0), fov: 35 },
  // Act 04 (Validation): calm symmetrical silhouette behind executive KPI summary.
  { p: 0.84, pos: new THREE.Vector3(0.9, 0.9, 9.6), tgt: new THREE.Vector3(0.9, -0.25, 0.0), fov: 37 },
  { p: 1.0, pos: new THREE.Vector3(0.9, 0.9, 10.0), tgt: new THREE.Vector3(0.9, -0.25, 0.0), fov: 37 },
];

// Pre-allocated vectors: zero per-frame allocations in useFrame.
const _pos = new THREE.Vector3();
const _tgt = new THREE.Vector3();

export default function SceneDirector() {
  const smoothPointerX = useRef(0);
  const smoothPointerY = useRef(0);

  useFrame((state, delta) => {
    const cam = state.camera as THREE.PerspectiveCamera;
    const dt = Math.min(delta, 0.05);
    const p = Math.min(1, Math.max(0, sceneStore.smoothProgress));
    const reduced = sceneStore.prefersReducedMotion;

    let seg = 0;
    while (seg < CAMERA_KEYS.length - 2 && p > CAMERA_KEYS[seg + 1].p) seg += 1;
    const a = CAMERA_KEYS[seg];
    const b = CAMERA_KEYS[seg + 1];
    const t = smoothstep(a.p, b.p, p);

    _pos.lerpVectors(a.pos, b.pos, t);
    _tgt.lerpVectors(a.tgt, b.tgt, t);
    const fov = lerp(a.fov, b.fov, t);

    // Fit the engine into narrow / portrait viewports cleanly.
    const aspect = state.viewport.aspect || 1.6;
    const fit = aspect < 1.15 ? Math.min(1.85, 1.15 / Math.max(aspect, 0.35)) : 1;
    if (aspect < 0.85) {
      // On narrow mobile screens, center target on the engine axis so it doesn't drift off-screen.
      _tgt.x = lerp(_tgt.x, 0.9, 0.65);
    }
    _pos.sub(_tgt).multiplyScalar(fit).add(_tgt);

    // Subtle damped mouse parallax.
    smoothPointerX.current = damp(smoothPointerX.current, reduced ? 0 : sceneStore.pointer.x, 3.5, dt);
    smoothPointerY.current = damp(smoothPointerY.current, reduced ? 0 : sceneStore.pointer.y, 3.5, dt);
    _pos.x += smoothPointerX.current * 0.42;
    _pos.y -= smoothPointerY.current * 0.28;
    _tgt.x += smoothPointerX.current * 0.1;
    _tgt.y -= smoothPointerY.current * 0.07;

    cam.position.copy(_pos);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    cam.lookAt(_tgt);
  });

  return null;
}
