# Jet Engine Failure Predictor — NASA C-MAPSS PHM Workbench

Predictive-maintenance platform for turbofan engines using the **NASA C-MAPSS Turbofan Engine
Degradation Simulation** dataset (`FD001`–`FD004`). The system forecasts **Remaining Useful Life
(RUL)** in flight cycles, audits late-prediction risk with the **asymmetric NASA PHM08 scoring
function**, explains forecasts with **TreeSHAP**, and serves interactive diagnostics through a
**FastAPI** backend and a **Next.js 14** aerospace console.

> Independent research project — not affiliated with NASA. Research/educational benchmark only,
> not a certified FAA/EASA airworthiness or maintenance-planning tool.

---

## Locked Hold-Out Results (FD001)

Model selected by 5-fold `StratifiedGroupKFold` grouped by engine `unit_id` (never on the hold-out
set). The official NASA test set (`test_FD001` + `RUL_FD001`, 100 unseen engines) was scored once
at each engine's final observed cycle.

| Model | CV RMSE | Hold-out RMSE | Hold-out MAE | R² | NASA PHM08 Score | Late Rate (>10 cycles) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Ridge Regression | 15.4561 | 16.4710 | 13.4136 | 0.8429 | 404.96 | 32% |
| Random Forest | 12.9684 | 14.0169 | 10.4715 | 0.8862 | 270.20 | 19% |
| XGBoost (tuned) | 12.7389 | 13.9192 | 10.4536 | 0.8878 | 259.40 | 17% |
| **LightGBM (tuned) — selected** | **12.5754** | **13.8419** | **10.2586** | **0.8890** | **258.67** | **16%** |

- Target: piecewise-linear RUL capped at **125 cycles**.
- 7 near-constant sensors (`s_1, s_5, s_6, s_10, s_16, s_18, s_19`) dropped by a variance threshold
  fit on training data only → **14 informative channels → 112 engineered features**.
- 90% split-conformal interval half-width **q90 = 21.98 cycles**; empirical hold-out coverage **90.0%**.
- Maintenance tiers: Nominal > 60 · Watchlist 25–60 · Critical ≤ 25 cycles.
- Top TreeSHAP channels: `s_11` (Ps30, HPC, 18.3%), `s_4` (T50, LPT, 15.5%), `s_12` (phi, fuel, 7.7%).

Full details: `outputs/reports/evaluation_report.md`, `outputs/reports/evaluation_metrics.json`,
`outputs/reports/model_comparison.json`, `outputs/reports/shap_global_importance.json`.

---

## Zero-Leakage Methodology

1. **Engine-level splits only** — every flight cycle of a `unit_id` stays in one partition
   (`StratifiedGroupKFold` on binned RUL, 5 folds). The hold-out test fleet is namespaced
   separately and never enters fitting, tuning or calibration.
2. **Train-only fitting** — constant-sensor drop, regime normalization (`KMeans(k=6)` for
   multi-regime FD002/FD004), rolling scalers, Optuna search and conformal quantiles are fit on
   training engines only.
3. **Causal features** — per engine sorted by `cycle`: z-normalized sensor levels, rolling mean
   (5/15/30), rolling std (5/15), OLS drift slope (15), and delta versus the engine's own
   first-10-cycle baseline. No feature uses a future cycle.
4. **Asymmetric evaluation** — RMSE, MAE, R², NASA PHM08 score
   (`exp(-d/13)-1` for early, `exp(d/10)-1` for late, where `d = predicted − true`), late rate.
5. **Explainability** — exact TreeSHAP aggregated from engineered features to physical sensor
   channels and turbofan subsystems (HPC, LPT, Fan & Core, Fuel & Bleed).

---

## Repository Layout

