from fastapi.testclient import TestClient
from main import app


def test_health_and_model_info():
    with TestClient(app) as client:
        health_res = client.get("/health")
        assert health_res.status_code == 200
        assert health_res.json()["model_loaded"] is True

        info_res = client.get("/model-info")
        assert info_res.status_code == 200
        info = info_res.json()
        assert info["model_type"] == "LGBMClassifier"
        assert len(info["features"]) == 8

        mon_res = client.get("/model-monitoring")
        assert mon_res.status_code == 200
        mon = mon_res.json()
        assert mon["metrics"]["accuracy"] > 0.90
        assert mon["metrics"]["pr_auc"] > 0.95
        assert len(mon["calibration_curve"]) >= 5
        assert len(mon["fairness_subgroups"]) >= 4


def test_predict_high_and_low_profiles():
    with TestClient(app) as client:
        low_res = client.post(
            "/predict",
            json={
                "age": 48,
                "previous_visits": 5,
                "previous_inpatients": 0,
                "condition_count": 3,
                "medication_count": 4,
                "days_since_last_visit": 90,
                "gender": "M",
            },
        )
        assert low_res.status_code == 200
        low_data = low_res.json()
        assert low_data["risk_level"] == "LOW"
        assert 0.0 <= low_data["risk_score"] <= 100.0

        high_res = client.post(
            "/predict",
            json={
                "age": 72,
                "previous_visits": 16,
                "previous_inpatients": 3,
                "condition_count": 10,
                "medication_count": 18,
                "days_since_last_visit": 7,
                "gender": "F",
            },
        )
        assert high_res.status_code == 200
        high_data = high_res.json()
        assert high_data["risk_level"] == "HIGH"
        assert high_data["risk_score"] > low_data["risk_score"]
        assert len(high_data["risk_drivers"]) == 8
        assert len(high_data["recommendations"]) >= 1
        structured = high_data["structured_recommendations"]
        assert len(structured) >= 3
        assert structured[0]["priority"] == "HIGH"
        assert all(item["review_status"] == "PENDING_REVIEW" for item in structured)
        assert any(item["trigger_feature"] == "MEDICATION_COUNT" for item in structured)

