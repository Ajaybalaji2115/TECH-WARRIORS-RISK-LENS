import json
import logging
import os
import re
from typing import Any

import numpy as np
import pandas as pd
import requests

logger = logging.getLogger(__name__)

NVIDIA_DEFAULT_ENDPOINT = "https://integrate.api.nvidia.com/v1/chat/completions"
NVIDIA_DEFAULT_MODEL = "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning"
NVIDIA_DEFAULT_FALLBACK_MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b"


def _extract_json(raw_text: str) -> dict[str, Any] | None:
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, flags=re.DOTALL)
    if fence:
        cleaned = fence.group(1).strip()
    else:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end > start:
            cleaned = cleaned[start : end + 1]
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        return None


def _call_nvidia_json(system_prompt: str, user_prompt: str, max_tokens: int = 550) -> tuple[dict[str, Any] | None, str | None]:
    api_key = os.getenv("NVIDIA_API_KEY", "").strip()
    if not api_key:
        return None, None

    endpoint = os.getenv("NVIDIA_NIM_ENDPOINT", NVIDIA_DEFAULT_ENDPOINT).strip()
    primary_model = os.getenv("NVIDIA_NIM_MODEL", NVIDIA_DEFAULT_MODEL).strip()
    fallback_model = os.getenv("NVIDIA_NIM_FALLBACK_MODEL", NVIDIA_DEFAULT_FALLBACK_MODEL).strip()
    candidates = [m for m in dict.fromkeys([primary_model, fallback_model]) if m]

    for idx, model_id in enumerate(candidates):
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
                        {"role": "user", "content": user_prompt},
                    ],
                    "max_tokens": max_tokens,
                    "temperature": 0.25,
                    "chat_template_kwargs": {"enable_thinking": False},
                },
                timeout=14.0 if idx == 0 else 10.0,
            )
            if resp.status_code != 200:
                logger.warning("NVIDIA NIM %s returned HTTP %s", model_id, resp.status_code)
                continue
            data = resp.json()
            raw_content = ((data.get("choices") or [{}])[0].get("message") or {}).get("content") or ""
            parsed = _extract_json(raw_content)
            if parsed:
                return parsed, model_id
        except Exception as exc:
            logger.warning("NVIDIA NIM error for %s: %s", model_id, exc)
            continue

    return None, None


def _classify_level(score: float) -> str:
    if score >= 65.0:
        return "HIGH"
    if score >= 35.0:
        return "MODERATE"
    return "LOW"


