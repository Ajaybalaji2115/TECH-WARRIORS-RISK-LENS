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


def test_record_chat_endpoint():
    with TestClient(app) as client:
        res = client.post(
            "/chat",
            json={
                "query": "Summarize Priya Menon's last three assessments and show her risk trend.",
                "active_patient_code": "RL-2116A5",
                "patients": [
                    {
                        "patientName": "Priya Menon",
                        "patientCode": "RL-2116A5",
                        "age": 54,
                        "gender": "F",
                        "latestScore": 73.8,
                        "latestLevel": "HIGH",
                        "scoreDelta": 19.6,
                        "assessments": [
                            {"id": 1, "createdAt": "2026-08-12T10:00:00Z", "riskScore": 54.2, "riskLevel": "MODERATE"},
                            {"id": 2, "createdAt": "2026-09-18T10:00:00Z", "riskScore": 63.1, "riskLevel": "MODERATE"},
                            {"id": 3, "createdAt": "2026-12-02T10:00:00Z", "riskScore": 73.8, "riskLevel": "HIGH"},
                        ],
                        "topDrivers": [{"label": "Active Medications", "contribution": 0.59}],
                        "topRecommendations": ["Schedule clinician review and care plan adjustment."],
                    }
                ],
                "recent_history": [],
            },
        )
        assert res.status_code == 200
        body = res.json()
        assert len(body["reply"]) > 10
        assert len(body["assessment_table"]) == 3
        assert len(body["trend_points"]) == 3
        assert len(body["insights"]) >= 1
        assert body["patient"]["patientCode"] == "RL-2116A5"
        assert "RL-2116A5" not in body["voice_summary"]

        # Fuzzy voice typo + WHY_RISK test ("Preeya Menan")
        why_res = client.post(
            "/chat",
            json={
                "query": "hey risklens why is Preeya Menan high risk",
                "active_patient_code": None,
                "patients": [
                    {
                        "patientName": "Priya Menon",
                        "patientCode": "RL-2116A5",
                        "age": 54,
                        "gender": "F",
                        "medicationCount": 16,
                        "conditionCount": 9,
                        "latestScore": 73.8,
                        "latestLevel": "HIGH",
                        "scoreDelta": 19.6,
                        "assessments": [
                            {"id": 3, "createdAt": "2026-12-02T10:00:00Z", "riskScore": 73.8, "riskLevel": "HIGH"},
                        ],
                        "topDrivers": [{"label": "Active Medications", "contribution": 0.59}],
                        "topRecommendations": ["Schedule clinician review and care plan adjustment."],
                    }
                ],
                "recent_history": [],
            },
        )
        assert why_res.status_code == 200
        why_body = why_res.json()
        assert why_body["intent"] == "WHY_RISK"
        assert why_body["patient"]["patientCode"] == "RL-2116A5"
        assert "59%" not in why_body["reply"]
        assert "59%" not in why_body["voice_summary"]

        # Model performance intent test
        mod_res = client.post(
            "/chat",
            json={
                "query": "How accurate is the RiskLens LightGBM model?",
                "active_patient_code": "RL-2116A5",
                "patients": [],
                "recent_history": [],
            },
        )
        assert mod_res.status_code == 200
        assert mod_res.json()["intent"] == "MODEL_PERFORMANCE"
        assert len(mod_res.json()["voice_summary"]) > 15

        # General / language support test ("Either I can communicate through Tamil")
        lang_res = client.post(
            "/chat",
            json={
                "query": "Either I can communicate through Tamil",
                "active_patient_code": "RL-2116A5",
                "patients": [
                    {
                        "patientName": "Priya Menon",
                        "patientCode": "RL-2116A5",
                        "age": 54,
                        "gender": "F",
                        "latestScore": 73.8,
                        "latestLevel": "HIGH",
                        "assessments": [
                            {"id": 3, "createdAt": "2026-12-02T10:00:00Z", "riskScore": 73.8, "riskLevel": "HIGH"},
                        ],
                    }
                ],
                "recent_history": [],
            },
        )
        assert lang_res.status_code == 200
        lang_body = lang_res.json()
        assert lang_body["intent"] == "GENERAL_ASSISTANT"
        assert lang_body["patient"] is None
        assert lang_body["assessment_table"] == []
        assert "tamil" in lang_body["reply"].lower() or "தமிழ்" in lang_body["reply"]


