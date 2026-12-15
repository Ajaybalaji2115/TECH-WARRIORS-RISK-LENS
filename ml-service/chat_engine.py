from __future__ import annotations

import difflib
import json
import logging
import os
import re
from pathlib import Path
from typing import Any

import joblib
import requests

logger = logging.getLogger(__name__)

BASE_DIR = Path(__file__).resolve().parent
VOICE_MODEL_PATH = BASE_DIR / "model" / "voice_assistant_model.pkl"
MONITORING_PATH = BASE_DIR / "model" / "monitoring_report.json"

NVIDIA_DEFAULT_ENDPOINT = "https://integrate.api.nvidia.com/v1/chat/completions"
NVIDIA_DEFAULT_MODEL = "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning"
NVIDIA_DEFAULT_FALLBACK_MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b"

_VOICE_BUNDLE: dict[str, Any] | None = None

COHORT_INTENTS = {
    "RISING_RISK",
    "PENDING_FOLLOWUPS",
    "HIGH_RISK_COHORT",
    "MODEL_PERFORMANCE",
    "COHORT_OVERVIEW",
    "GENERAL_ASSISTANT",
}

NON_NAME_STOPWORDS = {
    "risk", "score", "high", "low", "moderate", "patient", "patients",
    "assessment", "assessments", "trend", "follow", "followup", "followups",
    "summary", "summarize", "explain", "care", "team", "show", "list",
    "which", "what", "when", "where", "why", "how", "tell", "give", "check",
    "record", "records", "status", "model", "fairness", "accuracy", "pending",
    "medication", "medications", "condition", "conditions", "visits", "visit",
    "latest", "last", "three", "recent", "please", "risklens", "today",
    "tamil", "hindi", "english", "language", "communicate", "speak", "talk",
    "either", "through", "voice", "hello", "thanks", "thank",
}

CLINICAL_DEICTIC_CUES = (
    "risk", "score", "assessment", "trend", "history", "medication",
    "drug", "condition", "visit", "inpatient", "driver", "shap",
    "recommend", "care team", "handoff", "follow-up", "followup",
    "this patient", "this assessment", "current patient", "her ", "his ",
    "she ", "he ", "summarize", "summary", "status", "why",
    "ரிஸ்க்", "மருந்து", "நோய்", "மதிப்பீடு", "பரிந்துரை",
)


def _detect_response_language(query: str, preferred_language: str | None) -> str:
    q = query.lower()
    if re.search(r"[\u0B80-\u0BFF]", query) or "in tamil" in q or "tamil" in q:
        return "ta-IN"
    if re.search(r"[\u0900-\u097F]", query) or "in hindi" in q or "hindi" in q:
        return "hi-IN"
    return preferred_language or "en-US"


def _load_voice_bundle() -> dict[str, Any]:
    global _VOICE_BUNDLE
    if _VOICE_BUNDLE is None and VOICE_MODEL_PATH.exists():
        try:
            _VOICE_BUNDLE = joblib.load(VOICE_MODEL_PATH)
        except Exception as exc:
            logger.warning("Failed to load voice model bundle: %s", exc)
            _VOICE_BUNDLE = {}
    return _VOICE_BUNDLE or {}


def get_voice_model_info() -> dict[str, Any]:
    bundle = _load_voice_bundle()
    metrics = bundle.get("metrics") or {}
    return {
        "voice_model_loaded": bool(bundle.get("pipeline")),
        "intents": bundle.get("intents") or [],
        "metrics": metrics,
    }


def _load_monitoring_metrics() -> dict[str, Any]:
    if MONITORING_PATH.exists():
        try:
            return json.loads(MONITORING_PATH.read_text())
        except Exception:
            return {}
    return {}


def _extract_json(raw_text: str) -> dict[str, Any] | None:
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, flags=re.DOTALL)
    if fence:
        cleaned = fence.group(1).strip()
    else:
        s = cleaned.find("{")
        e = cleaned.rfind("}")
        if s != -1 and e > s:
            cleaned = cleaned[s : e + 1]
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        return None


def _format_short_date(iso_str: str | None) -> str:
    if not iso_str:
        return "N/A"
    date_part = str(iso_str)[:10]
    try:
        parts = date_part.split("-")
        months = [
            "", "Jan", "Feb", "Mar", "Apr", "May", "Jun",
            "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
        ]
        y, m, d = int(parts[0]), int(parts[1]), int(parts[2])
        return f"{d:02d} {months[m]} {y}"
    except Exception:
        return date_part