def optimize_care_path(
    *,
    model: Any,
    features: list[str],
    baseline: dict[str, Any],
    target_score: float = 35.0,
) -> dict[str, Any]:
    """Find diverse counterfactual interventions using LightGBM + TreeSHAP + NVIDIA NIM."""
    age = float(baseline["age"])
    prev_visits = int(baseline["previous_visits"])
    prev_inpatients = int(baseline["previous_inpatients"])
    cond_count = int(baseline["condition_count"])
    med_count = int(baseline["medication_count"])
    days_gap = int(baseline["days_since_last_visit"])
    is_female = str(baseline["gender"]).upper().startswith("F")

    base_row = {
        "AGE": age,
        "PREVIOUS_VISITS": float(prev_visits),
        "PREVIOUS_INPATIENTS": float(prev_inpatients),
        "CONDITION_COUNT": float(cond_count),
        "MEDICATION_COUNT": float(med_count),
        "DAYS_SINCE_LAST_VISIT": float(days_gap),
        "GENDER_F": 1.0 if is_female else 0.0,
        "GENDER_M": 0.0 if is_female else 1.0,
    }
    base_df = pd.DataFrame([base_row])[features]
    base_proba = float(model.predict_proba(base_df)[0][1])
    base_score = round(base_proba * 100.0, 2)
    base_level = _classify_level(base_score)

    # Candidate clinically modifiable levels
    med_candidates = sorted({
        med_count,
        max(1, med_count - 2),
        max(1, round(med_count * 0.7)),
        max(1, round(med_count * 0.5)),
        min(med_count, 5),
    })
    gap_candidates = sorted({
        days_gap,
        min(days_gap, 30),
        min(days_gap, 14),
        7 if days_gap > 14 else days_gap,
        45 if days_gap < 15 else min(days_gap, 45),
    })
    cond_candidates = sorted({
        cond_count,
        max(1, cond_count - 1),
        max(1, cond_count - 2),
    })
    visit_candidates = sorted({
        prev_visits,
        max(1, prev_visits - 1),
        max(1, prev_visits - 3),
    })

    candidate_rows: list[dict[str, float]] = []
    seen_tuples: set[tuple[int, int, int, int]] = set()
    for m in med_candidates:
        for g in gap_candidates:
            for c in cond_candidates:
                for v in visit_candidates:
                    if (m, g, c, v) == (med_count, days_gap, cond_count, prev_visits):
                        continue
                    key = (m, g, c, v)
                    if key in seen_tuples:
                        continue
                    seen_tuples.add(key)
                    candidate_rows.append({
                        "AGE": age,
                        "PREVIOUS_VISITS": float(v),
                        "PREVIOUS_INPATIENTS": float(prev_inpatients),
                        "CONDITION_COUNT": float(c),
                        "MEDICATION_COUNT": float(m),
                        "DAYS_SINCE_LAST_VISIT": float(g),
                        "GENDER_F": base_row["GENDER_F"],
                        "GENDER_M": base_row["GENDER_M"],
                    })

    if not candidate_rows:
        candidate_rows.append(dict(base_row))

    cand_df = pd.DataFrame(candidate_rows)[features]
    probas = model.predict_proba(cand_df)[:, 1]

    scored: list[dict[str, Any]] = []
    for idx, prob in enumerate(probas):
        r = candidate_rows[idx]
        sim_score = round(float(prob) * 100.0, 2)
        delta = round(sim_score - base_score, 2)
        changed_count = (
            (1 if int(r["MEDICATION_COUNT"]) != med_count else 0)
            + (1 if int(r["DAYS_SINCE_LAST_VISIT"]) != days_gap else 0)
            + (1 if int(r["CONDITION_COUNT"]) != cond_count else 0)
            + (1 if int(r["PREVIOUS_VISITS"]) != prev_visits else 0)
        )
        effort = (
            abs(int(r["MEDICATION_COUNT"]) - med_count) * 1.4
            + abs(int(r["CONDITION_COUNT"]) - cond_count) * 2.2
            + abs(int(r["PREVIOUS_VISITS"]) - prev_visits) * 0.9
            + (0.8 if int(r["DAYS_SINCE_LAST_VISIT"]) != days_gap else 0.0)
        )
        scored.append({
            "idx": idx,
            "row": r,
            "risk_score": sim_score,
            "risk_level": _classify_level(sim_score),
            "delta": delta,
            "changed_count": changed_count,
            "effort": round(effort, 2),
        })

    # Pick 3 diverse optimal pathways: Quick Win (1-2 changes), Balanced, Intensive
    improvements = [s for s in scored if s["delta"] < 0]
    if not improvements:
        improvements = sorted(scored, key=lambda s: s["risk_score"])

    selected: list[tuple[str, dict[str, Any]]] = []
    used_indices: set[int] = set()

    quick_pool = [s for s in improvements if s["changed_count"] <= 2] or improvements
    quick_best = min(quick_pool, key=lambda s: (s["risk_score"] + s["effort"] * 0.8))
    selected.append(("Quick Win Intervention", quick_best))
    used_indices.add(quick_best["idx"])

    target_pool = [s for s in improvements if s["idx"] not in used_indices and s["risk_score"] <= target_score]
    if not target_pool:
        target_pool = [s for s in improvements if s["idx"] not in used_indices]
    if target_pool:
        balanced_best = min(target_pool, key=lambda s: (s["effort"] * 1.1 + s["risk_score"] * 0.5))
        selected.append(("Balanced Care Plan", balanced_best))
        used_indices.add(balanced_best["idx"])

    remaining = [s for s in improvements if s["idx"] not in used_indices]
    if remaining:
        intensive_best = min(remaining, key=lambda s: (s["risk_score"], s["effort"]))
        selected.append(("Maximum Risk Reduction", intensive_best))

    # Build structured counterfactual payloads
    options: list[dict[str, Any]] = []
    for label, item in selected:
        r = item["row"]
        changes: list[dict[str, Any]] = []
        if int(r["MEDICATION_COUNT"]) != med_count:
            changes.append({
                "field": "medicationCount",
                "label": "Active Medications",
                "from": med_count,
                "to": int(r["MEDICATION_COUNT"]),
            })
        if int(r["DAYS_SINCE_LAST_VISIT"]) != days_gap:
            changes.append({
                "field": "daysSinceLastVisit",
                "label": "Days Since Last Visit",
                "from": days_gap,
                "to": int(r["DAYS_SINCE_LAST_VISIT"]),
            })
        if int(r["CONDITION_COUNT"]) != cond_count:
            changes.append({
                "field": "conditionCount",
                "label": "Active Conditions",
                "from": cond_count,
                "to": int(r["CONDITION_COUNT"]),
            })
        if int(r["PREVIOUS_VISITS"]) != prev_visits:
            changes.append({
                "field": "previousVisits",
                "label": "Previous Visits",
                "from": prev_visits,
                "to": int(r["PREVIOUS_VISITS"]),
            })

        change_summary = ", ".join(f"{c['label']}: {c['from']} -> {c['to']}" for c in changes) or "Maintain current regimen"
        options.append({
            "id": label.lower().replace(" ", "_"),
            "strategy_name": label,
            "projected_score": item["risk_score"],
            "projected_level": item["risk_level"],
            "score_delta": item["delta"],
            "effort_index": item["effort"],
            "changes": changes,
            "simulated_inputs": {
                "age": age,
                "gender": "F" if is_female else "M",
                "previousVisits": int(r["PREVIOUS_VISITS"]),
                "previousInpatients": prev_inpatients,
                "conditionCount": int(r["CONDITION_COUNT"]),
                "medicationCount": int(r["MEDICATION_COUNT"]),
                "daysSinceLastVisit": int(r["DAYS_SINCE_LAST_VISIT"]),
            },
            "rationale": f"Achieves {item['delta']:+.2f} pts ({base_score:.1f} -> {item['risk_score']:.1f}, {item['risk_level']}) via {change_summary}.",
        })

    # Optional NVIDIA NIM clinical brief enrichment
    engine_source = "LIGHTGBM_COUNTERFACTUAL"
    executive_summary = (
        f"LightGBM counterfactual search evaluated {len(candidate_rows)} clinically feasible parameter combinations "
        f"from baseline score {base_score:.1f} ({base_level}) toward target {target_score:.1f}."
    )

    nim_prompt = json.dumps({
        "baseline": {
            "score": base_score,
            "level": base_level,
            "age": age,
            "medications": med_count,
            "conditions": cond_count,
            "previous_visits": prev_visits,
            "previous_inpatients": prev_inpatients,
            "days_since_last_visit": days_gap,
        },
        "target_score": target_score,
        "top_counterfactual_options": [
            {
                "id": o["id"],
                "strategy_name": o["strategy_name"],
                "projected_score": o["projected_score"],
                "score_delta": o["score_delta"],
                "changes": o["changes"],
            }
            for o in options
        ],
    })
    parsed, used_model = _call_nvidia_json(
        system_prompt=(
            "You are RiskLens AI Care-Path Optimizer. Given verified LightGBM counterfactual risk simulations, "
            "write concise, practical clinician guidance explaining each care-path option without inventing labs or diagnoses."
        ),
        user_prompt=(
            "Return STRICTLY a JSON object with keys 'executive_summary' (1-2 sentences) and 'rationales' "
            "(an object mapping each option id from top_counterfactual_options to a concise 1-2 sentence clinical rationale):\n"
            + nim_prompt
        ),
        max_tokens=550,
    )
    if parsed:
        if isinstance(parsed.get("executive_summary"), str) and parsed["executive_summary"].strip():
            executive_summary = parsed["executive_summary"].strip()
        rats = parsed.get("rationales")
        if isinstance(rats, dict):
            for o in options:
                val = rats.get(o["id"])
                if isinstance(val, str) and val.strip():
                    o["rationale"] = val.strip()
        if used_model:
            engine_source = f"LIGHTGBM + NVIDIA_NIM ({used_model})"

    return {
        "baseline_score": base_score,
        "baseline_level": base_level,
        "target_score": target_score,
        "candidates_evaluated": len(candidate_rows),
        "executive_summary": executive_summary,
        "engine_source": engine_source,
        "options": options,
    }


