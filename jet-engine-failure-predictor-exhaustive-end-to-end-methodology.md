# Jet Engine Failure Predictor — Exhaustive End-to-End Methodology & System Blueprint

> **Project Scope:** Production-grade predictive maintenance platform using the **NASA C-MAPSS Turbofan Engine Degradation Simulation Dataset** (`FD001`–`FD004`) to forecast **Remaining Useful Life (RUL)** in flight cycles, quantify late-prediction risk with the **asymmetric NASA PHM08 Scoring Function**, attribute degradation drivers via **TreeSHAP**, and serve interactive diagnostics through a **FastAPI** backend and **Next.js 14** aerospace workbench.

---

## 1. Executive Summary & Design Principles

| Dimension | Specification |
| :--- | :--- |
| **Domain** | Aerospace Prognostics & Health Management (PHM) / Predictive Maintenance |
| **Dataset** | NASA C-MAPSS (`FD001`, `FD002`, `FD003`, `FD004`) — 21 sensor channels, 3 operational settings, run-to-failure trajectories |
| **Primary Target** | Remaining Useful Life ($RUL$) in flight cycles, piecewise-linearly capped at $RUL_{\max} = 125$ |
| **Core Objective** | Minimize **RMSE** and the **Asymmetric NASA PHM08 Score** (penalizing late failure predictions exponentially harder than early maintenance warnings) |
| **Leakage Prevention** | Strict **Group Splits by `unit_id`** (`GroupKFold` / `StratifiedGroupKFold` on binned RUL); scalers, feature selectors, and Optuna tuning fit **strictly inside training folds** |
| **Model Progression** | Linear/Ridge Baseline → Random Forest → Tuned **XGBoost / LightGBM** with rolling-window telemetry features → Optional Conformal Prediction Intervals ($90\%$ coverage) |
| **Explainability** | Global & local **TreeSHAP** attribution mapping raw sensor codes (`s_11`, `s_4`, `s_12`, etc.) to physical turbofan subsystems (HPC, LPT, Fan, Bleed) |
| **API Layer** | Python **FastAPI** with Pydantic v2 validation, `/health`, `/model/metrics`, `/predict`, `/explain`, `/engines/sample`, and `render.yaml` |
| **Frontend Architecture** | **Next.js 14 (App Router)**, TypeScript, Tailwind CSS, Recharts/SVG telemetry charts, Three.js optional subtle engine/turbine visual, and **same-origin `/api/backend/*` rewrite proxy** (zero browser CORS preflights) |
| **Dedicated Portal** | Full-page `/console` diagnostic workbench (never a cramped slide-over drawer) with live engine cycle scrubbing, preset degradation profiles, and SHAP breakdowns |

### Core Engineering Principles

1. **Zero Data Leakage:** No random row-level train/val splits. Every flight cycle belonging to a given engine `unit_id` lives exclusively in either train, validation, or hold-out test.
2. **Asymmetric Safety Mindset:** In aviation maintenance, predicting 20 cycles *late* (unscheduled engine failure) is catastrophically worse than predicting 20 cycles *early* (early shop visit). Both model evaluation and threshold-based alert tiers reflect this asymmetry.
3. **No Fabricated Telemetry:** Every metric, SHAP driver, confusion count (for risk tiers), and engine trajectory is loaded from real executed artifacts (`outputs/reports/*.json` and `models/*.joblib`). If the live API is unreachable or waking up on Render's free tier, the UI explicitly displays a `[SIMULATED_TELEMETRY]` state with a one-click retry.
4. **CORS-Free Production Wiring:** From day one, browser requests route `Browser → Vercel (/api/backend/*) → Render FastAPI`, eliminating browser CORS preflights on both production and `*.vercel.app` preview URLs.

---

## 2. Complete Repository Structure

