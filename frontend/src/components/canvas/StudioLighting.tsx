"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";

import { sceneStore } from "@/state/sceneStore";

/**
 * 3-point aerospace PBR studio rig + procedural PMREM lightformer environment.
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
    envScene.background = new THREE.Color("#05070b");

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

    // Overhead cool titanium softbox strip for crisp blade specular streaks
    addLightformer([0, 7.5, 1.5], [Math.PI / 2, 0, 0], [16, 2.2, 1], "#dce9f7", 3.4);
    // Front-right key strip matching directional key light
    addLightformer([7.5, 3.2, 6.2], [0, -Math.PI * 0.34, 0], [3.5, 8.5, 1], "#e6f0fa", 3.0);
    // Rear-left aviation amber rim strip for turbine edge highlights
    addLightformer([-7.2, -2.0, -5.2], [0, Math.PI * 0.72, 0], [11, 2.6, 1], "#d99b43", 2.8);
    // Subtle lower steel bounce so undersides remain legible
    addLightformer([0, -7.0, 2.5], [-Math.PI / 2, 0, 0], [14, 3.0, 1], "#354962", 1.1);
    // Warm core accent reflection strip
    addLightformer([1.8, 0.4, -6.5], [0, 0, 0], [5.5, 1.6, 1], "#d95d52", 1.8);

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
    const pulse = sceneStore.prefersReducedMotion ? 0 : Math.sin(clock.getElapsedTime() * 2.1) * 0.28;
    light.intensity = 2.4 + pulse + p * 1.4;
  });

  return (
    <>
      <hemisphereLight args={["#b6cce3", "#10141c", 0.55]} />
      <directionalLight position={[8, 6, 7]} intensity={2.2} color="#dce9f7" />
      <directionalLight position={[-6, -3, -5]} intensity={1.1} color="#d99b43" />
      <pointLight
        ref={combustorLightRef}
        position={[1.55, 0, 0]}
        intensity={2.4}
        distance={6}
        decay={2}
        color="#d96055"
      />
    </>
  );
}