def generate_clinical_handoff(
    *,
    patient: dict[str, Any],
    language: str = "en-US",
) -> dict[str, Any]:
    """Generate a structured SBAR clinical handoff + patient-friendly summary via NVIDIA NIM."""
    name = str(patient.get("patientName") or "Patient")
    code = str(patient.get("patientCode") or "N/A")
    age = patient.get("age", "N/A")
    gender = "Female" if str(patient.get("gender", "")).upper().startswith("F") else "Male"
    score = float(patient.get("riskScore") or 0.0)
    level = str(patient.get("riskLevel") or _classify_level(score))
    visits = int(patient.get("previousVisits") or 0)
    inpatients = int(patient.get("previousInpatients") or 0)
    conditions = int(patient.get("conditionCount") or 0)
    meds = int(patient.get("medicationCount") or 0)
    gap = int(patient.get("daysSinceLastVisit") or 0)
    trend_dir = str(patient.get("trendDirection") or "STABLE")
    delta = patient.get("latestDelta")
    drivers = patient.get("riskDrivers") or []
    care_notes = patient.get("careNotes") or []
    documents = patient.get("documents") or []
    recs = patient.get("recommendations") or []

    top_drivers = [
        f"{d.get('label', d.get('feature'))} ({float(d.get('contribution', 0)):+.3f} SHAP)"
        for d in drivers[:3]
    ]
    drivers_text = ", ".join(top_drivers) if top_drivers else "Age, medications, and visit recency"

    open_notes = [n for n in care_notes if str(n.get("status", "")).upper() != "COMPLETED"]
    delta_text = f" ({float(delta):+.1f} pts vs prior visit)" if delta is not None else ""

    lang_label = "English"
    if str(language).lower().startswith("ta"):
        lang_label = "Tamil (தமிழ்)"
        fallback = {
            "situation": (
                f"{name} ({code}), வயது {age} ({'பெண்' if gender == 'Female' else 'ஆண்'}), "
                f"தற்போது {level} அபாய நிலையில் உள்ளார் (மதிப்பெண் {score:.1f}/100{delta_text})."
            ),
            "background": (
                f"மருத்துவப் பதிவில் {conditions} நாள்பட்ட நோய்கள், {meds} மருந்துகள், "
                f"{visits} முந்தைய வருகைகள், {inpatients} உள்நோயாளி அனுமதிகள் மற்றும் "
                f"கடைசி வருகைக்குப் பிறகு {gap} நாட்கள் பதிவாகியுள்ளன ({len(open_notes)} நிலுவைப் பணிகள்)."
            ),
            "assessment": (
                f"முக்கிய TreeSHAP அபாயக் காரணிகள்: {drivers_text}. "
                + (
                    "அதிக மருந்துகள் மற்றும் தொடர் கண்காணிப்பு தேவைப்படுகிறது."
                    if score >= 65
                    else "தொடர் தடுப்பு கண்காணிப்பு மற்றும் மருந்து ஒழுங்குமுறை பரிந்துரைக்கப்படுகிறது."
                )
            ),
            "recommendation": (
                f"{'7 நாட்களுக்குள்' if level == 'HIGH' else '30 நாட்களுக்குள்'} மருத்துவர் மற்றும் "
                f"மருத்துவக் குழுவின் நேரடி மதிப்பாய்வு மற்றும் மருந்து பரிசீலனைக்கு ஏற்பாடு செய்யவும்."
            ),
            "watchlist": [
                f"மருந்து சுமையை கண்காணிக்கவும் ({meds} மருந்துகள்)",
                f"தொடர் வருகை இடைவெளியை கவனிக்கவும் ({gap} நாட்கள்)",
                f"{len(open_notes)} நிலுவை பராமரிப்புப் பணிகளை மதிப்பாய்வு செய்யவும்"
                if open_notes
                else "வழக்கமான மருத்துவ பரிசோதனைகளை உறுதி செய்யவும்",
            ],
            "patient_friendly_summary": (
                f"வணக்கம் {name}, உங்கள் சமீபத்திய உடல்நல மதிப்பீட்டு ஸ்கோர் 100-க்கு {score:.0f} ({level}) ஆகும். "
                f"உங்கள் {meds} மருந்துகள் மற்றும் {conditions} உடல்நல நிலைகளைக் கருத்தில் கொண்டு மருத்துவர் ஆலோசனையைப் பெறவும்."
            ),
            "engine_source": "RULE_BASED",
            "language": language,
        }
    elif str(language).lower().startswith("hi"):
        lang_label = "Hindi (हिन्दी)"
        fallback = {
            "situation": (
                f"{name} ({code}), आयु {age} ({'महिला' if gender == 'Female' else 'पुरुष'}), "
                f"वर्तमान में {level} जोखिम श्रेणी में हैं (स्कोर {score:.1f}/100{delta_text})।"
            ),
            "background": (
                f"क्लिनिकल रिकॉर्ड में {conditions} सक्रिय स्थितियां, {meds} दवाइयां, "
                f"{visits} पिछली विज़िट, {inpatients} अस्पताल भर्ती और अंतिम विज़िट को {gap} दिन दर्ज हैं।"
            ),
            "assessment": (
                f"प्रमुख TreeSHAP जोखिम कारक: {drivers_text}।"
            ),
            "recommendation": (
                f"{'7 दिनों' if level == 'HIGH' else '30 दिनों'} के भीतर डॉक्टर और केयर टीम के साथ फॉलो-अप व दवा समीक्षा करें।"
            ),
            "watchlist": [
                f"दवाओं की संख्या की निगरानी करें ({meds} सक्रिय दवाइयां)",
                f"पिछली विज़िट से अंतराल देखें ({gap} दिन)",
                f"{len(open_notes)} लंबित केयर प्लान कार्यों की समीक्षा करें"
                if open_notes
                else "नियमित जांच शेड्यूल सुनिश्चित करें",
            ],
            "patient_friendly_summary": (
                f"नमस्ते {name}, आपकी हालिया स्वास्थ्य जोखिम जांच का स्कोर 100 में से {score:.0f} ({level}) है। "
                f"कृपया अपनी {meds} दवाइयों और {conditions} स्वास्थ्य स्थितियों की नियमित देखभाल के लिए डॉक्टर से मिलें।"
            ),
            "engine_source": "RULE_BASED",
            "language": language,
        }
    else:
        fallback = {
            "situation": (
                f"{name} ({code}), {age}y {gender}, currently presents at {level} risk "
                f"(LightGBM score {score:.1f}/100{delta_text}, trajectory: {trend_dir})."
            ),
            "background": (
                f"Clinical record documents {conditions} active conditions, {meds} active medications, "
                f"{visits} prior visits, {inpatients} inpatient stays, and {gap} days since last encounter. "
                f"{len(documents)} clinical document(s) and {len(open_notes)} open care-plan item(s) on file."
            ),
            "assessment": (
                f"Top LightGBM TreeSHAP contributors: {drivers_text}. "
                + ("Elevated polypharmacy or inpatient burden requires active monitoring." if score >= 65 else "Maintain preventive monitoring and adherence tracking.")
            ),
            "recommendation": (
                recs[0]
                if recs
                else f"Schedule follow-up coordination within {'7 days' if level == 'HIGH' else '30 days'} and review open care-plan tasks ({len(open_notes)} pending)."
            ),
            "watchlist": [
                f"Monitor medication burden ({meds} active medications)" if meds >= 8 else "Verify ongoing medication adherence",
                f"Address follow-up gap ({gap} days since last visit)" if gap >= 60 else "Maintain timely outpatient follow-up cadence",
                f"Review {len(open_notes)} open care-plan / follow-up task(s)" if open_notes else "Confirm preventive screening schedule",
            ],
            "patient_friendly_summary": (
                f"Hello {name}, your recent health check shows a {level.lower()} care priority score of {score:.0f} out of 100. "
                f"Your care team is focusing on your {meds} medications, {conditions} health conditions, and keeping regular check-ups every few weeks."
            ),
            "engine_source": "RULE_BASED",
            "language": language,
        }

    nim_context = {
        "patient": {
            "name": name,
            "code": code,
            "age": age,
            "gender": gender,
            "risk_score": score,
            "risk_level": level,
            "trend_direction": trend_dir,
            "latest_delta": delta,
            "previous_visits": visits,
            "previous_inpatients": inpatients,
            "condition_count": conditions,
            "medication_count": meds,
            "days_since_last_visit": gap,
        },
        "top_shap_drivers": top_drivers,
        "open_care_notes": [
            {"type": n.get("noteType"), "title": n.get("title"), "dueDate": n.get("dueDate")}
            for n in open_notes[:5]
        ],
        "documents_count": len(documents),
        "recommendations": recs[:4],
        "output_language": lang_label,
    }

    parsed, used_model = _call_nvidia_json(
        system_prompt=(
            "You are RiskLens Clinical Handoff AI. Produce an accurate, concise clinician SBAR handoff, "
            "a red-flag watchlist, and a warm patient-friendly take-home summary grounded ONLY in the provided JSON facts. "
            f"IMPORTANT: Write EVERY text field ('situation', 'background', 'assessment', 'recommendation', every item in 'watchlist', AND 'patient_friendly_summary') ENTIRELY in {lang_label}. "
            "Keep exact patient numbers (like score 73.8, counts, SHAP log-odds numbers) accurate, and never invent labs or diagnoses."
        ),
        user_prompt=(
            f"Return STRICTLY a valid JSON object written ENTIRELY in {lang_label} with keys: "
            f"'situation' (1-2 sentences in {lang_label}), 'background' (1-2 sentences in {lang_label}), "
            f"'assessment' (1-2 sentences citing TreeSHAP drivers in {lang_label}), "
            f"'recommendation' (1-2 actionable sentences in {lang_label}), "
            f"'watchlist' (array of 3 short strings in {lang_label}), and "
            f"'patient_friendly_summary' (2-3 plain-language sentences written in {lang_label}):\n"
            + json.dumps(nim_context)
        ),
        max_tokens=1300,
    )

    if parsed:
        for key in ("situation", "background", "assessment", "recommendation", "patient_friendly_summary"):
            val = parsed.get(key)
            if isinstance(val, str) and val.strip():
                fallback[key] = val.strip()
        wl = parsed.get("watchlist")
        if isinstance(wl, list) and wl:
            fallback["watchlist"] = [str(x).strip() for x in wl[:4] if str(x).strip()]
        if used_model:
            fallback["engine_source"] = f"NVIDIA_NIM ({used_model})"

    return fallback


