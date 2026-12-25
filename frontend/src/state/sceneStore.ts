// Mutable, non-React scene store for the landing page.
// Scroll, pointer and 3D telemetry mutate this object directly.
// NEVER mirror these fields in useState / Context: HUD and 3D read it inside rAF / useFrame.

export interface SceneStore {
  /** Raw 0.0 -> 1.0 scroll progress of the 560vh narration track. */
  scrollProgress: number;
  /** Damped 0.0 -> 1.0 progress read by Three.js and HUD rAF loops. */
  smoothProgress: number;
  /** Instantaneous Lenis scroll velocity. */
  scrollVelocity: number;
  /** Active act index: 0, 1, 2 or 3. */
  activeAct: number;
  /** Normalised pointer position in NDC (-1 to +1). */
  pointer: { x: number; y: number };
  isLoaded: boolean;
  /** Preloader progress 0 -> 100. */
  loadProgress: number;
  isMobile: boolean;
  prefersReducedMotion: boolean;
}

export const sceneStore: SceneStore = {
  scrollProgress: 0,
  smoothProgress: 0,
  scrollVelocity: 0,
  activeAct: 0,
  pointer: { x: 0, y: 0 },
  isLoaded: false,
  loadProgress: 0,
  isMobile: false,
  prefersReducedMotion: false,
};

export const ACT_COUNT = 4;

/** Scroll windows for the four continuous acts. */
export const ACT_WINDOWS: ReadonlyArray<readonly [number, number]> = [
  [0, 0.24],
  [0.24, 0.5],
  [0.5, 0.76],
  [0.76, 1],
];

/** Route-rail scroll stops: 0%, 34%, 62%, 94%. */
export const ACT_STOP_PROGRESS: ReadonlyArray<number> = [0, 0.34, 0.62, 0.94];

export const ACT_LABELS: ReadonlyArray<string> = [
  "Propulsion Overview",
  "Sensor Degradation & Features",
  "Asymmetric Risk & Thermal X-Ray",
  "Locked Hold-Out Validation",
];

export function actForProgress(progress: number): number {
  if (progress < 0.24) return 0;
  if (progress < 0.5) return 1;
  if (progress < 0.76) return 2;
  return 3;
}
