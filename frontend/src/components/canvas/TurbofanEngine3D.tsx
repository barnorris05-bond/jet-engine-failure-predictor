"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";

import { STAGE_CALLOUTS, sceneStore } from "@/state/sceneStore";
import { damp, lerp, smoothstep } from "@/utils/math";

interface BladeStageSpec {
  id: string;
  baseX: number;
  explodeOffset: number;
  outerRadius: number;
  hubRadius: number;
  blades: number;
  rootChord: number;
  tipChord: number;
  thickness: number;
  rootTwist: number;
  tipTwist: number;
  sweepX: number;
  color: string;
  metalness: number;
  roughness: number;
  emissive?: string;
  emissiveIntensity?: number;
  spinFactor: number;
  statorCount: number;
  statorColor: string;
}

// 6 axial stages (Fan, LPC, HPC, Annular Combustor, HPT, LPT + Chevron Nozzle).
const BLADE_STAGES: Record<0 | 1 | 2 | 4 | 5, BladeStageSpec> = {
  0: {
    id: "fan",
    baseX: -2.35,
    explodeOffset: -2.05,
    outerRadius: 1.82,
    hubRadius: 0.44,
    blades: 22,
    rootChord: 0.44,
    tipChord: 0.34,
    thickness: 0.036,
    rootTwist: 0.86,
    tipTwist: 0.28,
    sweepX: 0.11,
    color: "#92b4d4",
    metalness: 0.9,
    roughness: 0.22,
    spinFactor: 0.58,
    statorCount: 24,
    statorColor: "#6e86a0",
  },
  1: {
    id: "lpc",
    baseX: -1.36,
    explodeOffset: -1.06,
    outerRadius: 1.32,
    hubRadius: 0.38,
    blades: 26,
    rootChord: 0.28,
    tipChord: 0.22,
    thickness: 0.024,
    rootTwist: 0.78,
    tipTwist: 0.36,
    sweepX: 0.04,
    color: "#7b9ab8",
    metalness: 0.88,
    roughness: 0.24,
    spinFactor: 0.88,
    statorCount: 28,
    statorColor: "#5c7088",
  },
  2: {
    id: "hpc",
    baseX: -0.36,
    explodeOffset: -0.14,
    outerRadius: 1.02,
    hubRadius: 0.34,
    blades: 30,
    rootChord: 0.22,
    tipChord: 0.17,
    thickness: 0.019,
    rootTwist: 0.74,
    tipTwist: 0.4,
    sweepX: 0.02,
    color: "#d99b43",
    metalness: 0.88,
    roughness: 0.22,
    emissive: "#d99b43",
    emissiveIntensity: 0.22,
    spinFactor: 1.34,
    statorCount: 32,
    statorColor: "#9c7848",
  },
  4: {
    id: "hpt",
    baseX: 1.56,
    explodeOffset: 1.44,
    outerRadius: 1.12,
    hubRadius: 0.36,
    blades: 26,
    rootChord: 0.24,
    tipChord: 0.19,
    thickness: 0.022,
    rootTwist: -0.68,
    tipTwist: -0.36,
    sweepX: -0.02,
    color: "#d99b43",
    metalness: 0.86,
    roughness: 0.26,
    emissive: "#c96f3b",
    emissiveIntensity: 0.28,
    spinFactor: 1.34,
    statorCount: 26,
    statorColor: "#8f6545",
  },
  5: {
    id: "lpt",
    baseX: 2.52,
    explodeOffset: 2.28,
    outerRadius: 1.46,
    hubRadius: 0.4,
    blades: 24,
    rootChord: 0.28,
    tipChord: 0.21,
    thickness: 0.023,
    rootTwist: -0.74,
    tipTwist: -0.32,
    sweepX: -0.03,
    color: "#5fa8a3",
    metalness: 0.86,
    roughness: 0.25,
    spinFactor: 0.74,
    statorCount: 24,
    statorColor: "#487472",
  },
};