```text
Jet-Engine-Failure-Predictor/
├── .env.example
├── .gitignore
├── README.md
├── SHOWCASE.md
├── render.yaml
├── requirements.txt
├── configs/
│   └── config.yaml                     # Dataset subset, RUL cap, window sizes, Optuna trials, alert thresholds
├── data/
│   ├── raw/                            # NASA C-MAPSS train_FD001..004.txt, test_FD001..004.txt, RUL_FD001..004.txt
│   └── processed/                      # Cleaned parquet tables with engineered features & unit_id splits
├── models/
│   ├── best_model.joblib               # Final trained XGBoost/LightGBM regressor
│   ├── preprocessor.joblib             # Fit-on-train ColumnTransformer / scaler pipeline
│   ├── shap_explainer.joblib           # Serialized TreeSHAP explainer
│   ├── conformal_bounds.json           # Residual quantiles for 90% prediction intervals
│   └── model_metadata.json             # Feature list, sensor map, hyperparams, training timestamp, git SHA
├── outputs/
│   ├── figures/
│   │   ├── sensor_degradation_curves.png
│   │   ├── rul_residuals_vs_true.png
│   │   ├── asymmetric_nasa_penalty.png
│   │   ├── shap_global_importance.png
│   │   └── shap_summary.png
│   └── reports/
│       ├── eda_summary.json
│       ├── model_comparison.json       # Baseline vs RF vs XGBoost vs LightGBM on grouped CV & hold-out
│       ├── evaluation_metrics.json     # Final hold-out RMSE, MAE, R2, NASA Score, late-prediction rate
│       ├── evaluation_report.md
│       └── shap_global_importance.json
├── src/
│   ├── __init__.py
│   ├── utils.py                        # Seed management, config loader, NASA PHM08 score, sensor dictionary
│   ├── ingest_cmapss.py                # Download/validate raw C-MAPSS files & parse space-delimited schema
│   ├── features.py                     # Drop constant sensors, rolling mean/std/slope, regime normalization
│   ├── split_data.py                   # Zero-leakage GroupKFold / hold-out split by unit_id
│   ├── train.py                        # 5-fold grouped CV, Optuna tuning, conformal residual calibration
│   ├── evaluate.py                     # Hold-out evaluation, late vs early error audit, figure generation
│   ├── explain.py                      # Global + local TreeSHAP computation & physical subsystem mapping
│   └── api/
│       ├── __init__.py
│       ├── main.py                     # FastAPI app, lifespan artifact loader, CORS regex, endpoints
│       └── schemas.py                  # Pydantic v2 request/response models & physical range validators
├── tests/
│   ├── conftest.py
│   ├── test_ingestion.py               # Schema, missing values, monotonic cycle checks
│   ├── test_features_and_splits.py     # Zero unit_id overlap, rolling window leakage checks
│   ├── test_model_and_metrics.py       # NASA score math, RMSE/MAE gates, artifact integrity
│   └── test_api.py                     # /health, /model/metrics, /predict, /explain, CORS preflight
└── frontend/
    ├── .env.example
    ├── .gitignore
    ├── next.config.mjs                 # Same-origin /api/backend/:path* rewrite proxy to Render
    ├── vercel.json
    ├── package.json
    ├── tailwind.config.ts
    ├── tsconfig.json
    └── src/
        ├── app/
        │   ├── globals.css             # Aerospace slate theme, tabular-nums, directional scrims
        │   ├── layout.tsx              # Fonts, Open Graph meta tags, dark observatory root
        │   ├── page.tsx                # Public scrollytelling landing page (Acts 01–04)
        │   └── console/
        │       └── page.tsx            # Dedicated full-page Diagnostic Workbench Portal
        ├── components/
        │   ├── dom/
        │   │   ├── HudNavbar.tsx       # Anchored top bar, live status pill, Open console -> /console
        │   │   ├── ScrollSections.tsx  # Acts 01–04 with verified metrics & methodology tables
        │   │   ├── InfoModal.tsx       # Accessible ML Model Card modal (Esc close, role="dialog")
        │   │   ├── EngineConsole.tsx   # Two-column /console workbench (presets, cycle scrubber, sliders)
        │   │   ├── RulGauge.tsx        # Horizontal RUL & maintenance tier gauge with 90% interval band
        │   │   ├── SensorTrendChart.tsx# Multi-channel degradation curve (raw vs rolling baseline)
        │   │   └── ShapChart.tsx       # Diverging horizontal TreeSHAP chart (subsystem-labeled)
        │   └── canvas/
        │       └── TurbineScene.tsx    # Restrained, low-power WebGL turbine cutaway / wire-frame visual
        ├── hooks/
        │   └── useBackend.ts           # Cold-start-safe /health -> /model/metrics wake-up hook
        └── utils/
            ├── api.ts                  # Same-origin /api/backend client, 60s remote timeout, bounded retries
            ├── fallbackEngine.ts       # Transparent local heuristic preview when API is offline
            ├── fallbackMetrics.ts      # Exact locked hold-out metrics synced from outputs/reports/
            ├── presets.ts              # Tested Nominal / Watchlist / Critical engine telemetry snapshots
            └── sensorMap.ts            # Human-readable labels, units, and subsystem groupings
```

