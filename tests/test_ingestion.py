"""Ingestion tests: schema, missing values, monotonic cycles, subset engine counts."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from src.ingest_cmapss import load_test, load_test_rul, load_train, parse_cmapss, validate_frame
from src.utils import RAW_COLUMNS, SENSOR_KEYS


@pytest.mark.parametrize(
    "subset,train_engines,test_engines",
    [("FD001", 100, 100), ("FD002", 260, 259), ("FD003", 100, 100), ("FD004", 249, 248)],
)
def test_subset_engine_counts_and_schema(root, subset, train_engines, test_engines):
    train = load_train(subset, root / "data" / "raw")
    test = load_test(subset, root / "data" / "raw")
    assert list(train.columns[: len(RAW_COLUMNS)]) == RAW_COLUMNS
    assert train.shape[1] >= len(RAW_COLUMNS)
    assert train["unit_id"].nunique() == train_engines
    assert test["unit_id"].nunique() == test_engines
    assert not train[RAW_COLUMNS].isna().any().any()
    assert not test[RAW_COLUMNS].isna().any().any()
    info = validate_frame(train, f"train_{subset}")
    assert info["columns"] == 26
    assert info["units"] == train_engines


def test_rul_file_matches_test_engine_count(root):
    for subset in ("FD001", "FD002", "FD003", "FD004"):
        rul = load_test_rul(subset, root / "data" / "raw")
        test = load_test(subset, root / "data" / "raw")
        assert len(rul) == test["unit_id"].nunique()
        assert (rul["true_rul"] > 0).all()


def test_cycles_are_strictly_monotonic_and_contiguous_per_engine(root):
    train = load_train("FD001", root / "data" / "raw")
    for unit, grp in train.groupby("unit_id"):
        cycles = grp.sort_values("cycle")["cycle"].to_numpy()
        assert np.all(np.diff(cycles) == 1), f"non-contiguous cycles for unit {unit}"
        assert cycles[0] == 1
        assert len(cycles) == cycles[-1]


def test_rul_definition_on_training_data(root):
    train = load_train("FD001", root / "data" / "raw")
    max_cycle = train.groupby("unit_id")["cycle"].transform("max")
    expected = max_cycle - train["cycle"]
    assert np.allclose(train["rul"].to_numpy(), expected.to_numpy())
    # Every engine's last observed cycle is a failure (RUL = 0)
    last = train.sort_values("cycle").groupby("unit_id").tail(1)
    assert (last["rul"] == 0).all()
    assert train["rul"].max() > 125


def test_raw_parse_rejects_malformed_frames(root):
    train = load_train("FD001", root / "data" / "raw")
    broken = train.copy()
    broken.loc[broken.index[10], "s_11"] = np.nan
    with pytest.raises(ValueError):
        validate_frame(broken, "broken_nan")

    non_monotonic = train[train["unit_id"] == 1].copy()
    non_monotonic.loc[non_monotonic.index[5], "cycle"] = 2
    with pytest.raises(ValueError):
        validate_frame(non_monotonic, "non_monotonic")

    wrong_columns = train.drop(columns=["s_21"])
    with pytest.raises(ValueError):
        validate_frame(wrong_columns, "missing_column")


def test_constant_sensors_present_in_fd001_raw(root):
    train = parse_cmapss(root / "data" / "raw" / "train_FD001.txt")
    stds = train[SENSOR_KEYS].std(ddof=0)
    constant = sorted(s for s in SENSOR_KEYS if stds[s] < 1e-9)
    assert constant == ["s_1", "s_10", "s_16", "s_18", "s_19", "s_5"]
    assert isinstance(train, pd.DataFrame)