def _fallback_extract_note(note_text: str) -> dict[str, Any]:
    """Lightweight regex fallback used only when NVIDIA NIM is unreachable."""
    text = note_text.strip()
    age_match = re.search(r"\b(\d{1,3})\s*(?:-?\s*(?:year|yr|yo|y/o)s?\b)", text, re.I)
    age = float(age_match.group(1)) if age_match else 54.0
    age = max(0.0, min(120.0, age))

    is_female = bool(re.search(r"\b(female|woman|she|her|mrs\.?|ms\.?)\b", text, re.I))
    is_male = bool(re.search(r"\b(male|man|he|his|mr\.?)\b", text, re.I))
    gender = "F" if (is_female and not is_male) else ("M" if is_male else "F")

    visits_m = re.search(r"(\d{1,3})\s+(?:prior\s+|previous\s+|outpatient\s+|clinic\s+)?visits?", text, re.I)
    inpat_m = re.search(r"(\d{1,2})\s+(?:prior\s+|previous\s+)?(?:inpatient|hospital(?:ization)?|admission|stay)s?", text, re.I)
    cond_m = re.search(r"(\d{1,2})\s+(?:active\s+|chronic\s+)?conditions?", text, re.I)
    med_m = re.search(r"(\d{1,3})\s+(?:active\s+|current\s+)?(?:medications?|meds|drugs?)", text, re.I)
    gap_m = re.search(r"(\d{1,4})\s+days?\s+(?:ago|since\s+last\s+(?:visit|encounter)|post-discharge)", text, re.I)

    name_m = re.search(r"(?:patient|name)\s*[:\-]?\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)", text)
    code_m = re.search(r"\b(RL-[A-Z0-9]{3,10})\b", text, re.I)

    return {
        "patient_name": name_m.group(1).strip() if name_m else "",
        "patient_code": code_m.group(1).upper() if code_m else "",
        "age": age,
        "gender": gender,
        "previous_visits": int(visits_m.group(1)) if visits_m else 4,
        "previous_inpatients": int(inpat_m.group(1)) if inpat_m else 0,
        "condition_count": int(cond_m.group(1)) if cond_m else 3,
        "medication_count": int(med_m.group(1)) if med_m else 5,
        "days_since_last_visit": int(gap_m.group(1)) if gap_m else 30,
        "conditions_detected": [],
        "medications_detected": [],
        "red_flags": [],
        "evidence": {},
        "clinical_summary": "Parsed key demographic and utilization metrics from the provided clinical note.",
        "engine_source": "HEURISTIC_FALLBACK",
    }


def _clamp_int(val: Any, lo: int, hi: int, default: int) -> int:
    try:
        return max(lo, min(hi, int(round(float(val)))))
    except (TypeError, ValueError):
        return default


def _clamp_float(val: Any, lo: float, hi: float, default: float) -> float:
    try:
        return max(lo, min(hi, round(float(val), 1)))
    except (TypeError, ValueError):
        return default