---

## 3. Data Methodology & Physical Sensor Mapping

### 3.1 NASA C-MAPSS Subsets

| Subset | Operating Conditions | Fault Modes | Train Engines | Test Engines | Primary Use in Project |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **`FD001`** | 1 (Sea Level) | 1 (HPC Degradation) | 100 | 100 | Baseline model, SHAP clarity, live demo presets |
| **`FD002`** | 6 (Altitude/Mach/TRA) | 1 (HPC Degradation) | 260 | 259 | Multi-regime normalization stress test |
| **`FD003`** | 1 (Sea Level) | 2 (HPC + Fan) | 100 | 100 | Multi-fault discrimination test |
| **`FD004`** | 6 (Altitude/Mach/TRA) | 2 (HPC + Fan) | 248 | 249 | Full generalization benchmark |

### 3.2 Physical Sensor Dictionary (Dropping Constant / Uninformative Channels)

In `FD001`, sensors with near-zero variance (`s_1`, `s_5`, `s_6`, `s_10`, `s_16`, `s_18`, `s_19`) are dropped automatically by variance threshold inside the training pipeline. The core informative channels are mapped directly to physical turbofan subsystems:

| Raw Key | Physical Name | Subsystem | Units | Typical Degradation Direction |
| :--- | :--- | :--- | :--- | :--- |
| `s_2` | Total temperature at LPC outlet (`T24`) | Low-Pressure Compressor | °R | Rising ↑ |
| `s_3` | Total temperature at HPC outlet (`T30`) | High-Pressure Compressor | °R | Rising ↑ |
| `s_4` | Total temperature at LPT outlet (`T50`) | Low-Pressure Turbine | °R | Rising ↑ |
| `s_7` | Total pressure at HPC outlet (`P30`) | High-Pressure Compressor | psia | Falling ↓ |
| `s_8` | Physical fan speed (`Nf`) | Fan | rpm | Rising ↑ |
| `s_9` | Physical core speed (`Nc`) | Core | rpm | Rising / Drifting ↑ |
| `s_11` | Static pressure at HPC outlet (`Ps30`) | High-Pressure Compressor | psia | Rising ↑ |
| `s_12` | Ratio of fuel flow to Ps30 (`phi`) | Combustor / Fuel | pps/psi | Falling ↓ |
| `s_13` | Corrected fan speed (`NRf`) | Fan | rpm | Rising ↑ |
| `s_14` | Corrected core speed (`NRc`) | Core | rpm | Rising / Drifting ↑ |
| `s_15` | Bypass ratio (`BPR`) | Bypass Duct | ratio | Rising ↑ |
| `s_17` | Bleed enthalpy (`htBleed`) | Bleed System | — | Rising ↑ |
| `s_20` | HPT coolant bleed (`W31`) | High-Pressure Turbine | lbm/s | Falling ↓ |
| `s_21` | LPT coolant bleed (`W32`) | Low-Pressure Turbine | lbm/s | Falling ↓ |

### 3.3 Target Engineering: Piecewise-Linear RUL Capping

Early in an engine's life, physical wear is minimal and sensors fluctuate near nominal steady state. Rather than forcing the regressor to fit noisy linear countdowns from 300+ cycles, the target is capped:

$$
RUL_i(t) = \min\Big(T_i - t,\; RUL_{\max}\Big), \quad RUL_{\max} = 125
$$

Where $T_i$ is the run-to-failure cycle count for engine $i$ and $t$ is the current flight cycle.

### 3.4 Feature Engineering Pipeline (`src/features.py`)

