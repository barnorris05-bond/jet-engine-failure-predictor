"""Pydantic v2 request/response models and physical-range validators."""

from __future__ import annotations

import math
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from src.utils import (
    INFORMATIVE_SENSORS,
    SENSOR_KEYS,
    SENSOR_RANGES,
    SETTING_KEYS,
    SETTING_RANGES,
)

SubsetName = Literal["FD001", "FD002", "FD003", "FD004"]
RiskTierName = Literal["nominal", "watchlist", "critical"]
Direction = Literal["risk", "healthy"]


def _validate_sensor_map(values: dict[str, float], *, require_informative: bool) -> dict[str, float]:
    if not isinstance(values, dict):
        raise ValueError("sensors must be an object mapping sensor keys to numeric readings")
    unknown = sorted(k for k in values if k not in SENSOR_KEYS)
    if unknown:
        raise ValueError(f"Unknown sensor keys: {unknown}. Allowed keys: {SENSOR_KEYS}")
    if require_informative:
        missing = [k for k in INFORMATIVE_SENSORS if k not in values]
        if missing:
            raise ValueError(f"Missing required informative sensor channels: {missing}")
    cleaned: dict[str, float] = {}
    for key, raw in values.items():
        try:
            value = float(raw)
        except (TypeError, ValueError):
            raise ValueError(f"Sensor '{key}' must be numeric") from None
        if not math.isfinite(value):
            raise ValueError(f"Sensor '{key}' must be a finite number")
        lo, hi = SENSOR_RANGES[key]
        if not (lo <= value <= hi):
            raise ValueError(f"Sensor '{key}' value {value} is outside the physical range [{lo}, {hi}]")
        cleaned[key] = value
    return cleaned


class HistoryCycle(BaseModel):
    """One prior cycle of causal telemetry used to compute rolling features."""

    model_config = ConfigDict(extra="ignore")

    cycle: int = Field(ge=1, le=2000)
    setting_1: float | None = None
    setting_2: float | None = None
    setting_3: float | None = None
    sensors: dict[str, float]

    @field_validator("sensors")
    @classmethod
    def check_history_sensors(cls, value: dict[str, float]) -> dict[str, float]:
        return _validate_sensor_map(value, require_informative=False)

    @field_validator("setting_1", "setting_2", "setting_3")
    @classmethod
    def check_history_settings(cls, value: float | None, info) -> float | None:
        if value is None:
            return None
        if not math.isfinite(value):
            raise ValueError(f"{info.field_name} must be finite")
        lo, hi = SETTING_RANGES[info.field_name]
        if not (lo <= value <= hi):
            raise ValueError(f"{info.field_name} value {value} is outside [{lo}, {hi}]")
        return value


class PredictRequest(BaseModel):
    """Single-engine telemetry snapshot (optionally with causal history) for a RUL forecast."""

    model_config = ConfigDict(
        extra="ignore",
        json_schema_extra={
            "example": {
                "subset": "FD001",
                "cycle": 162,
                "setting_1": 0.0005,
                "setting_2": 0.0002,
                "setting_3": 100.0,
                "sensors": {
                    "s_2": 643.12,
                    "s_3": 1594.80,
                    "s_4": 1418.45,
                    "s_7": 552.10,
                    "s_8": 2388.18,
                    "s_9": 9062.40,
                    "s_11": 47.92,
                    "s_12": 520.31,
                    "s_13": 2388.17,
                    "s_14": 8141.20,
                    "s_15": 8.4810,
                    "s_17": 395.0,
                    "s_20": 38.62,
                    "s_21": 23.185,
                },
            }
        },
    )

    subset: SubsetName = "FD001"
    cycle: int = Field(default=1, ge=1, le=2000, description="Current flight cycle of the engine")
    setting_1: float = Field(default=0.0, description="Operational setting 1 (altitude / regime)")
    setting_2: float = Field(default=0.0, description="Operational setting 2 (Mach / regime)")
    setting_3: float = Field(default=100.0, description="Operational setting 3 (TRA / regime)")
    sensors: dict[str, float] = Field(description="Sensor readings keyed by raw C-MAPSS sensor code (s_2..s_21)")
    history: list[HistoryCycle] | None = Field(
        default=None,
        max_length=60,
        description="Optional causal telemetry history (oldest first) from the same engine",
    )

    @field_validator("setting_1", "setting_2", "setting_3")
    @classmethod
    def check_settings(cls, value: float, info) -> float:
        if not math.isfinite(value):
            raise ValueError(f"{info.field_name} must be finite")
        lo, hi = SETTING_RANGES[info.field_name]
        if not (lo <= value <= hi):
            raise ValueError(f"{info.field_name} value {value} is outside [{lo}, {hi}]")
        return value

    @field_validator("sensors")
    @classmethod
    def check_sensors(cls, value: dict[str, float]) -> dict[str, float]:
        return _validate_sensor_map(value, require_informative=True)