```text
├── configs/config.yaml             # Subset, RUL cap, windows, Optuna trials, alert thresholds
├── data/raw/                       # NASA C-MAPSS raw .txt files (downloaded by ingest)
├── data/processed/                 # Feature parquet tables, split audit, sample trajectories
├── models/                         # best_model, preprocessor, shap_explainer, conformal, metadata
├── outputs/figures/                # EDA / evaluation / SHAP figures
├── outputs/reports/                # EDA, model comparison, metrics, markdown report, SHAP JSON
├── src/
│   ├── utils.py                    # Config, seeding, metrics, NASA PHM08 score, sensor dictionary
│   ├── ingest_cmapss.py            # Download/validate/parse raw C-MAPSS files
│   ├── features.py                 # Constant drop, regime normalization, causal rolling features
│   ├── split_data.py               # GroupKFold / hold-out split audit
│   ├── train.py                    # Grouped CV, Optuna tuning, model selection, conformal calibration
│   ├── evaluate.py                 # Hold-out audit, figures, evaluation report
│   ├── explain.py                  # TreeSHAP global/local attribution + subsystem mapping
│   └── api/
│       ├── main.py                 # FastAPI app, lifespan loader, CORS, endpoints
│       └── schemas.py              # Pydantic v2 models + physical-range validators
├── tests/                          # pytest suite (ingestion, features/splits, model/metrics, API)
├── frontend/                       # Next.js 14 App Router app (landing + /console workbench)
├── render.yaml                     # Render blueprint for the FastAPI service
└── requirements.txt
```

---

## Quickstart

### 1. Python environment

```bash
python -m venv .venv
.venv/Scripts/activate            # Windows (Git Bash); use `source .venv/bin/activate` on Linux/macOS
pip install -r requirements.txt
```

### 2. Data ingest

```bash
python -m src.ingest_cmapss --subsets FD001 FD002 FD003 FD004
```

Downloads the 12 raw files from the public mirror into `data/raw/` (skip existing files), validates
schema/completeness/contiguity and writes cleaned parquet tables to `data/processed/`.

### 3. Train, explain, evaluate

```bash
python -m src.train               # trains all candidates, writes models/, reports/, processed splits
```

This runs the full pipeline: grouped CV, Optuna-tuned XGBoost/LightGBM, Ridge and Random Forest
baselines, model selection, conformal calibration, then `src.explain` and `src.evaluate`
post-processing. Expect roughly 6–10 minutes on a laptop CPU.

### 4. API

```bash
uvicorn src.api.main:app --host 127.0.0.1 --port 8000
```

Swagger UI: `http://127.0.0.1:8000/docs`.

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Render probe / cold-start check |
| `GET` | `/model/metrics` | Locked hold-out metrics, comparison table, SHAP importance |
| `POST` | `/predict` | RUL forecast + 90% interval + maintenance tier + top drivers |
| `POST` | `/explain` | Per-sensor TreeSHAP attribution |
| `GET` | `/engines` | List of real FD001 hold-out sample engines (1..100) |
| `GET` | `/engines/sample/{engine_id}` | Real hold-out trajectory for cycle scrubbing |

Environment variables (see `.env.example`): `MODEL_DIR`, `REPORTS_DIR`, `DATA_DIR`,
`CORS_ORIGINS`, `CORS_ORIGIN_REGEX` (default `^https://.*\.vercel\.app$`).

Example prediction request (`history` is optional; when present, rolling features are computed
causally from those prior cycles):

```bash
curl -s -X POST http://127.0.0.1:8000/predict \
  -H "Content-Type: application/json" \
  -d '{
    "subset": "FD001", "cycle": 162,
    "setting_1": 0.0005, "setting_2": 0.0002, "setting_3": 100.0,
    "sensors": {
      "s_2": 643.12, "s_3": 1594.80, "s_4": 1418.45, "s_7": 552.10,
      "s_8": 2388.18, "s_9": 9062.40, "s_11": 47.92, "s_12": 520.31,
      "s_13": 2388.17, "s_14": 8141.20, "s_15": 8.4810, "s_17": 395.0,
      "s_20": 38.62, "s_21": 23.185
    }
  }'
```

### 5. Frontend

```bash
cd frontend
npm install
npm run dev                       # http://127.0.0.1:3000
```

- `/` — public 4-act observatory landing page (verified metrics, feature engineering, asymmetric
  risk/TreeSHAP, locked hold-out validation).
