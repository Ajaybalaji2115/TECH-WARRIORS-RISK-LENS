from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal
import json
import os
import warnings

import joblib
import numpy as np
import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from ai_features import (
    advise_safe_medications,
    analyze_med_safety,
    answer_platform_help,
    extract_clinical_note,
    forecast_patient_trajectory,
    generate_clinical_handoff,
    generate_cohort_briefing,
    optimize_care_path,
)
from chat_engine import answer_record_conversation, get_voice_model_info
from recommendations_engine import (
    StructuredRecommendation,
    generate_structured_recommendations,
    get_recommendation_engine_info,
)

os.environ.setdefault("LOKY_MAX_CPU_COUNT", "4")

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")
MODEL_PATH = Path(os.getenv("RISKLENS_MODEL_PATH", BASE_DIR / "model" / "risklens_model.pkl"))
MONITORING_PATH = BASE_DIR / "model" / "monitoring_report.json"

FEATURE_LABELS = {
    "AGE": "Patient Age (yrs)",
    "PREVIOUS_VISITS": "Previous Visits",
    "PREVIOUS_INPATIENTS": "Previous Inpatient Stays",
    "CONDITION_COUNT": "Active Conditions",
    "MEDICATION_COUNT": "Active Medications",
    "DAYS_SINCE_LAST_VISIT": "Days Since Last Visit",
    "GENDER_F": "Gender: Female",
    "GENDER_M": "Gender: Male",
}

model_bundle: dict = {}


def load_model_bundle() -> dict:
    if not MODEL_PATH.exists():
        raise FileNotFoundError(f"Model file not found at {MODEL_PATH}")
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        bundle = joblib.load(MODEL_PATH)
    if not isinstance(bundle, dict) or "model" not in bundle or "features" not in bundle:
        raise ValueError("Invalid model bundle format; expected dict with 'model' and 'features'.")
    return bundle


@asynccontextmanager
async def lifespan(app: FastAPI):
    bundle = load_model_bundle()
    model_bundle["model"] = bundle["model"]
    model_bundle["features"] = list(bundle["features"])
    model_bundle["model_version"] = bundle.get("model_version", "v3.0-monotonic")
    model_bundle["monotone_constraints"] = bundle.get("monotone_constraints", [])
    model_bundle["metrics"] = bundle.get("metrics", {})
    yield
    model_bundle.clear()


app = FastAPI(
    title="RiskLens ML Inference Service",
    description="FastAPI microservice serving the Colab-trained LightGBM RiskLens Healthcare Risk Score model.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class PredictionInput(BaseModel):
    age: float = Field(..., ge=0, le=120, description="Patient age in years")
    previous_visits: int = Field(..., ge=0, le=500, description="Total prior clinical visits")
    previous_inpatients: int = Field(..., ge=0, le=100, description="Prior inpatient admissions")
    condition_count: int = Field(..., ge=0, le=100, description="Number of documented conditions")
    medication_count: int = Field(..., ge=0, le=150, description="Number of active medications")
    days_since_last_visit: int = Field(..., ge=0, le=3650, description="Days elapsed since last visit")
    gender: Literal["F", "M", "Female", "Male", "f", "m", "female", "male"] = Field(
        ..., description="Patient biological sex / gender (F or M)"
    )


class RiskDriver(BaseModel):
    feature: str
    label: str
    value: float
    contribution: float
    importance: int
    direction: Literal["INCREASES_RISK", "DECREASES_RISK", "NEUTRAL"]


class PredictionOutput(BaseModel):
    risk_score: float
    risk_probability: float
    predicted_class: int
    risk_level: Literal["LOW", "MODERATE", "HIGH"]
    risk_drivers: list[RiskDriver]
    recommendations: list[str]
    structured_recommendations: list[StructuredRecommendation]
    model_name: str
    features_used: list[str]


def classify_risk(score: float) -> Literal["LOW", "MODERATE", "HIGH"]:
    if score >= 65.0:
        return "HIGH"
    if score >= 35.0:
        return "MODERATE"
    return "LOW"


def build_recommendations(payload: PredictionInput, risk_level: str) -> list[str]:
    recs: list[str] = []
    if risk_level == "HIGH":
        recs.append("Schedule proactive care-team outreach and specialist follow-up within 7 days.")
    elif risk_level == "MODERATE":
        recs.append("Plan a preventive check-in within 30 days to monitor chronic care stability.")
    else:
        recs.append("Continue routine preventive wellness schedule and annual screening.")

    if payload.medication_count >= 10:
        recs.append("Conduct a comprehensive medication reconciliation to reduce polypharmacy risk.")
    if payload.condition_count >= 5:
        recs.append("Coordinate multi-condition care plan across primary and specialty providers.")
    if payload.previous_inpatients >= 1:
        recs.append("Review prior inpatient discharge notes for readmission prevention triggers.")
    if payload.days_since_last_visit >= 180:
        recs.append("Long gap since last encounter detected; verify medication adherence and labs.")
    return recs[:4]


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "model_loaded": "model" in model_bundle,
        "model_path": str(MODEL_PATH),
        "recommendation_engine": get_recommendation_engine_info(),
        "voice_assistant": get_voice_model_info(),
    }


