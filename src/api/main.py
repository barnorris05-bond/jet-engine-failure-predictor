"""FastAPI application: artifact loading, CORS hardening, prediction and SHAP endpoints.

Environment variables:
  MODEL_DIR          path to models/ (default: <repo>/models)
  REPORTS_DIR        path to outputs/reports/ (default: <repo>/outputs/reports)
  DATA_DIR           path to data/processed/ (default: <repo>/data/processed)
  CORS_ORIGINS       comma-separated explicit origins (whitespace/trailing slashes stripped)
  CORS_ORIGIN_REGEX  default ^https://.*\\.vercel\\.app$
"""

from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

import joblib
import numpy as np
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from src.api.schemas import (
    Driver,
    EngineListResponse,
    ExplainRequest,
    ExplainResponse,
    HealthResponse,
    ModelComparisonRow,
    ModelMetricsResponse,
    PredictRequest,
    PredictResponse,
    SampleEngineResponse,
    SensorImportanceItem,
    ShapContribution,
)
from src.explain import aggregate_sensor_contributions
from src.utils import SETTING_KEYS, read_json, risk_tier

logger = logging.getLogger("jet_engine.api")
ROOT = Path(__file__).resolve().parents[2]

DEFAULT_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:3001",
    "http://127.0.0.1:3001",
]


def _clean_env(raw: str | None) -> str:
    """Strip whitespace, wrapping quotes and trailing slashes from an env value."""
    if not raw:
        return ""
    value = raw.strip()
    while len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
        value = value[1:-1].strip()
    return value.strip()


def _parse_origins(raw: str | None) -> list[str]:
    value = _clean_env(raw)
    if not value:
        return []
    return [item.strip().rstrip("/") for item in value.split(",") if item.strip()]


def _dir_from_env(name: str, default: Path) -> Path:
    value = os.getenv(name)
    if value:
        return Path(value).expanduser()
    return default


def load_artifacts() -> dict:
    """Load serialized model artifacts. Individual failures are recorded, not fatal."""
    model_dir = _dir_from_env("MODEL_DIR", ROOT / "models")
    reports_dir = _dir_from_env("REPORTS_DIR", ROOT / "outputs" / "reports")
    data_dir = _dir_from_env("DATA_DIR", ROOT / "data" / "processed")
    artifacts: dict = {
        "model_dir": model_dir,
        "reports_dir": reports_dir,
        "data_dir": data_dir,
        "model": None,
        "pipeline": None,
        "explainer": None,
        "metadata": None,
        "conformal": None,
        "evaluation": None,
        "comparison": None,
        "shap": None,
        "trajectories": None,
        "errors": [],
    }

    def _load_joblib(key: str, filename: str) -> None:
        path = model_dir / filename
        try:
            artifacts[key] = joblib.load(path)
        except Exception as exc:  # pragma: no cover - depends on deployment state
            artifacts["errors"].append(f"{filename}: {type(exc).__name__}: {exc}")

    def _load_json(key: str, base: Path, filename: str) -> None:
        path = base / filename
        try:
            artifacts[key] = read_json(path)
        except Exception as exc:  # pragma: no cover - depends on deployment state
            artifacts["errors"].append(f"{filename}: {type(exc).__name__}: {exc}")

    _load_joblib("model", "best_model.joblib")
    _load_joblib("pipeline", "preprocessor.joblib")
    _load_joblib("explainer", "shap_explainer.joblib")
    _load_json("metadata", model_dir, "model_metadata.json")
    _load_json("conformal", model_dir, "conformal_bounds.json")
    _load_json("evaluation", reports_dir, "evaluation_metrics.json")
    _load_json("comparison", reports_dir, "model_comparison.json")
    _load_json("shap", reports_dir, "shap_global_importance.json")
    subset = (artifacts["metadata"] or {}).get("dataset_subset", "FD001")
    _load_json("trajectories", data_dir, f"{subset}_test_trajectories.json")
    if artifacts["errors"]:
        logger.warning("Artifact loading issues: %s", "; ".join(artifacts["errors"]))
    return artifacts


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.artifacts = load_artifacts()
    yield


