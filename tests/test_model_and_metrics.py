"""Metric math, artifact integrity and hold-out gate tests."""

from __future__ import annotations

import json
import math
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import pytest

from src.utils import (
    SENSOR_KEYS,
    late_rate,
    mae,
    nasa_score,
    r2_score,
    read_json,
    rmse,
    risk_tier,
)


def test_nasa_score_asymmetry_math():
    early = nasa_score([100.0], [90.0])   # d = -10 (early warning)
    late = nasa_score([100.0], [110.0])   # d = +10 (late failure)
    assert math.isclose(early, math.exp(10.0 / 13.0) - 1.0, rel_tol=1e-9)
    assert math.isclose(late, math.exp(10.0 / 10.0) - 1.0, rel_tol=1e-9)
    assert math.isclose(early, 1.1580, abs_tol=1e-3)
    assert math.isclose(late, 1.7183, abs_tol=1e-3)
    assert late > early, "late predictions must cost more than early warnings"
    assert nasa_score([100.0, 80.0], [100.0, 80.0]) == 0.0
    total = nasa_score([100.0, 80.0], [90.0, 90.0])
    assert math.isclose(total, (math.exp(10 / 13) - 1) + (math.exp(1.0) - 1), rel_tol=1e-9)


def test_rmse_mae_r2_basics():
    y_true = np.array([10.0, 20.0, 30.0, 40.0])
    y_pred = np.array([12.0, 18.0, 33.0, 40.0])
    assert math.isclose(rmse(y_true, y_pred), math.sqrt((4 + 4 + 9 + 0) / 4))
    assert math.isclose(mae(y_true, y_pred), (2 + 2 + 3 + 0) / 4)
    assert r2_score(y_true, y_pred) < 1.0
    assert math.isclose(r2_score(y_true, y_true), 1.0)
    assert late_rate([100, 100, 100], [111, 110, 109], 10.0) == pytest.approx(1 / 3)


def test_risk_tier_thresholds():
    assert risk_tier(61.0)["risk_tier"] == "nominal"
    assert risk_tier(61.0)["tier_label"] == "NOMINAL // FLY"
    assert risk_tier(60.0)["risk_tier"] == "watchlist"
    assert risk_tier(25.1)["risk_tier"] == "watchlist"
    assert risk_tier(25.1)["tier_label"] == "WATCHLIST // SCHEDULE"
    assert risk_tier(25.0)["risk_tier"] == "critical"
    assert risk_tier(0.0)["tier_label"] == "CRITICAL // GROUND"


def test_serialized_artifacts_load_cleanly(root):
    models = root / "models"
    for name in (
        "best_model.joblib",
        "preprocessor.joblib",
        "shap_explainer.joblib",
        "conformal_bounds.json",
        "model_metadata.json",
    ):
        assert (models / name).exists(), f"missing model artifact: {name}"

    model = joblib.load(models / "best_model.joblib")
    pipeline = joblib.load(models / "preprocessor.joblib")
    explainer = joblib.load(models / "shap_explainer.joblib")
    metadata = read_json(models / "model_metadata.json")
    conformal = read_json(models / "conformal_bounds.json")

    assert hasattr(model, "predict")
    assert metadata["dataset_subset"] == "FD001"
    assert metadata["rul_cap"] == 125
    assert metadata["n_features"] == pipeline.n_features == len(metadata["feature_names"])
    assert metadata["feature_names"] == pipeline.feature_names_
    assert set(metadata["kept_sensors"]) == set(pipeline.kept_sensors_)
    assert conformal["q90"] > 0
    assert conformal["target_coverage"] == 0.90
    assert hasattr(explainer, "shap_values")

    for name in (
        "eda_summary.json",
        "model_comparison.json",
        "evaluation_metrics.json",
        "shap_global_importance.json",
    ):
        assert (root / "outputs" / "reports" / name).exists(), f"missing report: {name}"
    for name in (
        "sensor_degradation_curves.png",
        "rul_residuals_vs_true.png",
        "asymmetric_nasa_penalty.png",
        "shap_global_importance.png",
        "shap_summary.png",
    ):
        path = root / "outputs" / "figures" / name
        assert path.exists() and path.stat().st_size > 5000, f"missing figure: {name}"


def test_model_predicts_snapshot_and_matches_explainer(root):
    model = joblib.load(root / "models" / "best_model.joblib")
    pipeline = joblib.load(root / "models" / "preprocessor.joblib")
    explainer = joblib.load(root / "models" / "shap_explainer.joblib")
    metadata = read_json(root / "models" / "model_metadata.json")

    sensors = {
        "s_2": 643.5, "s_3": 1600.2, "s_4": 1425.06, "s_7": 551.82, "s_8": 2388.2,
        "s_9": 9091.75, "s_11": 48.04, "s_12": 520.11, "s_13": 2388.2, "s_14": 8162.41,
        "s_15": 8.5073, "s_17": 395.76, "s_20": 38.51, "s_21": 23.10,
    }
    X = pipeline.transform_snapshot(sensors, {"setting_1": 0.0, "setting_2": 0.0, "setting_3": 100.0}, cycle=162)
    assert list(X.columns) == metadata["feature_names"]
    pred = float(np.clip(model.predict(X)[0], 0.0, 125.0))
    assert 0.0 <= pred <= 125.0

    sv, base = explainer.shap_values(model, X)
    assert sv.shape == (1, len(metadata["feature_names"]))
    raw_pred = float(model.predict(X)[0])
    # TreeSHAP additive property: base + sum(contributions) == raw model output
    assert math.isclose(base + float(sv.sum()), raw_pred, abs_tol=1e-3)


