from __future__ import annotations

from pathlib import Path
import json

import joblib
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.pipeline import Pipeline

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
MODEL_DIR = BASE_DIR / "model"
DATASET_PATH = DATA_DIR / "voice_qa_training.csv"
VOICE_MODEL_PATH = MODEL_DIR / "voice_assistant_model.pkl"
VOICE_METRICS_PATH = MODEL_DIR / "voice_model_metrics.json"

# Curated clinician voice & chat training corpus across 10 RiskLens clinical intents
INTENT_TRAINING_SAMPLES: dict[str, list[str]] = {
    "PATIENT_SUMMARY": [
        "Summarize Priya Menon's last three assessments and show her risk trend",
        "Give me a summary of Ajay Balaji's patient record",
        "How is Priya Menon doing right now",
        "What is the current risk score for this patient",
        "Tell me about Priya Menon",
        "Show assessment history and risk trend for Ramesh Iyer",
        "Pull up the patient overview for RL-2116A5",
        "What is Ajay's latest score and risk category",
        "Can you brief me on this patient's status",
        "Read the latest assessment results for this patient",
        "How has her risk changed over time",
        "Give me a quick clinical status update on the active patient",
    ],
    "WHY_RISK": [
        "Explain why this assessment is high risk",
        "Why is Priya Menon's risk score high",
        "What caused the risk score to increase",
        "What are the top SHAP risk drivers for this patient",
        "Which factors are pushing up Ajay Balaji's risk",
        "Why did her score jump recently",
        "Explain the key features behind this prediction",
        "What is driving this patient's risk score",
        "Break down the SHAP contributions for this assessment",
        "Tell me why the model flagged this patient",
        "What factors reduced or increased risk here",
        "Why is this patient moderate risk instead of low",
    ],
    "MEDICATIONS_CONDITIONS": [
        "How many medications and conditions does Priya Menon have",
        "Does this patient have polypharmacy risk",
        "How many active prescriptions is Ajay taking",
        "Tell me about the patient's chronic conditions and visits",
        "Check inpatient stays and medication count for Priya",
        "How many days since last visit and how many conditions",
        "What are the clinical input values for this patient",
        "How many hospital admissions has she had",
        "Review active medications and disease burden",
        "Tell me how many active conditions and drugs are documented",
        "When was the patient's last clinic visit",
        "Check prior visits and inpatient stays",
    ],
    "RECOMMENDATIONS_NEXT_STEPS": [
        "What are the clinical recommendations for this patient",
        "What should the clinician do next for Priya Menon",
        "Give me personalized care recommendations",
        "What follow-up actions are suggested for Ajay",
        "Are there any medication review recommendations",
        "Tell me the top priority actions for this patient",
        "What should we approve in the recommendation engine",
        "What preventive steps are advised",
        "Suggest next clinical steps based on SHAP drivers",
        "What care plan adjustments are recommended",
        "How should we manage her high risk score",
        "Give me clinician action items",
    ],
    "RISING_RISK": [
        "Show patients whose risk score increased",
        "Which patients had a sudden risk spike",
        "List patients getting worse compared to last visit",
        "Did anyone's risk score escalate recently",
        "Who has the biggest risk increase right now",
        "Find patients with rising risk trends",
        "Are there any sudden spikes in the cohort",
        "Show me escalating patients",
        "Which patient jumped into high risk",
        "Who had a significant score climb",
        "Detect rising risk trends across all patients",
        "Tell me whose risk went up",
    ],
    "PENDING_FOLLOWUPS": [
        "Which patients have pending follow-ups",
        "Who has open alerts or unreviewed tasks",
        "Show patients waiting for clinician review",
        "Who needs follow-up attention today",
        "Are there any overdue follow-up tasks or alerts",
        "List patients with pending recommendations or open care notes",
        "Which patients still need attention",
        "Show active early warning alerts",
        "Who has pending care plan items",
        "Any unresolved alerts in the system",
        "Check missed follow-ups and pending reviews",
        "Tell me who requires urgent follow-up",
    ],
    "HIGH_RISK_COHORT": [
        "List high-risk patients in my care team",
        "Show all high risk patients",
        "How many high risk patients do we currently have",
        "Who is currently in the high risk tier",
        "Which patients scored 65 or higher",
        "Find every patient flagged as HIGH risk",
        "Give me the high-risk patient roster",
        "Show me the sickest high risk cases",
        "Who are our top high risk patients",
        "Filter cohort for high risk patients only",
        "How many patients are high risk",
        "Identify all critical high risk records",
    ],
    "CARE_TEAM_SUMMARY": [
        "Generate a summary for the care team",
        "Prepare a handoff briefing for the doctor and nurse",
        "Who is assigned to Priya Menon's care team",
        "Which doctor and care manager handle this patient",
        "Create a multidisciplinary care team handoff note",
        "Summarize care team assignment and next action",
        "Who is responsible for monitoring Ajay Balaji",
        "Give me a shift handoff summary for the care team",
        "Is a cardiologist or nurse assigned to this patient",
        "Check care team coverage and follow-up date",
        "Brief the care team about this patient",
        "Generate clinical handoff summary",
    ],
    "MODEL_PERFORMANCE": [
        "How accurate is the RiskLens LightGBM model",
        "Tell me about model performance and fairness metrics",
        "What is the ROC AUC and PR AUC of the model",
        "Is there any demographic disparity or bias alert",
        "How trustworthy is the AI prediction model",
        "Show model calibration and F1 score",
        "How many patients was the model trained on",
        "Give me a summary of model fairness across age and gender",
        "What is the test accuracy and Brier score",
        "Tell me about the AI model quality metrics",
        "Check model drift and accuracy",
        "How reliable is LightGBM right now",
    ],
    "COHORT_OVERVIEW": [
        "Give me an overview of all patient records",
        "How many patients are tracked in RiskLens",
        "Summarize the entire patient cohort",
        "What does the dashboard risk distribution look like",
        "How many low moderate and high risk patients are in the database",
        "Give me a quick clinic population summary",
        "Overview of current RiskLens MySQL records",
        "Show cohort statistics across all patients",
        "Tell me about all patients in the system",
        "What is the overall patient risk breakdown",
        "Summarize today's clinic roster",
        "Give me the big picture across records",
    ],
    "GENERAL_ASSISTANT": [
        "Either I can communicate through Tamil",
        "Can you speak or understand Tamil",
        "Can we talk in Tamil or English",
        "Do you support Tamil voice input",
        "Switch language to Tamil or Hindi",
        "What languages can this voice assistant speak",
        "Hello RiskLens AI how can you help me",
        "Hi what can you do",
        "Who are you and how does the voice assistant work",
        "Thank you for your help",
        "Good morning can I ask questions by voice",
        "Explain how I can talk to you in another language",
    ],
}