def test_optimize_care_path_and_clinical_handoff():
    with TestClient(app) as client:
        opt_res = client.post(
            "/optimize-care-path",
            json={
                "age": 72,
                "previous_visits": 16,
                "previous_inpatients": 3,
                "condition_count": 10,
                "medication_count": 18,
                "days_since_last_visit": 7,
                "gender": "M",
                "target_score": 35.0,
            },
        )
        assert opt_res.status_code == 200
        opt_body = opt_res.json()
        assert opt_body["candidates_evaluated"] >= 5
        assert len(opt_body["options"]) >= 1
        assert opt_body["options"][0]["projected_score"] <= opt_body["baseline_score"]

        handoff_res = client.post(
            "/clinical-handoff",
            json={
                "language": "en-US",
                "patient": {
                    "patientName": "Ramesh Iyer",
                    "patientCode": "RL-3195",
                    "age": 72,
                    "gender": "M",
                    "riskScore": 73.8,
                    "riskLevel": "HIGH",
                    "previousVisits": 16,
                    "previousInpatients": 3,
                    "conditionCount": 10,
                    "medicationCount": 18,
                    "daysSinceLastVisit": 7,
                    "riskDrivers": [
                        {"label": "Active Medications", "contribution": 0.59}
                    ],
                    "careNotes": [],
                    "documents": [],
                    "recommendations": ["Medication reconciliation within 7 days."],
                },
            },
        )
        assert handoff_res.status_code == 200
        h_body = handoff_res.json()
        assert "situation" in h_body and len(h_body["situation"]) > 10
        assert "recommendation" in h_body and len(h_body["recommendation"]) > 10
        assert "patient_friendly_summary" in h_body and len(h_body["patient_friendly_summary"]) > 10
        assert len(h_body["watchlist"]) >= 1

        ext_res = client.post(
            "/extract-clinical-note",
            json={
                "note_text": "Discharge Summary: Patient Priya Menon (ID RL-4120), 66-year-old female discharged 14 days ago after her 2nd inpatient hospitalization. She has 14 clinic visits, 7 active conditions, and 11 active medications including Furosemide and Lisinopril."
            },
        )
        assert ext_res.status_code == 200
        ext_body = ext_res.json()
        assert ext_body["age"] == 66.0
        assert ext_body["gender"] == "F"
        assert ext_body["medication_count"] >= 10
        assert ext_body["previous_inpatients"] == 2

        brief_res = client.post(
            "/cohort-briefing",
            json={
                "patients": [
                    {
                        "patientName": "Ramesh Iyer",
                        "patientCode": "RL-3195",
                        "age": 72,
                        "latestScore": 73.8,
                        "latestLevel": "HIGH",
                        "medicationCount": 18,
                        "conditionCount": 10,
                        "daysSinceLastVisit": 7,
                    }
                ]
            },
        )
        assert brief_res.status_code == 200
        brief_body = brief_res.json()
        assert len(brief_body["headline"]) > 10
        assert len(brief_body["priority_queue"]) >= 1

        med_res = client.post(
            "/med-safety-audit",
            json={
                "patient": {
                    "patientName": "Ramesh Iyer",
                    "age": 72,
                    "gender": "M",
                    "medicationCount": 11,
                    "conditionCount": 7,
                    "previousInpatients": 2,
                    "riskScore": 73.8,
                },
                "medications_text": "Furosemide 40mg, Lisinopril 20mg, Spironolactone 25mg, Apixaban 5mg, Aspirin 81mg",
            },
        )
        assert med_res.status_code == 200
        med_body = med_res.json()
        assert med_body["polypharmacy_grade"] in {"LOW", "MODERATE", "HIGH", "CRITICAL"}
        assert len(med_body["interactions"]) >= 1

        fc_res = client.post(
            "/trajectory-forecast",
            json={
                "patient": {
                    "patientName": "Ramesh Iyer",
                    "patientCode": "RL-3195",
                    "age": 72,
                    "gender": "M",
                    "previousVisits": 16,
                    "previousInpatients": 3,
                    "conditionCount": 10,
                    "medicationCount": 18,
                    "daysSinceLastVisit": 7,
                }
            },
        )
        assert fc_res.status_code == 200
        fc_body = fc_res.json()
        assert len(fc_body["horizons"]) == 4
        assert fc_body["horizons"][3]["day"] == 90

        help_res = client.post(
            "/platform-help",
            json={
                "question": "How do I select my Nurse Care Manager and Doctor?",
                "user_role": "PATIENT",
                "history": [],
            },
        )
        assert help_res.status_code == 200
        help_body = help_res.json()
        assert "answer" in help_body and len(help_body["answer"]) > 15
        assert isinstance(help_body["steps"], list) and len(help_body["steps"]) >= 1
        assert "suggested_page" in help_body





