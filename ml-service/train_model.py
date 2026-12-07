from pathlib import Path
import json
import shutil

import joblib
import numpy as np
import pandas as pd
from lightgbm import LGBMClassifier
from sklearn.metrics import (
    accuracy_score,
    brier_score_loss,
    classification_report,
    f1_score,
    roc_auc_score,
)
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
MODEL_DIR = BASE_DIR / "model"
MODEL_PATH = MODEL_DIR / "risklens_model.pkl"
BACKUP_PATH = MODEL_DIR / "risklens_model_colab_backup.pkl"
DATASET_PATH = DATA_DIR / "risklens_training_10k.csv"
METRICS_PATH = MODEL_DIR / "model_metrics.json"

FEATURES = [
    "AGE",
    "PREVIOUS_VISITS",
    "PREVIOUS_INPATIENTS",
    "CONDITION_COUNT",
    "MEDICATION_COUNT",
    "DAYS_SINCE_LAST_VISIT",
    "GENDER_F",
    "GENDER_M",
]


def generate_clinical_cohort(n_rows: int = 20000, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)

    age = np.clip(rng.normal(loc=53.0, scale=18.0, size=n_rows), 18.0, 92.0).round(1)
    is_female = rng.integers(0, 2, size=n_rows)
    gender_f = is_female.astype(float)
    gender_m = (1 - is_female).astype(float)

    # Correlated chronic condition burden increases with age
    cond_lambda = np.clip(0.8 + (age - 20.0) * 0.085, 0.5, 12.0)
    condition_count = np.clip(rng.poisson(lam=cond_lambda), 0, 22)

    # Medications scale with conditions + small baseline variance
    med_lambda = np.clip(0.6 + condition_count * 1.45 + (age > 65) * 1.2, 0.3, 38.0)
    medication_count = np.clip(rng.poisson(lam=med_lambda), 0, 48)

    # Prior visits scale with conditions and age
    visit_lambda = np.clip(1.2 + condition_count * 0.85 + (age > 60) * 1.5, 1.0, 24.0)
    previous_visits = np.clip(rng.poisson(lam=visit_lambda), 1, 30)

    # Prior inpatient stays correlate with multi-morbidity and frequent visits
    inp_prob = 1.0 / (1.0 + np.exp(-(-2.6 + 0.16 * condition_count + 0.08 * previous_visits + 0.018 * (age - 50))))
    previous_inpatients = np.clip(rng.binomial(n=5, p=inp_prob), 0, 8)

    # Days since last visit
    days_base = np.where(
        previous_inpatients >= 1,
        rng.exponential(scale=36.0, size=n_rows),
        rng.uniform(5.0, 340.0, size=n_rows),
    )
    days_since_last_visit = np.clip(days_base, 0, 365).astype(int)

    # Calibrated clinical risk score (non-linear clinical risk interactions + mild noise)
    raw_risk = (
        -3.25
        + 0.042 * (age - 45.0)
        + 1.35 * previous_inpatients
        + 0.36 * condition_count
        + 0.16 * medication_count
        + 0.14 * previous_visits
        + 0.0048 * np.where(condition_count >= 3, days_since_last_visit, days_since_last_visit * 0.35)
        + 0.65 * ((previous_inpatients >= 1) & (days_since_last_visit <= 14)).astype(float)
        + 0.08 * gender_m
    )
    # Mild clinical outcome variance so boundary cases are genuinely uncertain (~moderate prob)
    noisy_risk = raw_risk + rng.normal(0.0, 0.42, size=n_rows)
    target = (noisy_risk > 0.0).astype(int)

    df = pd.DataFrame(
        {
            "AGE": age,
            "PREVIOUS_VISITS": previous_visits,
            "PREVIOUS_INPATIENTS": previous_inpatients,
            "CONDITION_COUNT": condition_count,
            "MEDICATION_COUNT": medication_count,
            "DAYS_SINCE_LAST_VISIT": days_since_last_visit,
            "GENDER_F": gender_f,
            "GENDER_M": gender_m,
            "HIGH_RISK_TARGET": target,
        }
    )
    return df