def _to_natural_speech(text: str) -> str:
    """Clean technical shorthand so Web Speech Synthesis reads responses naturally."""
    spoken = str(text or "").strip()
    spoken = re.sub(r"\(Patient ID:\s*[A-Za-z0-9\-]+\)", "", spoken)
    spoken = re.sub(r"\([A-Z]{2}-\d+[A-Z0-9]*\)", "", spoken)
    spoken = spoken.replace("pts", "points")
    spoken = spoken.replace(">=", "at least ")
    spoken = spoken.replace("<=", "at most ")
    spoken = spoken.replace("->", " to ")
    spoken = re.sub(r"\s{2,}", " ", spoken).strip()
    return spoken


def _find_target_patient(
    query: str,
    patients: list[dict[str, Any]],
    active_patient_code: str | None,
) -> tuple[dict[str, Any] | None, bool]:
    """
    Resolve patient mentioned explicitly (exact or phonetic voice-typo match)
    or fall back to active_patient_code for deictic clinical questions.
    Returns (patient_dict, explicitly_named).
    """
    q = query.lower()
    q_alnum = re.sub(r"[^a-z0-9]", "", q)

    # 1. Exact or spacing-normalized patient code match (e.g., "rl 2116 a5" -> "rl2116a5")
    for p in patients:
        code = str(p.get("patientCode") or "").lower()
        code_alnum = re.sub(r"[^a-z0-9]", "", code)
        if code and (code in q or (len(code_alnum) >= 4 and code_alnum in q_alnum)):
            return p, True

    # 2. Exact full name or token match
    for p in patients:
        name = str(p.get("patientName") or "").strip().lower()
        if name and name in q:
            return p, True
    for p in patients:
        name = str(p.get("patientName") or "").strip().lower()
        tokens = [t for t in name.split() if len(t) >= 3]
        if any(re.search(rf"\b{re.escape(t)}\b", q) for t in tokens):
            return p, True

    # 3. Phonetic / Speech-to-Text fuzzy name match (handles e.g. "Preeya", "Ajey", "Menan")
    query_words = [
        w for w in re.findall(r"[a-z]{4,}", q)
        if w not in NON_NAME_STOPWORDS
    ]
    best_patient = None
    best_ratio = 0.0
    for p in patients:
        name_tokens = [t for t in str(p.get("patientName") or "").lower().split() if len(t) >= 3]
        for qw in query_words:
            for nt in name_tokens:
                ratio = difflib.SequenceMatcher(None, qw, nt).ratio()
                if ratio >= 0.78 and ratio > best_ratio:
                    best_ratio = ratio
                    best_patient = p
    if best_patient is not None:
        return best_patient, True

    # 4. Deictic / contextual fallback to active patient ONLY when clinical/patient cues appear
    cohort_keywords = (
        "which patients", "show patients", "list patients", "all patients",
        "high-risk patients", "high risk patients", "whose risk",
        "pending follow-up", "pending follow-ups", "how accurate",
        "model fairness", "model performance", "roc auc", "pr auc",
        "all records", "entire cohort", "clinic roster",
    )
    has_clinical_cue = any(cue in q for cue in CLINICAL_DEICTIC_CUES)
    if active_patient_code and has_clinical_cue and not any(ck in q for ck in cohort_keywords):
        for p in patients:
            if str(p.get("patientCode") or "").upper() == active_patient_code.upper():
                return p, False
    return None, False