def extract_clinical_note(*, note_text: str) -> dict[str, Any]:
    """Use NVIDIA NIM LLM to extract structured LightGBM clinical inputs + entities from unstructured text."""
    result = _fallback_extract_note(note_text)

    parsed, used_model = _call_nvidia_json(
        system_prompt=(
            "You are RiskLens Clinical NLP AI. Extract structured clinical parameters from an unstructured "
            "doctor note, discharge summary, or referral letter. Count listed diagnoses/medications carefully "
            "(if 6 specific drugs are named, medication_count is at least 6). Convert weeks/months ago into days "
            "(e.g. '2 weeks ago' -> 14, '3 months ago' -> 90). Only extract facts grounded in the text."
        ),
        user_prompt=(
            "Return STRICTLY a JSON object with keys:\n"
            "- patient_name (string, '' if absent)\n"
            "- patient_code (string, '' if absent)\n"
            "- age (number 0-120)\n"
            "- gender ('F' or 'M')\n"
            "- previous_visits (integer >=0)\n"
            "- previous_inpatients (integer >=0)\n"
            "- condition_count (integer >=0)\n"
            "- medication_count (integer >=0)\n"
            "- days_since_last_visit (integer >=0)\n"
            "- conditions_detected (array of strings)\n"
            "- medications_detected (array of strings)\n"
            "- red_flags (array of short warning strings found in note)\n"
            "- evidence (object mapping extracted field names like age, medication_count, previous_inpatients, days_since_last_visit to short verbatim quotes from the note)\n"
            "- clinical_summary (1-2 sentence clinical summary)\n\n"
            f"CLINICAL NOTE:\n{note_text.strip()}"
        ),
        max_tokens=750,
    )

    if parsed:
        if isinstance(parsed.get("patient_name"), str):
            result["patient_name"] = parsed["patient_name"].strip()
        if isinstance(parsed.get("patient_code"), str):
            result["patient_code"] = parsed["patient_code"].strip().upper()
        result["age"] = _clamp_float(parsed.get("age"), 0.0, 120.0, result["age"])
        raw_g = str(parsed.get("gender") or result["gender"]).strip().upper()
        result["gender"] = "F" if raw_g.startswith("F") else "M"
        result["previous_visits"] = _clamp_int(parsed.get("previous_visits"), 0, 500, result["previous_visits"])
        result["previous_inpatients"] = _clamp_int(parsed.get("previous_inpatients"), 0, 100, result["previous_inpatients"])
        result["condition_count"] = _clamp_int(parsed.get("condition_count"), 0, 100, result["condition_count"])
        result["medication_count"] = _clamp_int(parsed.get("medication_count"), 0, 150, result["medication_count"])
        result["days_since_last_visit"] = _clamp_int(parsed.get("days_since_last_visit"), 0, 3650, result["days_since_last_visit"])

        for list_key in ("conditions_detected", "medications_detected", "red_flags"):
            raw_list = parsed.get(list_key)
            if isinstance(raw_list, list):
                result[list_key] = [str(x).strip() for x in raw_list[:12] if str(x).strip()]

        if isinstance(parsed.get("evidence"), dict):
            result["evidence"] = {
                str(k): str(v).strip()
                for k, v in parsed["evidence"].items()
                if str(v).strip()
            }
        if isinstance(parsed.get("clinical_summary"), str) and parsed["clinical_summary"].strip():
            result["clinical_summary"] = parsed["clinical_summary"].strip()
        if used_model:
            result["engine_source"] = f"NVIDIA_NIM ({used_model})"

    return result


def generate_cohort_briefing(*, patients: list[dict[str, Any]]) -> dict[str, Any]:
    """Synthesize an AI Morning Shift Triage Briefing across the active MySQL patient cohort."""
    if not patients:
        return {
            "headline": "No patient assessments recorded yet.",
            "briefing_summary": "Submit a patient assessment to activate AI cohort triage.",
            "priority_queue": [],
            "cohort_patterns": [],
            "engine_source": "RULE_BASED",
        }

    sorted_pts = sorted(patients, key=lambda p: float(p.get("latestScore") or p.get("riskScore") or 0), reverse=True)
    high_pts = [p for p in sorted_pts if str(p.get("latestLevel") or p.get("riskLevel") or "").upper() == "HIGH"]
    mod_pts = [p for p in sorted_pts if str(p.get("latestLevel") or p.get("riskLevel") or "").upper() == "MODERATE"]
    rising_pts = [p for p in sorted_pts if float(p.get("scoreDelta") or 0) >= 10.0]

    fallback_queue = [
        {
            "patientCode": str(p.get("patientCode") or ""),
            "patientName": str(p.get("patientName") or "Patient"),
            "urgency": str(p.get("latestLevel") or p.get("riskLevel") or "MODERATE"),
            "action": (
                f"Score {float(p.get('latestScore') or p.get('riskScore') or 0):.1f}/100 — "
                f"review {int(p.get('medicationCount') or 0)} meds and schedule follow-up."
            ),
        }
        for p in sorted_pts[:3]
    ]

    fallback = {
        "headline": f"{len(high_pts)} High-Risk and {len(mod_pts)} Moderate-Risk patients active across {len(patients)} cohort records.",
        "briefing_summary": (
            f"Cohort review covers {len(patients)} tracked patients. "
            f"{len(high_pts)} require priority clinical outreach and {len(rising_pts)} show escalating risk trajectories."
        ),
        "priority_queue": fallback_queue,
        "cohort_patterns": [
            f"Top risk concentration: {sorted_pts[0].get('patientName', 'Patient')} ({float(sorted_pts[0].get('latestScore') or sorted_pts[0].get('riskScore') or 0):.1f}/100).",
            f"Polypharmacy watch: {sum(1 for p in sorted_pts if int(p.get('medicationCount') or 0) >= 8)} patient(s) on 8+ active medications.",
            f"Follow-up gap watch: {sum(1 for p in sorted_pts if int(p.get('daysSinceLastVisit') or 0) >= 90)} patient(s) with >=90 days since last visit.",
        ],
        "engine_source": "RULE_BASED",
    }

    compact_cohort = [
        {
            "code": p.get("patientCode"),
            "name": p.get("patientName"),
            "age": p.get("age"),
            "score": p.get("latestScore") or p.get("riskScore"),
            "level": p.get("latestLevel") or p.get("riskLevel"),
            "delta": p.get("scoreDelta"),
            "meds": p.get("medicationCount"),
            "conditions": p.get("conditionCount"),
            "inpatients": p.get("previousInpatients"),
            "daysGap": p.get("daysSinceLastVisit"),
            "openAlerts": len(p.get("alerts") or []),
            "topDrivers": p.get("topDrivers") or [],
        }
        for p in sorted_pts[:15]
    ]

    parsed, used_model = _call_nvidia_json(
        system_prompt=(
            "You are RiskLens Clinical Shift Triage AI. Analyze the live patient cohort JSON and produce an "
            "actionable morning shift briefing identifying who needs outreach first and cross-cohort risk patterns. "
            "Cite only real patient codes, names, and metrics present in the input."
        ),
        user_prompt=(
            "Return STRICTLY a JSON object with keys:\n"
            "- headline (1 concise sentence)\n"
            "- briefing_summary (2-3 clinical sentences)\n"
            "- priority_queue (array of up to 4 objects: {patientCode, patientName, urgency, action})\n"
            "- cohort_patterns (array of 3 concise insight strings)\n\n"
            f"COHORT DATA:\n{json.dumps(compact_cohort)}"
        ),
        max_tokens=700,
    )

    if parsed:
        if isinstance(parsed.get("headline"), str) and parsed["headline"].strip():
            fallback["headline"] = parsed["headline"].strip()
        if isinstance(parsed.get("briefing_summary"), str) and parsed["briefing_summary"].strip():
            fallback["briefing_summary"] = parsed["briefing_summary"].strip()
        if isinstance(parsed.get("priority_queue"), list) and parsed["priority_queue"]:
            fallback["priority_queue"] = [
                {
                    "patientCode": str(x.get("patientCode") or ""),
                    "patientName": str(x.get("patientName") or ""),
                    "urgency": str(x.get("urgency") or "MODERATE").upper(),
                    "action": str(x.get("action") or ""),
                }
                for x in parsed["priority_queue"][:4]
                if isinstance(x, dict) and x.get("patientName")
            ] or fallback_queue
        if isinstance(parsed.get("cohort_patterns"), list) and parsed["cohort_patterns"]:
            fallback["cohort_patterns"] = [str(x).strip() for x in parsed["cohort_patterns"][:4] if str(x).strip()]
        if used_model:
            fallback["engine_source"] = f"NVIDIA_NIM ({used_model})"

    return fallback


