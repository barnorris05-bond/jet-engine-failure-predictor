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

// Scroll-driven camera choreography (see blueprint matrix, section 4).
const CAMERA_KEYS: CameraKey[] = [
  { p: 0.0, pos: new THREE.Vector3(5.6, 1.5, 7.8), tgt: new THREE.Vector3(-0.6, 0, 0), fov: 36 },
  { p: 0.37, pos: new THREE.Vector3(3.6, 1.2, 7.8), tgt: new THREE.Vector3(2.2, 0.05, 0), fov: 35 },
  { p: 0.63, pos: new THREE.Vector3(-3.4, 2.2, 6.0), tgt: new THREE.Vector3(0.2, 0, 0.1), fov: 35 },
  { p: 0.82, pos: new THREE.Vector3(0.9, 1.1, 10.2), tgt: new THREE.Vector3(0.9, -0.2, 0), fov: 38 },
  { p: 1.0, pos: new THREE.Vector3(0.9, 1.15, 10.8), tgt: new THREE.Vector3(0.9, -0.2, 0), fov: 38 },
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

    // Fit the engine into narrow / portrait viewports.
    const aspect = state.viewport.aspect || 1.6;
    const fit = aspect < 1.15 ? Math.min(1.85, 1.15 / Math.max(aspect, 0.35)) : 1;
    _pos.sub(_tgt).multiplyScalar(fit).add(_tgt);

    // Subtle damped mouse parallax.
    smoothPointerX.current = damp(smoothPointerX.current, reduced ? 0 : sceneStore.pointer.x, 3.5, dt);
    smoothPointerY.current = damp(smoothPointerY.current, reduced ? 0 : sceneStore.pointer.y, 3.5, dt);
    _pos.x += smoothPointerX.current * 0.45;
    _pos.y -= smoothPointerY.current * 0.3;
    _tgt.x += smoothPointerX.current * 0.12;
    _tgt.y -= smoothPointerY.current * 0.08;

    cam.position.copy(_pos);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    cam.lookAt(_tgt);
  });

  return null;
}