- `/console` — full-page diagnostic workbench: telemetry presets, subsystem sliders, real engine
  cycle scrubber, RUL gauge with conformal band, sensor drift/trend charts, TreeSHAP bars.

Wiring lessons applied from day one:
- `frontend/next.config.mjs` rewrites `/api/backend/:path*` → `BACKEND_API_URL` (default Render
  URL), so remote browsers never make CORS preflight requests.
- `frontend/src/utils/api.ts` uses the same-origin proxy on non-localhost origins, a **60 s**
  timeout with bounded retries (4 attempts, 3 s backoff) for Render free-tier cold starts.
- The UI shows **Waking inference server…** and a transparent **`[SIMULATED_TELEMETRY]`** offline
  fallback (exact synced hold-out metrics in `fallbackMetrics.ts`; local heuristic forecast in
  `fallbackEngine.ts`).
- Presets in `frontend/src/utils/presets.ts` are real FD001 training snapshots selected so the
  deployed model lands in each tier in snapshot mode (no fabricated readings).

---

## Tests & Checks

```bash
python -m pytest -q               # 49 tests
cd frontend
npm run typecheck                 # tsc --noEmit — 0 errors
npm run lint                      # next lint — 0 warnings/errors
npm run build                     # production build for / and /console
```

The pytest suite covers ingestion schema/monotonic cycles, zero `unit_id` overlap and causal
rolling windows, NASA PHM08 math, artifact integrity, hold-out recomputation from the saved model,
API endpoints/validation/CORS preflight for `*.vercel.app`, and SHAP additive identity.

---

## Deployment

```text
NASA C-MAPSS FD001
        │
        ▼
LightGBM + Conformal (q90) + TreeSHAP   (artifacts in models/, reports in outputs/reports/)
        │
        ▼
FastAPI on Render  ──  /health · /model/metrics · /predict · /explain · /docs
        │  HTTPS
        ▼
Next.js 14 on Vercel  ──  /api/backend/* same-origin rewrite (no browser CORS)
        │
        ├── /        3D scrollytelling stage (React Three Fiber)
        └── /console  Diagnostic workbench (RUL, conformal band, SHAP, trends)
```

### Live URLs

| Service | URL |
| :--- | :--- |
| GitHub repository | `https://github.com/barnorris05-bond/jet-engine-failure-predictor` |
| Render API (Swagger `/docs`) | `https://jet-engine-failure-predictor-api.onrender.com/docs` |
| Vercel landing page `/` | `https://<project>.vercel.app/` |
| Vercel workbench `/console` | `https://<project>.vercel.app/console` |

Replace `<project>` with the Vercel project name after the first deploy.

### Deploy steps

1. **Render** (`render.yaml` Blueprint): Python web service, `pip install -r requirements.txt`,
   `uvicorn src.api.main:app --host 0.0.0.0 --port $PORT`, health check `/health`,
   `CORS_ORIGIN_REGEX=^https://.*\.vercel\.app$` (the API strips wrapping quotes and whitespace).
2. **Vercel** (Root Directory `frontend`): set `BACKEND_API_URL` to the Render URL.
   Browser traffic stays same-origin via `/api/backend/*`.
3. Keep raw data (`.gitignore` excludes `data/raw/*.txt` and processed `.parquet`) out of git;
   include `models/`, `outputs/reports/`, and `data/processed/FD001_test_trajectories.json` so the
   API can boot without re-training.

### Free-tier keep-alive

Render free instances sleep after about 15 minutes of inactivity, so the first request can take
30–60 s. The frontend waits 60 s and retries 4 times with 3 s backoff, and shows
**Waking inference server…** while it waits. To keep the API warm, point an UptimeRobot HTTP(s)
monitor at `https://jet-engine-failure-predictor-api.onrender.com/health` with a 14-minute interval.

## Data Attribution

A. Saxena, K. Goebel, D. Simon, N. Eklund, “Damage Propagation Modeling for Aircraft Engine
Run-to-Failure Simulation”, Proceedings of the 1st International Conference on Prognostics and
Health Management (PHM08), Denver, CO, October 2008.