def analyze_med_safety(
    *,
    patient: dict[str, Any],
    medications_text: str = "",
) -> dict[str, Any]:
    """Audit polypharmacy burden, drug-class interactions & deprescribing opportunities via NVIDIA NIM."""
    name = str(patient.get("patientName") or "Patient")
    age = float(patient.get("age") or 54.0)
    gender = "Female" if str(patient.get("gender", "")).upper().startswith("F") else "Male"
    meds = int(patient.get("medicationCount") or 0)
    conditions = int(patient.get("conditionCount") or 0)
    inpatients = int(patient.get("previousInpatients") or 0)
    score = float(patient.get("riskScore") or 0.0)
    meds_note = medications_text.strip()

    if meds >= 12 or (meds >= 8 and age >= 65):
        grade = "CRITICAL" if meds >= 15 else "HIGH"
    elif meds >= 5:
        grade = "MODERATE"
    else:
        grade = "LOW"

    fallback = {
        "polypharmacy_grade": grade,
        "medication_count": meds,
        "condition_count": conditions,
        "risk_summary": (
            f"{name} ({age:.0f}y {gender}) has {meds} active medications across {conditions} conditions "
            f"(LightGBM score {score:.1f}/100, {inpatients} prior inpatient stays)."
        ),
        "interactions": [
            {
                "title": "Cumulative Polypharmacy & Adherence Burden" if meds >= 8 else "Baseline Regimen Complexity",
                "severity": "HIGH" if meds >= 10 else ("MODERATE" if meds >= 5 else "LOW"),
                "drugs_or_classes": meds_note if meds_note else f"{meds} active medications",
                "clinical_risk": (
                    "Regimens with 8+ concurrent drugs elevate adverse drug event, orthostatic hypotension, and renal clearance risk."
                    if meds >= 8
                    else "Monitor for duplicate therapy or drug-condition interactions during routine check-ins."
                ),
                "suggested_action": "Conduct structured STOPP/START medication reconciliation at next clinical encounter.",
            }
        ],
        "deprescribing_opportunities": [
            f"Audit all {meds} active prescriptions for duplicate classes or legacy PRN agents." if meds >= 6 else "Maintain annual medication list verification.",
            "Verify therapeutic necessity of any long-term PPIs, sedatives, or overlapping antihypertensives.",
        ],
        "age_renal_cautions": [
            "Age >= 65 increases sensitivity to anticholinergics, loop diuretics, and anticoagulants — confirm eGFR/CrCl."
            if age >= 65
            else "Review renal and hepatic dosing thresholds if new acute therapies are added.",
        ],
        "engine_source": "RULE_BASED",
    }

    nim_payload = {
        "patient": {
            "name": name,
            "age": age,
            "gender": gender,
            "risk_score": score,
            "medication_count": meds,
            "condition_count": conditions,
            "previous_inpatients": inpatients,
        },
        "medications_list_provided": meds_note or "Not itemized (audit general polypharmacy burden for medication_count & age)",
    }

    parsed, used_model = _call_nvidia_json(
        system_prompt=(
            "You are RiskLens Clinical Pharmacology & Polypharmacy AI. Analyze the patient's age, condition count, "
            "medication burden, and any listed medications to identify realistic drug-drug or drug-age safety concerns, "
            "deprescribing opportunities, and renal/geriatric cautions. Frame everything as supportive pharmacist/physician guidance."
        ),
        user_prompt=(
            "Return STRICTLY a JSON object with keys:\n"
            "- polypharmacy_grade ('LOW', 'MODERATE', 'HIGH', or 'CRITICAL')\n"
            "- risk_summary (2 concise clinical sentences)\n"
            "- interactions (array of up to 3 objects: {title, severity ('HIGH'|'MODERATE'|'LOW'), drugs_or_classes, clinical_risk, suggested_action})\n"
            "- deprescribing_opportunities (array of 2-3 concise strings)\n"
            "- age_renal_cautions (array of 2 concise strings)\n\n"
            f"PATIENT MEDICATION DATA:\n{json.dumps(nim_payload)}"
        ),
        max_tokens=800,
    )

    if parsed:
        raw_grade = str(parsed.get("polypharmacy_grade") or grade).strip().upper()
        if raw_grade in {"LOW", "MODERATE", "HIGH", "CRITICAL"}:
            fallback["polypharmacy_grade"] = raw_grade
        if isinstance(parsed.get("risk_summary"), str) and parsed["risk_summary"].strip():
            fallback["risk_summary"] = parsed["risk_summary"].strip()
        if isinstance(parsed.get("interactions"), list) and parsed["interactions"]:
            cleaned_int = []
            for item in parsed["interactions"][:3]:
                if isinstance(item, dict) and item.get("title"):
                    sev = str(item.get("severity") or "MODERATE").upper()
                    if sev not in {"HIGH", "MODERATE", "LOW"}:
                        sev = "MODERATE"
                    cleaned_int.append({
                        "title": str(item.get("title")).strip(),
                        "severity": sev,
                        "drugs_or_classes": str(item.get("drugs_or_classes") or "").strip(),
                        "clinical_risk": str(item.get("clinical_risk") or "").strip(),
                        "suggested_action": str(item.get("suggested_action") or "").strip(),
                    })
            if cleaned_int:
                fallback["interactions"] = cleaned_int
        for key in ("deprescribing_opportunities", "age_renal_cautions"):
            arr = parsed.get(key)
            if isinstance(arr, list) and arr:
                fallback[key] = [str(x).strip() for x in arr[:3] if str(x).strip()]
        if used_model:
            fallback["engine_source"] = f"NVIDIA_NIM ({used_model})"

    return fallback


