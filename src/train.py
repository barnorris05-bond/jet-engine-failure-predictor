"""Zero-leakage training: grouped CV, Optuna tuning, model selection, conformal calibration.

Protocol (FD001 primary subset):
  * Fit the feature pipeline on the 100 training engines only.
  * Score Ridge, Random Forest, XGBoost and LightGBM with 5-fold StratifiedGroupKFold
    on binned RUL, grouped strictly by unit_id (Optuna trials maximized inside CV only).
  * Select the best model by grouped CV RMSE, refit on all training engines, and evaluate
    once on the locked NASA hold-out test set (test_FD001 + RUL_FD001, final cycle only).
  * Calibrate split-conformal residual quantiles (q90) from out-of-fold residuals.
"""

from __future__ import annotations

import argparse
import warnings
from datetime import datetime, timezone
from pathlib import Path

import joblib
import lightgbm as lgb
import numpy as np
import optuna
import pandas as pd
import xgboost as xgb
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from src.features import FeaturePipeline
from src.ingest_cmapss import PROCESSED_DIR, RAW_DIR, load_test, load_test_rul, load_train
from src.split_data import assert_disjoint_holdout, build_group_folds, fold_summary
from src.utils import (
    INFORMATIVE_SENSORS,
    ROOT,
    SENSOR_MAP,
    SETTING_KEYS,
    compute_rul,
    git_sha,
    late_rate,
    load_config,
    mae,
    nasa_score,
    r2_score,
    rmse,
    set_seed,
    write_json,
)

MODELS_DIR = ROOT / "models"
REPORTS_DIR = ROOT / "outputs" / "reports"
PROCESSED_DIR = Path(PROCESSED_DIR)

DISPLAY_NAMES = {
    "ridge": "Ridge Regression",
    "random_forest": "Random Forest",
    "xgboost": "XGBoost (tuned)",
    "lightgbm": "LightGBM (tuned)",
}


def clip_predictions(pred: np.ndarray, rul_cap: int) -> np.ndarray:
    return np.clip(np.asarray(pred, dtype=float), 0.0, float(rul_cap))


def holdout_metrics(y_true: np.ndarray, y_pred: np.ndarray, late_threshold: float = 10.0) -> dict:
    return {
        "holdout_rmse": round(rmse(y_true, y_pred), 4),
        "holdout_mae": round(mae(y_true, y_pred), 4),
        "holdout_r2": round(r2_score(y_true, y_pred), 4),
        "nasa_score": round(nasa_score(y_true, y_pred), 4),
        "late_rate": round(late_rate(y_true, y_pred, late_threshold), 4),
    }


def _make_ridge(alpha: float) -> Pipeline:
    return Pipeline([("scaler", StandardScaler()), ("model", Ridge(alpha=alpha))])


def _make_rf(params: dict, seed: int) -> RandomForestRegressor:
    return RandomForestRegressor(**params, random_state=seed, n_jobs=-1)


def _make_xgb(params: dict, seed: int) -> xgb.XGBRegressor:
    return xgb.XGBRegressor(
        **params,
        random_state=seed,
        tree_method="hist",
        n_jobs=-1,
        verbosity=0,
    )


def _make_lgbm(params: dict, seed: int) -> lgb.LGBMRegressor:
    return lgb.LGBMRegressor(
        **params,
        random_state=seed,
        n_jobs=-1,
        verbosity=-1,
    )


def _fold_cv_rmse(model_factory, X: pd.DataFrame, y: np.ndarray, folds) -> tuple[list[float], np.ndarray]:
    fold_rmses: list[float] = []
    oof = np.zeros(len(y), dtype=float)
    for train_idx, val_idx in folds:
        model = model_factory()
        model.fit(X.iloc[train_idx], y[train_idx])
        pred = np.clip(model.predict(X.iloc[val_idx]), 0.0, 125.0)
        oof[val_idx] = pred
        fold_rmses.append(float(rmse(y[val_idx], pred)))
    return fold_rmses, oof


