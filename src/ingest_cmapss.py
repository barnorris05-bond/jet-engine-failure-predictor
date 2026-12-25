"""Download, validate and parse the NASA C-MAPSS turbofan dataset.

Raw files are space-delimited with no header and 26 columns:
unit_id, cycle, setting_1..3, s_1..s_21.
"""

from __future__ import annotations

import argparse
import urllib.request
from pathlib import Path

import numpy as np
import pandas as pd

from src.utils import RAW_COLUMNS, ROOT, SENSOR_KEYS, SETTING_KEYS

RAW_DIR = ROOT / "data" / "raw"
PROCESSED_DIR = ROOT / "data" / "processed"

# Public GitHub mirror of the original NASA C-MAPSS distribution (CMAPSSData/).
MIRROR_BASE = "https://raw.githubusercontent.com/DemetraAS/C-MAPSS/main"

FILE_STEMS = {
    "FD001": ["train_FD001", "test_FD001", "RUL_FD001"],
    "FD002": ["train_FD002", "test_FD002", "RUL_FD002"],
    "FD003": ["train_FD003", "test_FD003", "RUL_FD003"],
    "FD004": ["train_FD004", "test_FD004", "RUL_FD004"],
}

ALL_FILES = [stem for stems in FILE_STEMS.values() for stem in stems]


def _download(url: str, dest: Path, timeout: int = 90) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    with urllib.request.urlopen(url, timeout=timeout) as resp, open(tmp, "wb") as fh:
        fh.write(resp.read())
    tmp.replace(dest)


def ensure_raw_data(subset: str, raw_dir: str | Path = RAW_DIR, force: bool = False) -> dict[str, Path]:
    """Ensure the three raw files for a subset exist locally; download missing ones."""
    raw_dir = Path(raw_dir)
    paths: dict[str, Path] = {}
    for stem in FILE_STEMS[subset]:
        dest = raw_dir / f"{stem}.txt"
        if force or not dest.exists() or dest.stat().st_size < 64:
            _download(f"{MIRROR_BASE}/{stem}.txt", dest)
        paths[stem] = dest
    return paths


def parse_cmapss(path: str | Path) -> pd.DataFrame:
    """Parse a single C-MAPSS space-delimited text file into a typed DataFrame."""
    path = Path(path)
    df = pd.read_csv(path, sep=r"\s+", header=None, names=RAW_COLUMNS, engine="c")
    if df.shape[1] > len(RAW_COLUMNS):
        df = df.iloc[:, : len(RAW_COLUMNS)]
        df.columns = RAW_COLUMNS
    if list(df.columns) != RAW_COLUMNS:
        raise ValueError(f"{path.name}: expected columns {RAW_COLUMNS}, got {list(df.columns)}")
    if df.isna().any().any():
        raise ValueError(f"{path.name}: parsed file contains missing values")
    df["unit_id"] = df["unit_id"].astype(int)
    df["cycle"] = df["cycle"].astype(int)
    numeric_cols = SETTING_KEYS + SENSOR_KEYS
    df[numeric_cols] = df[numeric_cols].astype(float)
    return df


def validate_frame(df: pd.DataFrame, name: str = "frame") -> dict:
    """Validate schema, completeness and per-engine monotonic cycles."""
    missing = [c for c in RAW_COLUMNS if c not in df.columns]
    if missing:
        raise ValueError(f"{name}: missing columns {missing}")
    if df.shape[1] != len(RAW_COLUMNS) and not set(RAW_COLUMNS).issubset(df.columns):
        raise ValueError(f"{name}: expected {len(RAW_COLUMNS)} columns, got {df.shape[1]}")
    if df[RAW_COLUMNS].isna().any().any():
        raise ValueError(f"{name}: contains NaN values")
    if (df["cycle"] <= 0).any():
        raise ValueError(f"{name}: cycle must be positive")
    for unit, grp in df.groupby("unit_id", sort=False):
        cycles = grp["cycle"].to_numpy()
        if np.any(np.diff(cycles) <= 0):
            raise ValueError(f"{name}: cycles not strictly monotonic for unit {unit}")
        if cycles[0] != 1:
            raise ValueError(f"{name}: unit {unit} does not start at cycle 1")
        if not np.array_equal(cycles, np.arange(1, len(cycles) + 1)):
            raise ValueError(f"{name}: unit {unit} has non-contiguous cycles")
    return {
        "rows": int(len(df)),
        "units": int(df["unit_id"].nunique()),
        "min_cycle": int(df["cycle"].min()),
        "max_cycle": int(df["cycle"].max()),
        "columns": len(RAW_COLUMNS),
    }