def train_and_save() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    MODEL_DIR.mkdir(parents=True, exist_ok=True)

    if MODEL_PATH.exists() and not BACKUP_PATH.exists():
        shutil.copy2(MODEL_PATH, BACKUP_PATH)
        print(f"Backed up original Colab model to {BACKUP_PATH}")

    df = generate_clinical_cohort(n_rows=20000, seed=42)
    df.to_csv(DATASET_PATH, index=False)
    print(f"Saved {len(df)} training rows to {DATASET_PATH} (positive rate={df['HIGH_RISK_TARGET'].mean():.3f})")

    X = df[FEATURES]
    y = df["HIGH_RISK_TARGET"]

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    model = LGBMClassifier(
        boosting_type="gbdt",
        objective="binary",
        n_estimators=400,
        learning_rate=0.04,
        num_leaves=31,
        max_depth=6,
        min_child_samples=20,
        subsample=0.85,
        subsample_freq=1,
        colsample_bytree=0.9,
        reg_alpha=0.1,
        reg_lambda=0.5,
        random_state=42,
        verbosity=-1,
    )
    model.fit(X_train, y_train)

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    cv_auc = cross_val_score(model, X_train, y_train, cv=cv, scoring="roc_auc")

    y_pred = model.predict(X_test)
    y_prob = model.predict_proba(X_test)[:, 1]

    acc = float(accuracy_score(y_test, y_pred))
    auc = float(roc_auc_score(y_test, y_prob))
    f1 = float(f1_score(y_test, y_pred))
    brier = float(brier_score_loss(y_test, y_prob))

    metrics = {
        "training_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "total_dataset_rows": int(len(df)),
        "test_accuracy": round(acc, 4),
        "test_roc_auc": round(auc, 4),
        "test_f1": round(f1, 4),
        "test_brier_score": round(brier, 4),
        "cv_5fold_roc_auc_mean": round(float(cv_auc.mean()), 4),
        "feature_importances": {
            feat: int(imp) for feat, imp in zip(FEATURES, model.feature_importances_)
        },
    }

    bundle = {
        "model": model,
        "features": FEATURES,
        "metrics": metrics,
    }
    joblib.dump(bundle, MODEL_PATH)
    METRICS_PATH.write_text(json.dumps(metrics, indent=2))

    print("=== Held-Out Test Metrics (2,000 patients) ===")
    print(f"Accuracy    : {acc * 100:.2f}%")
    print(f"ROC-AUC     : {auc:.4f}")
    print(f"F1 Score    : {f1:.4f}")
    print(f"Brier Score : {brier:.4f}")
    print(f"5-Fold CV AUC: {cv_auc.mean():.4f} +/- {cv_auc.std():.4f}")
    print("Feature Importances:", metrics["feature_importances"])
    print("\nClassification Report:\n", classification_report(y_test, y_pred))

    # Sanity check sample profiles
    samples = pd.DataFrame(
        [
            {"AGE": 28, "PREVIOUS_VISITS": 1, "PREVIOUS_INPATIENTS": 0, "CONDITION_COUNT": 0, "MEDICATION_COUNT": 0, "DAYS_SINCE_LAST_VISIT": 180, "GENDER_F": 1, "GENDER_M": 0},
            {"AGE": 54, "PREVIOUS_VISITS": 4, "PREVIOUS_INPATIENTS": 0, "CONDITION_COUNT": 3, "MEDICATION_COUNT": 5, "DAYS_SINCE_LAST_VISIT": 45, "GENDER_F": 0, "GENDER_M": 1},
            {"AGE": 72, "PREVIOUS_VISITS": 16, "PREVIOUS_INPATIENTS": 3, "CONDITION_COUNT": 10, "MEDICATION_COUNT": 18, "DAYS_SINCE_LAST_VISIT": 7, "GENDER_F": 1, "GENDER_M": 0},
        ]
    )[FEATURES]
    probs = model.predict_proba(samples)[:, 1]
    for name, p in zip(["Low Wellness", "Moderate Chronic", "High Risk Care"], probs):
        print(f"Sample {name:18s} -> score={p * 100:.2f}")


if __name__ == "__main__":
    train_and_save()