def _optuna_xgb(X, y, folds, cfg, seed: int) -> dict:
    optuna.logging.set_verbosity(optuna.logging.WARNING)
    opt_cfg = cfg.get("optuna", {})
    esr = int(opt_cfg.get("early_stopping_rounds", 50))

    def objective(trial: optuna.Trial) -> float:
        params = {
            "n_estimators": 900,
            "learning_rate": trial.suggest_float("learning_rate", 0.01, 0.15, log=True),
            "max_depth": trial.suggest_int("max_depth", 3, 8),
            "min_child_weight": trial.suggest_float("min_child_weight", 1.0, 12.0, log=True),
            "subsample": trial.suggest_float("subsample", 0.6, 1.0),
            "colsample_bytree": trial.suggest_float("colsample_bytree", 0.4, 1.0),
            "reg_alpha": trial.suggest_float("reg_alpha", 1e-3, 5.0, log=True),
            "reg_lambda": trial.suggest_float("reg_lambda", 1e-2, 20.0, log=True),
        }
        fold_rmses, fold_maes, best_iters = [], [], []
        for train_idx, val_idx in folds:
            model = xgb.XGBRegressor(
                **params,
                random_state=seed,
                tree_method="hist",
                n_jobs=-1,
                verbosity=0,
                eval_metric="rmse",
                early_stopping_rounds=esr,
            )
            model.fit(
                X.iloc[train_idx],
                y[train_idx],
                eval_set=[(X.iloc[val_idx], y[val_idx])],
                verbose=False,
            )
            pred = np.clip(model.predict(X.iloc[val_idx]), 0.0, 125.0)
            fold_rmses.append(float(rmse(y[val_idx], pred)))
            fold_maes.append(float(mae(y[val_idx], pred)))
            best_iters.append(int(getattr(model, "best_iteration", params["n_estimators"] - 1)) + 1)
        trial.set_user_attr("fold_rmse", fold_rmses)
        trial.set_user_attr("fold_mae", fold_maes)
        trial.set_user_attr("best_iters", best_iters)
        return float(np.mean(fold_rmses))

    study = optuna.create_study(
        direction="minimize",
        sampler=optuna.samplers.TPESampler(seed=seed),
        study_name="xgb_grouped_cv",
    )
    study.optimize(objective, n_trials=int(opt_cfg.get("xgb_trials", 12)),
                   timeout=opt_cfg.get("timeout_seconds"))
    best = study.best_trial
    params = dict(best.params)
    params["n_estimators"] = max(50, int(round(float(np.mean(best.user_attrs["best_iters"])) * 1.1)))
    return {
        "params": params,
        "cv_fold_rmse": best.user_attrs["fold_rmse"],
        "cv_fold_mae": best.user_attrs["fold_mae"],
        "cv_rmse": float(np.mean(best.user_attrs["fold_rmse"])),
        "cv_mae": float(np.mean(best.user_attrs["fold_mae"])),
        "n_trials": len(study.trials),
    }