For each engine `unit_id`, sorted strictly by `cycle` ascending:

1. **Operational Regime Normalization:** For multi-regime sets (`FD002`/`FD004`), cluster `(setting_1, setting_2, setting_3)` via `KMeans(n_clusters=6)` fit strictly on training data, then apply per-cluster z-score scaling to each sensor.
2. **Temporal Rolling Statistics** (causal — lookback only, never future cycles):
   * Rolling mean over $w \in \{5, 15, 30\}$ cycles.
   * Rolling standard deviation over $w \in \{5, 15\}$ cycles.
   * Rolling linear slope (OLS trend over $w = 15$ cycles) to capture *rate* of thermal/pressure drift.
3. **Health Cycle Context:** Normalized cycle lag delta (`sensor(t) - baseline_mean_first_10_cycles`) per engine when initial cycles are available.

---

## 4. Modeling, Asymmetric Loss & Validation Protocol

### 4.1 Zero-Leakage Validation Split (`src/split_data.py`)

* Group strictly by `unit_id`.
* For `FD001` (100 training engines), use **5-fold `GroupKFold`** for Optuna hyperparameter tuning and model selection.
* Reserve the official **NASA hold-out test set** (`test_FD001.txt` + `RUL_FD001.txt` — 100 unseen engines evaluated strictly once at their final observed cycle) as the locked benchmark.

### 4.2 Evaluation Metrics

Let $d_i = \hat{y}_i - y_i$ be the prediction error for engine $i$ (so $d_i > 0$ means a **late** / optimistic prediction, which is dangerous):

1. **Root Mean Squared Error (RMSE):**

   $$
   \text{RMSE} = \sqrt{\frac{1}{N}\sum_{i=1}^{N} d_i^2}
   $$
2. **Mean Absolute Error (MAE):**

   $$
   \text{MAE} = \frac{1}{N}\sum_{i=1}^{N} |d_i|
   $$
3. **Asymmetric NASA PHM08 Score:**

   $$
   S = \sum_{i=1}^{N} s_i, \quad s_i = \begin{cases} e^{-d_i / 13} - 1 & \text{if } d_i < 0 \text{ (early warning)} \\ e^{+d_i / 10} - 1 & \text{if } d_i \ge 0 \text{ (late failure)} \end{cases}
   $$
4. **Late-Prediction Rate ($d_i > 10$ cycles):** Percentage of test engines where predicted RUL exceeds true RUL by more than 10 flight cycles.
5. **Conformal Interval Coverage:** Empirical coverage of the 90% split-conformal prediction interval $[\hat{y} - q_{0.90},\; \hat{y} + q_{0.90}]$ computed from validation residuals.

### 4.3 Maintenance Action Tiers

Every RUL prediction maps deterministically to an operational maintenance tier:

| Tier | Predicted RUL | Badge / Status | Operational Meaning |
| :--- | :--- | :--- | :--- |
| **Nominal** | $> 60$ cycles | `NOMINAL // FLY` | Routine line monitoring; normal EGT and pressure margins |
| **Watchlist** | $25\text{–}60$ cycles | `WATCHLIST // SCHEDULE` | Elevated thermal/pressure drift; schedule borescope & shop slot |
| **Critical** | $\le 25$ cycles | `CRITICAL // GROUND` | Imminent failure risk; remove from wing / prioritize overhaul |

---

## 5. FastAPI Backend Specification (`src/api/`)

### 5.1 Environment Variables & CORS Hardening

* `MODEL_DIR`: path to `models/` (default `models`).
* `CORS_ORIGINS`: comma-separated explicit origins (whitespace and trailing slashes stripped).
* `CORS_ORIGIN_REGEX`: default `^https://.*\.vercel\.app$` for preview and production origins.
* `allow_methods=["*"]`, `allow_headers=["*"]`, `allow_credentials=False`, `max_age=3600`.
* Unhandled exceptions return structured JSON `500` responses instead of bare tracebacks.

### 5.2 Endpoints & Contracts