def forecast_patient_trajectory(
    *,
    model: Any,
    features: list[str],
    patient: dict[str, Any],
) -> dict[str, Any]:
    """Run LightGBM forward 30/60/90-day dual-curve trajectory forecasts + NVIDIA NIM commentary."""
    name = str(patient.get("patientName") or "Patient")
    code = str(patient.get("patientCode") or "")
    age = float(patient.get("age") or 54.0)
    is_female = str(patient.get("gender", "")).upper().startswith("F")
    visits = int(patient.get("previousVisits") or 4)
    inpatients = int(patient.get("previousInpatients") or 0)
    conditions = int(patient.get("conditionCount") or 3)
    meds = int(patient.get("medicationCount") or 5)
    gap = int(patient.get("daysSinceLastVisit") or 30)

    def _score_row(a: float, v: int, inp: int, c: int, m: int, g: int) -> float:
        row = {
            "AGE": float(a),
            "PREVIOUS_VISITS": float(v),
            "PREVIOUS_INPATIENTS": float(inp),
            "CONDITION_COUNT": float(c),
            "MEDICATION_COUNT": float(m),
            "DAYS_SINCE_LAST_VISIT": float(g),
            "GENDER_F": 1.0 if is_female else 0.0,
            "GENDER_M": 0.0 if is_female else 1.0,
        }
        df = pd.DataFrame([row])[features]
        return round(float(model.predict_proba(df)[0][1]) * 100.0, 2)

    day_0 = _score_row(age, visits, inpatients, conditions, meds, gap)

    # Status Quo curve: missed follow-ups (+30/+60/+90d gap), gradual medication creep if high burden
    sq_30 = _score_row(age, visits, inpatients, conditions, meds, min(3650, gap + 30))
    sq_60 = _score_row(age, visits, inpatients, conditions + (1 if conditions >= 5 else 0), meds + (1 if meds >= 6 else 0), min(3650, gap + 60))
    sq_90 = _score_row(age + 0.25, visits, inpatients, conditions + (1 if conditions >= 4 else 0), meds + (2 if meds >= 6 else 1), min(3650, gap + 90))

    # Active Intervention curve: timely visit cadence + medication reconciliation (-20% to -35%) + stabilized conditions
    int_meds_30 = max(1, round(meds * 0.85))
    int_meds_60 = max(1, round(meds * 0.72))
    int_meds_90 = max(1, round(meds * 0.65))
    iv_30 = _score_row(age, visits + 1, inpatients, conditions, int_meds_30, 14)
    iv_60 = _score_row(age, visits + 2, inpatients, max(1, conditions - (1 if conditions >= 5 else 0)), int_meds_60, 21)
    iv_90 = _score_row(age + 0.25, visits + 3, inpatients, max(1, conditions - (1 if conditions >= 4 else 0)), int_meds_90, 28)

    horizons = [
        {"day": 0, "label": "Today", "status_quo": day_0, "intervention": day_0},
        {"day": 30, "label": "Day 30", "status_quo": sq_30, "intervention": iv_30},
        {"day": 60, "label": "Day 60", "status_quo": sq_60, "intervention": iv_60},
        {"day": 90, "label": "Day 90", "status_quo": sq_90, "intervention": iv_90},
    ]

    net_90_spread = round(sq_90 - iv_90, 2)
    inflection_window = "Within 7–14 days" if day_0 >= 65 else ("Within 21–30 days" if day_0 >= 35 else "Routine 60–90 day cadence")

    fallback = {
        "patientName": name,
        "patientCode": code,
        "baseline_score": day_0,
        "status_quo_day90": sq_90,
        "intervention_day90": iv_90,
        "net_90_day_benefit": net_90_spread,
        "inflection_window": inflection_window,
        "horizons": horizons,
        "forecast_summary": (
            f"Over 90 days, {name}'s projected LightGBM risk is {sq_90:.1f}/100 under status quo vs "
            f"{iv_90:.1f}/100 with active follow-up & medication optimization (a {net_90_spread:+.1f} pt divergence)."
        ),
        "milestone_actions": {
            "day_30": f"Close follow-up gap to 14 days and reconcile {meds} medications toward {int_meds_30}.",
            "day_60": f"Re-assess chronic condition stability ({conditions} active) and maintain 21-day check-in cadence.",
            "day_90": f"Re-score LightGBM risk target ({iv_90:.1f}/100) and verify sustained adherence.",
        },
        "engine_source": "LIGHTGBM_FORECAST",
    }

    nim_ctx = {
        "patient": {"name": name, "code": code, "age": age, "meds": meds, "conditions": conditions, "inpatients": inpatients, "daysGap": gap},
        "horizons": horizons,
        "net_90_day_benefit": net_90_spread,
    }
    parsed, used_model = _call_nvidia_json(
        system_prompt=(
            "You are RiskLens 90-Day Trajectory Forecast AI. Explain the LightGBM 30/60/90-day dual-curve risk forecast "
            "(Status Quo vs Active Intervention) concisely for clinicians without inventing labs."
        ),
        user_prompt=(
            "Return STRICTLY a JSON object with keys:\n"
            "- forecast_summary (2 clinical sentences comparing Day 0 to Day 90 divergence)\n"
            "- inflection_window (short string like 'Within 14 days')\n"
            "- milestone_actions (object with keys 'day_30', 'day_60', 'day_90', each 1 concise actionable sentence)\n\n"
            f"FORECAST DATA:\n{json.dumps(nim_ctx)}"
        ),
        max_tokens=550,
    )
    if parsed:
        if isinstance(parsed.get("forecast_summary"), str) and parsed["forecast_summary"].strip():
            fallback["forecast_summary"] = parsed["forecast_summary"].strip()
        if isinstance(parsed.get("inflection_window"), str) and parsed["inflection_window"].strip():
            fallback["inflection_window"] = parsed["inflection_window"].strip()
        ma = parsed.get("milestone_actions")
        if isinstance(ma, dict):
            for k in ("day_30", "day_60", "day_90"):
                if isinstance(ma.get(k), str) and ma[k].strip():
                    fallback["milestone_actions"][k] = ma[k].strip()
        if used_model:
            fallback["engine_source"] = f"LIGHTGBM + NVIDIA_NIM ({used_model})"

    return fallback