def _optuna_lgbm(X, y, folds, cfg, seed: int) -> dict:
    optuna.logging.set_verbosity(optuna.logging.WARNING)
    opt_cfg = cfg.get("optuna", {})
    esr = int(opt_cfg.get("early_stopping_rounds", 50))

    def objective(trial: optuna.Trial) -> float:
        params = {
            "n_estimators": 1200,
            "learning_rate": trial.suggest_float("learning_rate", 0.01, 0.15, log=True),
            "num_leaves": trial.suggest_int("num_leaves", 15, 127, log=True),
            "min_child_samples": trial.suggest_int("min_child_samples", 5, 80),
            "subsample": trial.suggest_float("subsample", 0.6, 1.0),
            "subsample_freq": 1,
            "colsample_bytree": trial.suggest_float("colsample_bytree", 0.4, 1.0),
            "reg_alpha": trial.suggest_float("reg_alpha", 1e-3, 5.0, log=True),
            "reg_lambda": trial.suggest_float("reg_lambda", 1e-2, 20.0, log=True),
        }
        fold_rmses, fold_maes, best_iters = [], [], []
        for train_idx, val_idx in folds:
            model = lgb.LGBMRegressor(**params, random_state=seed, n_jobs=-1, verbosity=-1)
            model.fit(
                X.iloc[train_idx],
                y[train_idx],
                eval_set=[(X.iloc[val_idx], y[val_idx])],
                eval_metric="rmse",
                callbacks=[lgb.early_stopping(esr, verbose=False)],
            )
            pred = np.clip(model.predict(X.iloc[val_idx]), 0.0, 125.0)
            fold_rmses.append(float(rmse(y[val_idx], pred)))
            fold_maes.append(float(mae(y[val_idx], pred)))
            best_iters.append(int(getattr(model, "best_iteration_", params["n_estimators"] - 1)) + 1)
        trial.set_user_attr("fold_rmse", fold_rmses)
        trial.set_user_attr("fold_mae", fold_maes)
        trial.set_user_attr("best_iters", best_iters)
        return float(np.mean(fold_rmses))

    study = optuna.create_study(
        direction="minimize",
        sampler=optuna.samplers.TPESampler(seed=seed + 1),
        study_name="lgbm_grouped_cv",
    )
    study.optimize(objective, n_trials=int(opt_cfg.get("lgbm_trials", 10)),
                   timeout=opt_cfg.get("timeout_seconds"))
    best = study.best_trial
    params = dict(best.params)
    params["n_estimators"] = max(50, int(round(float(np.mean(best.user_attrs["best_iters"])) * 1.1)))
    return {
        "params": params,
        "cv_fold_rmse": best.user_attrs["fold_rmse"],
        "cv_fold_mae": best.user_attrs["fold_mae"],
        "cv_rmse": float(np.mean(best.user_attrs["fold_rmse"])),
        "cv_mae": float(np.mean(best.user_attrs["fold_mae"])),
        "n_trials": len(study.trials),
    }


def build_test_trajectories(test_raw: pd.DataFrame, test_rul: pd.DataFrame) -> dict:
    """Compact per-engine test trajectories for the /engines/sample API."""
    rul_map = dict(zip(test_rul["unit_id"].astype(int), test_rul["true_rul"].astype(float)))
    engines: dict[str, dict] = {}
    for unit_id, grp in test_raw.sort_values(["unit_id", "cycle"]).groupby("unit_id", sort=True):
        unit_id = int(unit_id)
        grp = grp.sort_values("cycle")
        engines[str(unit_id)] = {
            "unit_id": unit_id,
            "cycles": [int(c) for c in grp["cycle"].to_numpy()],
            "settings": {
                key: [round(float(v), 5) for v in grp[key].to_numpy()] for key in SETTING_KEYS
            },
            "sensor_series": {
                key: [round(float(v), 4) for v in grp[key].to_numpy()] for key in INFORMATIVE_SENSORS
            },
            "final_cycle": int(grp["cycle"].max()),
            "true_rul_at_end": float(rul_map[unit_id]),
        }
    return {"subset": "FD001", "kept_sensors": INFORMATIVE_SENSORS, "engines": engines}


