import json
import logging
import os
import re
from typing import Literal

import requests
from pydantic import BaseModel

logger = logging.getLogger(__name__)

NVIDIA_DEFAULT_ENDPOINT = "https://integrate.api.nvidia.com/v1/chat/completions"
NVIDIA_DEFAULT_MODEL = "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning"
NVIDIA_DEFAULT_FALLBACK_MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b"
_NIM_CACHE: dict[tuple, dict[str, dict[str, str]]] = {}
_NIM_CACHE_MAX = 128


class StructuredRecommendation(BaseModel):
    id: str
    title: str
    description: str
    priority: Literal["HIGH", "MEDIUM", "LOW"]
    category: Literal[
        "MEDICATION",
        "CONDITIONS",
        "FOLLOW_UP",
        "UTILIZATION",
        "CARE_COORDINATION",
        "PREVENTIVE",
    ]
    trigger_feature: str
    trigger_shap: float
    rationale: str
    review_status: Literal["PENDING_REVIEW", "APPROVED", "DEFERRED"] = "PENDING_REVIEW"


def _priority_rank(priority: str) -> int:
    return {"HIGH": 0, "MEDIUM": 1, "LOW": 2}.get(priority, 3)


def _extract_json_object(raw_text: str) -> dict | None:
    """Extract a JSON object from raw NIM model output (handles optional markdown fences)."""
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, flags=re.DOTALL)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    else:
        brace_start = cleaned.find("{")
        brace_end = cleaned.rfind("}")
        if brace_start != -1 and brace_end > brace_start:
            cleaned = cleaned[brace_start : brace_end + 1]
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        return None


def _call_nvidia_nim(
    *,
    patient_summary: dict,
    shap_summary: list[dict],
    recs: list[StructuredRecommendation],
) -> tuple[dict[str, dict[str, str]] | None, str | None]:
    """Call NVIDIA NIM chat completions to enrich rule-triggered clinical recommendations."""
    api_key = os.getenv("NVIDIA_API_KEY", "").strip()
    if not api_key:
        return None, None

    endpoint = os.getenv("NVIDIA_NIM_ENDPOINT", NVIDIA_DEFAULT_ENDPOINT).strip()
    primary_model = os.getenv("NVIDIA_NIM_MODEL", NVIDIA_DEFAULT_MODEL).strip()
    fallback_model = os.getenv("NVIDIA_NIM_FALLBACK_MODEL", NVIDIA_DEFAULT_FALLBACK_MODEL).strip()
    candidate_models = [m for m in dict.fromkeys([primary_model, fallback_model]) if m]

    cache_key = (
        tuple(sorted(patient_summary.items())),
        tuple((r.id, r.priority, round(r.trigger_shap, 2)) for r in recs),
        primary_model,
    )
    if cache_key in _NIM_CACHE:
        return _NIM_CACHE[cache_key], primary_model

    system_prompt = (
        "You are a clinical decision-support assistant embedded in RiskLens. "
        "Rewrite and personalize pre-selected clinical care coordination recommendations using ONLY "
        "the patient metrics, LightGBM risk score, and TreeSHAP feature contributions provided. "
        "Do not invent diagnoses, lab values, or medication names. Keep language actionable for a "
        "reviewing clinician/care manager, concise (1-2 sentences each), and framed as supportive guidance."
    )
    user_payload = {
        "patient": patient_summary,
        "top_shap_drivers": shap_summary,
        "triggered_recommendations": [
            {
                "id": r.id,
                "title": r.title,
                "priority": r.priority,
                "trigger_feature": r.trigger_feature,
                "trigger_shap": r.trigger_shap,
                "baseline_description": r.description,
            }
            for r in recs
        ],
        "output_schema_example": {
            recs[0].id if recs else "rec-medication-review": {
                "description": "Personalized 1-2 sentence clinical action grounded in patient inputs",
                "rationale": "Plain-language explanation tying this factor's SHAP impact to risk",
            }
        },
    }

    for model_id in candidate_models:
        try:
            resp = requests.post(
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
                                "Return STRICTLY a JSON object where EVERY key is an id from triggered_recommendations "
                                "and EVERY value is an object with 'description' and 'rationale' strings "
                                "(matching output_schema_example, no extra wrapper or prose):\n"
                                + json.dumps(user_payload)
                            ),
                        },
                    ],
                    "max_tokens": 700,
                    "temperature": 0.25,
                    "chat_template_kwargs": {"enable_thinking": False},
                },
                timeout=20.0,
            )
            if resp.status_code != 200:
                logger.warning("NVIDIA NIM %s returned HTTP %s", model_id, resp.status_code)
                continue

            data = resp.json()
            message = (data.get("choices") or [{}])[0].get("message", {})
            raw_content = message.get("content") or ""
            parsed = _extract_json_object(raw_content)
            if not parsed:
                continue

            rec_updates = parsed.get("recommendations", parsed)
            if isinstance(rec_updates, dict):
                if len(_NIM_CACHE) >= _NIM_CACHE_MAX:
                    _NIM_CACHE.pop(next(iter(_NIM_CACHE)))
                _NIM_CACHE[cache_key] = rec_updates
                return rec_updates, model_id
        except Exception as exc:
            logger.warning("NVIDIA NIM call failed for %s: %s", model_id, exc)
            continue

    return None, None


