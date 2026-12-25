// Same-origin API client for the Jet Engine Failure Predictor backend.
//
// Remote (Vercel) browsers always call /api/backend/* (same-origin rewrite proxy,
// no CORS preflight). Localhost dev calls FastAPI directly on 127.0.0.1:8000.
// Render free-tier cold starts: 60 s timeout with bounded retries (4 attempts, 3 s backoff).

export const REMOTE_TIMEOUT_MS = 60_000;
export const LOCAL_TIMEOUT_MS = 15_000;
export const MAX_ATTEMPTS = 4;
export const RETRY_BACKOFF_MS = 3_000;

export type RiskTier = "nominal" | "watchlist" | "critical";
export type Direction = "risk" | "healthy";

export type HealthResponse = {
  status: string;
  model_loaded: boolean;
  model_name: string;
  model_display_name?: string | null;
  dataset_subset: string;
  rul_cap: number;
  model_version?: string | null;
  n_features?: number | null;
};

export type ModelComparisonRow = {
  model: string;
  display_name: string;
  cv_rmse: number;
  cv_mae?: number | null;
  holdout_rmse: number;
  holdout_mae: number;
  holdout_r2: number;
  nasa_score: number;
  late_rate: number;
  is_selected: boolean;
};

export type SensorImportanceItem = {
  sensor_key: string;
  label: string;
  name: string;
  subsystem: string;
  group?: string | null;
  mean_abs_shap: number;
  share: number;
};

export type ModelMetricsResponse = {
  subset: string;
  model_name: string;
  model_display_name: string;
  model_version: string;
  rul_cap: number;
  holdout_rmse: number;
  holdout_mae: number;
  holdout_r2: number;
  nasa_score: number;
  late_rate: number;
  late_threshold_cycles: number;
  conformal_q90: number;
  target_coverage: number;
  interval_coverage: number;
  mean_interval_width: number;
  n_test_engines: number;
  early_predictions: number;
  late_predictions: number;
  late_over_threshold: number;
  tier_confusion: Record<string, Record<string, number>>;
  model_comparison: ModelComparisonRow[];
  sensor_importance: SensorImportanceItem[];
  trained_at?: string | null;
  git_sha?: string | null;
};

export type HistoryPoint = {
  cycle: number;
  setting_1?: number;
  setting_2?: number;
  setting_3?: number;
  sensors: Record<string, number>;
};

export type PredictPayload = {
  subset?: string;
  cycle: number;
  setting_1?: number;
  setting_2?: number;
  setting_3?: number;
  sensors: Record<string, number>;
  history?: HistoryPoint[];
};

export type Driver = {
  sensor_key: string;
  label: string;
  name: string;
  subsystem: string;
  shap_delta: number;
  direction: Direction;
};

export type PredictResponse = {
  subset: string;
  cycle: number;
  predicted_rul: number;
  rul_lower_90: number;
  rul_upper_90: number;
  risk_tier: RiskTier;
  tier_label: string;
  top_drivers: Driver[];
  model_name: string;
  model_version: string;
  conformal_q90: number;
  input_mode: "snapshot" | "trajectory";
  note?: string | null;
};

export type ShapContribution = {
  sensor_key: string;
  feature: string;
  label: string;
  name: string;
  subsystem: string;
  group: string;
  units: string;
  value: number | null;
  shap_delta: number;
  direction: Direction;
};

export type ExplainResponse = {
  subset: string;
  base_value: number;
  predicted_rul: number;
  contributions: ShapContribution[];
  model_name: string;
  model_version: string;
  input_mode: "snapshot" | "trajectory";
};

export type SampleEngineResponse = {
  subset: string;
  unit_id: number;
  final_cycle: number;
  true_rul_at_end: number;
  cycles: number[];
  sensor_series: Record<string, number[]>;
  settings: Record<string, number[]>;
};

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

/** Base URL for API calls: same-origin proxy on remote browsers, localhost direct in dev. */
export function apiBaseUrl(): string {
  if (typeof window === "undefined") {
    return process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
  }
  if (isLocalHost(window.location.hostname)) {
    return process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
  }
  return "/api/backend";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  attempts: number = MAX_ATTEMPTS,
): Promise<T> {
  const base = apiBaseUrl();
  const sameOrigin = base.startsWith("/");
  const url = `${base}${path}`;
  const timeout = sameOrigin ? REMOTE_TIMEOUT_MS : LOCAL_TIMEOUT_MS;

  let lastError: unknown = new Error("Backend unreachable");

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
        mode: sameOrigin ? "same-origin" : "cors",
        credentials: sameOrigin ? "same-origin" : "omit",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          ...(init.headers || {}),
        },
      });
      clearTimeout(timer);

      if (response.ok) {
        return (await response.json()) as T;
      }

      let detail = `Request failed with status ${response.status}`;
      try {
        const data = (await response.json()) as { detail?: unknown };
        if (typeof data?.detail === "string") {
          detail = data.detail;
        } else if (Array.isArray(data?.detail)) {
          const messages = data.detail
            .map((item: { msg?: string }) => item?.msg || "invalid input")
            .join("; ");
          if (messages) detail = messages;
        }
      } catch {
        // Keep the generic status message.
      }

      const error = new ApiError(detail, response.status);
      // Client errors (validation etc.) are not transient: fail fast.
      if (response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429) {
        throw error;
      }
      lastError = error;
    } catch (error) {
      clearTimeout(timer);
      if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) {
        throw error;
      }
      lastError = error;
    }

    if (attempt < attempts - 1) {
      await sleep(RETRY_BACKOFF_MS);
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Backend unreachable");
}

export function getHealth(): Promise<HealthResponse> {
  return request<HealthResponse>("/health");
}

export function getMetrics(): Promise<ModelMetricsResponse> {
  return request<ModelMetricsResponse>("/model/metrics");
}

export function predictRul(payload: PredictPayload): Promise<PredictResponse> {
  return request<PredictResponse>("/predict", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function explainRul(payload: PredictPayload): Promise<ExplainResponse> {
  return request<ExplainResponse>("/explain", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getSampleEngine(engineId: number): Promise<SampleEngineResponse> {
  return request<SampleEngineResponse>(`/engines/sample/${engineId}`, {}, 2);
}

export function listEngines(): Promise<{ subset: string; engines: number[] }> {
  return request<{ subset: string; engines: number[] }>("/engines", {}, 2);
}
