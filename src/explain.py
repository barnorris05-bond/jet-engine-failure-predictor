"""Global and local TreeSHAP attribution mapped to physical turbofan subsystems."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import joblib
import matplotlib
import numpy as np
import pandas as pd
import shap

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from src.features import parse_feature_name  # noqa: E402
from src.ingest_cmapss import PROCESSED_DIR  # noqa: E402
from src.utils import ROOT, SENSOR_MAP, read_json, write_json  # noqa: E402

MODELS_DIR = ROOT / "models"
REPORTS_DIR = ROOT / "outputs" / "reports"
FIGURES_DIR = ROOT / "outputs" / "figures"


class TreeShapExplainer:
    """Serializable TreeSHAP wrapper with exact booster-contribution fallback."""

    def __init__(self, feature_names: list[str], model_name: str, base_value: float = 0.0):
        self.feature_names = list(feature_names)
        self.model_name = model_name
        self.base_value = float(base_value)

    def shap_values(self, model: Any, X: pd.DataFrame | np.ndarray) -> tuple[np.ndarray, float]:
        """Return (shap_matrix [n_rows, n_features], base_value) for the fitted model."""
        frame = X if isinstance(X, pd.DataFrame) else pd.DataFrame(X, columns=self.feature_names)
        frame = frame[self.feature_names]
        try:
            explainer = shap.TreeExplainer(model)
            values = explainer.shap_values(frame, check_additivity=False)
            if isinstance(values, list):
                values = values[0]
            base = float(np.ravel(explainer.expected_value)[0])
            return np.asarray(values, dtype=float), base
        except Exception:
            pass

        # XGBoost native exact TreeSHAP
        if hasattr(model, "get_booster"):
            import xgboost as xgb

            booster = model.get_booster()
            dmatrix = xgb.DMatrix(frame, feature_names=self.feature_names)
            contribs = np.asarray(booster.predict(dmatrix, pred_contribs=True), dtype=float)
            return contribs[:, :-1], float(contribs[0, -1])

        # LightGBM native exact TreeSHAP
        if hasattr(model, "booster_"):
            contribs = np.asarray(model.predict(frame, pred_contrib=True), dtype=float)
            return contribs[:, :-1], float(contribs[0, -1])

        # Linear baseline fallback (Ridge inside StandardScaler pipeline)
        if hasattr(model, "named_steps") and "model" in model.named_steps and hasattr(
            model.named_steps["model"], "coef_"
        ):
            scaler = model.named_steps["scaler"]
            coef = np.ravel(model.named_steps["model"].coef_)
            intercept = float(np.ravel(model.named_steps["model"].intercept_)[0])
            scaled = scaler.transform(frame)
            mean_scaled = scaled.mean(axis=0)
            values = (scaled - mean_scaled) * coef
            base = float(intercept + np.dot(mean_scaled, coef))
            return values, base

        return np.zeros((len(frame), len(self.feature_names))), float(self.base_value)

    def expected_value(self) -> float:
        return float(self.base_value)


def aggregate_sensor_contributions(
    shap_row: np.ndarray,
    feature_names: list[str],
    raw_values: dict[str, float] | None = None,
) -> list[dict[str, Any]]:
    """Aggregate per-feature SHAP deltas into per-sensor physical contributions."""
    per_sensor: dict[str, float] = {}
    for feature, value in zip(feature_names, shap_row):
        try:
            sensor, _stat = parse_feature_name(feature)
        except ValueError:
            continue
        per_sensor[sensor] = per_sensor.get(sensor, 0.0) + float(value)
    contributions: list[dict[str, Any]] = []
    for sensor, delta in per_sensor.items():
        meta = SENSOR_MAP.get(sensor, {})
        contributions.append(
            {
                "sensor_key": sensor,
                "feature": sensor,
                "label": meta.get("short", sensor),
                "name": meta.get("label", sensor),
                "subsystem": meta.get("subsystem", "Unknown"),
                "group": meta.get("group", "Unknown"),
                "units": meta.get("units", ""),
                "value": None if raw_values is None else raw_values.get(sensor),
                "shap_delta": round(float(delta), 4),
                "direction": "risk" if delta < 0 else "healthy",
            }
        )
    contributions.sort(key=lambda c: abs(c["shap_delta"]), reverse=True)
    return contributions


def compute_global_shap(
    model: Any,
    feature_names: list[str],
    X: pd.DataFrame,
    explainer: TreeShapExplainer,
    sample_size: int = 4000,
    seed: int = 42,
) -> dict[str, Any]:
    """Compute global TreeSHAP importance on a deterministic sample of rows."""
    n = min(sample_size, len(X))
    rng = np.random.default_rng(seed)
    idx = np.sort(rng.choice(len(X), size=n, replace=False)) if n < len(X) else np.arange(len(X))
    X_sample = X.iloc[idx][feature_names].reset_index(drop=True)
    sv, base = explainer.shap_values(model, X_sample)
    mean_abs = np.abs(sv).mean(axis=0)

    feature_importance = []
    per_sensor: dict[str, float] = {}
    for feature, value in zip(feature_names, mean_abs):
        try:
            sensor, stat = parse_feature_name(feature)
        except ValueError:
            continue
        meta = SENSOR_MAP.get(sensor, {})
        feature_importance.append(
            {
                "feature": feature,
                "sensor_key": sensor,
                "stat": stat,
                "label": meta.get("short", sensor),
                "subsystem": meta.get("subsystem", "Unknown"),
                "mean_abs_shap": round(float(value), 5),
            }
        )
        per_sensor[sensor] = per_sensor.get(sensor, 0.0) + float(value)

    total = sum(per_sensor.values()) or 1.0
    sensor_importance = []
    for sensor, value in sorted(per_sensor.items(), key=lambda kv: kv[1], reverse=True):
        meta = SENSOR_MAP.get(sensor, {})
        sensor_importance.append(
            {
                "sensor_key": sensor,
                "label": meta.get("short", sensor),
                "name": meta.get("label", sensor),
                "subsystem": meta.get("subsystem", "Unknown"),
                "group": meta.get("group", "Unknown"),
                "mean_abs_shap": round(float(value), 5),
                "share": round(float(value) / total, 5),
            }
        )
    return {
        "base_value": round(float(base), 4),
        "sample_size": int(n),
        "feature_importance": sorted(feature_importance, key=lambda r: r["mean_abs_shap"], reverse=True),
        "sensor_importance": sensor_importance,
        "_sv": sv,
        "_X_sample": X_sample,
    }


def main() -> None:
    MODEL_DIR = MODELS_DIR
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    FIGURES_DIR.mkdir(parents=True, exist_ok=True)

    metadata = read_json(MODEL_DIR / "model_metadata.json")
    model = joblib.load(MODEL_DIR / "best_model.joblib")
    feature_names: list[str] = metadata["feature_names"]
    subset = metadata["dataset_subset"]

    test_features = pd.read_parquet(Path(PROCESSED_DIR) / f"{subset}_test_features.parquet")
    X = test_features[feature_names]

    explainer = TreeShapExplainer(feature_names, metadata["model_name"])
    global_result = compute_global_shap(model, feature_names, X, explainer, sample_size=4000)
    explainer.base_value = global_result["base_value"]

    joblib.dump(explainer, MODEL_DIR / "shap_explainer.joblib")

    report = {
        "subset": subset,
        "model_name": metadata["model_name"],
        "model_version": metadata["model_version"],
        "base_value": global_result["base_value"],
        "sample_size": global_result["sample_size"],
        "method": "TreeSHAP (exact path-dependent tree contributions), aggregated to physical sensor channels",
        "sensor_importance": global_result["sensor_importance"],
        "feature_importance": global_result["feature_importance"],
    }
    write_json(REPORTS_DIR / "shap_global_importance.json", report)

    # Figure: global importance by physical sensor
    sensors = global_result["sensor_importance"]
    names = [f"{s['sensor_key']} · {s['label']}" for s in sensors][::-1]
    vals = [s["mean_abs_shap"] for s in sensors][::-1]
    shares = [s["share"] * 100 for s in sensors][::-1]
    fig, ax = plt.subplots(figsize=(9, 6.5), dpi=150)
    ax.barh(names, vals, color="#38bdf8", edgecolor="#0b0f17")
    for i, (v, sh) in enumerate(zip(vals, shares)):
        ax.text(v + max(vals) * 0.01, i, f"{sh:.1f}%", va="center", fontsize=8, color="#334155")
    ax.set_xlabel("Mean |SHAP value| (RUL cycles)")
    ax.set_title("Global TreeSHAP importance — physical sensor channels (FD001 test)")
    ax.spines[["top", "right"]].set_visible(False)
    ax.grid(axis="x", alpha=0.25)
    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "shap_global_importance.png")
    plt.close(fig)

    # Figure: SHAP beeswarm summary
    sv = global_result["_sv"]
    X_sample = global_result["_X_sample"]
    plt.figure(figsize=(9, 7))
    shap.summary_plot(sv, X_sample, feature_names=feature_names, max_display=15, show=False)
    plt.title("TreeSHAP summary — top engineered features (FD001 test sample)")
    plt.tight_layout()
    plt.savefig(FIGURES_DIR / "shap_summary.png", bbox_inches="tight")
    plt.close("all")

    top = sensors[0]
    print(f"[explain] base_value={global_result['base_value']:.2f} top sensor={top['sensor_key']} "
          f"share={top['share']*100:.1f}%")


if __name__ == "__main__":
    main()