def answer_platform_help(
    *,
    question: str,
    user_role: str = "PATIENT",
    history: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """AI Platform Guide Chatbot answering user doubts about how to use RiskLens."""
    q_low = question.strip().lower()
    role = (user_role or "PATIENT").strip().upper()

    # Grounded deterministic fallback matched to user's doubt
    if any(k in q_low for k in ("nurse", "doctor", "select", "team", "accept", "reject", "request")):
        fallback = {
            "answer": (
                "Patients can browse Nurse Care Managers and Doctors, review their profiles, and submit a team selection. "
                "RiskLens creates two independent requests—one for the Nurse Care Manager and one for the Doctor—and notifies both via In-App, Email, and SMS."
            ),
            "steps": [
                "Sign in as PATIENT and open 'Find Nurse & Doctor' (or your Patient Dashboard).",
                "Pick one Nurse Care Manager and one Doctor, then click 'Review & Confirm Selection'.",
                "Each professional receives In-App, Email, and SMS alerts and independently clicks Accept or Reject.",
                "Track live PENDING / ACCEPTED / REJECTED statuses and multi-channel notifications on your dashboard.",
            ],
            "suggested_page": "teamselect" if role == "PATIENT" else "dashboard",
            "follow_ups": [
                "Why are Nurse and Doctor requests independent?",
                "How do In-App, Email, and SMS notifications work?",
            ],
            "engine_source": "RISKLENS_GUIDE",
        }
    elif any(k in q_low for k in ("resolve", "ack", "acknowledge", "alert", "lock", "button")):
        fallback = {
            "answer": (
                "Alert actions follow Role-Based Access Control (RBAC): Nurses, Care Managers, Doctors, and Admins can click 'Ack' (Acknowledge) on NEW/ASSIGNED alerts, "
                "while 'Resolve' is restricted to DOCTOR and ADMIN roles so clinical closure is medically verified."
            ),
            "steps": [
                "If 'Resolve' shows a lock icon, you are currently signed in as NURSE or CARE_MANAGER.",
                "Switch to DOCTOR or ADMIN from Sign Out / Login to resolve alerts.",
                "Click 'Ack' as a Nurse or Care Manager to immediately acknowledge active NEW alerts.",
            ],
            "suggested_page": "alerts",
            "follow_ups": [
                "What pages can each RBAC role access?",
                "How are early warning alert thresholds configured?",
            ],
            "engine_source": "RISKLENS_GUIDE",
        }
    elif any(k in q_low for k in ("note", "extract", "assessment", "score", "calculate", "lightgbm")):
        fallback = {
            "answer": (
                "You can score a patient either by filling the 7 clinical parameters manually or by pasting an unstructured doctor note "
                "into the AI Clinical Note & Discharge Extractor (NVIDIA NIM) at the top of Patient Assessment."
            ),
            "steps": [
                "Open 'Patient Assessment' from the sidebar (available for Admin, Doctor, and Nurse).",
                "Paste any clinical note or click a sample, then click 'Extract & Auto-Fill Form' or 'Extract & Score Immediately'.",
                "LightGBM computes the 0–100 risk score, TreeSHAP feature drivers, and tailored recommendations, and saves to MySQL.",
            ],
            "suggested_page": "calculator",
            "follow_ups": [
                "How does the What-if Simulator work?",
                "How do I view a patient's 360° profile?",
            ],
            "engine_source": "RISKLENS_GUIDE",
        }
    elif any(k in q_low for k in ("what-if", "simulator", "optimize", "forecast", "med", "polypharmacy", "sbar", "handoff")):
        fallback = {
            "answer": (
                "RiskLens provides interactive clinical AI tools: the What-if Simulator + AI Care-Path Optimizer finds minimal parameter changes to lower risk, "
                "AI Clinical Lab runs 30/60/90-day trajectory forecasts and polypharmacy drug-safety audits, and Patient 360° generates multilingual SBAR handoffs."
            ),
            "steps": [
                "Use 'What-if Simulator' -> 'AI Care-Path' to discover optimal risk-reduction interventions.",
                "Use 'AI Clinical Lab' to run 90-day Status Quo vs Intervention forecasts and medication safety audits.",
                "Use 'Patient Profiles' -> 'Overview' to generate an English/Tamil/Hindi SBAR handoff.",
            ],
            "suggested_page": "ailab" if role in ("ADMIN", "DOCTOR") else "whatif",
            "follow_ups": [
                "Which roles can approve clinical recommendations?",
                "How do I export or save an AI SBAR handoff?",
            ],
            "engine_source": "RISKLENS_GUIDE",
        }
    else:
        fallback = {
            "answer": (
                f"Welcome! You are signed in as {role}. RiskLens separates pages and actions by role—Patients select their Nurse Care Manager and Doctor; "
                "Nurses triage intakes and incoming requests; Care Managers assign teams and care plans; Doctors approve recommendations, resolve alerts, and use AI Clinical Lab; Admins manage RBAC & thresholds."
            ),
            "steps": [
                "Use the left sidebar to navigate pages tailored to your current RBAC role.",
                "Check the top-right Notification Bell for unread In-App alerts and selection updates.",
                "Use 'Sign Out' in the top bar anytime to switch roles or sign in with Google SSO.",
            ],
            "suggested_page": "dashboard",
            "follow_ups": [
                "How do Patients select a Nurse and Doctor?",
                "How do I use the AI Note Extractor?",
                "Why are some buttons locked for certain roles?",
            ],
            "engine_source": "RISKLENS_GUIDE",
        }

    platform_knowledge = {
        "user_role": role,
        "question": question.strip(),
        "recent_history": (history or [])[-4:],
        "platform_modules": {
            "login_rbac": "Separate Hospital Login screen with Google SSO (Continue with Google) and Staff Role Quick-Select across 5 roles: PATIENT, NURSE, CARE_MANAGER, DOCTOR, ADMIN.",
            "patient_selection": "PATIENT browses Nurse Care Managers and Doctors (with specialization, experience, availability, bio), confirms selection, and creates 2 independent requests (PENDING -> ACCEPTED/REJECTED). Triggers In-App, Email (SMTP env vars), and PHI-free SMS (Twilio env vars).",
            "nurse_doctor_requests": "NURSE, CARE_MANAGER, and DOCTOR see only incoming patient requests assigned to them and can Accept or Reject, automatically updating Patient status and sending In-App/Email/SMS notifications.",
            "alerts_and_care_teams": "Ack button works for NURSE/CARE_MANAGER/DOCTOR/ADMIN on NEW or ASSIGNED alerts; Resolve button requires DOCTOR or ADMIN; Assign Care Team requires CARE_MANAGER or ADMIN; Thresholds & Role Management require ADMIN.",
            "assessment_and_ai": "Patient Assessment uses LightGBM + TreeSHAP + NVIDIA NIM Clinical Note Extractor. What-if Simulator has AI Care-Path Optimizer. AI Clinical Lab has 30/60/90-day Trajectory Forecaster and Polypharmacy Safety Auditor. Patient 360° has SBAR Handoff (EN/TA/HI).",
        },
    }

    parsed, used_model = _call_nvidia_json(
        system_prompt=(
            "You are RiskLens Guide AI, a warm, crystal-clear product support & clinical workflow assistant embedded inside RiskLens. "
            "Answer the user's question about how to use the platform, why RBAC behaves a certain way, or how any feature works. "
            "Be concise, practical, encouraging, and grounded strictly in the provided platform_modules facts."
        ),
        user_prompt=(
            "Return STRICTLY a JSON object with keys:\n"
            "- answer (2-3 friendly sentences directly answering the user's doubt)\n"
            "- steps (array of 2-4 short actionable bullet steps)\n"
            "- suggested_page (one of: 'dashboard', 'teamselect', 'calculator', 'alerts', 'profile', 'whatif', 'ailab', 'recommendations', 'monitoring')\n"
            "- follow_ups (array of 2 helpful follow-up questions)\n\n"
            f"CONTEXT:\n{json.dumps(platform_knowledge)}"
        ),
        max_tokens=600,
    )

    if parsed:
        if isinstance(parsed.get("answer"), str) and parsed["answer"].strip():
            fallback["answer"] = parsed["answer"].strip()
        if isinstance(parsed.get("steps"), list) and parsed["steps"]:
            fallback["steps"] = [str(s).strip() for s in parsed["steps"][:4] if str(s).strip()]
        if isinstance(parsed.get("suggested_page"), str) and parsed["suggested_page"].strip():
            fallback["suggested_page"] = parsed["suggested_page"].strip()
        if isinstance(parsed.get("follow_ups"), list) and parsed["follow_ups"]:
            fallback["follow_ups"] = [str(f).strip() for f in parsed["follow_ups"][:3] if str(f).strip()]
        if used_model:
            fallback["engine_source"] = f"NVIDIA_NIM ({used_model})"

    return fallback
