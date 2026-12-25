"use client";

// Cold-start-safe backend wake-up hook: /health -> /model/metrics.
// Shows "waking" while Render spins up, and falls back to the exact locked
// hold-out metrics snapshot when the API stays unreachable.

import { useCallback, useEffect, useState } from "react";

import {
  getHealth,
  getMetrics,
  type HealthResponse,
  type ModelMetricsResponse,
} from "@/utils/api";
import { FALLBACK_HEALTH, FALLBACK_METRICS } from "@/utils/fallbackMetrics";

export type BackendStatus = "loading" | "waking" | "live" | "offline";

export type BackendState = {
  status: BackendStatus;
  health: HealthResponse;
  metrics: ModelMetricsResponse;
  usingFallback: boolean;
  error: string | null;
  retry: () => void;
};

export function useBackend(): BackendState {
  const [status, setStatus] = useState<BackendStatus>("loading");
  const [health, setHealth] = useState<HealthResponse>(FALLBACK_HEALTH);
  const [metrics, setMetrics] = useState<ModelMetricsResponse>(FALLBACK_METRICS);
  const [usingFallback, setUsingFallback] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    setError(null);

    const wakeTimer = setTimeout(() => {
      if (!cancelled) {
        setStatus((current) => (current === "loading" ? "waking" : current));
      }
    }, 1200);

    (async () => {
      try {
        const healthResponse = await getHealth();
        if (cancelled) return;
        setHealth(healthResponse);
        const metricsResponse = await getMetrics();
        if (cancelled) return;
        setMetrics(metricsResponse);
        setUsingFallback(false);
        setStatus("live");
      } catch (err) {
        if (cancelled) return;
        setHealth(FALLBACK_HEALTH);
        setMetrics(FALLBACK_METRICS);
        setUsingFallback(true);
        setError(err instanceof Error ? err.message : "Inference server unreachable");
        setStatus("offline");
      } finally {
        clearTimeout(wakeTimer);
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(wakeTimer);
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  return { status, health, metrics, usingFallback, error, retry };
}