def get_recommendation_engine_info() -> dict[str, str | bool]:
    has_key = bool(os.getenv("NVIDIA_API_KEY", "").strip())
    return {
        "mode": "NVIDIA_NIM" if has_key else "RULE_BASED",
        "nvidia_configured": has_key,
        "nvidia_model": os.getenv("NVIDIA_NIM_MODEL", NVIDIA_DEFAULT_MODEL) if has_key else "",
    }


def generate_structured_recommendations(
    *,
    age: float,
    previous_visits: int,
    previous_inpatients: int,
    condition_count: int,
    medication_count: int,
    days_since_last_visit: int,
    risk_level: str,
    shap_map: dict[str, float],
    risk_score: float = 0.0,
    gender: str = "U",
    use_llm: bool = True,
) -> list[StructuredRecommendation]:
    """
    Two-stage clinical recommendation engine:
      1. Deterministic Python + TreeSHAP knowledge-base rules (always available offline).
      2. Optional NVIDIA NIM clinical insight enrichment grounded in SHAP values & patient inputs.
    """
    recs: list[StructuredRecommendation] = []

    med_shap = round(float(shap_map.get("MEDICATION_COUNT", 0.0)), 4)
    cond_shap = round(float(shap_map.get("CONDITION_COUNT", 0.0)), 4)
    days_shap = round(float(shap_map.get("DAYS_SINCE_LAST_VISIT", 0.0)), 4)
    visits_shap = round(float(shap_map.get("PREVIOUS_VISITS", 0.0)), 4)
    age_shap = round(float(shap_map.get("AGE", 0.0)), 4)

    # 1. Medication-related concerns -> Medication reconciliation & review
    if med_shap > 0.02 or medication_count >= 5:
        priority: Literal["HIGH", "MEDIUM", "LOW"] = (
            "HIGH"
            if (med_shap >= 0.15 or medication_count >= 10 or (risk_level == "HIGH" and medication_count >= 5))
            else "MEDIUM"
        )
        recs.append(
            StructuredRecommendation(
                id="rec-medication-review",
                title="Medication Review",
                description=(
                    f"Review current medications ({medication_count} active) for "
                    "appropriateness, drug-drug interactions, and dosage optimization."
                ),
                priority=priority,
                category="MEDICATION",
                trigger_feature="MEDICATION_COUNT",
                trigger_shap=med_shap,
                rationale=(
                    f"Active Medications contributed {med_shap:+.3f} SHAP log-odds "
                    f"with {medication_count} documented medications."
                ),
            )
        )

    # 2. Multiple active conditions -> Chronic condition management
    if cond_shap > 0.02 or condition_count >= 3:
        priority = (
            "HIGH"
            if (cond_shap >= 0.12 or condition_count >= 5 or (risk_level == "HIGH" and condition_count >= 3))
            else "MEDIUM"
        )
        recs.append(
            StructuredRecommendation(
                id="rec-chronic-conditions",
                title="Chronic Condition Management",
                description=(
                    f"Ensure optimal control of existing conditions ({condition_count} active), "
                    "including regular monitoring and treatment adherence."
                ),
                priority=priority,
                category="CONDITIONS",
                trigger_feature="CONDITION_COUNT",
                trigger_shap=cond_shap,
                rationale=(
                    f"Active Conditions contributed {cond_shap:+.3f} SHAP log-odds "
                    f"across {condition_count} documented conditions."
                ),
            )
        )

    # 3. Gap since last visit -> Schedule follow-up visit
    if days_shap > 0.02 or days_since_last_visit >= 30:
        if days_since_last_visit >= 180 or (risk_level == "HIGH" and days_shap > 0.05):
            priority = "HIGH"
            window = "within 7 days"
        else:
            priority = "MEDIUM"
            window = "within the next 2–4 weeks"

        recs.append(
            StructuredRecommendation(
                id="rec-followup-visit",
                title="Schedule Follow-up Visit",
                description=(
                    f"Last visit was {days_since_last_visit} days ago. Consider a follow-up "
                    f"{window} for risk reassessment and care plan review."
                ),
                priority=priority,
                category="FOLLOW_UP",
                trigger_feature="DAYS_SINCE_LAST_VISIT",
                trigger_shap=days_shap,
                rationale=(
                    f"Days Since Last Visit contributed {days_shap:+.3f} SHAP log-odds "
                    f"({days_since_last_visit} days elapsed)."
                ),
            )
        )

    # 4. Frequent hospital / outpatient visits -> Admission & utilization review
    if visits_shap > 0.02 or previous_visits >= 8 or previous_inpatients >= 1:
        priority = (
            "HIGH"
            if (previous_inpatients >= 2 or previous_visits >= 14 or risk_level == "HIGH")
            else "MEDIUM"
        )
        recs.append(
            StructuredRecommendation(
                id="rec-utilization-review",
                title="Admission & Utilization Review",
                description=(
                    f"Review recent encounter history ({previous_visits} prior visits, "
                    f"{previous_inpatients} inpatient stays) for preventable readmission triggers."
                ),
                priority=priority,
                category="UTILIZATION",
                trigger_feature="PREVIOUS_VISITS",
                trigger_shap=visits_shap,
                rationale=(
                    f"Prior encounter pattern ({previous_visits} visits, {previous_inpatients} "
                    f"inpatients) contributed {visits_shap:+.3f} SHAP log-odds."
                ),
            )
        )

    # 5. Multiple positive SHAP risk drivers -> Multidisciplinary Care Coordination
    positive_drivers = [(k, v) for k, v in shap_map.items() if v > 0.02]
    if len(positive_drivers) >= 2 or risk_level in ("MODERATE", "HIGH"):
        top_feat, top_val = max(
            positive_drivers, key=lambda kv: kv[1], default=("AGE", age_shap)
        )
        recs.append(
            StructuredRecommendation(
                id="rec-care-coordination",
                title="Care Coordination",
                description=(
                    "Consider a multidisciplinary review (primary care, specialist, and care "
                    "manager) due to multiple compounding risk factors."
                ),
                priority="HIGH" if risk_level == "HIGH" else "MEDIUM",
                category="CARE_COORDINATION",
                trigger_feature=top_feat,
                trigger_shap=round(float(top_val), 4),
                rationale=(
                    f"{len(positive_drivers)} clinical factors increased predicted risk; "
                    f"strongest driver is {top_feat} ({top_val:+.3f} SHAP)."
                ),
            )
        )

    # 6. Age-related risk factor (when age is a top positive driver)
    if age >= 65 or age_shap >= 0.15:
        recs.append(
            StructuredRecommendation(
                id="rec-age-screening",
                title="Age-Specific Clinical Screening",
                description=(
                    f"Patient age ({age:.0f} yrs) contributes positively to risk; verify "
                    "age-appropriate preventive labs, mobility, and vitals monitoring."
                ),
                priority="MEDIUM",
                category="PREVENTIVE",
                trigger_feature="AGE",
                trigger_shap=age_shap,
                rationale=f"Patient Age contributed {age_shap:+.3f} SHAP log-odds.",
            )
        )

    # 7. Baseline Preventive & Lifestyle Guidance (always included)
    recs.append(
        StructuredRecommendation(
            id="rec-preventive-lifestyle",
            title="Preventive & Lifestyle Guidance",
            description=(
                "Encourage evidence-based lifestyle measures such as a balanced diet, "
                "regular physical activity, and continued risk factor monitoring."
            ),
            priority="LOW",
            category="PREVENTIVE",
            trigger_feature="AGE",
            trigger_shap=age_shap,
            rationale="Baseline preventive recommendation for ongoing patient engagement.",
        )
    )

    recs.sort(key=lambda r: (_priority_rank(r.priority), -abs(r.trigger_shap)))
    selected = recs[:6]

    if use_llm and os.getenv("NVIDIA_API_KEY", "").strip():
        patient_summary = {
            "age": round(float(age), 1),
            "gender": gender,
            "previous_visits": int(previous_visits),
            "previous_inpatients": int(previous_inpatients),
            "condition_count": int(condition_count),
            "medication_count": int(medication_count),
            "days_since_last_visit": int(days_since_last_visit),
            "risk_score": round(float(risk_score), 2),
            "risk_level": risk_level,
        }
        shap_summary = [
            {"feature": k, "shap_log_odds": round(float(v), 4)}
            for k, v in sorted(shap_map.items(), key=lambda kv: abs(kv[1]), reverse=True)[:5]
        ]
        enriched, used_model = _call_nvidia_nim(
            patient_summary=patient_summary,
            shap_summary=shap_summary,
            recs=selected,
        )
        if enriched:
            updated: list[StructuredRecommendation] = []
            for rec in selected:
                item = enriched.get(rec.id)
                if isinstance(item, dict):
                    desc = str(item.get("description") or "").strip()
                    rat = str(item.get("rationale") or "").strip()
                    updated.append(
                        rec.model_copy(
                            update={
                                "description": desc if desc else rec.description,
                                "rationale": (
                                    f"{rat} [AI insight via {used_model}]"
                                    if rat
                                    else f"{rec.rationale} [AI insight via {used_model}]"
                                ),
                            }
                        )
                    )
                elif isinstance(item, str) and item.strip():
                    updated.append(
                        rec.model_copy(
                            update={
                                "description": item.strip(),
                                "rationale": f"{rec.rationale} [AI insight via {used_model}]",
                            }
                        )
                    )
                else:
                    updated.append(rec)
            return updated

    return selected