@app.get("/model-info")
def model_info() -> dict:
    if "model" not in model_bundle:
        raise HTTPException(status_code=503, detail="Model not loaded")
    model = model_bundle["model"]
    features = model_bundle["features"]
    importances = {
        feat: int(imp)
        for feat, imp in zip(features, model.feature_importances_)
    }
    return {
        "model_type": type(model).__name__,
        "model_version": model_bundle.get("model_version", "v3.0-monotonic"),
        "monotone_constraints": dict(zip(features, model_bundle.get("monotone_constraints", []))),
        "prediction_basis": "Zero-anchored LACE-aligned monotonic LightGBM utilization, comorbidity & polypharmacy model",
        "n_estimators": int(getattr(model, "n_estimators", 0)),
        "max_depth": int(getattr(model, "max_depth", 0)),
        "num_leaves": int(getattr(model, "num_leaves", 0)),
        "features": features,
        "feature_importances": importances,
        "metrics": model_bundle.get("metrics", {}),
        "recommendation_engine": get_recommendation_engine_info(),
        "voice_assistant": get_voice_model_info(),
    }


@app.get("/model-monitoring")
def model_monitoring() -> dict:
    if MONITORING_PATH.exists():
        return json.loads(MONITORING_PATH.read_text())
    from evaluate_monitoring import compute_monitoring_report

    return compute_monitoring_report()


