// AUTO-SYNCED from the real training artifacts:
//   outputs/reports/evaluation_metrics.json
//   outputs/reports/model_comparison.json
//   outputs/reports/shap_global_importance.json
//   models/model_metadata.json
// Used ONLY when the live API is unreachable or waking up. Values are the exact
// locked hold-out results from the trained LightGBM (tuned) model.

import type { HealthResponse, ModelMetricsResponse } from "@/utils/api";

export const FALLBACK_SOURCE = "locked hold-out snapshot · outputs/reports (synced)";

export const FALLBACK_HEALTH: HealthResponse = {
  "status": "offline-snapshot",
  "model_loaded": false,
  "model_name": "lightgbm",
  "model_display_name": "LightGBM (tuned)",
  "dataset_subset": "FD001",
  "rul_cap": 125,
  "model_version": "lightgbm-FD001-1.0.0-unknown",
  "n_features": 112
};

export const FALLBACK_METRICS: ModelMetricsResponse = {
  "subset": "FD001",
  "model_name": "lightgbm",
  "model_display_name": "LightGBM (tuned)",
  "model_version": "lightgbm-FD001-1.0.0-unknown",
  "rul_cap": 125,
  "holdout_rmse": 13.8419,
  "holdout_mae": 10.2586,
  "holdout_r2": 0.889,
  "nasa_score": 258.6736,
  "late_rate": 0.16,
  "late_threshold_cycles": 10.0,
  "conformal_q90": 21.9788,
  "target_coverage": 0.9,
  "interval_coverage": 0.9,
  "mean_interval_width": 43.9576,
  "n_test_engines": 100,
  "early_predictions": 49,
  "late_predictions": 51,
  "late_over_threshold": 16,
  "tier_confusion": {
    "nominal": {
      "nominal": 59,
      "watchlist": 2,
      "critical": 0
    },
    "watchlist": {
      "nominal": 3,
      "watchlist": 16,
      "critical": 1
    },
    "critical": {
      "nominal": 0,
      "watchlist": 4,
      "critical": 15
    }
  },
  "model_comparison": [
    {
      "model": "ridge",
      "display_name": "Ridge Regression",
      "cv_rmse": 15.4561,
      "cv_mae": 12.2546,
      "holdout_rmse": 16.471,
      "holdout_mae": 13.4136,
      "holdout_r2": 0.8429,
      "nasa_score": 404.9577,
      "late_rate": 0.32,
      "is_selected": false
    },
    {
      "model": "random_forest",
      "display_name": "Random Forest",
      "cv_rmse": 12.9684,
      "cv_mae": 9.1631,
      "holdout_rmse": 14.0169,
      "holdout_mae": 10.4715,
      "holdout_r2": 0.8862,
      "nasa_score": 270.2037,
      "late_rate": 0.19,
      "is_selected": false
    },
    {
      "model": "xgboost",
      "display_name": "XGBoost (tuned)",
      "cv_rmse": 12.7389,
      "cv_mae": 8.9362,
      "holdout_rmse": 13.9192,
      "holdout_mae": 10.4536,
      "holdout_r2": 0.8878,
      "nasa_score": 259.404,
      "late_rate": 0.17,
      "is_selected": false
    },
    {
      "model": "lightgbm",
      "display_name": "LightGBM (tuned)",
      "cv_rmse": 12.5754,
      "cv_mae": 8.7219,
      "holdout_rmse": 13.8419,
      "holdout_mae": 10.2586,
      "holdout_r2": 0.889,
      "nasa_score": 258.6736,
      "late_rate": 0.16,
      "is_selected": true
    }
  ],
  "sensor_importance": [
    {
      "sensor_key": "s_11",
      "label": "Ps30",
      "name": "Static pressure at HPC outlet (Ps30)",
      "subsystem": "High-Pressure Compressor",
      "group": "HPC",
      "mean_abs_shap": 10.13252,
      "share": 0.18301
    },
    {
      "sensor_key": "s_4",
      "label": "T50",
      "name": "Total temperature at LPT outlet (T50)",
      "subsystem": "Low-Pressure Turbine",
      "group": "LPT",
      "mean_abs_shap": 8.58777,
      "share": 0.15511
    },
    {
      "sensor_key": "s_12",
      "label": "phi",
      "name": "Ratio of fuel flow to Ps30 (phi)",
      "subsystem": "Combustor / Fuel",
      "group": "Fuel & Bleed",
      "mean_abs_shap": 4.23675,
      "share": 0.07652
    },
    {
      "sensor_key": "s_15",
      "label": "BPR",
      "name": "Bypass ratio (BPR)",
      "subsystem": "Bypass Duct",
      "group": "Fan & Core",
      "mean_abs_shap": 3.58767,
      "share": 0.0648
    },
    {
      "sensor_key": "s_14",
      "label": "NRc",
      "name": "Corrected core speed (NRc)",
      "subsystem": "Core",
      "group": "Fan & Core",
      "mean_abs_shap": 3.58371,
      "share": 0.06473
    },
    {
      "sensor_key": "s_3",
      "label": "T30",
      "name": "Total temperature at HPC outlet (T30)",
      "subsystem": "High-Pressure Compressor",
      "group": "HPC",
      "mean_abs_shap": 3.50134,
      "share": 0.06324
    },
    {
      "sensor_key": "s_9",
      "label": "Nc",
      "name": "Physical core speed (Nc)",
      "subsystem": "Core",
      "group": "Fan & Core",
      "mean_abs_shap": 3.38079,
      "share": 0.06106
    },
    {
      "sensor_key": "s_8",
      "label": "Nf",
      "name": "Physical fan speed (Nf)",
      "subsystem": "Fan",
      "group": "Fan & Core",
      "mean_abs_shap": 3.23943,
      "share": 0.05851
    },
    {
      "sensor_key": "s_2",
      "label": "T24",
      "name": "Total temperature at LPC outlet (T24)",
      "subsystem": "Low-Pressure Compressor",
      "group": "Fan & Core",
      "mean_abs_shap": 3.14285,
      "share": 0.05677
    },
    {
      "sensor_key": "s_13",
      "label": "NRf",
      "name": "Corrected fan speed (NRf)",
      "subsystem": "Fan",
      "group": "Fan & Core",
      "mean_abs_shap": 3.01649,
      "share": 0.05448
    },
    {
      "sensor_key": "s_21",
      "label": "W32",
      "name": "LPT coolant bleed (W32)",
      "subsystem": "Low-Pressure Turbine",
      "group": "LPT",
      "mean_abs_shap": 2.42844,
      "share": 0.04386
    },
    {
      "sensor_key": "s_20",
      "label": "W31",
      "name": "HPT coolant bleed (W31)",
      "subsystem": "High-Pressure Turbine",
      "group": "LPT",
      "mean_abs_shap": 2.2185,
      "share": 0.04007
    },
    {
      "sensor_key": "s_17",
      "label": "htBleed",
      "name": "Bleed enthalpy (htBleed)",
      "subsystem": "Bleed System",
      "group": "Fuel & Bleed",
      "mean_abs_shap": 2.16968,
      "share": 0.03919
    },
    {
      "sensor_key": "s_7",
      "label": "P30",
      "name": "Total pressure at HPC outlet (P30)",
      "subsystem": "High-Pressure Compressor",
      "group": "HPC",
      "mean_abs_shap": 2.13965,
      "share": 0.03865
    }
  ],
  "trained_at": "2026-12-25T06:05:11Z",
  "git_sha": "unknown"
};
