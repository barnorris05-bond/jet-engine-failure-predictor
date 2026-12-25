"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";

import { sceneStore } from "@/state/sceneStore";
import { damp, smoothstep } from "@/utils/math";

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

// Six anatomically inspired, scroll-explodable axial turbofan stages.
const STAGES: StageSpec[] = [
  { id: "fan", baseX: -2.4, explodeOffset: -2.1, radius: 1.85, depth: 0.35, blades: 18, color: "#93b4d4", spinFactor: 0.55 },
  { id: "lpc", baseX: -1.4, explodeOffset: -1.1, radius: 1.38, depth: 0.42, blades: 24, color: "#7d9db8", spinFactor: 0.9 },
  { id: "hpc", baseX: -0.3, explodeOffset: -0.1, radius: 1.08, depth: 0.58, blades: 28, color: "#d99b43", emissive: "#d99b43", emissiveIntensity: 0.45, spinFactor: 1.35 },
  { id: "combustor", baseX: 0.7, explodeOffset: 0.7, radius: 1.02, depth: 0.48, blades: 12, color: "#d96055", emissive: "#ff7a5c", emissiveIntensity: 1.6, spinFactor: 0.1 },
  { id: "hpt", baseX: 1.6, explodeOffset: 1.6, radius: 1.18, depth: 0.42, blades: 24, color: "#d99b43", emissive: "#d99b43", emissiveIntensity: 0.55, spinFactor: 1.35 },
  { id: "lpt", baseX: 2.6, explodeOffset: 2.5, radius: 1.56, depth: 0.52, blades: 22, color: "#6ca6a2", spinFactor: 0.72 },
];

// Pre-allocated scratch object. Never allocate inside useFrame.
const _dummy = new THREE.Object3D();

type StageProps = {
  stage: StageSpec;
  angles: number[];
  setStageRef: (el: THREE.Group | null) => void;
  setRotorRef: (el: THREE.Group | null) => void;
};

function TurbineStage({ stage, angles, setStageRef, setRotorRef }: StageProps) {
  const bladesRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const mesh = bladesRef.current;
    if (!mesh) return;
    for (let i = 0; i < angles.length; i += 1) {
      const a = angles[i];
      _dummy.position.set(0, Math.cos(a) * stage.radius * 0.55, Math.sin(a) * stage.radius * 0.55);
      _dummy.rotation.set(a, 0.22, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [angles, stage]);

  return (
    <group ref={setStageRef} position={[stage.baseX, 0, 0]}>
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

      {/* Inner hub ring */}
      <mesh rotation={[0, Math.PI / 2, 0]} position={[-stage.depth * 0.2, 0, 0]}>
        <torusGeometry args={[stage.radius * 0.22, 0.022, 8, 32]} />
        <meshStandardMaterial color="#566274" metalness={0.85} roughness={0.3} />
      </mesh>

      {/* Rotating blade disk (single instanced draw call per stage) */}
      <group ref={setRotorRef}>
        <instancedMesh ref={bladesRef} args={[undefined, undefined, stage.blades]} frustumCulled={false}>
          <boxGeometry args={[stage.depth * 0.55, stage.radius * 0.72, 0.025]} />
          <meshStandardMaterial
            color={stage.color}
            metalness={0.82}
            roughness={0.28}
            transparent
            opacity={0.78}
          />
        </instancedMesh>
      </group>
    </group>
  );
}

export default function TurbofanEngine3D() {
  const rootRef = useRef<THREE.Group>(null);
  const stageRefs = useRef<(THREE.Group | null)[]>([]);
  const rotorRefs = useRef<(THREE.Group | null)[]>([]);
  const casingMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const bladeAngles = useMemo(
    () => STAGES.map((stage) => Array.from({ length: stage.blades }, (_, i) => (i / stage.blades) * Math.PI * 2)),
    [],
  );

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const p = sceneStore.smoothProgress;
    const reduced = sceneStore.prefersReducedMotion;

    // Explode during Act 02 (0.18 -> 0.46), hold through Act 03, partially reconverge in Act 04.
    const explodeIn = smoothstep(0.18, 0.46, p);
    const settleOut = smoothstep(0.76, 0.96, p) * 0.72;
    const spread = Math.max(0, explodeIn - settleOut);

    const root = rootRef.current;
    if (root) {
      const targetRotY = reduced ? 0.18 : 0.18 + sceneStore.pointer.x * 0.14;
      const targetRotX = reduced ? 0.06 : 0.06 - sceneStore.pointer.y * 0.09;
      root.rotation.y = damp(root.rotation.y, targetRotY, 4, dt);
      root.rotation.x = damp(root.rotation.x, targetRotX, 4, dt);
      root.position.y = reduced ? 0 : Math.sin(clock.getElapsedTime() * 0.55) * 0.06;
    }

    for (let idx = 0; idx < STAGES.length; idx += 1) {
      const stage = STAGES[idx];
      const group = stageRefs.current[idx];
      if (group) group.position.x = stage.baseX + stage.explodeOffset * spread;

      const rotor = rotorRefs.current[idx];
      if (rotor && !reduced) rotor.rotation.x += dt * stage.spinFactor * (0.45 + p * 0.65);
    }

    // The outer nacelle dissolves as the stages separate.
    const casing = casingMatRef.current;
    if (casing) {
      const opacity = 0.07 * (1 - spread * 0.8);
      if (Math.abs(casing.opacity - opacity) > 0.001) casing.opacity = opacity;
    }
  });

  return (
    <group ref={rootRef} position={[0.9, 0, 0]} rotation={[0.06, 0.18, 0]}>
      {/* Central titanium shaft */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.14, 0.14, 10.2, 24]} />
        <meshStandardMaterial color="#3b4758" metalness={0.85} roughness={0.32} />
      </mesh>

      {/* Outer translucent nacelle wireframe */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[2.05, 1.72, 6.2, 36, 4, true]} />
        <meshBasicMaterial ref={casingMatRef} color="#93b4d4" wireframe transparent opacity={0.07} depthWrite={false} />
      </mesh>

      {/* Intake lip */}
      <mesh position={[-3.15, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[2.02, 0.05, 10, 48]} />
        <meshStandardMaterial color="#93b4d4" metalness={0.8} roughness={0.3} transparent opacity={0.55} />
      </mesh>

      {STAGES.map((stage, idx) => (
        <TurbineStage
          key={stage.id}
          stage={stage}
          angles={bladeAngles[idx]}
          setStageRef={(el) => {
            stageRefs.current[idx] = el;
          }}
          setRotorRef={(el) => {
            rotorRefs.current[idx] = el;
          }}
        />
      ))}
    </group>
  );
}
