"""Feature engineering: constant-sensor drop, regime normalization, causal rolling statistics.

All state (dropped sensors, regime clusters, per-regime scalers, baseline stats) is fit on
training data only and serialized into models/preprocessor.joblib.
"""

from __future__ import annotations

import re
from typing import Any

import numpy as np
import pandas as pd

from src.utils import SENSOR_KEYS, SETTING_KEYS

FEATURE_PATTERN = re.compile(r"^(s_\d+)_(z|mean_\d+|std_\d+|slope_\d+|delta)$")


def _ols_slope(values: np.ndarray) -> float:
    """OLS slope of values against x = 0..n-1 (used causally inside rolling windows)."""
    n = len(values)
    if n < 2:
        return 0.0
    x = np.arange(n, dtype=float)
    x_mean = x.mean()
    y_mean = values.mean()
    denom = float(np.sum((x - x_mean) ** 2))
    if denom <= 0.0:
        return 0.0
    return float(np.sum((x - x_mean) * (values - y_mean)) / denom)


def _first_n_baseline(series: pd.Series, n_cycles: int) -> pd.Series:
    """Causal per-engine baseline: expanding mean over the first `n_cycles` cycles, then frozen."""
    expanding = series.expanding(min_periods=1).mean()
    if len(series) > n_cycles:
        expanding = expanding.copy()
        expanding.iloc[n_cycles:] = expanding.iloc[n_cycles - 1]
    return expanding


def parse_feature_name(feature: str) -> tuple[str, str]:
    """Split an engineered feature name into (sensor_key, statistic)."""
    match = FEATURE_PATTERN.match(feature)
    if not match:
        raise ValueError(f"Unrecognized feature name: {feature}")
    return match.group(1), match.group(2)