@app.post("/predict", response_model=PredictionOutput)
def predict(payload: PredictionInput, use_llm: bool = True) -> PredictionOutput:
    if "model" not in model_bundle:
        raise HTTPException(status_code=503, detail="Model not loaded")

    model = model_bundle["model"]
    features = model_bundle["features"]

    is_female = payload.gender.upper().startswith("F")
    row = {
        "AGE": float(payload.age),
        "PREVIOUS_VISITS": float(payload.previous_visits),
        "PREVIOUS_INPATIENTS": float(payload.previous_inpatients),
        "CONDITION_COUNT": float(payload.condition_count),
        "MEDICATION_COUNT": float(payload.medication_count),
        "DAYS_SINCE_LAST_VISIT": float(payload.days_since_last_visit),
        "GENDER_F": 1.0 if is_female else 0.0,
        "GENDER_M": 0.0 if is_female else 1.0,
    }
    df = pd.DataFrame([row])[features]

    proba = float(model.predict_proba(df)[0][1])
    pred_class = int(model.predict(df)[0])
    risk_score = round(proba * 100.0, 2)
    risk_level = classify_risk(risk_score)

    # LightGBM TreeSHAP contributions per feature (+ bias term at last index)
    try:
        contribs = model.booster_.predict(df, pred_contrib=True)[0]
        feature_contribs = contribs[:-1]
    except Exception:
        feature_contribs = np.zeros(len(features))

    importances = [int(x) for x in model.feature_importances_]
    drivers: list[RiskDriver] = []
    for feat, contrib, imp in zip(features, feature_contribs, importances):
        c_val = round(float(contrib), 4)
        direction: Literal["INCREASES_RISK", "DECREASES_RISK", "NEUTRAL"] = (
            "INCREASES_RISK" if c_val > 0.005 else ("DECREASES_RISK" if c_val < -0.005 else "NEUTRAL")
        )
        drivers.append(
            RiskDriver(
                feature=feat,
                label=FEATURE_LABELS.get(feat, feat),
                value=float(row[feat]),
                contribution=c_val,
                importance=imp,
                direction=direction,
            )
        )

    drivers.sort(key=lambda d: abs(d.contribution), reverse=True)

    shap_map = {d.feature: d.contribution for d in drivers}
    structured = generate_structured_recommendations(
        age=payload.age,
        previous_visits=payload.previous_visits,
        previous_inpatients=payload.previous_inpatients,
        condition_count=payload.condition_count,
        medication_count=payload.medication_count,
        days_since_last_visit=payload.days_since_last_visit,
        risk_level=risk_level,
        shap_map=shap_map,
        risk_score=risk_score,
        gender="Female" if is_female else "Male",
        use_llm=use_llm,
    )

    version_tag = model_bundle.get("model_version", "v3.0-monotonic")
    return PredictionOutput(
        risk_score=risk_score,
        risk_probability=round(proba, 4),
        predicted_class=pred_class,
        risk_level=risk_level,
        risk_drivers=drivers,
        recommendations=[f"{r.title}: {r.description}" for r in structured],
        structured_recommendations=structured,
        model_name=f"LightGBM {version_tag} (risklens_model.pkl)",
        features_used=features,
    )


@app.post("/verify-consistency")
def verify_consistency(payload: PredictionInput) -> dict[str, Any]:
    """Verify deterministic repeatability on the active model and quantify any historical v1/v2 version drift."""
    if "model" not in model_bundle:
        raise HTTPException(status_code=503, detail="Model not loaded")
    model = model_bundle["model"]
    features = model_bundle["features"]
    is_female = payload.gender.upper().startswith("F")
    row = {
        "AGE": float(payload.age),
        "PREVIOUS_VISITS": float(payload.previous_visits),
        "PREVIOUS_INPATIENTS": float(payload.previous_inpatients),
        "CONDITION_COUNT": float(payload.condition_count),
        "MEDICATION_COUNT": float(payload.medication_count),
        "DAYS_SINCE_LAST_VISIT": float(payload.days_since_last_visit),
        "GENDER_F": 1.0 if is_female else 0.0,
        "GENDER_M": 0.0 if is_female else 1.0,
    }
    df = pd.DataFrame([row])[features]
    run_1 = round(float(model.predict_proba(df)[0][1]) * 100.0, 2)
    run_2 = round(float(model.predict_proba(df)[0][1]) * 100.0, 2)

    historical_comparison: dict[str, float | None] = {"v1_colab": None, "v2_uniform": None}
    for key, fname in [
        ("v1_colab", "risklens_model_colab_backup.pkl"),
        ("v2_uniform", "risklens_model_v2_uniform_backup.pkl"),
    ]:
        p = BASE_DIR / "model" / fname
        if p.exists():
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                hb = joblib.load(p)
            hm = hb["model"]
            historical_comparison[key] = round(float(hm.predict_proba(df)[0][1]) * 100.0, 2)

    return {
        "active_version": model_bundle.get("model_version", "v3.0-monotonic"),
        "deterministic": run_1 == run_2,
        "variance": round(abs(run_1 - run_2), 4),
        "active_score_run_1": run_1,
        "active_score_run_2": run_2,
        "active_level": classify_risk(run_1),
        "historical_scores": historical_comparison,
    }


class RecordChatInput(BaseModel):
    query: str = Field(..., min_length=1, max_length=1200)
    active_patient_code: str | None = None
    preferred_language: str | None = None
    patients: list[dict[str, Any]] = Field(default_factory=list)
    recent_history: list[dict[str, str]] = Field(default_factory=list)