app = FastAPI(
    title="Jet Engine Failure Predictor API",
    version="1.0.0",
    description=(
        "Remaining Useful Life (RUL) forecasting for NASA C-MAPSS turbofan engines. "
        "Zero-leakage grouped validation, asymmetric NASA PHM08 scoring and TreeSHAP attributions."
    ),
    lifespan=lifespan,
)

_origins = _parse_origins(os.getenv("CORS_ORIGINS")) or DEFAULT_ORIGINS
_origin_regex = _clean_env(os.getenv("CORS_ORIGIN_REGEX")) or r"^https://.*\.vercel\.app$"
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_origin_regex=_origin_regex,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    max_age=3600,
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={
            "detail": "Internal server error",
            "error": type(exc).__name__,
            "path": request.url.path,
        },
    )


def _state(request: Request) -> dict:
    return request.app.state.artifacts


def _require_model(state: dict) -> None:
    if state.get("model") is None or state.get("pipeline") is None or state.get("metadata") is None:
        raise HTTPException(status_code=503, detail="Model artifacts are not loaded")


def _build_features(payload: PredictRequest, state: dict):
    metadata = state["metadata"]
    supported_subset = metadata.get("dataset_subset", "FD001")
    if payload.subset != supported_subset:
        raise HTTPException(
            status_code=422,
            detail=(
                f"The live model is trained on {supported_subset}; subset '{payload.subset}' is not "
                "supported by this deployment."
            ),
        )
    settings = {key: float(getattr(payload, key)) for key in SETTING_KEYS}
    history = None
    if payload.history:
        prior = [item for item in payload.history if item.cycle < payload.cycle]
        if prior:
            history = [
                {
                    "cycle": item.cycle,
                    **{
                        key: float(getattr(item, key) if getattr(item, key) is not None else settings[key])
                        for key in SETTING_KEYS
                    },
                    "sensors": item.sensors,
                }
                for item in prior
            ]
    X = state["pipeline"].transform_snapshot(
        payload.sensors,
        settings=settings,
        history=history,
        cycle=payload.cycle,
    )
    mode = "trajectory" if history else "snapshot"
    return X, mode


def _score(payload: PredictRequest, state: dict) -> dict:
    _require_model(state)
    metadata = state["metadata"]
    model = state["model"]
    X, mode = _build_features(payload, state)
    rul_cap = float(metadata.get("rul_cap", 125))
    raw_pred = float(np.asarray(model.predict(X)).ravel()[0])
    predicted = float(np.clip(raw_pred, 0.0, rul_cap))
    q90 = float((state.get("conformal") or {}).get("q90", 0.0))
    lower = float(np.clip(predicted - q90, 0.0, rul_cap))
    upper = float(np.clip(predicted + q90, 0.0, rul_cap))

    explainer = state.get("explainer")
    feature_names = metadata["feature_names"]
    if explainer is not None:
        sv, base = explainer.shap_values(model, X)
        shap_row = np.asarray(sv, dtype=float)[0]
        base_value = float(base)
    else:  # pragma: no cover - only when explainer artifact is missing
        shap_row = np.zeros(len(feature_names), dtype=float)
        base_value = 0.0
    contributions = aggregate_sensor_contributions(shap_row, feature_names, raw_values=payload.sensors)
    return {
        "predicted_rul": round(predicted, 2),
        "rul_lower_90": round(lower, 2),
        "rul_upper_90": round(upper, 2),
        "mode": mode,
        "q90": q90,
        "base_value": round(base_value, 4),
        "contributions": contributions,
        "raw_prediction": raw_pred,
    }


@app.get("/", tags=["meta"])
async def root() -> dict:
    return {
        "service": "Jet Engine Failure Predictor API",
        "version": "1.0.0",
        "docs": "/docs",
        "endpoints": [
            "GET /health",
            "GET /model/metrics",
            "POST /predict",
            "POST /explain",
            "GET /engines",
            "GET /engines/sample/{engine_id}",
        ],
    }