def _read_rul(path: str | Path) -> pd.DataFrame:
    rul = pd.read_csv(path, sep=r"\s+", header=None, names=["true_rul"], engine="c")
    rul = rul.dropna(axis=1, how="all")
    if rul.shape[1] != 1:
        raise ValueError(f"{path.name}: RUL file must have a single column")
    rul["true_rul"] = rul["true_rul"].astype(float)
    rul["unit_id"] = np.arange(1, len(rul) + 1)
    if rul["true_rul"].lt(0).any():
        raise ValueError(f"{path.name}: negative RUL values")
    return rul[["unit_id", "true_rul"]]


def load_train(subset: str, raw_dir: str | Path = RAW_DIR) -> pd.DataFrame:
    """Load the run-to-failure training trajectories with true (uncapped) RUL."""
    path = Path(raw_dir) / f"train_{subset}.txt"
    if not path.exists():
        ensure_raw_data(subset, raw_dir)
    df = parse_cmapss(path)
    validate_frame(df, path.name)
    max_cycle = df.groupby("unit_id")["cycle"].transform("max")
    df["rul"] = (max_cycle - df["cycle"]).astype(float)
    return df


def load_test(subset: str, raw_dir: str | Path = RAW_DIR) -> pd.DataFrame:
    """Load the right-censored test trajectories (each unit stops before failure)."""
    path = Path(raw_dir) / f"test_{subset}.txt"
    if not path.exists():
        ensure_raw_data(subset, raw_dir)
    df = parse_cmapss(path)
    validate_frame(df, path.name)
    return df


def load_test_rul(subset: str, raw_dir: str | Path = RAW_DIR) -> pd.DataFrame:
    """Load the official ground-truth RUL at the final observed cycle of each test engine."""
    path = Path(raw_dir) / f"RUL_{subset}.txt"
    if not path.exists():
        ensure_raw_data(subset, raw_dir)
    rul = _read_rul(path)
    test_units = parse_cmapss(Path(raw_dir) / f"test_{subset}.txt")["unit_id"].nunique()
    if len(rul) != test_units:
        raise ValueError(f"RUL_{subset}.txt has {len(rul)} rows but test_{subset}.txt has {test_units} engines")
    return rul


def ingest_subset(subset: str, raw_dir: str | Path = RAW_DIR, processed_dir: str | Path = PROCESSED_DIR,
                  force: bool = False) -> dict:
    """Download (if needed), validate and write cleaned train/test parquet tables."""
    ensure_raw_data(subset, raw_dir, force=force)
    train = load_train(subset, raw_dir)
    test = load_test(subset, raw_dir)
    rul = load_test_rul(subset, raw_dir)
    processed_dir = Path(processed_dir)
    processed_dir.mkdir(parents=True, exist_ok=True)
    train.to_parquet(processed_dir / f"{subset}_train_clean.parquet", index=False)
    test.to_parquet(processed_dir / f"{subset}_test_clean.parquet", index=False)
    return {
        "subset": subset,
        "train": validate_frame(train, f"train_{subset}"),
        "test": validate_frame(test, f"test_{subset}"),
        "test_rul_min": float(rul["true_rul"].min()),
        "test_rul_max": float(rul["true_rul"].max()),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Ingest NASA C-MAPSS raw files.")
    parser.add_argument("--subsets", nargs="+", default=["FD001", "FD002", "FD003", "FD004"])
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    for subset in args.subsets:
        summary = ingest_subset(subset, force=args.force)
        print(f"[ingest] {subset}: train={summary['train']} test={summary['test']}")


if __name__ == "__main__":
    main()