class FeaturePipeline:
    """Zero-leakage feature transformer for NASA C-MAPSS trajectories.

    Fits on training engines only:
      1. Drops near-constant sensors by variance threshold (computed on training data).
      2. Fits operational-regime clustering (KMeans, k=6) and per-regime z-score scaling
         for multi-regime subsets; uses a single global regime for FD001/FD003.
      3. Produces causal kinetic features per engine sorted by cycle:
         rolling mean (5/15/30), rolling std (5/15), OLS slope (15), and delta versus the
         engine's own first-10-cycle baseline.
    """

    def __init__(self, config: dict[str, Any] | None = None):
        config = config or {}
        self.rul_cap = int(config.get("rul_cap", 125))
        self.variance_threshold = float(config.get("variance_threshold", 0.01))
        self.n_regimes = int(config.get("n_regimes", 6))
        self.rolling_windows = [int(w) for w in config.get("rolling_windows", [5, 15, 30])]
        self.rolling_std_windows = [int(w) for w in config.get("rolling_std_windows", [5, 15])]
        self.slope_window = int(config.get("slope_window", 15))
        self.baseline_cycles = int(config.get("baseline_cycles", 10))

        # Fitted state
        self.kept_sensors_: list[str] = []
        self.dropped_sensors_: list[str] = []
        self.feature_names_: list[str] = []
        self.regime_mode_: str = "single"
        self.n_regimes_: int = 1
        self.regime_map_: dict[tuple, int] = {}
        self.settings_mean_: np.ndarray | None = None
        self.settings_std_: np.ndarray | None = None
        self.kmeans_centers_: np.ndarray | None = None
        self.kept_means_: np.ndarray | None = None  # (n_regimes, n_kept)
        self.kept_stds_: np.ndarray | None = None
        self.baseline_z_mean_: np.ndarray | None = None
        self.sensor_raw_mean_: dict[str, float] = {}
        self.nominal_settings_: dict[str, float] = {}

    # ------------------------------------------------------------------ fit
    def _fit_regimes(self, df: pd.DataFrame) -> None:
        settings = df[SETTING_KEYS].to_numpy(dtype=float)
        rounded = np.round(settings, 4)
        unique_rows = np.unique(rounded, axis=0)
        if len(unique_rows) <= 1:
            self.regime_mode_ = "single"
            self.n_regimes_ = 1
            self.regime_map_ = {}
            return
        if len(unique_rows) <= self.n_regimes:
            self.regime_mode_ = "unique"
            self.regime_map_ = {tuple(row): idx for idx, row in enumerate(unique_rows)}
            self.n_regimes_ = len(unique_rows)
            return

        from sklearn.cluster import KMeans

        self.regime_mode_ = "kmeans"
        self.n_regimes_ = self.n_regimes
        self.settings_mean_ = settings.mean(axis=0)
        self.settings_std_ = settings.std(axis=0)
        self.settings_std_[self.settings_std_ < 1e-9] = 1.0
        scaled = (settings - self.settings_mean_) / self.settings_std_
        kmeans = KMeans(n_clusters=self.n_regimes_, n_init=10, random_state=42)
        kmeans.fit(scaled)
        self.kmeans_centers_ = kmeans.cluster_centers_

    def _regime_labels(self, df: pd.DataFrame) -> np.ndarray:
        settings = df[SETTING_KEYS].to_numpy(dtype=float)
        if self.regime_mode_ == "single":
            return np.zeros(len(df), dtype=int)
        if self.regime_mode_ == "unique":
            rounded = np.round(settings, 4)
            labels = np.empty(len(df), dtype=int)
            for i, row in enumerate(rounded):
                labels[i] = self.regime_map_.get(tuple(row), 0)
            return labels
        scaled = (settings - self.settings_mean_) / self.settings_std_
        centers = self.kmeans_centers_
        dists = ((scaled[:, None, :] - centers[None, :, :]) ** 2).sum(axis=2)
        return dists.argmin(axis=1)

    def _z_normalize(self, df: pd.DataFrame, regimes: np.ndarray) -> np.ndarray:
        assert self.kept_means_ is not None and self.kept_stds_ is not None
        raw = df[self.kept_sensors_].to_numpy(dtype=float)
        means = self.kept_means_[regimes]
        stds = self.kept_stds_[regimes]
        return (raw - means) / stds

    def fit(self, df: pd.DataFrame) -> "FeaturePipeline":
        """Fit sensor selection, regime normalization and baseline statistics on training data."""
        df = df.sort_values(["unit_id", "cycle"], kind="mergesort").reset_index(drop=True)
        self.sensor_raw_mean_ = {s: float(df[s].mean()) for s in SENSOR_KEYS}
        self.nominal_settings_ = {k: float(df[k].median()) for k in SETTING_KEYS}

        # Drop near-constant sensors based on training data only.
        stds = df[SENSOR_KEYS].std(ddof=0)
        self.kept_sensors_ = [s for s in SENSOR_KEYS if float(stds[s]) >= self.variance_threshold]
        self.dropped_sensors_ = [s for s in SENSOR_KEYS if s not in self.kept_sensors_]
        if not self.kept_sensors_:
            raise ValueError("No informative sensors remain after variance threshold")

        self._fit_regimes(df)
        regimes = self._regime_labels(df)

        # Per-regime sensor mean/std on training data.
        n_kept = len(self.kept_sensors_)
        self.kept_means_ = np.zeros((self.n_regimes_, n_kept), dtype=float)
        self.kept_stds_ = np.ones((self.n_regimes_, n_kept), dtype=float)
        raw = df[self.kept_sensors_].to_numpy(dtype=float)
        for r in range(self.n_regimes_):
            mask = regimes == r
            if not mask.any():
                mask = np.ones(len(df), dtype=bool)
            self.kept_means_[r] = raw[mask].mean(axis=0)
            std = raw[mask].std(axis=0)
            std[std < 1e-8] = 1.0
            self.kept_stds_[r] = std

        # Global mean of per-engine first-cycle baselines in z-space.
        z = self._z_normalize(df, regimes)
        units = df["unit_id"].to_numpy()
        frame = pd.DataFrame(z, columns=self.kept_sensors_)
        frame["_unit"] = units
        baselines = []
        for _, grp in frame.groupby("_unit", sort=False):
            baselines.append(grp[self.kept_sensors_].iloc[: self.baseline_cycles].mean().to_numpy())
        self.baseline_z_mean_ = np.mean(np.vstack(baselines), axis=0)

        self.feature_names_ = self._build_feature_names()
        return self

    def _build_feature_names(self) -> list[str]:
        names: list[str] = []
        for s in self.kept_sensors_:
            names.append(f"{s}_z")
            for w in self.rolling_windows:
                names.append(f"{s}_mean_{w}")
            for w in self.rolling_std_windows:
                names.append(f"{s}_std_{w}")
            names.append(f"{s}_slope_{self.slope_window}")
            names.append(f"{s}_delta")
        return names

    # -------------------------------------------------------------- transform
    def transform(self, df: pd.DataFrame) -> pd.DataFrame:
        """Build causal engineered features for a full trajectory table."""
        if not self.kept_sensors_:
            raise RuntimeError("FeaturePipeline must be fit before transform")
        missing = [c for c in SETTING_KEYS + SENSOR_KEYS + ["unit_id", "cycle"] if c not in df.columns]
        if missing:
            raise ValueError(f"Missing required columns: {missing}")

        work = df.sort_values(["unit_id", "cycle"], kind="mergesort").reset_index(drop=True)
        regimes = self._regime_labels(work)
        z = self._z_normalize(work, regimes)
        unit_codes = work["unit_id"].to_numpy()

        out = work[["unit_id", "cycle", *SETTING_KEYS, *SENSOR_KEYS]].copy()
        if "rul" in work.columns:
            out["rul"] = work["rul"].astype(float).to_numpy()

        features: dict[str, np.ndarray] = {}
        for j, sensor in enumerate(self.kept_sensors_):
            z_series = pd.Series(z[:, j])
            grouped = z_series.groupby(unit_codes, sort=False)
            features[f"{sensor}_z"] = z[:, j]
            for w in self.rolling_windows:
                features[f"{sensor}_mean_{w}"] = grouped.transform(
                    lambda x, w=w: x.rolling(w, min_periods=1).mean()
                ).to_numpy()
            for w in self.rolling_std_windows:
                features[f"{sensor}_std_{w}"] = grouped.transform(
                    lambda x, w=w: x.rolling(w, min_periods=1).std(ddof=1).fillna(0.0)
                ).to_numpy()
            features[f"{sensor}_slope_{self.slope_window}"] = grouped.transform(
                lambda x: x.rolling(self.slope_window, min_periods=1).apply(_ols_slope, raw=True)
            ).to_numpy()
            baseline = grouped.transform(lambda x: _first_n_baseline(x, self.baseline_cycles)).to_numpy()
            features[f"{sensor}_delta"] = z[:, j] - baseline

        feature_frame = pd.DataFrame(
            {name: features[name].astype(float) for name in self.feature_names_}
        )
        return pd.concat([out, feature_frame], axis=1)

    def transform_snapshot(
        self,
        sensors: dict[str, float],
        settings: dict[str, float] | None = None,
        history: list[dict[str, Any]] | None = None,
        cycle: int = 1,
    ) -> pd.DataFrame:
        """Build a single feature row from a snapshot (optionally with causal history).

        With history, rolling statistics are computed causally from prior cycles of the same
        engine. Without history, rolling mean/std/slope collapse to the current reading and the
        delta is measured against the training baseline (clearly a snapshot approximation).
        """
        if not self.kept_sensors_:
            raise RuntimeError("FeaturePipeline must be fit before transform_snapshot")
        settings = {k: float((settings or {}).get(k, self.nominal_settings_.get(k, 0.0))) for k in SETTING_KEYS}
        hist = sorted(history or [], key=lambda h: h.get("cycle", 0))[-60:]

        def _dense(sensor_values: dict[str, float] | None) -> dict[str, float]:
            values = sensor_values or {}
            return {
                s: float(values.get(s, self.sensor_raw_mean_.get(s, 0.0)))
                for s in SENSOR_KEYS
            }

        rows: list[dict[str, Any]] = []
        for i, item in enumerate(hist):
            row: dict[str, Any] = {"unit_id": 0, "cycle": int(item.get("cycle", i + 1))}
            for k in SETTING_KEYS:
                row[k] = float(item.get(k, settings[k]))
            row.update(_dense(item.get("sensors")))
            rows.append(row)
        current: dict[str, Any] = {"unit_id": 0, "cycle": int(cycle)}
        current.update(settings)
        current.update(_dense({k: v for k, v in sensors.items() if k in SENSOR_KEYS}))
        rows.append(current)

        frame = pd.DataFrame(rows)
        transformed = self.transform(frame)
        if len(rows) == 1:
            # Snapshot fallback: delta vs global nominal baseline; std/slope are zero.
            assert self.baseline_z_mean_ is not None
            for j, sensor in enumerate(self.kept_sensors_):
                transformed[f"{sensor}_delta"] = transformed[f"{sensor}_z"] - float(self.baseline_z_mean_[j])
        return transformed.iloc[[-1]][self.feature_names_].reset_index(drop=True)

    # ---------------------------------------------------------------- helpers
    @property
    def n_features(self) -> int:
        return len(self.feature_names_)

    def describe(self) -> dict[str, Any]:
        return {
            "rul_cap": self.rul_cap,
            "variance_threshold": self.variance_threshold,
            "rolling_windows": self.rolling_windows,
            "rolling_std_windows": self.rolling_std_windows,
            "slope_window": self.slope_window,
            "baseline_cycles": self.baseline_cycles,
            "regime_mode": self.regime_mode_,
            "n_regimes": self.n_regimes_,
            "kept_sensors": self.kept_sensors_,
            "dropped_sensors": self.dropped_sensors_,
            "n_features": self.n_features,
        }
