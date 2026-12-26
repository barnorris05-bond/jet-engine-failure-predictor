"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";

import { sceneStore } from "@/state/sceneStore";

// Pre-allocated combustor pointLight ramp: Electric Cobalt (#818CF8) -> Signal Rose (#F43F5E).
const COBALT_LIGHT = new THREE.Color("#818CF8");
const ROSE_LIGHT = new THREE.Color("#F43F5E");

/**
 * 3-point aerospace PBR studio rig + procedural PMREM lightformer environment
 * tuned to Mach Ice & Electric Cobalt.
 * Zero external HDR fetches; all temporary PMREM resources are disposed on unmount.
 */
export default function StudioLighting() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const combustorLightRef = useRef<THREE.PointLight>(null);

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color("#040812");

    const disposables: Array<{ dispose: () => void }> = [];

    const addLightformer = (
      position: [number, number, number],
      rotation: [number, number, number],
      scale: [number, number, number],
      color: string,
      intensity: number,
    ) => {
      const geo = new THREE.PlaneGeometry(1, 1);
      const col = new THREE.Color(color).multiplyScalar(intensity);
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(position[0], position[1], position[2]);
      mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
      mesh.scale.set(scale[0], scale[1], scale[2]);
      envScene.add(mesh);
      disposables.push(geo, mat);
    };

    // Overhead ice-white studio strip for bright specular blade streaks
    addLightformer([0, 7.5, 1.5], [Math.PI / 2, 0, 0], [16, 2.2, 1], "#F1F5F9", 3.6);
    // Front-right key strip matching directional key light
    addLightformer([7.5, 3.2, 6.2], [0, -Math.PI * 0.34, 0], [3.5, 8.5, 1], "#dce9f7", 3.2);
    // Rear-left Mach cyan rim strip for crisp edge reflections
    addLightformer([-7.2, -2.0, -5.2], [0, Math.PI * 0.72, 0], [11, 2.6, 1], "#38BDF8", 3.0);
    // Subtle lower Electric Cobalt bounce so undersides stay crisp
    addLightformer([0, -7.0, 2.5], [-Math.PI / 2, 0, 0], [14, 3.0, 1], "#818CF8", 1.5);
    // Aft cobalt-rose core reflection accent
    addLightformer([1.8, 0.4, -6.5], [0, 0, 0], [5.5, 1.6, 1], "#818CF8", 1.7);

    const envRT = pmrem.fromScene(envScene, 0.04);
    const previousEnv = scene.environment;
    scene.environment = envRT.texture;

    return () => {
      if (scene.environment === envRT.texture) {
        scene.environment = previousEnv;
      }
      envRT.dispose();
      pmrem.dispose();
      for (let i = 0; i < disposables.length; i += 1) {
        disposables[i].dispose();
      }
    };
  }, [gl, scene]);

  useFrame(({ clock }) => {
    const light = combustorLightRef.current;
    if (!light) return;
    const p = sceneStore.smoothProgress;
    const pulse = sceneStore.prefersReducedMotion ? 0 : Math.sin(clock.getElapsedTime() * 2.1) * 0.3;
    light.intensity = 2.6 + pulse + p * 1.4;
    light.color.lerpColors(COBALT_LIGHT, ROSE_LIGHT, Math.min(1, Math.max(0, p * 1.25)));
  });

  return (
    <>
      <hemisphereLight args={["#dce9f7", "#0B1324", 0.58]} />
      <directionalLight position={[8, 6, 7]} intensity={2.3} color="#dce9f7" />
      <directionalLight position={[-6, -3, -5]} intensity={1.35} color="#38BDF8" />
      <directionalLight position={[-4, 4, -6]} intensity={0.75} color="#818CF8" />
      <pointLight
        ref={combustorLightRef}
        position={[1.55, 0, 0]}
        intensity={2.6}
        distance={6}
        decay={2}
        color="#818CF8"
      />
    </>
  );
}
