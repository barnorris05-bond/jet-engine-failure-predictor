# Jet Engine Failure Predictor — Evaluation Report (FD001)

- **Selected model:** LightGBM (tuned) (`lightgbm`)
- **Model version:** `lightgbm-FD001-1.0.0-unknown`
- **Dataset subset:** FD001 (NASA C-MAPSS, 1 operating regime, HPC degradation)
- **RUL target cap:** 125 cycles (piecewise-linear)
- **Feature count:** 112 engineered features from 14 informative sensors (dropped near-constant: s_1, s_5, s_6, s_10, s_16, s_18, s_19)
- **Hold-out protocol:** NASA C-MAPSS locked hold-out test set (test_FD001 + RUL_FD001); one evaluation per unseen engine at its final observed cycle
- **Training timestamp (UTC):** 2026-12-25T06:05:11Z
- **Git SHA:** `unknown`

## Locked Hold-Out Performance

| Metric | Value |
| :--- | ---: |
| Test engines | 100 |
| RMSE (cycles) | 13.8419 |
| MAE (cycles) | 10.2586 |
| R² | 0.8890 |
| NASA PHM08 Score | 258.6736 |
| Late-prediction rate (error > 10 cycles) | 16.0% |
| Early predictions (d < 0) | 49 |
| Late predictions (d ≥ 0) | 51 |
| Late predictions > 10 cycles | 16 |
| Conformal 90% half-width q90 (cycles) | 21.9788 |
| Empirical 90% interval coverage | 90.0% |

## Model Progression (Zero-Leakage Grouped CV by `unit_id` → Locked Hold-Out)

| Model | 5-Fold CV RMSE | Hold-Out RMSE | Hold-Out MAE | Hold-Out R² | NASA Score | Late Rate |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Ridge Regression | 15.4561 | 16.4710 | 13.4136 | 0.8429 | 404.96 | 32.0% |
| Random Forest | 12.9684 | 14.0169 | 10.4715 | 0.8862 | 270.20 | 19.0% |
| XGBoost (tuned) | 12.7389 | 13.9192 | 10.4536 | 0.8878 | 259.40 | 17.0% |
| LightGBM (tuned) **(selected)** | 12.5754 | 13.8419 | 10.2586 | 0.8890 | 258.67 | 16.0% |

Model selection used grouped CV RMSE only. The NASA hold-out test engines never entered
feature fitting, Optuna tuning or conformal calibration.

## Maintenance Tier Confusion (True Tier × Predicted Tier)

| True tier | Predicted Nominal | Predicted Watchlist | Predicted Critical |
| :--- | ---: | ---: | ---: |
| NOMINAL // FLY | 59 | 2 | 0 |
| WATCHLIST // SCHEDULE | 3 | 16 | 1 |
| CRITICAL // GROUND | 0 | 4 | 15 |

Tier thresholds: Nominal > 60 cycles; Watchlist 25–60 cycles; Critical ≤ 25 cycles.

## Figures

- `outputs/figures/sensor_degradation_curves.png`
- `outputs/figures/rul_residuals_vs_true.png`
- `outputs/figures/asymmetric_nasa_penalty.png`
- `outputs/figures/shap_global_importance.png`
- `outputs/figures/shap_summary.png`

## Data Attribution

Independent research project using the NASA C-MAPSS Turbofan Engine Degradation Simulation
data set (Saxena, Goebel, Simon & Eklund, PHM08, 2008). Not affiliated with NASA.
