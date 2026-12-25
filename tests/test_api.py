"""API contract tests: /health, /model/metrics, /predict, /explain, samples, validation, CORS."""

from __future__ import annotations

import copy
import math

import pytest

VERCEL_ORIGIN = "https://jet-engine-failure-predictor.vercel.app"


def _history_payload(client, engine_id: int = 1, history_len: int = 30) -> dict:
    sample = client.get(f"/engines/sample/{engine_id}").json()
    cycles = sample["cycles"]
    idx = len(cycles) - 1
    sensor_keys = list(sample["sensor_series"].keys())
    sensors = {key: sample["sensor_series"][key][idx] for key in sensor_keys}
    history = []
    start = max(0, idx - history_len)
    for j in range(start, idx):
        history.append(
            {
                "cycle": cycles[j],
                "setting_1": sample["settings"]["setting_1"][j],
                "setting_2": sample["settings"]["setting_2"][j],
                "setting_3": sample["settings"]["setting_3"][j],
                "sensors": {key: sample["sensor_series"][key][j] for key in sensor_keys},
            }
        )
    return {
        "subset": "FD001",
        "cycle": cycles[idx],
        "setting_1": sample["settings"]["setting_1"][idx],
        "setting_2": sample["settings"]["setting_2"][idx],
        "setting_3": sample["settings"]["setting_3"][idx],
        "sensors": sensors,
        "history": history,
    }


def test_health_contract(client):
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["model_loaded"] is True
    assert body["dataset_subset"] == "FD001"
    assert body["rul_cap"] == 125
    assert body["model_name"] in {"ridge", "random_forest", "xgboost", "lightgbm"}
    assert body["n_features"] == 112


def test_model_metrics_contract(client, evaluation_metrics):
    response = client.get("/model/metrics")
    assert response.status_code == 200
    body = response.json()
    for key in (
        "holdout_rmse", "holdout_mae", "nasa_score", "late_rate", "conformal_q90",
        "interval_coverage", "model_comparison", "sensor_importance", "rul_cap",
    ):
        assert key in body, f"missing key {key}"
    assert body["holdout_rmse"] == pytest.approx(evaluation_metrics["holdout_rmse"], abs=1e-6)
    assert body["holdout_mae"] == pytest.approx(evaluation_metrics["holdout_mae"], abs=1e-6)
    assert body["nasa_score"] == pytest.approx(evaluation_metrics["nasa_score"], abs=1e-6)
    assert body["late_rate"] == pytest.approx(evaluation_metrics["late_rate"], abs=1e-6)
    assert body["conformal_q90"] == pytest.approx(evaluation_metrics["conformal_q90"], abs=1e-6)
    assert body["n_test_engines"] == 100
    assert len(body["model_comparison"]) == 4
    assert {row["model"] for row in body["model_comparison"]} == {"ridge", "random_forest", "xgboost", "lightgbm"}
    assert len(body["sensor_importance"]) == 14
    assert sum(item["share"] for item in body["sensor_importance"]) == pytest.approx(1.0, abs=1e-2)
    assert body["tier_confusion"]["nominal"]["nominal"] >= 0


def test_predict_nominal_snapshot(client, nominal_payload):
    response = client.post("/predict", json=nominal_payload)
    assert response.status_code == 200, response.text
    body = response.json()
    assert 0.0 <= body["predicted_rul"] <= 125.0
    assert body["rul_lower_90"] <= body["predicted_rul"] <= body["rul_upper_90"]
    assert body["risk_tier"] in {"nominal", "watchlist", "critical"}
    assert body["tier_label"] in {"NOMINAL // FLY", "WATCHLIST // SCHEDULE", "CRITICAL // GROUND"}
    assert len(body["top_drivers"]) == 3
    for driver in body["top_drivers"]:
        assert {"sensor_key", "label", "name", "subsystem", "shap_delta", "direction"} <= set(driver)
    assert body["input_mode"] == "snapshot"
    assert body["subset"] == "FD001"
    assert body["model_version"]


def test_predict_critical_is_lower_than_nominal(client, nominal_payload, critical_payload):
    nominal = client.post("/predict", json=nominal_payload).json()
    critical = client.post("/predict", json=critical_payload).json()
    assert critical["predicted_rul"] < nominal["predicted_rul"], (
        "degraded sensors must reduce predicted RUL"
    )
    assert critical["risk_tier"] in {"watchlist", "critical"}