def select_presets(
    train_feat: pd.DataFrame,
    pipeline: FeaturePipeline,
    model,
    rul_cap: int,
) -> dict:
    """Pick three real FD001 training snapshots that land in Nominal / Watchlist / Critical tiers.

    Uses snapshot-mode features (single-cycle reading, no history) so the console presets match
    what a user sees when they load them without a trajectory.
    """
    rng = np.random.default_rng(42)
    bands = {
        "nominal": (105.0, 125.0, 118.0),
        "watchlist": (38.0, 55.0, 42.0),
        "critical": (5.0, 12.0, 12.0),
    }
    baseline = pipeline.baseline_z_mean_
    kept = pipeline.kept_sensors_
    presets: dict[str, dict] = {}
    for name, (lo, hi, target) in bands.items():
        band = train_feat[(train_feat["rul"] >= lo) & (train_feat["rul"] <= hi)]
        if band.empty:
            band = train_feat.sample(n=min(50, len(train_feat)), random_state=42)
        sample = band.sample(n=min(120, len(band)), random_state=42)
        rows = []
        for _, row in sample.iterrows():
            features = {}
            for j, s in enumerate(kept):
                z = float(row[f"{s}_z"])
                features[f"{s}_z"] = z
                for w in pipeline.rolling_windows:
                    features[f"{s}_mean_{w}"] = z
                for w in pipeline.rolling_std_windows:
                    features[f"{s}_std_{w}"] = 0.0
                features[f"{s}_slope_{pipeline.slope_window}"] = 0.0
                features[f"{s}_delta"] = z - float(baseline[j])
            rows.append(features)
        X_snap = pd.DataFrame(rows)[pipeline.feature_names_]
        preds = clip_predictions(model.predict(X_snap), rul_cap)
        idx = int(np.argmin(np.abs(preds - target)))
        row = sample.iloc[idx]
        presets[name] = {
            "label": name.capitalize(),
            "cycle": int(row["cycle"]),
            "source": f"Real FD001 training snapshot (unit {int(row['unit_id'])}, cycle {int(row['cycle'])})",
            "settings": {k: round(float(row[k]), 5) for k in SETTING_KEYS},
            "sensors": {s: round(float(row[s]), 4) for s in INFORMATIVE_SENSORS},
            "expected_snapshot_rul": round(float(preds[idx]), 2),
        }
    return presets


