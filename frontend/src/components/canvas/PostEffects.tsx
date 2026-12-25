"use client";

import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";

type Props = {
  /** Disabled on mobile / low-power GPUs (< 768px or hardwareConcurrency <= 4). */
  enabled: boolean;
};

/**
 * Restrained HDR selective post-processing.
 * Only HDR elements (linear RGB > 1.0, toneMapped=false) pass the bloom threshold:
 * the thermal scan plane and the combustor ring. Never the wireframe chassis.
 */
export default function PostEffects({ enabled }: Props) {
  if (!enabled) return null;

  return (
    <EffectComposer multisampling={0}>
      <Bloom mipmapBlur luminanceThreshold={1.0} intensity={0.42} radius={0.72} />
      <Vignette eskil={false} offset={0.22} darkness={0.55} />
    </EffectComposer>
  );
}