@app.post("/chat")
def chat_with_records(payload: RecordChatInput) -> dict[str, Any]:
    return answer_record_conversation(
        query=payload.query,
        patients=payload.patients,
        active_patient_code=payload.active_patient_code,
        preferred_language=payload.preferred_language,
        recent_history=payload.recent_history,
    )


class OptimizeCarePathInput(PredictionInput):
    target_score: float = Field(35.0, ge=5.0, le=95.0)


@app.post("/optimize-care-path")
def optimize_care_path_endpoint(payload: OptimizeCarePathInput) -> dict[str, Any]:
    if "model" not in model_bundle:
        raise HTTPException(status_code=503, detail="Model not loaded")
    return optimize_care_path(
        model=model_bundle["model"],
        features=model_bundle["features"],
        baseline=payload.model_dump(),
        target_score=payload.target_score,
    )


class ClinicalHandoffInput(BaseModel):
    patient: dict[str, Any] = Field(default_factory=dict)
    language: str = "en-US"


@app.post("/clinical-handoff")
def clinical_handoff_endpoint(payload: ClinicalHandoffInput) -> dict[str, Any]:
    return generate_clinical_handoff(
        patient=payload.patient,
        language=payload.language,
    )


class ExtractNoteInput(BaseModel):
    note_text: str = Field(..., min_length=10, max_length=8000)


@app.post("/extract-clinical-note")
def extract_clinical_note_endpoint(payload: ExtractNoteInput) -> dict[str, Any]:
    return extract_clinical_note(note_text=payload.note_text)


class CohortBriefingInput(BaseModel):
    patients: list[dict[str, Any]] = Field(default_factory=list)


@app.post("/cohort-briefing")
def cohort_briefing_endpoint(payload: CohortBriefingInput) -> dict[str, Any]:
    return generate_cohort_briefing(patients=payload.patients)


class MedSafetyInput(BaseModel):
    patient: dict[str, Any] = Field(default_factory=dict)
    medications_text: str = ""


@app.post("/med-safety-audit")
def med_safety_audit_endpoint(payload: MedSafetyInput) -> dict[str, Any]:
    return analyze_med_safety(
        patient=payload.patient,
        medications_text=payload.medications_text,
    )


class TrajectoryForecastInput(BaseModel):
    patient: dict[str, Any] = Field(default_factory=dict)


@app.post("/trajectory-forecast")
def trajectory_forecast_endpoint(payload: TrajectoryForecastInput) -> dict[str, Any]:
    if "model" not in model_bundle:
        raise HTTPException(status_code=503, detail="Model not loaded")
    return forecast_patient_trajectory(
        model=model_bundle["model"],
        features=model_bundle["features"],
        patient=payload.patient,
    )


class PlatformHelpInput(BaseModel):
    question: str = Field(..., min_length=1, max_length=1000)
    user_role: str = "PATIENT"
    history: list[dict[str, str]] = Field(default_factory=list)


@app.post("/platform-help")
def platform_help_endpoint(payload: PlatformHelpInput) -> dict[str, Any]:
    return answer_platform_help(
        question=payload.question,
        user_role=payload.user_role,
        history=payload.history,
    )


class SafeMedicationAdvisorInput(BaseModel):
    new_condition: str = Field(..., min_length=1, max_length=300)
    question: str = Field(default="", max_length=1000)
    past_conditions: list[str] = Field(default_factory=list)
    current_medications: list[str] = Field(default_factory=list)
    allergies: str = ""
    extra_history: str = ""
    age: float | None = None
    gender: str = ""


@app.post("/safe-medication-advisor")
def safe_medication_advisor_endpoint(payload: SafeMedicationAdvisorInput) -> dict[str, Any]:
    return advise_safe_medications(
        new_condition=payload.new_condition,
        question=payload.question,
        past_conditions=payload.past_conditions,
        current_medications=payload.current_medications,
        allergies=payload.allergies,
        extra_history=payload.extra_history,
        age=payload.age,
        gender=payload.gender,
    )