def train_all(config_path: str | None = None) -> dict:
    cfg = load_config(config_path)
    seed = int(cfg.get("seed", 42))
    set_seed(seed)
    subset = cfg.get("primary_subset", "FD001")
    rul_cap = int(cfg.get("rul_cap", 125))
    late_threshold = float(cfg.get("late_prediction_cycles", 10))

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

    print(f"[train] subset={subset} rul_cap={rul_cap} seed={seed}")
    train_raw = load_train(subset, RAW_DIR)
    test_raw = load_test(subset, RAW_DIR)
    test_rul = load_test_rul(subset, RAW_DIR)

    # ---------------------------------------------------------- feature engineering
    pipeline = FeaturePipeline(cfg).fit(train_raw)
    print(f"[train] kept sensors ({len(pipeline.kept_sensors_)}): {pipeline.kept_sensors_}")
    print(f"[train] dropped sensors ({len(pipeline.dropped_sensors_)}): {pipeline.dropped_sensors_}")

    train_feat = pipeline.transform(train_raw)
    train_feat["rul_capped"] = np.minimum(train_feat["rul"].to_numpy(), float(rul_cap))
    test_feat_all = pipeline.transform(test_raw)

    test_last = (
        test_feat_all.sort_values(["unit_id", "cycle"])
        .groupby("unit_id", as_index=False)
        .tail(1)
        .sort_values("unit_id")
        .reset_index(drop=True)
    )
    assert_disjoint_holdout(train_feat, test_last)
    y_test = (
        test_last[["unit_id"]]
        .merge(test_rul, on="unit_id", how="left", validate="one_to_one")["true_rul"]
        .to_numpy(dtype=float)
    )
    if np.isnan(y_test).any():
        raise ValueError("Missing hold-out RUL values for some test engines")

    # Zero-leakage grouped folds (train engines only)
    folds = build_group_folds(train_feat, n_splits=int(cfg.get("cv_folds", 5)), seed=seed,
                              target_col="rul_capped")
    print(f"[train] built {len(folds)} grouped folds; final hold-out test engines: {len(test_last)}")

    X = train_feat[pipeline.feature_names_]
    y = train_feat["rul_capped"].to_numpy(dtype=float)
    X_test = test_last[pipeline.feature_names_]

    # Persist processed artifacts
    train_feat.to_parquet(PROCESSED_DIR / f"{subset}_train_features.parquet", index=False)
    test_feat_all.to_parquet(PROCESSED_DIR / f"{subset}_test_features.parquet", index=False)
    write_json(
        PROCESSED_DIR / f"{subset}_holdout_split.json",
        {
            "subset": subset,
            "namespace_note": "Train unit_ids 1..100 and hold-out test unit_ids 1..100 are separate engine fleets; "
                              "hold-out test engines never enter any fit, tune or calibration step.",
            "train_unit_ids": sorted(int(u) for u in train_feat["unit_id"].unique()),
            "test_unit_ids": sorted(int(u) for u in test_last["unit_id"].unique()),
            "folds": [
                {k: v for k, v in f.items() if k != "train_unit_ids"} for f in fold_summary(train_feat, folds)
            ],
        },
    )
    trajectories = build_test_trajectories(test_raw, test_rul)
    write_json(PROCESSED_DIR / f"{subset}_test_trajectories.json", trajectories)

    # ---------------------------------------------------------------- candidates
    candidates: dict[str, dict] = {}

    # 1) Ridge baseline (alpha chosen by grouped CV)
    best_alpha, best_alpha_rmse, ridge_folds = 10.0, np.inf, []
    for alpha in (1.0, 10.0, 100.0):
        fold_rmses, _ = _fold_cv_rmse(lambda a=alpha: _make_ridge(a), X, y, folds)
        mean_rmse = float(np.mean(fold_rmses))
        if mean_rmse < best_alpha_rmse:
            best_alpha, best_alpha_rmse, ridge_folds = alpha, mean_rmse, fold_rmses
    ridge_fold_maes = []
    for train_idx, val_idx in folds:
        m = _make_ridge(best_alpha)
        m.fit(X.iloc[train_idx], y[train_idx])
        ridge_fold_maes.append(float(mae(y[val_idx], np.clip(m.predict(X.iloc[val_idx]), 0, rul_cap))))
    candidates["ridge"] = {
        "params": {"alpha": best_alpha},
        "cv_fold_rmse": ridge_folds,
        "cv_rmse": float(np.mean(ridge_folds)),
        "cv_mae": float(np.mean(ridge_fold_maes)),
        "factory": lambda: _make_ridge(best_alpha),
    }
    print(f"[train] ridge cv_rmse={candidates['ridge']['cv_rmse']:.4f} (alpha={best_alpha})")

    # 2) Random Forest
    rf_params = dict(cfg.get("random_forest", {}))
    rf_folds, _ = _fold_cv_rmse(lambda: _make_rf(rf_params, seed), X, y, folds)
    rf_fold_maes = []
    for train_idx, val_idx in folds:
        m = _make_rf(rf_params, seed)
        m.fit(X.iloc[train_idx], y[train_idx])
        rf_fold_maes.append(float(mae(y[val_idx], np.clip(m.predict(X.iloc[val_idx]), 0, rul_cap))))
    candidates["random_forest"] = {
        "params": rf_params,
        "cv_fold_rmse": rf_folds,
        "cv_rmse": float(np.mean(rf_folds)),
        "cv_mae": float(np.mean(rf_fold_maes)),
        "factory": lambda: _make_rf(rf_params, seed),
    }
    print(f"[train] random_forest cv_rmse={candidates['random_forest']['cv_rmse']:.4f}")

    # 3) Optuna-tuned XGBoost
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        xgb_result = _optuna_xgb(X, y, folds, cfg, seed)
    candidates["xgboost"] = {
        "params": xgb_result["params"],
        "cv_fold_rmse": xgb_result["cv_fold_rmse"],
        "cv_rmse": xgb_result["cv_rmse"],
        "cv_mae": xgb_result["cv_mae"],
        "n_trials": xgb_result["n_trials"],
        "factory": lambda p=xgb_result["params"]: _make_xgb(p, seed),
    }
    print(f"[train] xgboost cv_rmse={candidates['xgboost']['cv_rmse']:.4f} "
          f"(trials={xgb_result['n_trials']}, n_estimators={xgb_result['params']['n_estimators']})")

    # 4) Optuna-tuned LightGBM
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        lgbm_result = _optuna_lgbm(X, y, folds, cfg, seed)
    candidates["lightgbm"] = {
        "params": lgbm_result["params"],
        "cv_fold_rmse": lgbm_result["cv_fold_rmse"],
        "cv_rmse": lgbm_result["cv_rmse"],
        "cv_mae": lgbm_result["cv_mae"],
        "n_trials": lgbm_result["n_trials"],
        "factory": lambda p=lgbm_result["params"]: _make_lgbm(p, seed),
    }
    print(f"[train] lightgbm cv_rmse={candidates['lightgbm']['cv_rmse']:.4f} "
          f"(trials={lgbm_result['n_trials']}, n_estimators={lgbm_result['params']['n_estimators']})")

    # Refit every candidate on all training engines and score the locked hold-out test set once.
    comparison: list[dict] = []
    fitted_models: dict[str, object] = {}
    holdout_preds: dict[str, np.ndarray] = {}
    for name, cand in candidates.items():
        model = cand["factory"]()
        model.fit(X, y)
        fitted_models[name] = model
        pred = clip_predictions(model.predict(X_test), rul_cap)
        holdout_preds[name] = pred
        hm = holdout_metrics(y_test, pred, late_threshold)
        comparison.append(
            {
                "model": name,
                "display_name": DISPLAY_NAMES[name],
                "cv_rmse": round(cand["cv_rmse"], 4),
                "cv_mae": round(cand["cv_mae"], 4),
                "cv_fold_rmse": [round(v, 4) for v in cand["cv_fold_rmse"]],
                **hm,
                "hyperparams": cand["params"],
                "optuna_trials": cand.get("n_trials", 0),
            }
        )
        print(f"[train] {name}: cv_rmse={cand['cv_rmse']:.4f} holdout_rmse={hm['holdout_rmse']:.4f} "
              f"nasa={hm['nasa_score']:.2f}")

    best_name = min(candidates, key=lambda n: candidates[n]["cv_rmse"])
    final_model = fitted_models[best_name]
    pred_test = holdout_preds[best_name]
    for row in comparison:
        row["is_selected"] = row["model"] == best_name

    # ------------------------------------------- conformal calibration (OOF residuals)
    oof = np.zeros(len(y), dtype=float)
    for train_idx, val_idx in folds:
        model = candidates[best_name]["factory"]()
        model.fit(X.iloc[train_idx], y[train_idx])
        oof[val_idx] = clip_predictions(model.predict(X.iloc[val_idx]), rul_cap)
    residuals = np.abs(y - oof)
    target_coverage = float(cfg.get("conformal_target_coverage", 0.90))
    q90 = float(np.quantile(residuals, target_coverage))
    print(f"[train] selected={best_name} conformal q90={q90:.4f}")

    # ------------------------------------------ persist model artifacts and reports
    trained_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    sha = git_sha()
    model_version = f"{best_name}-{subset}-1.0.0-{sha}"
    versioned_model_path = MODELS_DIR / f"best_model_{model_version}.joblib"
    joblib.dump(pipeline, MODELS_DIR / "preprocessor.joblib")
    joblib.dump(final_model, MODELS_DIR / "best_model.joblib")
    joblib.dump(final_model, versioned_model_path)

    write_json(
        MODELS_DIR / "conformal_bounds.json",
        {
            "q90": round(q90, 4),
            "target_coverage": target_coverage,
            "alpha": round(1.0 - target_coverage, 4),
            "method": "split-conformal, symmetric absolute residuals from GroupKFold out-of-fold predictions",
            "target": "piecewise-linear capped RUL (cap=125)",
            "n_calibration_rows": int(len(y)),
            "n_cv_folds": len(folds),
            "interval": "[max(0, prediction - q90), min(rul_cap, prediction + q90)]",
        },
    )

    metadata = {
        "model_name": best_name,
        "model_display_name": DISPLAY_NAMES[best_name],
        "model_version": model_version,
        "dataset_subset": subset,
        "rul_cap": rul_cap,
        "n_features": pipeline.n_features,
        "feature_names": pipeline.feature_names_,
        "kept_sensors": pipeline.kept_sensors_,
        "dropped_sensors": pipeline.dropped_sensors_,
        "sensor_map": SENSOR_MAP,
        "hyperparams": candidates[best_name]["params"],
        "cv_folds": len(folds),
        "cv_rmse": round(candidates[best_name]["cv_rmse"], 4),
        "cv_mae": round(candidates[best_name]["cv_mae"], 4),
        "conformal_q90": round(q90, 4),
        "alert_thresholds": cfg.get("alert_thresholds", {"nominal_above": 60, "critical_at_or_below": 25}),
        "pipeline": pipeline.describe(),
        "training_config": {
            "seed": seed,
            "cv_folds": int(cfg.get("cv_folds", 5)),
            "late_prediction_cycles": late_threshold,
            "conformal_target_coverage": target_coverage,
            "optuna": cfg.get("optuna", {}),
        },
        "n_train_engines": int(train_feat["unit_id"].nunique()),
        "n_train_rows": int(len(train_feat)),
        "n_test_engines": int(test_last["unit_id"].nunique()),
        "trained_at": trained_at,
        "git_sha": sha,
    }
    write_json(MODELS_DIR / "model_metadata.json", metadata)

    write_json(
        REPORTS_DIR / "model_comparison.json",
        {
            "subset": subset,
            "rul_cap": rul_cap,
            "selection_metric": "mean 5-fold StratifiedGroupKFold RMSE (grouped by unit_id)",
            "holdout_protocol": "test_FD001 + RUL_FD001, final observed cycle only, 100 unseen engines",
            "selected_model": best_name,
            "models": comparison,
        },
    )

    # Hold-out predictions artifact for evaluation.py
    lo = np.clip(pred_test - q90, 0.0, float(rul_cap))
    hi = np.clip(pred_test + q90, 0.0, float(rul_cap))
    thresholds = cfg.get("alert_thresholds", {"nominal_above": 60, "critical_at_or_below": 25})
    from src.utils import risk_tier

    holdout_df = pd.DataFrame(
        {
            "unit_id": test_last["unit_id"].astype(int).to_numpy(),
            "final_cycle": test_last["cycle"].astype(int).to_numpy(),
            "true_rul": y_test,
            "predicted_rul": pred_test,
            "error": pred_test - y_test,
            "interval_lower": lo,
            "interval_upper": hi,
            "inside_interval": (np.abs(pred_test - y_test) <= q90),
            "true_tier": [risk_tier(v, thresholds)["risk_tier"] for v in y_test],
            "predicted_tier": [risk_tier(v, thresholds)["risk_tier"] for v in pred_test],
        }
    )
    holdout_df.to_parquet(PROCESSED_DIR / f"{subset}_holdout_predictions.parquet", index=False)

    presets = select_presets(train_feat, pipeline, final_model, rul_cap)
    write_json(REPORTS_DIR / "preset_candidates.json", presets)

    print(f"[train] saved artifacts: model={best_name} holdout_rmse={rmse(y_test, pred_test):.4f} "
          f"nasa={nasa_score(y_test, pred_test):.2f}")
    return {
        "model_name": best_name,
        "metrics": holdout_metrics(y_test, pred_test, late_threshold),
        "conformal_q90": q90,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Train C-MAPSS RUL models with grouped CV.")
    parser.add_argument("--config", default=None)
    parser.add_argument("--skip-post", action="store_true", help="Skip explain/evaluate post-processing.")
    args = parser.parse_args()
    result = train_all(args.config)
    if not args.skip_post:
        from src import evaluate, explain

        explain.main()
        evaluate.main()
    print(f"[train] done: {result}")


if __name__ == "__main__":
    main()
