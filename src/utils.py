"""Shared utilities: config loading, seeding, metrics, NASA PHM08 score, sensor dictionary."""

from __future__ import annotations

import json
import random
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
import yaml

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CONFIG_PATH = ROOT / "configs" / "config.yaml"

SENSOR_KEYS = [f"s_{i}" for i in range(1, 22)]
SETTING_KEYS = ["setting_1", "setting_2", "setting_3"]
RAW_COLUMNS = ["unit_id", "cycle", *SETTING_KEYS, *SENSOR_KEYS]

# Physical turbofan subsystem mapping for the informative C-MAPSS channels.
# "group" is the coarse slider grouping used by the diagnostic console.
SENSOR_MAP: dict[str, dict[str, str]] = {
    "s_2": {
        "label": "Total temperature at LPC outlet (T24)",
        "short": "T24",
        "subsystem": "Low-Pressure Compressor",
        "group": "Fan & Core",
        "units": "°R",
        "direction": "rising",
    },
    "s_3": {
        "label": "Total temperature at HPC outlet (T30)",
        "short": "T30",
        "subsystem": "High-Pressure Compressor",
        "group": "HPC",
        "units": "°R",
        "direction": "rising",
    },
    "s_4": {
        "label": "Total temperature at LPT outlet (T50)",
        "short": "T50",
        "subsystem": "Low-Pressure Turbine",
        "group": "LPT",
        "units": "°R",
        "direction": "rising",
    },
    "s_7": {
        "label": "Total pressure at HPC outlet (P30)",
        "short": "P30",
        "subsystem": "High-Pressure Compressor",
        "group": "HPC",
        "units": "psia",
        "direction": "falling",
    },
    "s_8": {
        "label": "Physical fan speed (Nf)",
        "short": "Nf",
        "subsystem": "Fan",
        "group": "Fan & Core",
        "units": "rpm",
        "direction": "rising",
    },
    "s_9": {
        "label": "Physical core speed (Nc)",
        "short": "Nc",
        "subsystem": "Core",
        "group": "Fan & Core",
        "units": "rpm",
        "direction": "rising",
    },
    "s_11": {
        "label": "Static pressure at HPC outlet (Ps30)",
        "short": "Ps30",
        "subsystem": "High-Pressure Compressor",
        "group": "HPC",
        "units": "psia",
        "direction": "rising",
    },
    "s_12": {
        "label": "Ratio of fuel flow to Ps30 (phi)",
        "short": "phi",
        "subsystem": "Combustor / Fuel",
        "group": "Fuel & Bleed",
        "units": "pps/psi",
        "direction": "falling",
    },
    "s_13": {
        "label": "Corrected fan speed (NRf)",
        "short": "NRf",
        "subsystem": "Fan",
        "group": "Fan & Core",
        "units": "rpm",
        "direction": "rising",
    },
    "s_14": {
        "label": "Corrected core speed (NRc)",
        "short": "NRc",
        "subsystem": "Core",
        "group": "Fan & Core",
        "units": "rpm",
        "direction": "rising",
    },
    "s_15": {
        "label": "Bypass ratio (BPR)",
        "short": "BPR",
        "subsystem": "Bypass Duct",
        "group": "Fan & Core",
        "units": "ratio",
        "direction": "rising",
    },
    "s_17": {
        "label": "Bleed enthalpy (htBleed)",
        "short": "htBleed",
        "subsystem": "Bleed System",
        "group": "Fuel & Bleed",
        "units": "—",
        "direction": "rising",
    },
    "s_20": {
        "label": "HPT coolant bleed (W31)",
        "short": "W31",
        "subsystem": "High-Pressure Turbine",
        "group": "LPT",
        "units": "lbm/s",
        "direction": "falling",
    },
    "s_21": {
        "label": "LPT coolant bleed (W32)",
        "short": "W32",
        "subsystem": "Low-Pressure Turbine",
        "group": "LPT",
        "units": "lbm/s",
        "direction": "falling",
    },
}

INFORMATIVE_SENSORS = list(SENSOR_MAP.keys())
SUBSYSTEM_GROUPS = ["HPC", "LPT", "Fan & Core", "Fuel & Bleed"]

# Physical input ranges (with safety margin) used by Pydantic validators.
# Derived from the real C-MAPSS FD001..FD004 raw data.
SENSOR_RANGES: dict[str, tuple[float, float]] = {
    "s_1": (500.0, 540.0),
    "s_2": (630.0, 660.0),
    "s_3": (1550.0, 1650.0),
    "s_4": (1360.0, 1470.0),
    "s_5": (10.0, 20.0),
    "s_6": (20.0, 23.0),
    "s_7": (540.0, 570.0),
    "s_8": (2380.0, 2395.0),
    "s_9": (8900.0, 9400.0),
    "s_10": (1.0, 2.0),
    "s_11": (45.0, 51.0),
    "s_12": (510.0, 530.0),
    "s_13": (2380.0, 2395.0),
    "s_14": (8000.0, 8400.0),
    "s_15": (8.0, 9.0),
    "s_16": (0.0, 1.0),
    "s_17": (380.0, 415.0),
    "s_18": (2300.0, 2450.0),
    "s_19": (90.0, 110.0),
    "s_20": (37.0, 41.0),
    "s_21": (22.0, 25.0),
}