FEW_SHOT_VOICE_EXAMPLES = [
    {
        "intent": "PATIENT_SUMMARY",
        "question": "Summarize Priya Menon's last three assessments and show her risk trend.",
        "good_voice_summary": (
            "Priya Menon's latest risk score is 73.8, which puts her in the High Risk tier. "
            "Her score climbed 24.8 points from 49.0 on her previous assessment, so a clinician review is advised."
        ),
    },
    {
        "intent": "WHY_RISK",
        "question": "Explain why Priya Menon's assessment is high risk.",
        "good_voice_summary": (
            "Priya Menon is classified as High Risk at 73.8 mainly because of 16 active medications, "
            "9 chronic conditions, and 2 prior inpatient stays, which are her largest positive TreeSHAP risk drivers."
        ),
    },
    {
        "intent": "PENDING_FOLLOWUPS",
        "question": "Which patients have pending follow-ups?",
        "good_voice_summary": (
            "One patient currently needs follow-up attention: Priya Menon has active high-risk alerts "
            "and pending clinician recommendations awaiting review."
        ),
    },
    {
        "intent": "MODEL_PERFORMANCE",
        "question": "How accurate is the RiskLens model?",
        "good_voice_summary": (
            "The RiskLens LightGBM model was trained on a balanced 20,000-patient cohort and achieves "
            "90.6 percent held-out accuracy with a 0.97 ROC-AUC and zero demographic fairness alerts."
        ),
    },
]


def build_training_dataframe() -> pd.DataFrame:
    rows: list[dict[str, str]] = []
    for intent, prompts in INTENT_TRAINING_SAMPLES.items():
        for text in prompts:
            rows.append({"query": text, "intent": intent})
            # Augment natural voice variations (leading polite/voice phrases & punctuation)
            rows.append({"query": f"hey risklens {text.lower()}", "intent": intent})
            rows.append({"query": f"please {text.lower()}", "intent": intent})
    return pd.DataFrame(rows)


def train_and_save() -> dict:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    MODEL_DIR.mkdir(parents=True, exist_ok=True)

    df = build_training_dataframe()
    df.to_csv(DATASET_PATH, index=False)

    X = df["query"]
    y = df["intent"]

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.22, random_state=42, stratify=y
    )

    pipeline = Pipeline(
        [
            (
                "tfidf",
                TfidfVectorizer(
                    lowercase=True,
                    ngram_range=(1, 2),
                    sublinear_tf=True,
                    strip_accents="unicode",
                ),
            ),
            (
                "clf",
                LogisticRegression(
                    C=4.0,
                    max_iter=1000,
                    class_weight="balanced",
                    random_state=42,
                ),
            ),
        ]
    )
    pipeline.fit(X_train, y_train)

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    cv_acc = cross_val_score(pipeline, X, y, cv=cv, scoring="accuracy")

    # Fit final pipeline on 100% of curated training corpus after evaluation
    y_pred_test = pipeline.predict(X_test)
    heldout_acc = float(accuracy_score(y_test, y_pred_test))
    print(f"Training samples: {len(df)} across {y.nunique()} clinical intents")
    print(f"Held-out accuracy: {heldout_acc * 100:.2f}%")
    print(f"5-Fold CV accuracy: {cv_acc.mean() * 100:.2f}% +/- {cv_acc.std() * 100:.2f}%")
    print(classification_report(y_test, y_pred_test, zero_division=0))

    pipeline.fit(X, y)

    metrics = {
        "total_training_samples": int(len(df)),
        "intent_count": int(y.nunique()),
        "intents": sorted(y.unique().tolist()),
        "heldout_accuracy": round(heldout_acc, 4),
        "cv_5fold_accuracy_mean": round(float(cv_acc.mean()), 4),
    }

    bundle = {
        "pipeline": pipeline,
        "intents": metrics["intents"],
        "few_shot_examples": FEW_SHOT_VOICE_EXAMPLES,
        "metrics": metrics,
    }
    joblib.dump(bundle, VOICE_MODEL_PATH)
    VOICE_METRICS_PATH.write_text(json.dumps(metrics, indent=2))
    print(f"Saved trained voice intent model to {VOICE_MODEL_PATH}")
    return metrics


if __name__ == "__main__":
    train_and_save()
