"""Zero-leakage splits: group strictly by engine unit_id (GroupKFold / StratifiedGroupKFold).

Every flight cycle of a given engine lives in exactly one fold. The official NASA hold-out
test set is never used for fitting, tuning, or calibration.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from sklearn.model_selection import GroupKFold, StratifiedGroupKFold


class LeakageError(AssertionError):
    """Raised when engine unit_ids appear in more than one partition."""


def assert_no_unit_overlap(named_frames: dict[str, pd.DataFrame]) -> None:
    """Assert that no unit_id appears in more than one named partition."""
    seen: dict[int, str] = {}
    for name, frame in named_frames.items():
        for unit in set(int(u) for u in frame["unit_id"].unique()):
            if unit in seen and seen[unit] != name:
                raise LeakageError(f"unit_id {unit} appears in both '{seen[unit]}' and '{name}'")
            seen[unit] = name


def assert_disjoint_holdout(train_df: pd.DataFrame, test_df: pd.DataFrame) -> None:
    """Assert the hold-out test engines are namespaced away from training engines.

    C-MAPSS numbering restarts at 1 for the test set, so partitions are compared by
    (split, unit_id) keys; the hold-out test engines never enter train/validation.
    """
    train_keys = {("train", int(u)) for u in train_df["unit_id"].unique()}
    test_keys = {("test", int(u)) for u in test_df["unit_id"].unique()}
    if train_keys & test_keys:
        raise LeakageError(f"hold-out test units overlap training units: {sorted(train_keys & test_keys)}")


def binned_rul_labels(rul: pd.Series, n_bins: int = 5) -> np.ndarray:
    """Bin RUL into coarse stratification labels for StratifiedGroupKFold."""
    values = np.asarray(rul, dtype=float)
    bins = np.linspace(0, float(values.max()) + 1e-6, n_bins + 1)
    labels = np.clip(np.digitize(values, bins[1:-1]), 0, n_bins - 1)
    return labels


def build_group_folds(
    df: pd.DataFrame,
    n_splits: int = 5,
    seed: int = 42,
    target_col: str = "rul_capped",
) -> list[tuple[np.ndarray, np.ndarray]]:
    """Build StratifiedGroupKFold folds on binned RUL with strict unit_id separation."""
    if target_col not in df.columns:
        raise KeyError(f"target column '{target_col}' not in dataframe")
    groups = df["unit_id"].to_numpy()
    labels = binned_rul_labels(df[target_col], n_bins=n_splits)
    X_dummy = np.zeros(len(df), dtype=float)
    splitter = StratifiedGroupKFold(n_splits=n_splits, shuffle=True, random_state=seed)
    folds: list[tuple[np.ndarray, np.ndarray]] = []
    for fold_idx, (train_idx, val_idx) in enumerate(splitter.split(X_dummy, labels, groups)):
        train_units = set(df.iloc[train_idx]["unit_id"].unique())
        val_units = set(df.iloc[val_idx]["unit_id"].unique())
        overlap = train_units & val_units
        if overlap:
            raise LeakageError(f"fold {fold_idx}: unit_id overlap {sorted(overlap)}")
        if len(val_units) == 0 or len(train_units) == 0:
            raise LeakageError(f"fold {fold_idx}: empty partition")
        folds.append((train_idx, val_idx))
    return folds


def fold_summary(df: pd.DataFrame, folds: list[tuple[np.ndarray, np.ndarray]]) -> list[dict[str, Any]]:
    """Describe each fold with engine ids for the split audit artifact."""
    summary = []
    for fold_idx, (train_idx, val_idx) in enumerate(folds):
        train_units = sorted(int(u) for u in df.iloc[train_idx]["unit_id"].unique())
        val_units = sorted(int(u) for u in df.iloc[val_idx]["unit_id"].unique())
        summary.append(
            {
                "fold": fold_idx,
                "n_train_engines": len(train_units),
                "n_val_engines": len(val_units),
                "n_train_rows": int(len(train_idx)),
                "n_val_rows": int(len(val_idx)),
                "val_unit_ids": val_units,
                "train_unit_ids": train_units,
            }
        )
    return summary


def split_train_frames(df: pd.DataFrame, folds: list[tuple[np.ndarray, np.ndarray]]):
    """Yield (fold_idx, train_df, val_df) copies for convenience."""
    for fold_idx, (train_idx, val_idx) in enumerate(folds):
        yield fold_idx, df.iloc[train_idx].copy(), df.iloc[val_idx].copy()


def available_groups(df: pd.DataFrame) -> int:
    """Return the number of unique engine groups."""
    return int(df["unit_id"].nunique())


__all__ = [
    "LeakageError",
    "GroupKFold",
    "StratifiedGroupKFold",
    "assert_no_unit_overlap",
    "assert_disjoint_holdout",
    "binned_rul_labels",
    "build_group_folds",
    "fold_summary",
    "split_train_frames",
    "available_groups",
]