SETTING_RANGES: dict[str, tuple[float, float]] = {
    "setting_1": (-5.0, 100.0),
    "setting_2": (-5.0, 5.0),
    "setting_3": (-50.0, 150.0),
}


def load_config(path: str | Path | None = None) -> dict[str, Any]:
    """Load the YAML pipeline configuration."""
    cfg_path = Path(path) if path else DEFAULT_CONFIG_PATH
    with open(cfg_path, "r", encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def set_seed(seed: int = 42) -> None:
    """Set Python and NumPy seeds for reproducibility."""
    random.seed(seed)
    np.random.seed(seed)


def compute_rul(df, cap: int | None = None):
    """Compute remaining useful life per engine: max_cycle(unit) - cycle (optionally capped)."""
    df = df.copy()
    max_cycle = df.groupby("unit_id")["cycle"].transform("max")
    rul = (max_cycle - df["cycle"]).astype(float)
    if cap is not None:
        rul = np.minimum(rul, float(cap))
    df["rul"] = rul
    return df


def rmse(y_true, y_pred) -> float:
    """Root mean squared error."""
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    return float(np.sqrt(np.mean((y_pred - y_true) ** 2)))


def mae(y_true, y_pred) -> float:
    """Mean absolute error."""
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    return float(np.mean(np.abs(y_pred - y_true)))


def r2_score(y_true, y_pred) -> float:
    """Coefficient of determination (1 - SSE/SST)."""
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    ss_res = float(np.sum((y_true - y_pred) ** 2))
    ss_tot = float(np.sum((y_true - np.mean(y_true)) ** 2))
    if ss_tot <= 0:
        return 0.0
    return 1.0 - ss_res / ss_tot


def nasa_score(y_true, y_pred) -> float:
    """Asymmetric NASA PHM08 scoring function.

    d_i = y_pred_i - y_true_i  (d > 0 means a LATE / optimistic prediction)
        s_i = exp(-d_i / 13) - 1   if d_i < 0  (early maintenance warning)
        s_i = exp(+d_i / 10) - 1   if d_i >= 0 (late failure prediction)
    """
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    d = y_pred - y_true
    scores = np.where(d < 0.0, np.exp(-d / 13.0) - 1.0, np.exp(d / 10.0) - 1.0)
    return float(np.sum(scores))


def late_rate(y_true, y_pred, threshold: float = 10.0) -> float:
    """Fraction of engines whose predicted RUL exceeds true RUL by more than `threshold` cycles."""
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    if len(y_true) == 0:
        return 0.0
    return float(np.mean((y_pred - y_true) > threshold))


def risk_tier(rul: float, thresholds: dict[str, Any] | None = None) -> dict[str, str]:
    """Map a predicted RUL to a maintenance tier and badge label."""
    thresholds = thresholds or {}
    nominal_above = thresholds.get("nominal_above", 60)
    critical_at_or_below = thresholds.get("critical_at_or_below", 25)
    if rul > nominal_above:
        return {"risk_tier": "nominal", "tier_label": "NOMINAL // FLY"}
    if rul > critical_at_or_below:
        return {"risk_tier": "watchlist", "tier_label": "WATCHLIST // SCHEDULE"}
    return {"risk_tier": "critical", "tier_label": "CRITICAL // GROUND"}


def git_sha(short: bool = True) -> str:
    """Return the current git commit SHA, or 'unknown' when unavailable."""
    try:
        out = subprocess.check_output(
            ["git", "rev-parse", "--short" if short else "HEAD", "HEAD"],
            cwd=str(ROOT),
            stderr=subprocess.DEVNULL,
        ).decode().strip()
        return out or "unknown"
    except Exception:
        return "unknown"


def write_json(path: str | Path, payload: Any) -> None:
    """Write JSON with stable formatting."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, indent=2, default=_json_default)


def read_json(path: str | Path) -> Any:
    """Read a JSON file."""
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def _json_default(obj: Any) -> Any:
    if isinstance(obj, (np.floating, np.integer)):
        return obj.item()
    if isinstance(obj, np.ndarray):
        return obj.tolist()
    if isinstance(obj, Path):
        return str(obj)
    raise TypeError(f"Object of type {type(obj).__name__} is not JSON serializable")