def _classify_intent(
    query: str,
    target_patient: dict[str, Any] | None,
    explicitly_named: bool,
) -> tuple[str, float]:
    """
    Predict clinician intent using the trained TF-IDF + LogisticRegression model
    (`voice_assistant_model.pkl`), with high-signal rule overrides for precision.
    """
    q = query.lower().strip()

    # Non-patient language / capability / greeting queries should NEVER be routed to a patient summary
    general_cues = (
        "communicate", "language", "tamil", "hindi", "speak in",
        "can you speak", "what can you do", "who are you",
        "thank you", "thanks", "good morning", "good afternoon",
    )
    if not explicitly_named and (
        any(gc in q for gc in general_cues)
        or q in ("hi", "hello", "hey", "hi risklens", "hello risklens")
    ) and not any(ck in q for ck in ("score", "medication", "condition", "risk", "assessment", "trend")):
        return "GENERAL_ASSISTANT", 0.99

    # Deterministic priority patterns for critical cohort/model/care-team asks
    if any(k in q for k in ("increased", "rising", "spike", "escalat", "got worse", "climbed")):
        return "RISING_RISK", 0.99
    if any(k in q for k in ("pending follow", "overdue", "unresolved alert", "open task", "needs follow")):
        return "PENDING_FOLLOWUPS", 0.99
    if any(k in q for k in ("roc auc", "pr auc", "f1 score", "brier", "fairness", "accurate is the model", "model performance", "bias alert")):
        return "MODEL_PERFORMANCE", 0.99
    if any(k in q for k in ("high-risk patient", "high risk patient", "list high", "all high risk")):
        return "HIGH_RISK_COHORT", 0.99

    bundle = _load_voice_bundle()
    pipeline = bundle.get("pipeline")
    if pipeline is not None:
        try:
            probs = pipeline.predict_proba([query])[0]
            classes = pipeline.classes_
            best_idx = int(probs.argmax())
            pred_intent = str(classes[best_idx])
            confidence = float(probs[best_idx])

            if explicitly_named and pred_intent in COHORT_INTENTS and pred_intent != "MODEL_PERFORMANCE":
                if "care team" in q or "handoff" in q:
                    return "CARE_TEAM_SUMMARY", confidence
                return "PATIENT_SUMMARY", confidence
            if confidence >= 0.35:
                return pred_intent, confidence
            if target_patient is None:
                return "GENERAL_ASSISTANT", confidence
        except Exception as exc:
            logger.warning("Voice intent model prediction failed: %s", exc)

    # Keyword safety net if voice model is unavailable
    if any(k in q for k in ("care team", "handoff", "doctor", "nurse", "care manager")):
        return "CARE_TEAM_SUMMARY", 0.85
    if any(k in q for k in ("why", "driver", "shap", "caused", "factor")):
        return "WHY_RISK", 0.85
    if any(k in q for k in ("medication", "drug", "polypharmacy", "condition", "inpatient", "visit")):
        return "MEDICATIONS_CONDITIONS", 0.85
    if any(k in q for k in ("recommend", "next step", "action", "care plan", "should we do")):
        return "RECOMMENDATIONS_NEXT_STEPS", 0.85
    if target_patient is not None:
        return "PATIENT_SUMMARY", 0.80
    return "COHORT_OVERVIEW", 0.70


def _build_patient_visuals(target_patient: dict[str, Any] | None) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    if not target_patient:
        return [], []
    assessment_table: list[dict[str, Any]] = []
    trend_points: list[dict[str, Any]] = []
    hist = list(target_patient.get("assessments") or [])[-5:]
    for idx, item in enumerate(hist, start=1):
        d_label = _format_short_date(item.get("createdAt"))
        assessment_table.append(
            {
                "index": idx,
                "id": item.get("id"),
                "date": d_label,
                "riskScore": round(float(item.get("riskScore") or 0.0), 1),
                "riskLevel": str(item.get("riskLevel") or "LOW"),
            }
        )
        trend_points.append(
            {
                "label": d_label[:6],
                "fullDate": d_label,
                "score": round(float(item.get("riskScore") or 0.0), 1),
                "riskLevel": str(item.get("riskLevel") or "LOW"),
            }
        )
    return assessment_table, trend_points


