"""Locked hold-out evaluation, NASA PHM08 audit, tier confusion and figure/markdown reports."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib
import numpy as np
import pandas as pd

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from src.ingest_cmapss import PROCESSED_DIR, RAW_DIR, load_test, load_test_rul, load_train  # noqa: E402
from src.utils import (  # noqa: E402
    ROOT,
    SENSOR_KEYS,
    SENSOR_MAP,
    late_rate,
    load_config,
    mae,
    nasa_score,
    r2_score,
    read_json,
    rmse,
    risk_tier,
    write_json,
)

MODELS_DIR = ROOT / "models"
REPORTS_DIR = ROOT / "outputs" / "reports"
FIGURES_DIR = ROOT / "outputs" / "figures"
TIERS = ["nominal", "watchlist", "critical"]
TIER_LABELS = {
    "nominal": "NOMINAL // FLY",
    "watchlist": "WATCHLIST // SCHEDULE",
    "critical": "CRITICAL // GROUND",
}


def build_eda_summary(cfg: dict) -> dict:
    subsets = cfg.get("subsets", ["FD001", "FD002", "FD003", "FD004"])
    summary: dict = {"rul_cap": int(cfg.get("rul_cap", 125)), "subsets": {}}
    for subset in subsets:
        train = load_train(subset, RAW_DIR)
        test = load_test(subset, RAW_DIR)
        rul = load_test_rul(subset, RAW_DIR)
        stds = train[SENSOR_KEYS].std(ddof=0)
        dropped = [s for s in SENSOR_KEYS if float(stds[s]) < float(cfg.get("variance_threshold", 0.01))]
        cycles = train.groupby("unit_id")["cycle"].max()
        raw_rul = train["rul"]
        summary["subsets"][subset] = {
            "train_engines": int(train["unit_id"].nunique()),
            "test_engines": int(test["unit_id"].nunique()),
            "train_rows": int(len(train)),
            "test_rows": int(len(test)),
            "sensor_channels": len(SENSOR_KEYS),
            "dropped_near_constant_sensors": dropped,
            "train_engine_life_cycles": {
                "min": int(cycles.min()),
                "median": float(cycles.median()),
                "max": int(cycles.max()),
            },
            "train_rul_uncapped_max": float(raw_rul.max()),
            "train_rul_share_capped_max": round(float((raw_rul >= int(cfg.get("rul_cap", 125))).mean()), 4),
            "test_rul_at_final_cycle": {
                "min": float(rul["true_rul"].min()),
                "median": float(rul["true_rul"].median()),
                "mean": round(float(rul["true_rul"].mean()), 2),
                "max": float(rul["true_rul"].max()),
            },
        }

    train_meta = read_json(MODELS_DIR / "model_metadata.json")
    fd001_train = pd.read_parquet(Path(PROCESSED_DIR) / "FD001_train_features.parquet")
    sensor_stats = {}
    for s in SENSOR_KEYS:
        sensor_stats[s] = {
            "min": round(float(fd001_train[s].min()), 4),
            "max": round(float(fd001_train[s].max()), 4),
            "mean": round(float(fd001_train[s].mean()), 4),
            "std": round(float(fd001_train[s].std(ddof=0)), 4),
            "constant": s in train_meta.get("dropped_sensors", []),
        }
    summary["fd001"] = {
        "feature_pipeline": train_meta.get("pipeline", {}),
        "kept_sensors": train_meta.get("kept_sensors", []),
        "dropped_sensors": train_meta.get("dropped_sensors", []),
        "n_engineered_features": train_meta.get("n_features"),
        "sensor_summary_train": sensor_stats,
        "train_rul_capped_distribution": {
            "at_cap_125_rows": int((fd001_train["rul_capped"] >= 125).sum()),
            "below_cap_rows": int((fd001_train["rul_capped"] < 125).sum()),
            "mean": round(float(fd001_train["rul_capped"].mean()), 2),
        },
    }
    split_path = Path(PROCESSED_DIR) / "FD001_holdout_split.json"
    if split_path.exists():
        split = read_json(split_path)
        summary["fd001"]["splits"] = {
            "train_engines": len(split.get("train_unit_ids", [])),
            "holdout_test_engines": len(split.get("test_unit_ids", [])),
            "group_folds": [
                {"fold": f["fold"], "n_val_engines": f["n_val_engines"], "n_val_rows": f["n_val_rows"]}
                for f in split.get("folds", [])
            ],
        }
    return summary


def main() -> None:
    cfg = load_config()
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    FIGURES_DIR.mkdir(parents=True, exist_ok=True)
    subset = cfg.get("primary_subset", "FD001")
    rul_cap = int(cfg.get("rul_cap", 125))
    late_threshold = float(cfg.get("late_prediction_cycles", 10))

    metadata = read_json(MODELS_DIR / "model_metadata.json")
    conformal = read_json(MODELS_DIR / "conformal_bounds.json")
    comparison = read_json(REPORTS_DIR / "model_comparison.json")
    predictions = pd.read_parquet(Path(PROCESSED_DIR) / f"{subset}_holdout_predictions.parquet")

    y_true = predictions["true_rul"].to_numpy(dtype=float)
    y_pred = predictions["predicted_rul"].to_numpy(dtype=float)
    residuals = y_pred - y_true
    q90 = float(conformal["q90"])
    thresholds = cfg.get("alert_thresholds", {"nominal_above": 60, "critical_at_or_below": 25})

    inside = np.abs(residuals) <= q90
    coverage = float(inside.mean())
    tier_confusion = {
        true_tier: {pred_tier: 0 for pred_tier in TIERS} for true_tier in TIERS
    }
    for _, row in predictions.iterrows():
        tier_confusion[row["true_tier"]][row["predicted_tier"]] += 1

    metrics = {
        "subset": subset,
        "model_name": metadata["model_name"],
        "model_display_name": metadata["model_display_name"],
        "model_version": metadata["model_version"],
        "rul_cap": rul_cap,
        "n_test_engines": int(len(predictions)),
        "evaluation_protocol": "NASA C-MAPSS locked hold-out test set (test_FD001 + RUL_FD001); "
                               "one evaluation per unseen engine at its final observed cycle",
        "holdout_rmse": round(rmse(y_true, y_pred), 4),
        "holdout_mae": round(mae(y_true, y_pred), 4),
        "holdout_r2": round(r2_score(y_true, y_pred), 4),
        "nasa_score": round(nasa_score(y_true, y_pred), 4),
        "late_rate": round(late_rate(y_true, y_pred, late_threshold), 4),
        "late_threshold_cycles": late_threshold,
        "mean_error": round(float(residuals.mean()), 4),
        "median_abs_error": round(float(np.median(np.abs(residuals))), 4),
        "max_abs_error": round(float(np.max(np.abs(residuals))), 4),
        "early_predictions": int((residuals < 0).sum()),
        "late_predictions": int((residuals >= 0).sum()),
        "late_over_threshold": int((residuals > late_threshold).sum()),
        "conformal_q90": round(q90, 4),
        "target_coverage": float(conformal["target_coverage"]),
        "interval_coverage": round(coverage, 4),
        "mean_interval_width": round(2.0 * q90, 4),
        "tier_thresholds": thresholds,
        "tier_confusion": tier_confusion,
        "tier_true_counts": {t: int((predictions["true_tier"] == t).sum()) for t in TIERS},
        "tier_predicted_counts": {t: int((predictions["predicted_tier"] == t).sum()) for t in TIERS},
        "trained_at": metadata.get("trained_at"),
        "git_sha": metadata.get("git_sha"),
    }
    write_json(REPORTS_DIR / "evaluation_metrics.json", metrics)
    write_json(REPORTS_DIR / "eda_summary.json", build_eda_summary(cfg))

    # ------------------------------------------------------------- figure: residuals
    fig, axes = plt.subplots(1, 2, figsize=(12, 5), dpi=150)
    ax = axes[0]
    ax.scatter(y_true, y_pred, s=26, alpha=0.8, color="#0ea5e9", edgecolor="#0b0f17", linewidth=0.4)
    lim = max(float(y_true.max()), float(y_pred.max())) * 1.05
    ax.plot([0, lim], [0, lim], "--", color="#64748b", linewidth=1, label="Perfect prediction")
    ax.set_xlim(0, lim)
    ax.set_ylim(0, lim)
    ax.set_xlabel("True RUL at final cycle (cycles)")
    ax.set_ylabel("Predicted RUL (cycles)")
    ax.set_title(f"Hold-out predictions — RMSE {metrics['holdout_rmse']:.2f}, MAE {metrics['holdout_mae']:.2f}")
    ax.legend(loc="upper left", frameon=False, fontsize=8)
    ax.spines[["top", "right"]].set_visible(False)
    ax.grid(alpha=0.25)

    ax = axes[1]
    ax.scatter(y_true, residuals, s=26, alpha=0.8, color="#f59e0b", edgecolor="#0b0f17", linewidth=0.4)
    ax.axhline(0.0, color="#334155", linewidth=1)
    ax.axhspan(-q90, q90, color="#38bdf8", alpha=0.12, label=f"90% interval (±{q90:.1f} cycles)")
    ax.axhline(late_threshold, color="#e11d48", linestyle=":", linewidth=1, label="Late-risk threshold (+10)")
    ax.set_xlabel("True RUL at final cycle (cycles)")
    ax.set_ylabel("Residual: predicted − true (cycles)")
    ax.set_title(f"Residuals vs true RUL — NASA score {metrics['nasa_score']:.1f}")
    ax.legend(loc="upper right", frameon=False, fontsize=8)
    ax.spines[["top", "right"]].set_visible(False)
    ax.grid(alpha=0.25)
    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "rul_residuals_vs_true.png")
    plt.close(fig)

    # ---------------------------------------------- figure: asymmetric NASA penalty
    d = np.linspace(-40, 40, 1601)
    penalty = np.where(d < 0, np.exp(-d / 13.0) - 1.0, np.exp(d / 10.0) - 1.0)
    early_val = float(np.exp(10.0 / 13.0) - 1.0)
    late_val = float(np.exp(10.0 / 10.0) - 1.0)
    fig, ax = plt.subplots(figsize=(9, 5), dpi=150)
    ax.plot(d[d < 0], penalty[d < 0], color="#38bdf8", linewidth=2.2, label="Early warning (d < 0): exp(−d/13) − 1")
    ax.plot(d[d >= 0], penalty[d >= 0], color="#fb7185", linewidth=2.2, label="Late failure (d ≥ 0): exp(d/10) − 1")
    ax.set_ylim(0, 25)
    ax.scatter([-10, 10], [early_val, late_val], color=["#38bdf8", "#fb7185"], zorder=5)
    ax.annotate(f"−10 cycles early: {early_val:.2f}", xy=(-10, early_val), xytext=(-36, 6.5),
                fontsize=9, color="#0c4a6e", arrowprops=dict(arrowstyle="->", color="#0c4a6e", lw=0.8))
    ax.annotate(f"+10 cycles late: {late_val:.2f}", xy=(10, late_val), xytext=(14, 11),
                fontsize=9, color="#881337", arrowprops=dict(arrowstyle="->", color="#881337", lw=0.8))
    ax.axvline(0, color="#64748b", linewidth=1, linestyle=":")
    ax.set_xlabel("Prediction error d = predicted RUL − true RUL (cycles)")
    ax.set_ylabel("Penalty per engine")
    ax.set_title("NASA PHM08 asymmetric scoring function")
    ax.legend(loc="upper left", frameon=False, fontsize=9)
    ax.spines[["top", "right"]].set_visible(False)
    ax.grid(alpha=0.25)
    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "asymmetric_nasa_penalty.png")
    plt.close(fig)

    # ------------------------------------- figure: sensor degradation curves (FD001)
    train_features = pd.read_parquet(Path(PROCESSED_DIR) / f"{subset}_train_features.parquet")
    plot_sensors = [s for s in ["s_11", "s_4", "s_3", "s_2", "s_12", "s_7"] if s in metadata["kept_sensors"]]
    rul = train_features["rul"].to_numpy(dtype=float)
    bins = np.arange(0, rul_cap + 5, 5.0)
    bin_idx = np.digitize(rul, bins) - 1
    centers = (bins[:-1] + bins[1:]) / 2.0
    fig, ax = plt.subplots(figsize=(10, 5.5), dpi=150)
    colors = ["#0ea5e9", "#f59e0b", "#10b981", "#fb7185", "#8b5cf6", "#64748b"]
    for color, sensor in zip(colors, plot_sensors):
        col = f"{sensor}_mean_15"
        if col not in train_features.columns:
            continue
        means = [
            float(train_features.loc[bin_idx == b, col].mean())
            for b in range(len(centers))
            if (bin_idx == b).any()
        ]
        xs = [centers[b] for b in range(len(centers)) if (bin_idx == b).any()]
        meta = SENSOR_MAP.get(sensor, {})
        ax.plot(xs, means, linewidth=2, color=color, label=f"{sensor} · {meta.get('short', sensor)} ({meta.get('subsystem', '')})")
    ax.axvline(rul_cap, color="#64748b", linestyle=":", linewidth=1)
    ax.invert_xaxis()
    ax.set_xlabel("True remaining useful life (cycles) — terminal failure at right")
    ax.set_ylabel("Regime-normalized sensor level (z, 15-cycle causal mean)")
    ax.set_title("Sensor degradation signatures as engines approach failure (FD001 training fleet)")
    ax.legend(loc="best", frameon=False, fontsize=8)
    ax.spines[["top", "right"]].set_visible(False)
    ax.grid(alpha=0.25)
    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "sensor_degradation_curves.png")
    plt.close(fig)

    # ------------------------------------------------------------- markdown report
    comp_rows = comparison.get("models", [])
    lines = [
        f"# Jet Engine Failure Predictor — Evaluation Report ({subset})",
        "",
        f"- **Selected model:** {metadata['model_display_name']} (`{metadata['model_name']}`)",
        f"- **Model version:** `{metadata['model_version']}`",
        f"- **Dataset subset:** {subset} (NASA C-MAPSS, 1 operating regime, HPC degradation)",
        f"- **RUL target cap:** {rul_cap} cycles (piecewise-linear)",
        f"- **Feature count:** {metadata['n_features']} engineered features from "
        f"{len(metadata['kept_sensors'])} informative sensors "
        f"(dropped near-constant: {', '.join(metadata['dropped_sensors']) or 'none'})",
        f"- **Hold-out protocol:** {metrics['evaluation_protocol']}",
        f"- **Training timestamp (UTC):** {metadata.get('trained_at')}",
        f"- **Git SHA:** `{metadata.get('git_sha')}`",
        "",
        "## Locked Hold-Out Performance",
        "",
        "| Metric | Value |",
        "| :--- | ---: |",
        f"| Test engines | {metrics['n_test_engines']} |",
        f"| RMSE (cycles) | {metrics['holdout_rmse']:.4f} |",
        f"| MAE (cycles) | {metrics['holdout_mae']:.4f} |",
        f"| R² | {metrics['holdout_r2']:.4f} |",
        f"| NASA PHM08 Score | {metrics['nasa_score']:.4f} |",
        f"| Late-prediction rate (error > {int(late_threshold)} cycles) | {metrics['late_rate'] * 100:.1f}% |",
        f"| Early predictions (d < 0) | {metrics['early_predictions']} |",
        f"| Late predictions (d ≥ 0) | {metrics['late_predictions']} |",
        f"| Late predictions > {int(late_threshold)} cycles | {metrics['late_over_threshold']} |",
        f"| Conformal 90% half-width q90 (cycles) | {metrics['conformal_q90']:.4f} |",
        f"| Empirical 90% interval coverage | {metrics['interval_coverage'] * 100:.1f}% |",
        "",
        "## Model Progression (Zero-Leakage Grouped CV by `unit_id` → Locked Hold-Out)",
        "",
        "| Model | 5-Fold CV RMSE | Hold-Out RMSE | Hold-Out MAE | Hold-Out R² | NASA Score | Late Rate |",
        "| :--- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for row in comp_rows:
        marker = " **(selected)**" if row.get("is_selected") else ""
        lines.append(
            f"| {row['display_name']}{marker} | {row['cv_rmse']:.4f} | {row['holdout_rmse']:.4f} | "
            f"{row['holdout_mae']:.4f} | {row['holdout_r2']:.4f} | {row['nasa_score']:.2f} | "
            f"{row['late_rate'] * 100:.1f}% |"
        )
    lines += [
        "",
        "Model selection used grouped CV RMSE only. The NASA hold-out test engines never entered",
        "feature fitting, Optuna tuning or conformal calibration.",
        "",
        "## Maintenance Tier Confusion (True Tier × Predicted Tier)",
        "",
        "| True tier | Predicted Nominal | Predicted Watchlist | Predicted Critical |",
        "| :--- | ---: | ---: | ---: |",
    ]
    for true_tier in TIERS:
        conf = tier_confusion[true_tier]
        lines.append(
            f"| {TIER_LABELS[true_tier]} | {conf['nominal']} | {conf['watchlist']} | {conf['critical']} |"
        )
    lines += [
        "",
        "Tier thresholds: Nominal > 60 cycles; Watchlist 25–60 cycles; Critical ≤ 25 cycles.",
        "",
        "## Figures",
        "",
        "- `outputs/figures/sensor_degradation_curves.png`",
        "- `outputs/figures/rul_residuals_vs_true.png`",
        "- `outputs/figures/asymmetric_nasa_penalty.png`",
        "- `outputs/figures/shap_global_importance.png`",
        "- `outputs/figures/shap_summary.png`",
        "",
        "## Data Attribution",
        "",
        "Independent research project using the NASA C-MAPSS Turbofan Engine Degradation Simulation",
        "data set (Saxena, Goebel, Simon & Eklund, PHM08, 2008). Not affiliated with NASA.",
        "",
    ]
    (REPORTS_DIR / "evaluation_report.md").write_text("\n".join(lines), encoding="utf-8")
    print(
        f"[evaluate] holdout RMSE={metrics['holdout_rmse']:.4f} MAE={metrics['holdout_mae']:.4f} "
        f"NASA={metrics['nasa_score']:.2f} coverage={metrics['interval_coverage']*100:.1f}%"
    )


if __name__ == "__main__":
    main()