@app.get("/health", response_model=HealthResponse, tags=["meta"])
async def health(request: Request) -> HealthResponse:
    state = _state(request)
    metadata = state.get("metadata") or {}
    loaded = bool(state.get("model") is not None and state.get("pipeline") is not None and metadata)
    return HealthResponse(
        status="ok" if loaded else "degraded",
        model_loaded=loaded,
        model_name=metadata.get("model_name", "unavailable"),
        model_display_name=metadata.get("model_display_name"),
        dataset_subset=metadata.get("dataset_subset", "FD001"),
        rul_cap=int(metadata.get("rul_cap", 125)),
        model_version=metadata.get("model_version"),
        n_features=metadata.get("n_features"),
    )


@app.get("/model/metrics", response_model=ModelMetricsResponse, tags=["model"])
async def model_metrics(request: Request) -> ModelMetricsResponse:
    state = _state(request)
    evaluation = state.get("evaluation")
    metadata = state.get("metadata") or {}
    if evaluation is None:
        raise HTTPException(status_code=503, detail="Evaluation metrics are not loaded")
    comparison_models = (state.get("comparison") or {}).get("models", [])
    comparison_rows = [
        ModelComparisonRow(
            model=row["model"],
            display_name=row.get("display_name", row["model"]),
            cv_rmse=row["cv_rmse"],
            cv_mae=row.get("cv_mae"),
            holdout_rmse=row["holdout_rmse"],
            holdout_mae=row["holdout_mae"],
            holdout_r2=row["holdout_r2"],
            nasa_score=row["nasa_score"],
            late_rate=row["late_rate"],
            is_selected=bool(row.get("is_selected", False)),
        )
        for row in comparison_models
    ]
    shap_items = (state.get("shap") or {}).get("sensor_importance", [])
    sensor_importance = [
        SensorImportanceItem(
            sensor_key=item["sensor_key"],
            label=item.get("label", item["sensor_key"]),
            name=item.get("name", item.get("label", item["sensor_key"])),
            subsystem=item.get("subsystem", "Unknown"),
            group=item.get("group"),
            mean_abs_shap=item["mean_abs_shap"],
            share=item["share"],
        )
        for item in shap_items
    ]
    return ModelMetricsResponse(
        subset=evaluation.get("subset", metadata.get("dataset_subset", "FD001")),
        model_name=evaluation.get("model_name", metadata.get("model_name", "unknown")),
        model_display_name=evaluation.get("model_display_name", metadata.get("model_display_name", "unknown")),
        model_version=evaluation.get("model_version", metadata.get("model_version", "unknown")),
        rul_cap=int(evaluation.get("rul_cap", metadata.get("rul_cap", 125))),
        holdout_rmse=evaluation["holdout_rmse"],
        holdout_mae=evaluation["holdout_mae"],
        holdout_r2=evaluation["holdout_r2"],
        nasa_score=evaluation["nasa_score"],
        late_rate=evaluation["late_rate"],
        late_threshold_cycles=evaluation.get("late_threshold_cycles", 10.0),
        conformal_q90=evaluation.get("conformal_q90", float((state.get("conformal") or {}).get("q90", 0.0))),
        target_coverage=evaluation.get("target_coverage", 0.90),
        interval_coverage=evaluation.get("interval_coverage", 0.0),
        mean_interval_width=evaluation.get("mean_interval_width", 0.0),
        n_test_engines=evaluation.get("n_test_engines", 0),
        early_predictions=evaluation.get("early_predictions", 0),
        late_predictions=evaluation.get("late_predictions", 0),
        late_over_threshold=evaluation.get("late_over_threshold", 0),
        tier_confusion=evaluation.get("tier_confusion", {}),
        model_comparison=comparison_rows,
        sensor_importance=sensor_importance,
        trained_at=evaluation.get("trained_at", metadata.get("trained_at")),
        git_sha=evaluation.get("git_sha", metadata.get("git_sha")),
    )


