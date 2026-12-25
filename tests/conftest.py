"""Shared pytest fixtures for the Jet Engine Failure Predictor test suite."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.api.main import app  # noqa: E402
from src.utils import load_config, read_json  # noqa: E402


@pytest.fixture(scope="session")
def root() -> Path:
    return ROOT


@pytest.fixture(scope="session")
def cfg() -> dict:
    return load_config()


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="session")
def artifacts(client) -> dict:
    return client.app.state.artifacts


@pytest.fixture(scope="session")
def metadata(root) -> dict:
    return read_json(root / "models" / "model_metadata.json")


@pytest.fixture(scope="session")
def evaluation_metrics(root) -> dict:
    return read_json(root / "outputs" / "reports" / "evaluation_metrics.json")


@pytest.fixture(scope="session")
def nominal_sensors() -> dict:
    """Realistic sea-level healthy snapshot (FD001 first-10-cycle averages, rounded)."""
    return {
        "s_2": 642.37,
        "s_3": 1586.80,
        "s_4": 1402.65,
        "s_7": 553.96,
        "s_8": 2388.06,
        "s_9": 9055.99,
        "s_11": 47.35,
        "s_12": 521.92,
        "s_13": 2388.06,
        "s_14": 8137.33,
        "s_15": 8.4180,
        "s_17": 392.25,
        "s_20": 38.9355,
        "s_21": 23.3621,
    }


@pytest.fixture(scope="session")
def critical_sensors() -> dict:
    """Realistic degraded snapshot (FD001 late-life averages at RUL 5-12)."""
    return {
        "s_2": 643.50,
        "s_3": 1600.20,
        "s_4": 1425.06,
        "s_7": 551.82,
        "s_8": 2388.20,
        "s_9": 9091.75,
        "s_11": 48.04,
        "s_12": 520.11,
        "s_13": 2388.20,
        "s_14": 8162.41,
        "s_15": 8.5073,
        "s_17": 395.76,
        "s_20": 38.5097,
        "s_21": 23.1037,
    }


@pytest.fixture(scope="session")
def nominal_payload(nominal_sensors) -> dict:
    return {
        "subset": "FD001",
        "cycle": 10,
        "setting_1": 0.0005,
        "setting_2": 0.0002,
        "setting_3": 100.0,
        "sensors": nominal_sensors,
    }


@pytest.fixture(scope="session")
def critical_payload(critical_sensors) -> dict:
    return {
        "subset": "FD001",
        "cycle": 162,
        "setting_1": 0.0005,
        "setting_2": 0.0002,
        "setting_3": 100.0,
        "sensors": critical_sensors,
    }