class ExplainRequest(PredictRequest):
    """Same payload contract as /predict; returns the full TreeSHAP decomposition."""


class HealthResponse(BaseModel):
    status: str
    model_loaded: bool
    model_name: str
    model_display_name: str | None = None
    dataset_subset: str
    rul_cap: int
    model_version: str | None = None
    n_features: int | None = None


class ModelComparisonRow(BaseModel):
    model: str
    display_name: str
    cv_rmse: float
    cv_mae: float | None = None
    holdout_rmse: float
    holdout_mae: float
    holdout_r2: float
    nasa_score: float
    late_rate: float
    is_selected: bool = False


class SensorImportanceItem(BaseModel):
    sensor_key: str
    label: str
    name: str
    subsystem: str
    group: str | None = None
    mean_abs_shap: float
    share: float


class ModelMetricsResponse(BaseModel):
    subset: str
    model_name: str
    model_display_name: str
    model_version: str
    rul_cap: int
    holdout_rmse: float
    holdout_mae: float
    holdout_r2: float
    nasa_score: float
    late_rate: float
    late_threshold_cycles: float
    conformal_q90: float
    target_coverage: float
    interval_coverage: float
    mean_interval_width: float
    n_test_engines: int
    early_predictions: int
    late_predictions: int
    late_over_threshold: int
    tier_confusion: dict[str, dict[str, int]]
    model_comparison: list[ModelComparisonRow]
    sensor_importance: list[SensorImportanceItem]
    trained_at: str | None = None
    git_sha: str | None = None


class Driver(BaseModel):
    sensor_key: str
    label: str
    name: str
    subsystem: str
    shap_delta: float
    direction: Direction


class PredictResponse(BaseModel):
    subset: str
    cycle: int
    predicted_rul: float
    rul_lower_90: float
    rul_upper_90: float
    risk_tier: RiskTierName
    tier_label: str
    top_drivers: list[Driver]
    model_name: str
    model_version: str
    conformal_q90: float
    input_mode: Literal["snapshot", "trajectory"]
    note: str | None = None


class ShapContribution(BaseModel):
    sensor_key: str
    feature: str
    label: str
    name: str
    subsystem: str
    group: str
    units: str
    value: float | None = None
    shap_delta: float
    direction: Direction


class ExplainResponse(BaseModel):
    subset: str
    base_value: float
    predicted_rul: float
    contributions: list[ShapContribution]
    model_name: str
    model_version: str
    input_mode: Literal["snapshot", "trajectory"]


class SampleEngineResponse(BaseModel):
    subset: str
    unit_id: int
    final_cycle: int
    true_rul_at_end: float
    cycles: list[int]
    sensor_series: dict[str, list[float]]
    settings: dict[str, list[float]]


class EngineListResponse(BaseModel):
    subset: str
    engines: list[int]


MAX_SETTING_DEFAULTS = {k: 0.0 for k in SETTING_KEYS}
del MAX_SETTING_DEFAULTS
