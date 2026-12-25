# Showcase — Jet Engine Failure Predictor

A turbofan prognostics workbench built on the NASA C-MAPSS run-to-failure dataset: zero-leakage
grouped validation, asymmetric NASA PHM08 scoring, conformal prediction intervals, TreeSHAP
subsystem attributions and a FastAPI + Next.js 14 diagnostic console.

## Headline numbers (locked FD001 hold-out, 100 unseen engines)

| Metric | Value |
| :--- | ---: |
| Model | LightGBM (tuned via Optuna inside 5-fold grouped CV) |
| Hold-out RMSE | **13.84 cycles** |
| Hold-out MAE | **10.26 cycles** |
| Hold-out R² | **0.889** |
| NASA PHM08 Score | **258.67** |
| Late-prediction rate (>10 cycles late) | **16%** |
| 90% conformal interval | **±21.98 cycles**, empirical coverage **90.0%** |

Model progression (selected on grouped CV RMSE only): Ridge (CV 15.46 / hold-out RMSE 16.47) →
Random Forest (12.97 / 14.02) → XGBoost tuned (12.74 / 13.92) → **LightGBM tuned (12.58 / 13.84)**.

## What the console does (`/console`)

- **Telemetry presets (real FD001 snapshots)** — Nominal → 117.75 cycles, Watchlist → 41.45 cycles,
  Critical → 11.98 cycles, each landing in its intended maintenance tier.
- **Flight cycle scrubber** — loads a real hold-out engine trajectory from `/engines/sample/{id}`
  and sends the previous 30 cycles as causal history, so rolling features match training exactly.
- **Subsystem sliders** — 14 informative channels grouped into HPC, LPT, Fan & Core and Fuel & Bleed,
  each with physical units and nominal baseline.
- **Tab 1 · Verdict & RUL Gauge** — tier badge (`NOMINAL // FLY`, `WATCHLIST // SCHEDULE`,
  `CRITICAL // GROUND`), predicted RUL, 90% conformal band, threshold track at 25/60 cycles and the
  top 3 driving subsystems.
- **Tab 2 · Sensor Trends** — deviation bars versus the healthy baseline (ochre = drift, coral =
  severe drift) plus cycle-by-cycle degradation curves for any channel when a trajectory is loaded.
- **Tab 3 · TreeSHAP Attribution** — diverging bars from the model base value (86.8 cycles):
  coral bars lower RUL (risk), sky bars extend RUL (healthy), with exact cycle deltas.

## Offline / cold-start behavior

- Non-localhost browsers call `/api/backend/*` (same-origin Next.js rewrite → Render). No CORS
  preflight on production or preview URLs.
- Remote timeout 60 s with 4 attempts / 3 s backoff; the navbar shows `Waking Server` while Render
  spins up.
- If the API stays unreachable, the UI shows the exact synced hold-out metrics and a clearly
  labelled `[SIMULATED_TELEMETRY]` local heuristic forecast with one-click retry.

## Figures (`outputs/figures/`)

| File | Content |
| :--- | :--- |
| `sensor_degradation_curves.png` | Normalized sensor signatures approaching failure |
| `rul_residuals_vs_true.png` | True vs predicted RUL and residual horizon at ±q90 |
| `asymmetric_nasa_penalty.png` | NASA PHM08 penalty curve (early vs late) |
| `shap_global_importance.png` | Global TreeSHAP importance by physical sensor |
| `shap_summary.png` | TreeSHAP beeswarm over top engineered features |

## Verify locally

```bash
# backend
uvicorn src.api.main:app --host 127.0.0.1 --port 8000
# frontend
cd frontend && npm run dev        # http://127.0.0.1:3000  →  /console
```

Data attribution: NASA C-MAPSS Turbofan Engine Degradation Simulation data set (Saxena, Goebel,
Simon & Eklund, PHM08, 2008). Independent research project — not affiliated with NASA.