| Method | Path | Purpose | Key Response Fields |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Render health probe & cold-start check | `status`, `model_loaded`, `model_name`, `dataset_subset`, `rul_cap` |
| `GET` | `/model/metrics` | Locked hold-out metrics & comparison table | `holdout_rmse`, `holdout_mae`, `nasa_score`, `late_rate`, `conformal_q90`, `model_comparison[]`, `sensor_importance[]` |
| `POST` | `/predict` | Single-engine RUL forecast + maintenance tier | `predicted_rul`, `rul_lower_90`, `rul_upper_90`, `risk_tier`, `tier_label`, `top_drivers[]`, `model_version` |
| `POST` | `/explain` | Full TreeSHAP decomposition per feature | `base_value`, `predicted_rul`, `contributions[]` (raw key, human name, subsystem, value, shap_delta) |
| `GET` | `/engines/sample/{engine_id}` | Optional real hold-out trajectory for interactive cycle scrubbing | `unit_id`, `cycles[]`, `sensor_series`, `true_rul_at_end` |

### 5.3 Example `POST /predict` Payload

```json
{
  "subset": "FD001",
  "cycle": 162,
  "setting_1": 0.0005,
  "setting_2": 0.0002,
  "setting_3": 100.0,
  "sensors": {
    "s_2": 643.12,
    "s_3": 1594.80,
    "s_4": 1418.45,
    "s_7": 552.10,
    "s_8": 2388.18,
    "s_9": 9062.40,
    "s_11": 47.92,
    "s_12": 520.31,
    "s_13": 2388.17,
    "s_14": 8141.20,
    "s_15": 8.4810,
    "s_17": 395,
    "s_20": 38.62,
    "s_21": 23.185
  }
}
```

---

## 6. Frontend Architecture: Pages, Tabs & Functionalities (`frontend/`)

### 6.1 Same-Origin API Proxy (Zero Browser CORS)

In `frontend/next.config.mjs`, rewrite `/api/backend/:path*` → `${BACKEND_API_URL}/:path*` (defaulting to the deployed Render URL). In `frontend/src/utils/api.ts`:

* Non-localhost browser origins **always** call `/api/backend/*` (`mode: "same-origin"`, `credentials: "same-origin"`).
* Localhost dev calls `http://127.0.0.1:8000` (or `NEXT_PUBLIC_API_URL`).
* Remote timeout: **`60_000 ms`** with bounded retries (`4` attempts, `3_000 ms` backoff) for Render free-tier cold starts.

### 6.2 Public Landing Page (`/`) — 4-Act Editorial Observatory

Restrained institutional aerospace aesthetic (*GE Aerospace / Rolls-Royce Digital* meets *Linear* / *Stripe Press*): deep slate (`#0b0f17`), crisp hairline borders (`1px solid rgba(226,232,240,0.10)`), `tabular-nums` everywhere, directional dark scrims behind text columns for **WCAG AA (`>= 4.5:1`)** legibility.

* **Top Navbar (`HudNavbar.tsx`):** Quiet backdrop blur, single-line anchors (`Overview`, `Sensors`, `Explainability`, `Validation`), live status pill (`Live Model` / `Waking Server` / `Offline Fallback`), and primary button **`Open console →`** linking to `/console`.
* **Act 01 — Overview / Hero:** Concise scientific headline, 2-sentence summary (NASA C-MAPSS turbofan run-to-failure dataset, RUL prediction with asymmetric safety scoring), primary CTA **`Open console →`**, secondary link **`Read Model Card`**, and 3 compact verified metric readouts (`RMSE`, `NASA Score`, `90% Interval Coverage`).
* **Act 02 — Sensor Degradation & Feature Engineering:** Explains why rolling trend slopes and regime normalization outperform raw single-cycle readings, paired with a clean baseline vs. tuned model comparison table (`Ridge` → `Random Forest` → `XGBoost`).
* **Act 03 — Asymmetric Risk & TreeSHAP:** Plain-language visualization of the NASA PHM08 penalty curve ($d < 0$ vs. $d \ge 0$), explaining why late predictions cost exponentially more than early maintenance warnings.
* **Act 04 — Locked Hold-Out Validation & Colophon:** Executive summary of test performance on 100 unseen engines, links to `/console`, Model Card, Swagger `/docs`, and GitHub, plus data attribution disclaimer (*"Independent research project — not affiliated with NASA"*).