const STAGE_ANCHORS = [
  { baseX: BLADE_STAGES[0].baseX, explodeOffset: BLADE_STAGES[0].explodeOffset, y: 1.98 },
  { baseX: BLADE_STAGES[1].baseX, explodeOffset: BLADE_STAGES[1].explodeOffset, y: 1.48 },
  { baseX: BLADE_STAGES[2].baseX, explodeOffset: BLADE_STAGES[2].explodeOffset, y: 1.18 },
  { baseX: 0.62, explodeOffset: 0.62, y: 1.16 }, // Combustor
  { baseX: BLADE_STAGES[4].baseX, explodeOffset: BLADE_STAGES[4].explodeOffset, y: 1.28 },
  { baseX: BLADE_STAGES[5].baseX, explodeOffset: BLADE_STAGES[5].explodeOffset, y: 1.64 },
];

// Pre-allocated scratch math objects (zero allocations in useFrame).
const _dummy = new THREE.Object3D();
const _projVec = new THREE.Vector3();

/**
 * Generates a lofted, swept, twisted, tapered NACA-like cambered airfoil blade BufferGeometry.
 * Span lies along +Y from 0 (hub root) to `span` (blade tip).
 */
function createTwistedAirfoilBladeGeometry(
  span: number,
  rootChord: number,
  tipChord: number,
  thickness: number,
  rootTwist: number,
  tipTwist: number,
  sweepX: number,
): THREE.BufferGeometry {
  const spanSegs = 10;
  const profileSegs = 14;
  const ringVerts = profileSegs;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= spanSegs; i += 1) {
    const v = i / spanSegs;
    const y = v * span;
    const chord = lerp(rootChord, tipChord, v) * (1 + Math.sin(v * Math.PI) * 0.08);
    const twist = lerp(rootTwist, tipTwist, v);
    const thick = thickness * (1 - 0.52 * v);
    const sweep = Math.sin(v * Math.PI) * sweepX;
    const cosT = Math.cos(twist);
    const sinT = Math.sin(twist);

    for (let j = 0; j < ringVerts; j += 1) {
      const theta = (j / ringVerts) * Math.PI * 2;
      // NACA-style teardrop airfoil: rounded leading edge, tapered trailing edge + slight camber.
      const s = 0.5 * (1 - Math.cos(theta)); // 0 at leading edge -> 1 at trailing edge
      const side = Math.sin(theta) >= 0 ? 1 : -1;
      const halfT =
        5 *
        thick *
        (0.2969 * Math.sqrt(Math.max(0, s)) - 0.126 * s - 0.3516 * s * s + 0.2843 * s * s * s - 0.1015 * Math.pow(s, 4));
      const camber = 0.04 * chord * Math.sin(Math.PI * s);

      const cx = (s - 0.42) * chord;
      const cz = camber + side * halfT;

      const rx = cx * cosT - cz * sinT + sweep;
      const rz = cx * sinT + cz * cosT;

      positions.push(rx, y, rz);
      uvs.push(s, v);
    }
  }

  for (let i = 0; i < spanSegs; i += 1) {
    const rowA = i * ringVerts;
    const rowB = (i + 1) * ringVerts;
    for (let j = 0; j < ringVerts; j += 1) {
      const nextJ = (j + 1) % ringVerts;
      const a = rowA + j;
      const b = rowA + nextJ;
      const c = rowB + nextJ;
      const d = rowB + j;
      indices.push(a, b, c, a, c, d);
    }
  }

  // Cap blade tip cleanly.
  const tipCenterIdx = positions.length / 3;
  const tipSweep = Math.sin(Math.PI) * sweepX;
  positions.push(tipSweep, span, 0);
  uvs.push(0.5, 1);
  const tipRingStart = spanSegs * ringVerts;
  for (let j = 0; j < ringVerts; j += 1) {
    const nextJ = (j + 1) % ringVerts;
    indices.push(tipRingStart + j, tipRingStart + nextJ, tipCenterIdx);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Procedural canvas texture for the aerodynamic spinner cone with painted spiral balance stripe. */
function createSpinnerStripeTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, "#3d4859");
    grad.addColorStop(0.55, "#212936");
    grad.addColorStop(1, "#161c26");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle machined lathe brushing bands
    ctx.strokeStyle = "rgba(226, 232, 240, 0.05)";
    ctx.lineWidth = 1.5;
    for (let y = 8; y < size; y += 12) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }

    // Crisp spiral balance stripe (drawn diagonally across wrap-around UV space)
    ctx.strokeStyle = "#f1f5f9";
    ctx.lineWidth = 22;
    ctx.lineCap = "round";
    for (let offset = -size; offset <= size; offset += size) {
      ctx.beginPath();
      ctx.moveTo(offset, size * 0.92);
      ctx.bezierCurveTo(
        offset + size * 0.35,
        size * 0.65,
        offset + size * 0.68,
        size * 0.38,
        offset + size * 0.98,
        size * 0.14,
      );
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Smooth parabolic/ogive spinner nose cone profile. */
function createSpinnerGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 20;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const r = Math.pow(t, 0.72) * 0.44;
    const y = (1 - t) * 0.98;
    pts.push(new THREE.Vector2(r, y));
  }
  return new THREE.LatheGeometry(pts, 48);
}