@app.post("/predict", response_model=PredictResponse, tags=["inference"])
async def predict(payload: PredictRequest, request: Request) -> PredictResponse:
    state = _state(request)
    scored = _score(payload, state)
    metadata = state["metadata"]
    thresholds = metadata.get("alert_thresholds", {"nominal_above": 60, "critical_at_or_below": 25})
    tier = risk_tier(scored["predicted_rul"], thresholds)
    top_drivers = [
        Driver(
            sensor_key=c["sensor_key"],
            label=c["label"],
            name=c["name"],
            subsystem=c["subsystem"],
            shap_delta=c["shap_delta"],
            direction=c["direction"],
        )
        for c in scored["contributions"][:3]
    ]
    note = (
        "Rolling features computed from causal telemetry history supplied with the request."
        if scored["mode"] == "trajectory"
        else "Single-cycle snapshot: rolling windows collapse to the current reading."
    )
    return PredictResponse(
        subset=payload.subset,
        cycle=payload.cycle,
        predicted_rul=scored["predicted_rul"],
        rul_lower_90=scored["rul_lower_90"],
        rul_upper_90=scored["rul_upper_90"],
        risk_tier=tier["risk_tier"],
        tier_label=tier["tier_label"],
        top_drivers=top_drivers,
        model_name=metadata.get("model_name", "unknown"),
        model_version=metadata.get("model_version", "unknown"),
        conformal_q90=round(scored["q90"], 4),
        input_mode=scored["mode"],
        note=note,
    )


@app.post("/explain", response_model=ExplainResponse, tags=["inference"])
async def explain(payload: ExplainRequest, request: Request) -> ExplainResponse:
    state = _state(request)
    scored = _score(payload, state)
    metadata = state["metadata"]
    contributions = [
        ShapContribution(
            sensor_key=c["sensor_key"],
            feature=c["feature"],
            label=c["label"],
            name=c["name"],
            subsystem=c["subsystem"],
            group=c["group"],
            units=c["units"],
            value=c["value"],
            shap_delta=c["shap_delta"],
            direction=c["direction"],
        )
        for c in scored["contributions"]
    ]
    return ExplainResponse(
        subset=payload.subset,
        base_value=scored["base_value"],
        predicted_rul=scored["predicted_rul"],
        contributions=contributions,
        model_name=metadata.get("model_name", "unknown"),
        model_version=metadata.get("model_version", "unknown"),
        input_mode=scored["mode"],
    )


@app.get("/engines", response_model=EngineListResponse, tags=["engines"])
async def list_engines(request: Request) -> EngineListResponse:
    state = _state(request)
    trajectories = state.get("trajectories")
    if not trajectories:
        raise HTTPException(status_code=503, detail="Sample engine trajectories are not loaded")
    engines = sorted(int(key) for key in trajectories.get("engines", {}).keys())
    return EngineListResponse(subset=trajectories.get("subset", "FD001"), engines=engines)


@app.get("/engines/sample/{engine_id}", response_model=SampleEngineResponse, tags=["engines"])
async def sample_engine(engine_id: int, request: Request) -> SampleEngineResponse:
    state = _state(request)
    trajectories = state.get("trajectories")
    if not trajectories:
        raise HTTPException(status_code=503, detail="Sample engine trajectories are not loaded")
    engines = trajectories.get("engines", {})
    record = engines.get(str(engine_id))
    if record is None:
        raise HTTPException(
            status_code=404,
            detail=f"Engine {engine_id} not found in sample trajectories (expected 1..{len(engines)})",
        )
    return SampleEngineResponse(
        subset=trajectories.get("subset", "FD001"),
        unit_id=int(record["unit_id"]),
        final_cycle=int(record["final_cycle"]),
        true_rul_at_end=float(record["true_rul_at_end"]),
        cycles=record["cycles"],
        sensor_series=record["sensor_series"],
        settings=record["settings"],
    )