### 6.3 Dedicated Diagnostic Workbench Portal (`/console`)

Full-page two-column aerospace workstation (never a side drawer), with persistent top bar (`← Observatory`, `Engine Console`, live status pill, `Model Card` button) and clean tabbed views:

| Tab / Panel | Column | Functionalities |
| :--- | :--- | :--- |
| **Telemetry Input & Presets** | Left (`lg:col-span-5`) | Preset buttons (**Nominal**, **Watchlist**, **Critical**); grouped sliders by physical subsystem (**HPC**, **LPT**, **Fan & Core**, **Fuel & Bleed**) with units (`°R`, `psia`, `rpm`) and helper context; optional **Flight Cycle Scrubber** to step through real engine degradation from cycle `1` to failure. |
| **Tab 1 — Verdict & RUL Gauge** | Right (`lg:col-span-7`) | Large risk tier badge (`NOMINAL` / `WATCHLIST` / `CRITICAL`), predicted RUL (`tabular-nums`), **90% conformal prediction band** (`[lower, upper]`), horizontal threshold track marking `25` and `60` cycles, and top 3 driving subsystems. |
| **Tab 2 — Sensor Trends** | Right (`lg:col-span-7`) | Interactive multi-sensor degradation chart comparing current slider/cycle values against nominal healthy baselines (`first 10 cycles`) and highlighting drifting channels in warm ochre/coral. |
| **Tab 3 — TreeSHAP Attribution** | Right (`lg:col-span-7`) | Diverging horizontal bars centered at `base_value`: risk-increasing (RUL-lowering, muted coral) vs. healthy (RUL-extending, sky/sage), human-readable subsystem names, right-aligned exact cycle deltas. |

### 6.4 Accessible ML Model Card Modal (`InfoModal.tsx`)

Opens from both `/` and `/console` with `role="dialog"`, `aria-modal="true"`, `Esc` close, focus restoration, and body scroll lock:

* **Model Details:** Architecture, training subset (`FD001`), feature count, RUL cap (`125`), git SHA.
* **Validation Protocol:** Zero-leakage `GroupKFold` by `unit_id` + single locked evaluation on NASA test set.
* **Model Comparison Table:** Real executed `RMSE`, `MAE`, `R²`, `NASA Score`, and `Late Rate` across Ridge, Random Forest, and XGBoost.
* **Intended Use & Limitations:** Clearly states it is a research/educational PHM benchmark—not a certified FAA/EASA airworthiness tool.

---

## 7. Testing, QA & Deployment Checklist

### 7.1 Automated Tests (`pytest`)

* `tests/test_ingestion.py`: verifies column counts, no NaNs, strictly monotonic `cycle` per `unit_id`.
* `tests/test_features_and_splits.py`: asserts **zero `unit_id` intersection** between train/val/test, confirms causal rolling windows do not leak future cycles.
* `tests/test_model_and_metrics.py`: unit-tests NASA PHM08 asymmetric score math ($d = -10$ vs. $d = +10$), checks serialized artifacts load cleanly.
* `tests/test_api.py`: tests `/health`, `/model/metrics`, `/predict`, `/explain`, Pydantic validation (`422`), and CORS preflight (`200` for `*.vercel.app`).

### 7.2 Frontend Verification

* `npm run typecheck` (`tsc --noEmit`): **0 errors**.
* `npm run lint`: **0 errors / warnings**.
* `npm run build`: **exit code 0** for both `/` and `/console`.
* Visual QA across `1440×900`, `1280×720`, `768×1024`, and `390×844` (zero horizontal overflow, `>= 44px` tap targets, `prefers-reduced-motion` respected).

### 7.3 Cloud Deployment

1. **GitHub:** Push clean repo (`main` branch, no `.env` or large raw data dumps committed).
2. **Render (`render.yaml`):** Deploy FastAPI (`uvicorn src.api.main:app --host 0.0.0.0 --port $PORT`). Optionally add a free 14-minute UptimeRobot ping on `/health` to prevent free-tier spin-down.
3. **Vercel (`Root Directory: frontend`):** Set `BACKEND_API_URL` to the live Render URL. Browser requests stay same-origin via `/api/backend/*`.