def test_grouped_cv_model_comparison_integrity(root):
    comparison = read_json(root / "outputs" / "reports" / "model_comparison.json")
    models = comparison["models"]
    assert {m["model"] for m in models} == {"ridge", "random_forest", "xgboost", "lightgbm"}
    selected = [m for m in models if m["is_selected"]]
    assert len(selected) == 1
    assert selected[0]["model"] == comparison["selected_model"]
    min_cv = min(m["cv_rmse"] for m in models)
    assert math.isclose(selected[0]["cv_rmse"], min_cv, abs_tol=1e-9), "selection must use grouped CV RMSE"
    for m in models:
        assert len(m["cv_fold_rmse"]) == 5
        assert 0.0 <= m["late_rate"] <= 1.0
        assert m["nasa_score"] >= 0.0


def test_holdout_metrics_gates_and_recomputation(root, evaluation_metrics):
    metrics = evaluation_metrics
    predictions = pd.read_parquet(root / "data" / "processed" / "FD001_holdout_predictions.parquet")
    assert len(predictions) == 100
    assert metrics["n_test_engines"] == 100
    assert not predictions[["true_rul", "predicted_rul"]].isna().any().any()
    assert predictions["predicted_rul"].between(0, 125).all()
    assert (predictions["final_cycle"] > 0).all()

    y_true = predictions["true_rul"].to_numpy()
    y_pred = predictions["predicted_rul"].to_numpy()
    assert math.isclose(metrics["holdout_rmse"], rmse(y_true, y_pred), abs_tol=1e-3)
    assert math.isclose(metrics["holdout_mae"], mae(y_true, y_pred), abs_tol=1e-3)
    assert math.isclose(metrics["nasa_score"], nasa_score(y_true, y_pred), abs_tol=1e-2)
    assert math.isclose(metrics["late_rate"], late_rate(y_true, y_pred, 10.0), abs_tol=1e-3)
    assert 0.0 <= metrics["interval_coverage"] <= 1.0
    assert math.isclose(metrics["interval_coverage"], float(predictions["inside_interval"].mean()), abs_tol=1e-6)

    # Realistic quality gates for FD001 with grouped CV + rolling features
    assert metrics["holdout_rmse"] < 20.0, f"hold-out RMSE too high: {metrics['holdout_rmse']}"
    assert metrics["holdout_mae"] < 15.0, f"hold-out MAE too high: {metrics['holdout_mae']}"
    assert metrics["holdout_r2"] > 0.6
    assert metrics["nasa_score"] < 400.0
    assert metrics["conformal_q90"] > 0.0


def test_holdout_predictions_match_saved_model(root, metadata):
    model = joblib.load(root / "models" / "best_model.joblib")
    test_features = pd.read_parquet(root / "data" / "processed" / "FD001_test_features.parquet")
    last = (
        test_features.sort_values(["unit_id", "cycle"])
        .groupby("unit_id", as_index=False)
        .tail(1)
        .sort_values("unit_id")
        .reset_index(drop=True)
    )
    X = last[metadata["feature_names"]]
    recomputed = np.clip(model.predict(X), 0.0, float(metadata["rul_cap"]))
    predictions = pd.read_parquet(root / "data" / "processed" / "FD001_holdout_predictions.parquet")
    assert np.allclose(recomputed, predictions["predicted_rul"].to_numpy(), atol=1e-4)


def test_shap_global_importance_is_real(root):
    shap_report = read_json(root / "outputs" / "reports" / "shap_global_importance.json")
    assert shap_report["sample_size"] > 0
    importance = shap_report["sensor_importance"]
    assert len(importance) == 14
    assert {item["sensor_key"] for item in importance}.issubset(set(SENSOR_KEYS))
    total_share = sum(item["share"] for item in importance)
    assert math.isclose(total_share, 1.0, abs_tol=1e-2)
    assert importance == sorted(importance, key=lambda item: item["mean_abs_shap"], reverse=True)
    assert importance[0]["mean_abs_shap"] > 0


def test_eda_and_split_reports_show_zero_leakage(root):
    split = read_json(root / "data" / "processed" / "FD001_holdout_split.json")
    train_units = set(split["train_unit_ids"])
    test_units = set(split["test_unit_ids"])
    assert train_units == set(range(1, 101))
    assert test_units == set(range(1, 101))
    val_union: list[int] = []
    for fold in split["folds"]:
        val_units = set(fold["val_unit_ids"])
        assert val_units.issubset(train_units)
        val_union.extend(sorted(val_units))
    assert sorted(val_union) == sorted(train_units), "each training engine must sit in exactly one fold"
    eda = read_json(root / "outputs" / "reports" / "eda_summary.json")
    assert eda["subsets"]["FD001"]["train_engines"] == 100
    assert eda["fd001"]["n_engineered_features"] == 112