def _build_deterministic_answer(
    *,
    intent: str,
    target_patient: dict[str, Any] | None,
    patients: list[dict[str, Any]],
) -> tuple[str, str, list[str], list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    """
    Build exact, factually grounded (reply, voice_summary, insights, cohort_rows, assessment_table, trend_points).
    Used both as standalone offline answers and as verified baseline for NVIDIA NIM.
    """
    cohort_rows: list[dict[str, Any]] = []
    assessment_table, trend_points = _build_patient_visuals(
        target_patient if intent not in COHORT_INTENTS else None
    )

    if intent == "GENERAL_ASSISTANT":
        reply = (
            "Yes! You can communicate in Tamil (தமிழ்), English, or Hindi. "
            "Use the Voice Language selector in the Voice Assistant panel to switch microphone input and spoken answers to Tamil."
        )
        voice_summary = (
            "Yes, you can communicate in Tamil or English. Switch the Voice Language selector in the Voice Assistant panel to Tamil to speak and listen in Tamil."
        )
        insights = [
            "Multilingual voice recognition supports English (en-US), தமிழ் / Tamil (ta-IN), and हिन्दी / Hindi (hi-IN).",
            "You can ask clinical questions about risk scores, trends, medications, alerts, or care team handoffs in Tamil or English.",
        ]
        return reply, voice_summary, insights, cohort_rows, [], []

    if intent == "MODEL_PERFORMANCE":
        mon = _load_monitoring_metrics()
        m = mon.get("metrics") or {}
        fairness = mon.get("fairness_summary") or {}
        acc = float(m.get("accuracy") or 0.0) * 100
        roc = float(m.get("roc_auc") or 0.0)
        pr = float(m.get("pr_auc") or 0.0)
        brier = float(m.get("brier_score") or 0.0)
        disp = bool(fairness.get("disparity_alert", False))
        voice_info = get_voice_model_info().get("metrics") or {}
        v_acc = float(voice_info.get("heldout_accuracy") or 0.0) * 100

        reply = (
            f"The RiskLens LightGBM model achieves {acc:.2f}% held-out accuracy across 20,000 balanced clinical records "
            f"(ROC-AUC {roc:.4f}, PR-AUC {pr:.4f}, Brier score {brier:.4f}) with "
            f"{'no' if not disp else 'an active'} demographic fairness disparity alert."
        )
        voice_summary = (
            f"The RiskLens LightGBM model achieves {acc:.1f} percent accuracy with an ROC-AUC of {roc:.2f} "
            f"and {'zero' if not disp else 'active'} demographic fairness alerts."
        )
        insights = [
            f"Clinical risk accuracy: {acc:.2f}%, F1 score: {float(m.get('f1_score') or 0.0):.4f}, PR-AUC: {pr:.4f}.",
            f"Demographic fairness disparity alert: {'None (Pass)' if not disp else 'Flagged for review'}.",
            f"Voice assistant intent classifier accuracy: {v_acc:.1f}% across {voice_info.get('intent_count', 10)} clinical intents.",
        ]
        return reply, voice_summary, insights, cohort_rows, [], []

    if intent == "RISING_RISK":
        rising = [p for p in patients if float(p.get("scoreDelta") or 0.0) > 0.0]
        rising.sort(key=lambda p: float(p.get("scoreDelta") or 0.0), reverse=True)
        for p in rising:
            cohort_rows.append(
                {
                    "patientName": p["patientName"],
                    "patientCode": p["patientCode"],
                    "latestScore": p["latestScore"],
                    "riskLevel": p["latestLevel"],
                    "detail": f"{p.get('previousScore', p['latestScore']):.1f} -> {p['latestScore']:.1f} ({p.get('scoreDelta', 0.0):+.1f} pts)",
                }
            )
        if cohort_rows:
            top = cohort_rows[0]
            names = ", ".join(f"{c['patientName']} ({c['detail']})" for c in cohort_rows[:4])
            reply = f"Found {len(cohort_rows)} patient(s) whose risk score increased from their prior assessment: {names}."
            voice_summary = (
                f"{len(cohort_rows)} patient showed a risk increase. "
                f"Highest rise is {top['patientName']}, now at {float(top['latestScore']):.1f}, "
                f"classified as {str(top['riskLevel']).lower()} risk."
            )
            insights = [
                f"Highest escalation: {top['patientName']} ({top['patientCode']}) moved {top['detail']}.",
                "Compare longitudinal TreeSHAP driver shifts under Risk Trend to inspect what changed.",
                "Prioritize clinician review and care team assignment for patients entering HIGH (>= 65) risk.",
            ]
        else:
            reply = "No patients currently show a score increase compared with their previous recorded assessment."
            voice_summary = "No patients currently show a risk score increase compared with their prior visit."
            insights = [
                "All multi-visit patients are stable or trending downward.",
                "Continue routine follow-up checks in Assessment History.",
            ]
        return reply, voice_summary, insights, cohort_rows, [], []

    if intent == "PENDING_FOLLOWUPS":
        pending = [
            p for p in patients
            if int(p.get("openCareNotesCount") or 0) > 0
            or int(p.get("pendingReviewsCount") or 0) > 0
            or int(p.get("activeAlertsCount") or 0) > 0
        ]
        for p in pending:
            parts = []
            if int(p.get("activeAlertsCount") or 0) > 0:
                parts.append(f"{p['activeAlertsCount']} alert(s)")
            if int(p.get("openCareNotesCount") or 0) > 0:
                parts.append(f"{p['openCareNotesCount']} open task(s)")
            if int(p.get("pendingReviewsCount") or 0) > 0:
                parts.append(f"{p['pendingReviewsCount']} pending recommendation(s)")
            cohort_rows.append(
                {
                    "patientName": p["patientName"],
                    "patientCode": p["patientCode"],
                    "latestScore": p["latestScore"],
                    "riskLevel": p["latestLevel"],
                    "detail": ", ".join(parts),
                }
            )
        if cohort_rows:
            first = cohort_rows[0]
            reply = f"{len(cohort_rows)} patient(s) currently have pending follow-up actions, active alerts, or recommendation reviews."
            voice_summary = (
                f"{len(cohort_rows)} patients currently have pending follow-ups. "
                f"Top priority is {first['patientName']} at score {float(first['latestScore']):.1f} with {first['detail']}."
            )
            insights = [
                f"Top follow-up priority: {first['patientName']} ({first['latestScore']:.1f} {first['riskLevel']}) — {first['detail']}.",
                "Open Patient Profiles or Alerts & Care Teams to assign a care manager and complete open tasks.",
                "Approving or deferring recommendations updates the clinician audit trail in MySQL.",
            ]
        else:
            reply = "No patients currently have pending follow-up tasks or unresolved alerts."
            voice_summary = "There are no pending follow-ups or unresolved alerts right now."
            insights = ["All tracked care plans and recommendation reviews are up to date."]
        return reply, voice_summary, insights, cohort_rows, [], []

    if intent == "HIGH_RISK_COHORT":
        high_pts = [p for p in patients if str(p.get("latestLevel")).upper() == "HIGH"]
        for p in high_pts:
            team = p.get("careTeamSummary") or "Unassigned"
            cohort_rows.append(
                {
                    "patientName": p["patientName"],
                    "patientCode": p["patientCode"],
                    "latestScore": p["latestScore"],
                    "riskLevel": p["latestLevel"],
                    "detail": f"Team: {team}",
                }
            )
        if cohort_rows:
            names_spoken = ", ".join(f"{c['patientName']} at {float(c['latestScore']):.1f}" for c in cohort_rows[:3])
            reply = f"{len(cohort_rows)} patient(s) are currently stratified as HIGH risk (>= 65.0)."
            voice_summary = f"There are {len(cohort_rows)} high risk patients: {names_spoken}."
        else:
            reply = "There are currently no patients stratified as HIGH risk (>= 65.0)."
            voice_summary = "There are currently no patients in the high risk tier."
        insights = [
            "High-risk patients require proactive care-team review and medication/condition reconciliation.",
            "Patients without an assigned doctor or nurse can be routed via Alerts & Care Teams.",
        ]
        return reply, voice_summary, insights, cohort_rows, [], []

    if target_patient is not None:
        name = target_patient["patientName"]
        code = target_patient["patientCode"]
        age = target_patient.get("age")
        gender = target_patient.get("gender")
        latest_score = float(target_patient.get("latestScore") or 0.0)
        latest_level = str(target_patient.get("latestLevel") or "LOW")
        delta = target_patient.get("scoreDelta")
        hist = list(target_patient.get("assessments") or [])
        top_drivers = target_patient.get("topDrivers") or []
        top_recs = target_patient.get("topRecommendations") or []
        team = target_patient.get("careTeamSummary") or "Unassigned"
        meds = int(target_patient.get("medicationCount") or 0)
        conds = int(target_patient.get("conditionCount") or 0)
        visits = int(target_patient.get("previousVisits") or 0)
        inps = int(target_patient.get("previousInpatients") or 0)
        days = int(target_patient.get("daysSinceLastVisit") or 0)

        driver_summary = (
            ", ".join(
                f"{d.get('label')} ({float(d.get('contribution') or 0.0):+.2f} SHAP log-odds)"
                for d in top_drivers[:3]
            )
            if top_drivers
            else "balanced baseline inputs"
        )
        spoken_drivers = (
            " and ".join(str(d.get("label")) for d in top_drivers[:2])
            if top_drivers
            else "balanced clinical factors"
        )

        if intent == "WHY_RISK":
            reply = (
                f"{name}'s risk score of {latest_score:.1f} ({latest_level}) is primarily driven by "
                f"{driver_summary}."
            )
            voice_summary = (
                f"{name} has a {latest_level.lower()} risk score of {latest_score:.1f}. "
                f"The main factors pushing risk are {spoken_drivers}, alongside {meds} active medications and {conds} documented conditions."
            )
        elif intent == "MEDICATIONS_CONDITIONS":
            reply = (
                f"{name} has {meds} active medications, {conds} chronic conditions, "
                f"{visits} prior visits, {inps} inpatient stays, and {days} days since the last encounter."
            )
            voice_summary = (
                f"{name} has {meds} active medications and {conds} chronic conditions, "
                f"with {visits} prior visits and {inps} inpatient stays. It has been {days} days since the last visit."
            )
        elif intent == "RECOMMENDATIONS_NEXT_STEPS":
            lead_rec = top_recs[0] if top_recs else "Continue routine clinical monitoring and preventive check-ins."
            reply = f"Recommended clinician actions for {name} ({latest_score:.1f} {latest_level}): {lead_rec}"
            voice_summary = (
                f"For {name}, at {latest_score:.1f} {latest_level.lower()} risk, the top recommendation is: {lead_rec}"
            )
        elif intent == "CARE_TEAM_SUMMARY":
            reply = (
                f"Care Team Handoff Summary for {name} ({code}, {age} yrs, {gender}): "
                f"Latest risk score is {latest_score:.1f} ({latest_level}), assigned care team: {team}."
            )
            voice_summary = (
                f"Care team handoff for {name}: current score is {latest_score:.1f}, {latest_level.lower()} risk, "
                f"with assigned team {team}."
            )
        else:
            reply = f"Here's the clinical risk summary for {name} (Patient ID: {code}):"
            if delta is not None and len(hist) >= 2 and abs(float(delta)) >= 0.5:
                trend_phrase = f"up {abs(float(delta)):.1f} points" if float(delta) > 0 else f"down {abs(float(delta)):.1f} points"
                voice_summary = (
                    f"{name}'s latest risk score is {latest_score:.1f}, {latest_level.lower()} risk, "
                    f"{trend_phrase} from the previous visit. Main drivers are {spoken_drivers}."
                )
            else:
                voice_summary = (
                    f"{name} has a {latest_level.lower()} risk score of {latest_score:.1f}, "
                    f"with {conds} active conditions and {meds} active medications."
                )

        insights = []
        if delta is not None and len(hist) >= 2:
            first_score = float(hist[0].get("riskScore") or 0.0)
            direction = "increased" if latest_score >= first_score else "decreased"
            insights.append(
                f"The risk score {direction} by {abs(latest_score - first_score):.1f} points "
                f"(from {first_score:.1f} to {latest_score:.1f}) across {len(hist)} recorded assessments."
            )
        else:
            insights.append(
                f"Current assessment is {latest_score:.1f} ({latest_level}) with {conds} conditions and {meds} medications."
            )

        if top_drivers:
            insights.append(f"Key TreeSHAP risk drivers: {driver_summary}.")
        if top_recs:
            insights.append(f"Top recommendation: {top_recs[0]}")
        return reply, _to_natural_speech(voice_summary), insights, cohort_rows, assessment_table, trend_points

    # Cohort overview fallback
    total_pts = len(patients)
    high_cnt = sum(1 for p in patients if str(p.get("latestLevel")).upper() == "HIGH")
    mod_cnt = sum(1 for p in patients if str(p.get("latestLevel")).upper() == "MODERATE")
    low_cnt = max(0, total_pts - high_cnt - mod_cnt)
    for p in patients[:6]:
        cohort_rows.append(
            {
                "patientName": p["patientName"],
                "patientCode": p["patientCode"],
                "latestScore": p["latestScore"],
                "riskLevel": p["latestLevel"],
                "detail": f"{len(p.get('assessments') or [])} assessment(s)",
            }
        )
    reply = (
        f"RiskLens currently tracks {total_pts} patient(s): {high_cnt} HIGH, {mod_cnt} MODERATE, and {low_cnt} LOW risk."
    )
    voice_summary = (
        f"RiskLens currently tracks {total_pts} patients: {high_cnt} high risk, {mod_cnt} moderate risk, and {low_cnt} low risk."
    )
    insights = [
        "Ask about any patient by name (for example: 'Summarize Priya Menon's assessments and risk trend').",
        "You can also ask about rising risk scores, pending follow-ups, care team assignments, or model accuracy.",
    ]
    return reply, voice_summary, insights, cohort_rows, [], []


def _call_nvidia_nim_chat(
    *,
    query: str,
    intent: str,
    response_language: str,
    target_patient: dict[str, Any] | None,
    patients: list[dict[str, Any]],
    fallback_reply: str,
    fallback_voice_summary: str,
    fallback_insights: list[str],
    recent_history: list[dict[str, str]],
) -> tuple[str, str, list[str], str]:
    api_key = os.getenv("NVIDIA_API_KEY", "").strip()
    if not api_key:
        return fallback_reply, fallback_voice_summary, fallback_insights, "RULE_BASED"

    endpoint = os.getenv("NVIDIA_NIM_ENDPOINT", NVIDIA_DEFAULT_ENDPOINT).strip()
    primary_model = os.getenv("NVIDIA_NIM_MODEL", NVIDIA_DEFAULT_MODEL).strip()
    fallback_model = os.getenv("NVIDIA_NIM_FALLBACK_MODEL", NVIDIA_DEFAULT_FALLBACK_MODEL).strip()
    candidates = [m for m in dict.fromkeys([primary_model, fallback_model]) if m]

    bundle = _load_voice_bundle()
    few_shot_examples = bundle.get("few_shot_examples") or []

    context_snapshot: dict[str, Any] = {
        "detected_intent": intent,
        "cohort_summary": [
            {
                "patientName": p.get("patientName"),
                "patientCode": p.get("patientCode"),
                "age": p.get("age"),
                "gender": p.get("gender"),
                "latestScore": p.get("latestScore"),
                "latestLevel": p.get("latestLevel"),
                "scoreDelta": p.get("scoreDelta"),
                "activeAlertsCount": p.get("activeAlertsCount"),
                "openCareNotesCount": p.get("openCareNotesCount"),
                "pendingReviewsCount": p.get("pendingReviewsCount"),
                "careTeamSummary": p.get("careTeamSummary"),
            }
            for p in patients[:12]
        ],
    }
    if intent == "MODEL_PERFORMANCE":
        mon = _load_monitoring_metrics()
        context_snapshot["model_monitoring"] = {
            "metrics": mon.get("metrics") or {},
            "fairness_summary": mon.get("fairness_summary") or {},
        }
    if target_patient and intent not in COHORT_INTENTS:
        context_snapshot["focused_patient"] = {
            "patientName": target_patient.get("patientName"),
            "patientCode": target_patient.get("patientCode"),
            "age": target_patient.get("age"),
            "gender": target_patient.get("gender"),
            "previousVisits": target_patient.get("previousVisits"),
            "previousInpatients": target_patient.get("previousInpatients"),
            "conditionCount": target_patient.get("conditionCount"),
            "medicationCount": target_patient.get("medicationCount"),
            "daysSinceLastVisit": target_patient.get("daysSinceLastVisit"),
            "latestScore": target_patient.get("latestScore"),
            "latestLevel": target_patient.get("latestLevel"),
            "scoreDelta": target_patient.get("scoreDelta"),
            "careTeamSummary": target_patient.get("careTeamSummary"),
            "activeAlertsCount": target_patient.get("activeAlertsCount"),
            "openCareNotesCount": target_patient.get("openCareNotesCount"),
            "assessments": [
                {
                    "date": _format_short_date(a.get("createdAt")),
                    "riskScore": a.get("riskScore"),
                    "riskLevel": a.get("riskLevel"),
                }
                for a in (target_patient.get("assessments") or [])[-6:]
            ],
            "topDrivers": target_patient.get("topDrivers") or [],
            "topRecommendations": target_patient.get("topRecommendations") or [],
        }

    lang_instruction = (
        "Respond in natural Tamil (தமிழ்) while keeping patient names, risk scores (e.g. 73.8), and risk levels (HIGH/MODERATE/LOW) clear."
        if response_language == "ta-IN"
        else (
            "Respond in natural Hindi (हिन्दी) while keeping patient names and risk numbers clear."
            if response_language == "hi-IN"
            else "Respond in clear English."
        )
    )
    if intent == "GENERAL_ASSISTANT":
        lang_instruction = (
            "Directly answer the user's conversational, greeting, or language-support question. "
            "RiskLens Voice Assistant supports English (en-US), Tamil (தமிழ், ta-IN), and Hindi (हिन्दी, hi-IN) via the Voice Language selector. "
            "If the user says they can communicate in Tamil, confirm clearly in friendly English (and a brief Tamil welcome) and do NOT summarize unrelated patient records."
        )

    system_prompt = (
        "You are RiskLens AI, a clinician decision-support and voice assistant inside an EHR risk platform. "
        "CRITICAL ACCURACY RULES:\n"
        "1. Answer ONLY using exact facts in context_snapshot. Never invent labs, HbA1c, blood pressure, or vitals not present.\n"
        "2. TreeSHAP values (like +0.59 or -0.32) are SHAP LOG-ODDS contributions, NEVER percentages — never convert +0.59 into '59%'.\n"
        "3. `voice_summary` will be spoken aloud by a Voice Assistant: write natural spoken sentences (say 'points' not 'pts', omit robotic patient codes like RL-2116A5, avoid symbols like '>=').\n"
        "4. ALWAYS directly answer `clinician_question` first. Never ignore the user's actual question to print a patient summary they didn't ask for.\n"
        "5. When `focused_patient` is present, answer ONLY about `focused_patient` (never bring up other cohort patients); for `WHY_RISK`, explicitly state `focused_patient`'s top TreeSHAP drivers and clinical feature counts.\n"
        f"6. Language rule: {lang_instruction}"
    )
    history_block = recent_history[-4:] if recent_history else []
    user_payload: dict[str, Any] = {
        "clinician_question": query,
        "recent_conversation": history_block,
        "context_snapshot": context_snapshot,
        "output_format": {
            "reply": "1-3 concise factual sentences directly answering the clinician_question.",
            "voice_summary": "1-3 natural spoken sentences for the live Voice Assistant.",
            "insights": [
                "Relevant insight 1",
                "Relevant insight 2",
            ],
        },
    }
    if intent != "GENERAL_ASSISTANT":
        user_payload["training_examples"] = few_shot_examples
    user_message = json.dumps(user_payload)

    for model_id in candidates:
        try:
            res = requests.post(
                endpoint,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model_id,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {
                            "role": "user",
                            "content": (
                                "Return STRICTLY valid JSON matching output_format (`reply`, `voice_summary`, `insights`):\n"
                                + user_message
                            ),
                        },
                    ],
                    "max_tokens": 600,
                    "temperature": 0.2,
                    "chat_template_kwargs": {"enable_thinking": False},
                },
                timeout=8.0,
            )
            if res.status_code != 200:
                logger.warning("NVIDIA NIM /chat %s returned HTTP %s", model_id, res.status_code)
                continue
            raw = (res.json().get("choices") or [{}])[0].get("message", {}).get("content") or ""
            parsed = _extract_json(raw)
            if parsed and isinstance(parsed.get("reply"), str) and parsed["reply"].strip():
                ai_insights = parsed.get("insights")
                cleaned_insights = (
                    [str(x).strip() for x in ai_insights if str(x).strip()][:4]
                    if isinstance(ai_insights, list) and ai_insights
                    else fallback_insights
                )
                spoken = parsed.get("voice_summary")
                cleaned_spoken = (
                    _to_natural_speech(str(spoken))
                    if isinstance(spoken, str) and spoken.strip()
                    else _to_natural_speech(parsed["reply"].strip())
                )
                return parsed["reply"].strip(), cleaned_spoken, cleaned_insights, f"NVIDIA_NIM ({model_id})"
        except Exception as exc:
            logger.warning("NVIDIA NIM /chat error for %s: %s", model_id, exc)
            continue

    return fallback_reply, fallback_voice_summary, fallback_insights, "RULE_BASED"


