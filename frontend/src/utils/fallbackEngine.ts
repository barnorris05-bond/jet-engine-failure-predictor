// Transparent local heuristic preview used only when the inference API is unreachable.
// Every result from this module is explicitly labelled [SIMULATED_TELEMETRY] in the UI.

import type { Driver, PredictResponse } from "@/utils/api";
import { FALLBACK_METRICS } from "@/utils/fallbackMetrics";
import { SENSORS, degradationDrift } from "@/utils/sensorMap";

export type FallbackPrediction = PredictResponse & { simulated: true };

const HEURISTIC_DECAY = 2.3; // calibrated so threshold-unit drift 0.42 -> Watchlist, 1.0 -> Critical

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function fallbackPredict(
  sensors: Record<string, number>,
  cycle: number,
  q90: number = FALLBACK_METRICS.conformal_q90,
): FallbackPrediction {
  const rulCap = FALLBACK_METRICS.rul_cap;
  let weightedDrift = 0;
  let weightSum = 0;
  const rawDrivers: Driver[] = [];

  for (const sensor of SENSORS) {
    const value = sensors[sensor.key];
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    const driftUnits = degradationDrift(sensor, value) / sensor.driftThresholdPct;
    const bounded = Math.max(-2, Math.min(3, driftUnits));
    weightedDrift += sensor.heuristicWeight * bounded;
    weightSum += sensor.heuristicWeight;
    const shapDelta = -sensor.heuristicWeight * bounded * 6;
    rawDrivers.push({
      sensor_key: sensor.key,
      label: sensor.short,
      name: sensor.label,
      subsystem: sensor.subsystem,
      shap_delta: round(shapDelta, 2),
      direction: shapDelta < 0 ? "risk" : "healthy",
    });
  }

  const meanDrift = weightSum > 0 ? weightedDrift / weightSum : 0;
  const predicted = Math.min(rulCap, Math.max(2, rulCap * Math.exp(-HEURISTIC_DECAY * Math.max(meanDrift, 0))));
  const predictedRul = round(predicted, 2);
  const lower = round(Math.max(0, predictedRul - q90), 2);
  const upper = round(Math.min(rulCap, predictedRul + q90), 2);

  let riskTier: PredictResponse["risk_tier"] = "critical";
  let tierLabel = "CRITICAL // GROUND";
  if (predictedRul > 60) {
    riskTier = "nominal";
    tierLabel = "NOMINAL // FLY";
  } else if (predictedRul > 25) {
    riskTier = "watchlist";
    tierLabel = "WATCHLIST // SCHEDULE";
  }

  const topDrivers = rawDrivers
    .sort((a, b) => Math.abs(b.shap_delta) - Math.abs(a.shap_delta))
    .slice(0, 3);

  return {
    subset: FALLBACK_METRICS.subset,
    cycle,
    predicted_rul: predictedRul,
    rul_lower_90: lower,
    rul_upper_90: upper,
    risk_tier: riskTier,
    tier_label: tierLabel,
    top_drivers: topDrivers,
    model_name: `${FALLBACK_METRICS.model_name} (offline heuristic)`,
    model_version: `${FALLBACK_METRICS.model_version}-fallback`,
    conformal_q90: q90,
    input_mode: "snapshot",
    note: "Offline heuristic preview. The inference API was unreachable; values are simulated.",
    simulated: true,
  };
}