/** Contoured 240-degree cutaway ribbed nacelle outer cowl. */
function createCutawayNacelleGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(1.94, -3.02),
    new THREE.Vector2(2.04, -2.85),
    new THREE.Vector2(2.12, -2.2),
    new THREE.Vector2(2.1, -0.9),
    new THREE.Vector2(1.98, 0.55),
    new THREE.Vector2(1.82, 1.95),
    new THREE.Vector2(1.66, 2.86),
  ];
  return new THREE.LatheGeometry(pts, 48, Math.PI * 0.35, Math.PI * 1.32);
}

/** Scalloped chevron exhaust mixer nozzle geometry. */
function createChevronNozzleGeometry(): THREE.BufferGeometry {
  const petals = 14;
  const segs = petals * 6;
  const rings = 7;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rings; r += 1) {
    const v = r / rings;
    const xBase = v * 0.85;
    for (let s = 0; s < segs; s += 1) {
      const theta = (s / segs) * Math.PI * 2;
      const chevronWave = Math.abs(((theta * petals) / (Math.PI * 2)) % 1 - 0.5) * 2; // 0..1 sawtooth
      const x = xBase - (v > 0.45 ? (1 - chevronWave) * (v - 0.45) * 0.52 : 0);
      const radius = lerp(1.44, 1.06, v) + (v > 0.5 ? (chevronWave - 0.5) * 0.04 * v : 0);
      positions.push(x, Math.cos(theta) * radius, Math.sin(theta) * radius);
    }
  }

  for (let r = 0; r < rings; r += 1) {
    const rowA = r * segs;
    const rowB = (r + 1) * segs;
    for (let s = 0; s < segs; s += 1) {
      const nextS = (s + 1) % segs;
      const a = rowA + s;
      const b = rowA + nextS;
      const c = rowB + nextS;
      const d = rowB + s;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Axial dashed guide rails visible when the engine explodes during Acts 02-03. */
function createGuideRailsGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const railAngles = [Math.PI * 0.25, Math.PI * 0.85, -Math.PI * 0.25, -Math.PI * 0.85];
  const xMin = -4.6;
  const xMax = 5.1;
  const dashStep = 0.34;
  const dashLen = 0.16;

  for (let aIdx = 0; aIdx < railAngles.length; aIdx += 1) {
    const a = railAngles[aIdx];
    const ry = Math.cos(a) * 1.96;
    const rz = Math.sin(a) * 1.96;
    for (let x = xMin; x < xMax; x += dashStep) {
      positions.push(x, ry, rz, Math.min(xMax, x + dashLen), ry, rz);
    }
  }

  // Centerline shaft datum dashes
  for (let x = -5.2; x < 5.6; x += 0.42) {
    positions.push(x, 0, 0, Math.min(5.6, x + 0.2), 0, 0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  return geo;
}

const COMBUSTOR_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const COMBUSTOR_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uHeat;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormal;

  void main() {
    float angular = sin(vUv.x * 37.699 + uTime * 2.8) * 0.5 + 0.5;
    float axial = sin(vUv.y * 12.566 - uTime * 4.2) * 0.5 + 0.5;
    float shimmer = 0.55 + 0.45 * (angular * 0.65 + axial * 0.35);

    vec3 idleAmber = vec3(1.45, 0.78, 0.26);
    vec3 hotCoral  = vec3(2.25, 0.54, 0.36);
    vec3 plasma    = mix(idleAmber, hotCoral, uHeat) * shimmer;

    float fresnel = 0.65 + 0.35 * abs(vNormal.z);
    gl_FragColor = vec4(plasma * fresnel, uOpacity * (0.72 + 0.28 * shimmer));
  }
`;

type BladeStageProps = {
  spec: BladeStageSpec;
  bladeGeo: THREE.BufferGeometry;
  statorGeo: THREE.BufferGeometry;
  setStageRef: (el: THREE.Group | null) => void;
  setRotorRef: (el: THREE.Group | null) => void;
  extraChildren?: React.ReactNode;
};

function AxialBladeStage({ spec, bladeGeo, statorGeo, setStageRef, setRotorRef, extraChildren }: BladeStageProps) {
  const bladesRef = useRef<THREE.InstancedMesh>(null);
  const statorsRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const blades = bladesRef.current;
    if (blades) {
      for (let i = 0; i < spec.blades; i += 1) {
        const a = (i / spec.blades) * Math.PI * 2;
        _dummy.position.set(0, Math.cos(a) * spec.hubRadius, Math.sin(a) * spec.hubRadius);
        _dummy.rotation.set(a, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        blades.setMatrixAt(i, _dummy.matrix);
      }
      blades.instanceMatrix.needsUpdate = true;
      blades.computeBoundingSphere();
    }

    const stators = statorsRef.current;
    if (stators) {
      const statorX = spec.id === "lpt" ? -0.26 : 0.26;
      for (let i = 0; i < spec.statorCount; i += 1) {
        const a = (i / spec.statorCount) * Math.PI * 2;
        _dummy.position.set(statorX, Math.cos(a) * (spec.hubRadius * 1.05), Math.sin(a) * (spec.hubRadius * 1.05));
        _dummy.rotation.set(a, 0.24, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        stators.setMatrixAt(i, _dummy.matrix);
      }
      stators.instanceMatrix.needsUpdate = true;
      stators.computeBoundingSphere();
    }
  }, [spec]);

  return (
    <group ref={setStageRef} position={[spec.baseX, 0, 0]}>
      {/* Machined outer casing flange ring */}
      <mesh rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[spec.outerRadius + 0.025, 0.028, 14, 64]} />
        <meshStandardMaterial
          color={spec.color}
          emissive={spec.emissive ?? "#000000"}
          emissiveIntensity={spec.emissiveIntensity ?? 0}
          metalness={spec.metalness}
          roughness={spec.roughness}
        />
      </mesh>

      {/* Secondary aft shroud ring */}
      <mesh rotation={[0, Math.PI / 2, 0]} position={[0.24, 0, 0]}>
        <torusGeometry args={[spec.outerRadius * 0.96, 0.014, 10, 48]} />
        <meshStandardMaterial color={spec.statorColor} metalness={0.84} roughness={0.3} transparent opacity={0.7} />
      </mesh>

      {/* Stationary stator guide vanes */}
      <instancedMesh ref={statorsRef} args={[statorGeo, undefined, spec.statorCount]} frustumCulled={false}>
        <meshStandardMaterial color={spec.statorColor} metalness={0.82} roughness={0.32} />
      </instancedMesh>

      {/* Rotating hub drum + twisted airfoil blades */}
      <group ref={setRotorRef}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[spec.hubRadius, spec.hubRadius * 0.94, 0.36, 32]} />
          <meshStandardMaterial color="#2a3444" metalness={0.88} roughness={0.28} />
        </mesh>

        <instancedMesh ref={bladesRef} args={[bladeGeo, undefined, spec.blades]} frustumCulled={false}>
          <meshStandardMaterial
            color={spec.color}
            emissive={spec.emissive ?? "#000000"}
            emissiveIntensity={(spec.emissiveIntensity ?? 0) * 0.45}
            metalness={spec.metalness}
            roughness={spec.roughness}
          />
        </instancedMesh>

        {extraChildren}
      </group>
    </group>
  );
}

export default function TurbofanEngine3D() {
  const rootRef = useRef<THREE.Group>(null);
  const stageRefs = useRef<(THREE.Group | null)[]>([null, null, null, null, null, null]);
  const rotorRefs = useRef<(THREE.Group | null)[]>([null, null, null, null, null, null]);
  const nozzleRef = useRef<THREE.Group>(null);
  const nacelleGroupRef = useRef<THREE.Group>(null);
  const nacelleMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const railsMatRef = useRef<THREE.LineBasicMaterial>(null);
  const fuelSwirlRef = useRef<THREE.InstancedMesh>(null);

  const geometries = useMemo(() => {
    const stageBladeGeos = {
      0: createTwistedAirfoilBladeGeometry(
        BLADE_STAGES[0].outerRadius - BLADE_STAGES[0].hubRadius,
        BLADE_STAGES[0].rootChord,
        BLADE_STAGES[0].tipChord,
        BLADE_STAGES[0].thickness,
        BLADE_STAGES[0].rootTwist,
        BLADE_STAGES[0].tipTwist,
        BLADE_STAGES[0].sweepX,
      ),
      1: createTwistedAirfoilBladeGeometry(
        BLADE_STAGES[1].outerRadius - BLADE_STAGES[1].hubRadius,
        BLADE_STAGES[1].rootChord,
        BLADE_STAGES[1].tipChord,
        BLADE_STAGES[1].thickness,
        BLADE_STAGES[1].rootTwist,
        BLADE_STAGES[1].tipTwist,
        BLADE_STAGES[1].sweepX,
      ),
      2: createTwistedAirfoilBladeGeometry(
        BLADE_STAGES[2].outerRadius - BLADE_STAGES[2].hubRadius,
        BLADE_STAGES[2].rootChord,
        BLADE_STAGES[2].tipChord,
        BLADE_STAGES[2].thickness,
        BLADE_STAGES[2].rootTwist,
        BLADE_STAGES[2].tipTwist,
        BLADE_STAGES[2].sweepX,
      ),
      4: createTwistedAirfoilBladeGeometry(
        BLADE_STAGES[4].outerRadius - BLADE_STAGES[4].hubRadius,
        BLADE_STAGES[4].rootChord,
        BLADE_STAGES[4].tipChord,
        BLADE_STAGES[4].thickness,
        BLADE_STAGES[4].rootTwist,
        BLADE_STAGES[4].tipTwist,
        BLADE_STAGES[4].sweepX,
      ),
      5: createTwistedAirfoilBladeGeometry(
        BLADE_STAGES[5].outerRadius - BLADE_STAGES[5].hubRadius,
        BLADE_STAGES[5].rootChord,
        BLADE_STAGES[5].tipChord,
        BLADE_STAGES[5].thickness,
        BLADE_STAGES[5].rootTwist,
        BLADE_STAGES[5].tipTwist,
        BLADE_STAGES[5].sweepX,
      ),
    };

    const statorGeos = {
      0: createTwistedAirfoilBladeGeometry(1.3, 0.18, 0.16, 0.014, -0.18, -0.12, 0),
      1: createTwistedAirfoilBladeGeometry(0.86, 0.14, 0.12, 0.012, -0.22, -0.15, 0),
      2: createTwistedAirfoilBladeGeometry(0.62, 0.11, 0.09, 0.01, -0.24, -0.18, 0),
      4: createTwistedAirfoilBladeGeometry(0.68, 0.12, 0.1, 0.011, 0.22, 0.16, 0),
      5: createTwistedAirfoilBladeGeometry(0.96, 0.14, 0.12, 0.012, 0.24, 0.18, 0),
    };

    const spinnerGeo = createSpinnerGeometry();
    const nacelleGeo = createCutawayNacelleGeometry();
    const chevronGeo = createChevronNozzleGeometry();
    const guideRailsGeo = createGuideRailsGeometry();
    const spinnerTex = createSpinnerStripeTexture();

    return { stageBladeGeos, statorGeos, spinnerGeo, nacelleGeo, chevronGeo, guideRailsGeo, spinnerTex };
  }, []);

  const combustorMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: COMBUSTOR_VERTEX,
        fragmentShader: COMBUSTOR_FRAGMENT,
        uniforms: {
          uTime: { value: 0 },
          uHeat: { value: 0.25 },
          uOpacity: { value: 0.85 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [],
  );

  // Dispose all procedural geometries, textures, and custom ShaderMaterial on unmount.
  useEffect(() => {
    return () => {
      Object.values(geometries.stageBladeGeos).forEach((g) => g.dispose());
      Object.values(geometries.statorGeos).forEach((g) => g.dispose());
      geometries.spinnerGeo.dispose();
      geometries.nacelleGeo.dispose();
      geometries.chevronGeo.dispose();
      geometries.guideRailsGeo.dispose();
      geometries.spinnerTex.dispose();
      combustorMaterial.dispose();
    };
  }, [geometries, combustorMaterial]);

  // Populate 16 combustor fuel swirl injectors once.
  useEffect(() => {
    const mesh = fuelSwirlRef.current;
    if (!mesh) return;
    const count = 16;
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      _dummy.position.set(-0.2, Math.cos(a) * 0.68, Math.sin(a) * 0.68);
      _dummy.rotation.set(a, 0, Math.PI / 2);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);

  useFrame(({ camera, clock, size }, delta) => {
    const dt = Math.min(delta, 0.05);
    const p = sceneStore.smoothProgress;
    const reduced = sceneStore.prefersReducedMotion;
    const elapsed = clock.getElapsedTime();

    // Explode smoothly during Act 02 (0.18 -> 0.45), hold through Act 03, partially reconverge in Act 04.
    const explodeIn = smoothstep(0.18, 0.45, p);
    const settleOut = smoothstep(0.76, 0.96, p) * 0.68;
    const spread = Math.max(0, explodeIn - settleOut);
    sceneStore.explodeSpread = spread;

    const root = rootRef.current;
    if (root) {
      const targetRotY = reduced ? 0.16 : 0.16 + sceneStore.pointer.x * 0.14;
      const targetRotX = reduced ? 0.06 : 0.06 - sceneStore.pointer.y * 0.08;
      root.rotation.y = damp(root.rotation.y, targetRotY, 4, dt);
      root.rotation.x = damp(root.rotation.x, targetRotX, 4, dt);
      root.position.y = reduced ? 0 : Math.sin(elapsed * 0.55) * 0.05;
      root.updateMatrixWorld();
    }

    // Update each of the 6 axial stages + projected 2D callout pins.
    const stageIndices: Array<0 | 1 | 2 | 4 | 5> = [0, 1, 2, 4, 5];
    for (let i = 0; i < stageIndices.length; i += 1) {
      const idx = stageIndices[i];
      const spec = BLADE_STAGES[idx];
      const stageGroup = stageRefs.current[idx];
      if (stageGroup) {
        stageGroup.position.x = spec.baseX + spec.explodeOffset * spread;
      }
      const rotor = rotorRefs.current[idx];
      if (rotor && !reduced) {
        rotor.rotation.x += dt * spec.spinFactor * (0.65 + p * 0.75);
      }
    }

    // Combustor (index 3)
    const combustorGroup = stageRefs.current[3];
    if (combustorGroup) {
      combustorGroup.position.x = STAGE_ANCHORS[3].baseX + STAGE_ANCHORS[3].explodeOffset * spread;
    }

    // Chevron exhaust nozzle moves with LPT (index 5)
    if (nozzleRef.current) {
      nozzleRef.current.position.x = BLADE_STAGES[5].baseX + BLADE_STAGES[5].explodeOffset * spread + 0.34;
    }

    // Combustor plasma shader uniforms
    combustorMaterial.uniforms.uTime.value = reduced ? 0.5 : elapsed;
    combustorMaterial.uniforms.uHeat.value = smoothstep(0.15, 0.72, p);
    combustorMaterial.uniforms.uOpacity.value = 0.78 + smoothstep(0.35, 0.68, p) * 0.22;

    // Cutaway outer nacelle opens/fades as stages explode so core stages & guide rails read cleanly.
    if (nacelleMatRef.current) {
      const targetOpacity = 0.88 * (1 - smoothstep(0.18, 0.44, spread) * 0.86);
      nacelleMatRef.current.opacity = targetOpacity;
      if (nacelleGroupRef.current) {
        nacelleGroupRef.current.visible = targetOpacity > 0.03;
      }
    }

    // Axial guide rails fade in only during exploded Acts 02-03.
    if (railsMatRef.current) {
      const railVis = smoothstep(0.14, 0.45, spread) * (1 - smoothstep(0.76, 0.92, p));
      railsMatRef.current.opacity = railVis * 0.58;
    }

    // Project 3D stage anchor coordinates to 2D viewport pixels for engineering callout pins.
    const showPins = !sceneStore.isMobile && spread > 0.35 && p > 0.25 && p < 0.76;
    for (let i = 0; i < STAGE_CALLOUTS.length; i += 1) {
      const pin = sceneStore.stagePins[i];
      if (!showPins || !root) {
        pin.visible = false;
        continue;
      }
      const anchor = STAGE_ANCHORS[i];
      _projVec.set(anchor.baseX + anchor.explodeOffset * spread, anchor.y, 0);
      _projVec.applyMatrix4(root.matrixWorld);
      _projVec.project(camera);
      if (_projVec.z >= 1 || _projVec.z <= -1) {
        pin.visible = false;
        continue;
      }
      pin.x = (_projVec.x * 0.5 + 0.5) * size.width;
      pin.y = (-_projVec.y * 0.5 + 0.5) * size.height;
      const clearOfScrim = p < 0.5 ? pin.x < size.width * 0.45 : pin.x > size.width * 0.49;
      pin.visible = clearOfScrim && pin.x > 60 && pin.x < size.width - 60 && pin.y > 96 && pin.y < size.height - 64;
    }
  });

  return (
    <group ref={rootRef} position={[0.9, 0, 0]} rotation={[0.06, 0.16, 0]}>
      {/* Central machined titanium main shaft */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.14, 0.14, 10.6, 28]} />
        <meshStandardMaterial color="#3c485a" metalness={0.9} roughness={0.26} />
      </mesh>

      {/* Axial alignment guide rails (visible only during Act 02-03 explosion) */}
      <lineSegments geometry={geometries.guideRailsGeo}>
        <lineBasicMaterial ref={railsMatRef} color="#92b4d4" transparent opacity={0} depthWrite={false} />
      </lineSegments>

      {/* Cutaway 240-deg ribbed nacelle casing */}
      <group ref={nacelleGroupRef}>
        <mesh geometry={geometries.nacelleGeo} rotation={[0, 0, -Math.PI / 2]}>
          <meshStandardMaterial
            ref={nacelleMatRef}
            color="#354152"
            metalness={0.78}
            roughness={0.32}
            transparent
            opacity={0.88}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>

        {/* Machined titanium intake lip ring */}
        <mesh position={[-2.96, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[1.98, 0.055, 16, 64]} />
          <meshStandardMaterial color="#92b4d4" metalness={0.92} roughness={0.18} />
        </mesh>

        {/* Structural cutaway flange ribs */}
        {[-2.2, -1.0, 0.4, 1.8].map((rx, idx) => (
          <mesh key={rx} position={[rx, 0, 0]} rotation={[Math.PI * 0.42, Math.PI / 2, 0]}>
            <torusGeometry args={[2.11 - idx * 0.09, 0.024, 10, 48, Math.PI * 1.35]} />
            <meshStandardMaterial color="#7d90a8" metalness={0.85} roughness={0.25} />
          </mesh>
        ))}
      </group>

      {/* Stage 0: Intake Fan + Aerodynamic Spinner Cone with Spiral Balance Stripe */}
      <AxialBladeStage
        spec={BLADE_STAGES[0]}
        bladeGeo={geometries.stageBladeGeos[0]}
        statorGeo={geometries.statorGeos[0]}
        setStageRef={(el) => {
          stageRefs.current[0] = el;
        }}
        setRotorRef={(el) => {
          rotorRefs.current[0] = el;
        }}
        extraChildren={
          <group position={[-0.14, 0, 0]}>
            <mesh geometry={geometries.spinnerGeo} rotation={[0, 0, Math.PI / 2]}>
              <meshStandardMaterial map={geometries.spinnerTex} metalness={0.62} roughness={0.28} />
            </mesh>
            <mesh position={[-0.96, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.04, 0.012, 8, 24]} />
              <meshStandardMaterial color="#92b4d4" metalness={0.92} roughness={0.18} />
            </mesh>
          </group>
        }
      />

      {/* Stage 1: LPC */}
      <AxialBladeStage
        spec={BLADE_STAGES[1]}
        bladeGeo={geometries.stageBladeGeos[1]}
        statorGeo={geometries.statorGeos[1]}
        setStageRef={(el) => {
          stageRefs.current[1] = el;
        }}
        setRotorRef={(el) => {
          rotorRefs.current[1] = el;
        }}
      />

      {/* Stage 2: HPC */}
      <AxialBladeStage
        spec={BLADE_STAGES[2]}
        bladeGeo={geometries.stageBladeGeos[2]}
        statorGeo={geometries.statorGeos[2]}
        setStageRef={(el) => {
          stageRefs.current[2] = el;
        }}
        setRotorRef={(el) => {
          rotorRefs.current[2] = el;
        }}
      />

      {/* Stage 3: Annular Combustor with GLSL pulsing plasma core */}
      <group
        ref={(el) => {
          stageRefs.current[3] = el;
        }}
        position={[STAGE_ANCHORS[3].baseX, 0, 0]}
      >
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[1.0, 0.032, 14, 64]} />
          <meshStandardMaterial color="#d95d52" emissive="#d95d52" emissiveIntensity={0.35} metalness={0.82} roughness={0.28} />
        </mesh>

        {/* Annular flame liner shroud */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.88, 0.88, 0.56, 36, 1, true, Math.PI * 0.4, Math.PI * 1.4]} />
          <meshStandardMaterial color="#3b2b2b" metalness={0.82} roughness={0.34} side={THREE.DoubleSide} />
        </mesh>

        {/* 16 fuel injector swirl nozzles */}
        <instancedMesh ref={fuelSwirlRef} args={[undefined, undefined, 16]} frustumCulled={false}>
          <cylinderGeometry args={[0.045, 0.065, 0.16, 10]} />
          <meshStandardMaterial color="#d99b43" metalness={0.88} roughness={0.24} />
        </instancedMesh>

        {/* Volumetric-feel GLSL plasma core */}
        <mesh rotation={[0, 0, Math.PI / 2]} material={combustorMaterial}>
          <cylinderGeometry args={[0.74, 0.78, 0.62, 48, 4, true]} />
        </mesh>
        <mesh rotation={[0, Math.PI / 2, 0]} material={combustorMaterial}>
          <torusGeometry args={[0.68, 0.11, 16, 48]} />
        </mesh>
      </group>

      {/* Stage 4: HPT */}
      <AxialBladeStage
        spec={BLADE_STAGES[4]}
        bladeGeo={geometries.stageBladeGeos[4]}
        statorGeo={geometries.statorGeos[4]}
        setStageRef={(el) => {
          stageRefs.current[4] = el;
        }}
        setRotorRef={(el) => {
          rotorRefs.current[4] = el;
        }}
      />

      {/* Stage 5: LPT */}
      <AxialBladeStage
        spec={BLADE_STAGES[5]}
        bladeGeo={geometries.stageBladeGeos[5]}
        statorGeo={geometries.statorGeos[5]}
        setStageRef={(el) => {
          stageRefs.current[5] = el;
        }}
        setRotorRef={(el) => {
          rotorRefs.current[5] = el;
        }}
      />

      {/* Scalloped Chevron Exhaust Mixer Nozzle + Exhaust Tailcone */}
      <group ref={nozzleRef} position={[BLADE_STAGES[5].baseX + 0.34, 0, 0]}>
        <mesh geometry={geometries.chevronGeo}>
          <meshStandardMaterial color="#4a5e6d" metalness={0.88} roughness={0.24} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0.42, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <coneGeometry args={[0.4, 1.05, 32]} />
          <meshStandardMaterial color="#2f3a47" metalness={0.88} roughness={0.26} />
        </mesh>
      </group>
    </group>
  );
}