def test_predict_with_trajectory_history(client):
    payload = _history_payload(client, engine_id=1, history_len=30)
    response = client.post("/predict", json=payload)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["input_mode"] == "trajectory"
    assert 0.0 <= body["predicted_rul"] <= 125.0
    assert body["rul_lower_90"] <= body["predicted_rul"] <= body["rul_upper_90"]


def test_explain_contract_and_additivity(client, nominal_payload, critical_payload):
    response = client.post("/explain", json=critical_payload)
    assert response.status_code == 200, response.text
    body = response.json()
    assert isinstance(body["base_value"], float)
    assert 0.0 <= body["predicted_rul"] <= 125.0
    contributions = body["contributions"]
    assert len(contributions) == 14
    for item in contributions:
        assert {"sensor_key", "feature", "label", "name", "subsystem", "value", "shap_delta", "direction"} <= set(item)
        assert item["direction"] in {"risk", "healthy"}
        assert item["value"] is not None
    deltas = [abs(c["shap_delta"]) for c in contributions]
    assert deltas == sorted(deltas, reverse=True), "contributions must be sorted by |shap_delta|"

    pred = client.post("/predict", json=critical_payload).json()
    assert body["predicted_rul"] == pytest.approx(pred["predicted_rul"], abs=0.02)
    shap_sum = body["base_value"] + sum(c["shap_delta"] for c in contributions)
    # TreeSHAP additive identity holds on the unclipped prediction; clipping only cuts at bounds.
    if 0.0 < body["predicted_rul"] < 125.0:
        assert math.isclose(shap_sum, body["predicted_rul"], abs_tol=0.05)


def test_engines_list_and_sample_trajectories(client):
    listing = client.get("/engines")
    assert listing.status_code == 200
    engines = listing.json()["engines"]
    assert len(engines) == 100
    assert engines[0] == 1 and engines[-1] == 100

    response = client.get("/engines/sample/1")
    assert response.status_code == 200
    body = response.json()
    assert body["unit_id"] == 1
    assert body["subset"] == "FD001"
    assert body["cycles"][0] == 1
    assert body["final_cycle"] == len(body["cycles"])
    assert body["cycles"] == list(range(1, len(body["cycles"]) + 1))
    assert len(body["sensor_series"]) == 14
    for series in body["sensor_series"].values():
        assert len(series) == len(body["cycles"])
    assert body["true_rul_at_end"] > 0
    assert len(body["settings"]["setting_3"]) == len(body["cycles"])

    missing = client.get("/engines/sample/999")
    assert missing.status_code == 404
    non_int = client.get("/engines/sample/abc")
    assert non_int.status_code == 422


@pytest.mark.parametrize(
    "mutate",
    [
        lambda p: p["sensors"].pop("s_11"),
        lambda p: p["sensors"].update({"s_11": 500.0}),
        lambda p: p["sensors"].update({"s_99": 1.0}),
        lambda p: p["sensors"].update({"s_4": "not-a-number"}),
        lambda p: p.update({"cycle": 0}),
        lambda p: p.update({"cycle": -5}),
        lambda p: p.update({"subset": "FD009"}),
        lambda p: p.update({"subset": "FD002"}),
        lambda p: p.update({"setting_3": 9999.0}),
    ],
)
def test_predict_validation_422(client, nominal_payload, mutate):
    payload = copy.deepcopy(nominal_payload)
    mutate(payload)
    response = client.post("/predict", json=payload)
    assert response.status_code == 422, f"expected 422, got {response.status_code}: {response.text}"


def test_predict_rejects_invalid_history(client, nominal_payload):
    payload = copy.deepcopy(nominal_payload)
    payload["history"] = [{"cycle": 1, "sensors": {"s_11": 9999.0}}]
    response = client.post("/predict", json=payload)
    assert response.status_code == 422


def test_cors_preflight_allows_vercel_preview(client):
    response = client.options(
        "/predict",
        headers={
            "Origin": VERCEL_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == VERCEL_ORIGIN
    assert "POST" in response.headers.get("access-control-allow-methods", "")


def test_cors_preflight_allows_localhost(client):
    origin = "http://localhost:3000"
    response = client.options(
        "/health",
        headers={"Origin": origin, "Access-Control-Request-Method": "GET"},
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == origin


def test_cors_rejects_untrusted_origin(client):
    response = client.options(
        "/predict",
        headers={"Origin": "https://evil.example.com", "Access-Control-Request-Method": "POST"},
    )
    assert response.status_code in {400, 403}
    assert "access-control-allow-origin" not in {k.lower() for k in response.headers.keys()}


def test_unknown_route_returns_json_404(client):
    response = client.get("/does-not-exist")
    assert response.status_code == 404
    assert "detail" in response.json()