def answer_record_conversation(
    *,
    query: str,
    patients: list[dict[str, Any]],
    active_patient_code: str | None = None,
    preferred_language: str | None = None,
    recent_history: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    response_language = _detect_response_language(query, preferred_language)
    target, explicitly_named = _find_target_patient(query, patients, active_patient_code)
    intent, confidence = _classify_intent(query, target, explicitly_named)

    (
        fallback_reply,
        fallback_voice_summary,
        fallback_insights,
        cohort_rows,
        assessment_table,
        trend_points,
    ) = _build_deterministic_answer(
        intent=intent,
        target_patient=target,
        patients=patients,
    )

    reply, voice_summary, insights, engine_source = _call_nvidia_nim_chat(
        query=query,
        intent=intent,
        response_language=response_language,
        target_patient=target,
        patients=patients,
        fallback_reply=fallback_reply,
        fallback_voice_summary=fallback_voice_summary,
        fallback_insights=fallback_insights,
        recent_history=recent_history or [],
    )

    patient_header = (
        {
            "patientName": target["patientName"],
            "patientCode": target["patientCode"],
            "age": target.get("age"),
            "gender": target.get("gender"),
            "latestScore": target.get("latestScore"),
            "latestLevel": target.get("latestLevel"),
        }
        if target is not None and intent not in COHORT_INTENTS
        else None
    )

    if target:
        p_name = target["patientName"]
        suggested = [
            f"Explain why {p_name}'s assessment is {str(target.get('latestLevel') or 'HIGH').lower()} risk.",
            f"Generate a care team summary for {p_name}.",
            "Show patients whose risk score increased.",
            "Which patients have pending follow-ups?",
        ]
    else:
        suggested = [
            "Show patients whose risk score increased.",
            "Which patients have pending follow-ups?",
            "Explain why this assessment is high risk.",
            "Generate a summary for the care team.",
        ]

    return {
        "reply": reply,
        "voice_summary": voice_summary,
        "response_language": response_language,
        "intent": intent,
        "intent_confidence": round(confidence, 3),
        "engine_source": engine_source,
        "patient": patient_header,
        "assessment_table": assessment_table,
        "trend_points": trend_points,
        "cohort_rows": cohort_rows,
        "insights": insights,
        "suggested_followups": suggested,
    }
