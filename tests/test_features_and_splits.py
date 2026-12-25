"""Feature and split tests: zero unit_id leakage, causal rolling windows, variance drop."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from src.features import FeaturePipeline, parse_feature_name
from src.ingest_cmapss import load_test, load_train
from src.split_data import (
    LeakageError,
    assert_disjoint_holdout,
    assert_no_unit_overlap,
    build_group_folds,
)
from src.utils import SENSOR_KEYS


@pytest.fixture(scope="module")
def fd001_raw(root):
    train = load_train("FD001", root / "data" / "raw")
    test = load_test("FD001", root / "data" / "raw")
    return train, test


@pytest.fixture(scope="module")
def fitted_pipeline(fd001_raw, cfg):
    train, _ = fd001_raw
    return FeaturePipeline(cfg).fit(train)


def test_constant_sensor_drop_uses_training_data(fitted_pipeline):
    assert set(fitted_pipeline.dropped_sensors_) == {
        "s_1", "s_5", "s_6", "s_10", "s_16", "s_18", "s_19",
    }
    assert len(fitted_pipeline.kept_sensors_) == 14
    assert "s_6" in fitted_pipeline.dropped_sensors_


def test_feature_count_and_naming(fitted_pipeline):
    assert fitted_pipeline.n_features == 14 * 8  # z, 3 means, 2 stds, slope, delta
    assert len(set(fitted_pipeline.feature_names_)) == fitted_pipeline.n_features
    for name in fitted_pipeline.feature_names_:
        sensor, stat = parse_feature_name(name)
        assert sensor in fitted_pipeline.kept_sensors_
        assert stat in {"z", "mean_5", "mean_15", "mean_30", "std_5", "std_15", "slope_15", "delta"}


def test_group_folds_have_zero_unit_overlap(fd001_raw, fitted_pipeline, cfg):
    train, _ = fd001_raw
    feats = fitted_pipeline.transform(train)
    feats["rul_capped"] = np.minimum(feats["rul"], cfg["rul_cap"])
    folds = build_group_folds(feats, n_splits=5, seed=42, target_col="rul_capped")
    assert len(folds) == 5
    all_units = set(feats["unit_id"].unique())
    val_seen: list[int] = []
    for train_idx, val_idx in folds:
        train_units = set(feats.iloc[train_idx]["unit_id"].unique())
        val_units = set(feats.iloc[val_idx]["unit_id"].unique())
        assert train_units.isdisjoint(val_units), "unit_id leaked across fold train/val"
        val_seen.extend(sorted(val_units))
    # Every training engine appears in exactly one validation fold
    assert sorted(val_seen) == sorted(all_units)
    assert len(val_seen) == len(set(val_seen))


def test_holdout_test_is_disjoint_namespace(fd001_raw):
    train, test = fd001_raw
    assert_no_unit_overlap({"train": train})
    assert_disjoint_holdout(train, test)
    with pytest.raises(LeakageError):
        assert_no_unit_overlap({"train": train, "validation": train.head(50)})


def test_rolling_windows_are_causal(fd001_raw, fitted_pipeline):
    train, _ = fd001_raw
    unit = train[train["unit_id"] == 1].sort_values("cycle").reset_index(drop=True)
    assert len(unit) > 120
    baseline = fitted_pipeline.transform(unit)
    mutated = unit.copy()
    # Corrupt everything after cycle 100
    mask = mutated["cycle"] > 100
    for sensor in SENSOR_KEYS:
        mutated.loc[mask, sensor] = mutated.loc[mask, sensor] + 100.0
    after = fitted_pipeline.transform(mutated)

    feature_cols = fitted_pipeline.feature_names_
    early = baseline["cycle"] <= 100
    pd.testing.assert_frame_equal(
        baseline.loc[early, feature_cols].reset_index(drop=True),
        after.loc[early, feature_cols].reset_index(drop=True),
        check_exact=False,
        atol=1e-12,
    )
    # And later rows must actually change (sanity that the mutation took effect)
    assert not np.allclose(
        baseline.loc[~early, "s_11_z"].to_numpy(),
        after.loc[~early, "s_11_z"].to_numpy(),
    )


def test_rolling_mean_matches_manual_computation(fd001_raw, fitted_pipeline):
    train, _ = fd001_raw
    unit = train[train["unit_id"] == 2].sort_values("cycle").reset_index(drop=True).head(40)
    feats = fitted_pipeline.transform(unit)
    z = feats["s_11_z"].to_numpy()
    manual = pd.Series(z).rolling(5, min_periods=1).mean().to_numpy()
    assert np.allclose(feats["s_11_mean_5"].to_numpy(), manual, atol=1e-12)
    # OLS slope over 15 cycles matches np.polyfit
    slope_row = int(np.where(feats["cycle"].to_numpy() == 30)[0][0])
    window = z[slope_row - 14 : slope_row + 1]
    expected_slope = np.polyfit(np.arange(15), window, 1)[0]
    assert np.isclose(feats["s_11_slope_15"].iloc[slope_row], expected_slope, atol=1e-9)
    # Delta baseline uses only the first 10 cycles of the engine
    baseline = z[:10].mean()
    row20 = int(np.where(feats["cycle"].to_numpy() == 20)[0][0])
    assert np.isclose(feats["s_11_delta"].iloc[row20], z[row20] - baseline, atol=1e-12)


def test_snapshot_feature_row_is_valid(fitted_pipeline, nominal_sensors):
    X = fitted_pipeline.transform_snapshot(nominal_sensors, {"setting_1": 0.0, "setting_2": 0.0, "setting_3": 100.0}, cycle=10)
    assert X.shape == (1, fitted_pipeline.n_features)
    assert list(X.columns) == fitted_pipeline.feature_names_
    assert not X.isna().any().any()
    # Single snapshot: std and slope collapse to zero
    assert np.allclose(X["s_11_std_15"].to_numpy(), 0.0)
    assert np.allclose(X["s_11_slope_15"].to_numpy(), 0.0)


def test_snapshot_with_history_matches_trajectory_features(fd001_raw, fitted_pipeline):
    train, _ = fd001_raw
    unit = train[train["unit_id"] == 3].sort_values("cycle").reset_index(drop=True).head(30)
    feats = fitted_pipeline.transform(unit)
    history = [
        {
            "cycle": int(row.cycle),
            "setting_1": float(row.setting_1),
            "setting_2": float(row.setting_2),
            "setting_3": float(row.setting_3),
            "sensors": {s: float(getattr(row, s)) for s in SENSOR_KEYS},
        }
        for row in unit.iloc[:-1].itertuples()
    ]
    last = unit.iloc[-1]
    sensors = {s: float(last[s]) for s in SENSOR_KEYS}
    X_snap = fitted_pipeline.transform_snapshot(
        sensors,
        {"setting_1": float(last.setting_1), "setting_2": float(last.setting_2), "setting_3": float(last.setting_3)},
        history=history,
        cycle=int(last.cycle),
    )
    assert np.allclose(X_snap.to_numpy(), feats.iloc[[-1]][fitted_pipeline.feature_names_].to_numpy(), atol=1e-9)


def test_multi_regime_kmeans_normalizer_on_synthetic_data(cfg):
    rng = np.random.default_rng(0)
    rows = []
    regime_settings = [
        (0.0, 0.0, 60.0), (10.0, 0.2, 60.0), (20.0, 0.4, 60.0),
        (30.0, 0.6, 100.0), (40.0, 0.8, 100.0), (0.0, 0.8, 100.0),
    ]
    for unit in range(1, 7):
        setting = regime_settings[unit - 1]
        for cycle in range(1, 26):
            row = {"unit_id": unit, "cycle": cycle, "setting_1": setting[0], "setting_2": setting[1], "setting_3": setting[2]}
            for i, sensor in enumerate(SENSOR_KEYS):
                row[sensor] = 100.0 * (i + 1) + 0.5 * cycle + rng.normal(0, 0.05) + setting[0]
            rows.append(row)
    df = pd.DataFrame(rows)
    pipeline = FeaturePipeline({**cfg, "n_regimes": 3}).fit(df)
    assert pipeline.regime_mode_ == "kmeans"
    assert pipeline.n_regimes_ == 3
    feats = pipeline.transform(df)
    assert feats.shape[0] == len(df)
    assert feats[pipeline.feature_names_].notna().all().all()
