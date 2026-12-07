from typing import Literal
from pydantic import BaseModel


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
) -> list[StructuredRecommendation]:
    """
    Rule-based clinical recommendation knowledge base driven by LightGBM
    TreeSHAP feature contributions and patient clinical inputs.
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
    return recs[:6]
