from pathlib import Path
import json
import warnings

import joblib
import numpy as np
import pandas as pd
from sklearn.calibration import calibration_curve
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split

BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "data" / "risklens_training_10k.csv"
MODEL_PATH = BASE_DIR / "model" / "risklens_model.pkl"
BACKUP_PATH = BASE_DIR / "model" / "risklens_model_colab_backup.pkl"
MONITORING_PATH = BASE_DIR / "model" / "monitoring_report.json"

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


def _group_metrics(y_true: np.ndarray, y_pred: np.ndarray, y_prob: np.ndarray) -> dict:
    acc = float(accuracy_score(y_true, y_pred))
    prec = float(precision_score(y_true, y_pred, zero_division=0))
    rec = float(recall_score(y_true, y_pred, zero_division=0))
    f1 = float(f1_score(y_true, y_pred, zero_division=0))
    tn, fp, fn, tp = confusion_matrix(y_true, y_pred, labels=[0, 1]).ravel()
    tpr = float(tp / (tp + fn)) if (tp + fn) > 0 else 0.0
    fpr = float(fp / (fp + tn)) if (fp + tn) > 0 else 0.0
    sel_rate = float(np.mean(y_pred))
    return {
        "count": int(len(y_true)),
        "positive_rate": round(float(np.mean(y_true)), 4),
        "selection_rate": round(sel_rate, 4),
        "accuracy": round(acc, 4),
        "precision": round(prec, 4),
        "recall": round(rec, 4),
        "tpr": round(tpr, 4),
        "fpr": round(fpr, 4),
        "f1_score": round(f1, 4),
        "mean_pred_prob": round(float(np.mean(y_prob)), 4),
    }


def compute_monitoring_report() -> dict:
    if not DATA_PATH.exists() or not MODEL_PATH.exists():
        raise FileNotFoundError("Dataset or trained model not found.")

    df = pd.read_csv(DATA_PATH)
    X = df[FEATURES]
    y = df["HIGH_RISK_TARGET"].to_numpy()

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        current_bundle = joblib.load(MODEL_PATH)
    model = current_bundle["model"]

    y_pred = model.predict(X_test)
    y_prob = model.predict_proba(X_test)[:, 1]

    acc = float(accuracy_score(y_test, y_pred))
    prec = float(precision_score(y_test, y_pred, zero_division=0))
    rec = float(recall_score(y_test, y_pred, zero_division=0))
    f1 = float(f1_score(y_test, y_pred, zero_division=0))
    roc_auc = float(roc_auc_score(y_test, y_prob))
    pr_auc = float(average_precision_score(y_test, y_prob))
    brier = float(brier_score_loss(y_test, y_prob))

    # 10-bin Calibration Curve + Expected Calibration Error (ECE)
    prob_true, prob_pred = calibration_curve(y_test, y_prob, n_bins=10, strategy="uniform")
    calibration_bins = []
    ece = 0.0
    bin_edges = np.linspace(0.0, 1.0, 11)
    for b_idx in range(10):
        lo, hi = bin_edges[b_idx], bin_edges[b_idx + 1]
        if b_idx == 9:
            mask = (y_prob >= lo) & (y_prob <= hi)
        else:
            mask = (y_prob >= lo) & (y_prob < hi)
        cnt = int(np.sum(mask))
        if cnt > 0:
            mean_p = float(np.mean(y_prob[mask]))
            frac_pos = float(np.mean(y_test[mask]))
            ece += (cnt / len(y_test)) * abs(frac_pos - mean_p)
            calibration_bins.append(
                {
                    "bin": f"{int(lo*100)}-{int(hi*100)}%",
                    "predicted_prob": round(mean_p, 4),
                    "actual_prob": round(frac_pos, 4),
                    "count": cnt,
                }
            )

    # Demographic Fairness Analysis (Age Groups + Gender)
    age_vals = X_test["AGE"].to_numpy()
    gender_f = X_test["GENDER_F"].to_numpy()

    subgroups = []
    age_masks = [
        ("Age Group", "18–34", (age_vals < 35)),
        ("Age Group", "35–64", (age_vals >= 35) & (age_vals < 65)),
        ("Age Group", "65+", (age_vals >= 65)),
    ]
    gender_masks = [
        ("Gender", "Female", gender_f == 1.0),
        ("Gender", "Male", gender_f == 0.0),
    ]

    for axis, label, mask in age_masks + gender_masks:
        if np.sum(mask) > 0:
            gm = _group_metrics(y_test[mask], y_pred[mask], y_prob[mask])
            gm["axis"] = axis
            gm["group"] = label
            subgroups.append(gm)

    age_groups = [g for g in subgroups if g["axis"] == "Age Group"]
    gender_groups = [g for g in subgroups if g["axis"] == "Gender"]

    def _disparity(groups: list[dict], key: str) -> float:
        vals = [g[key] for g in groups]
        return round(float(max(vals) - min(vals)), 4) if len(vals) >= 2 else 0.0

    fairness_summary = {
        "age_accuracy_gap": _disparity(age_groups, "accuracy"),
        "age_tpr_gap": _disparity(age_groups, "tpr"),
        "age_fpr_gap": _disparity(age_groups, "fpr"),
        "gender_accuracy_gap": _disparity(gender_groups, "accuracy"),
        "gender_tpr_gap": _disparity(gender_groups, "tpr"),
        "gender_fpr_gap": _disparity(gender_groups, "fpr"),
        "gender_demographic_parity_diff": _disparity(gender_groups, "selection_rate"),
        "disparity_alert": (
            _disparity(age_groups, "tpr") > 0.12
            or _disparity(gender_groups, "tpr") > 0.10
        ),
    }

    # Model Version Comparison (v1.0 Colab Backup vs v2.0 20k Cohort + 5-fold CV)
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    cv_acc = cross_val_score(model, X_train, y_train, cv=cv, scoring="accuracy")

    version_history = []
    if BACKUP_PATH.exists():
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            v1_bundle = joblib.load(BACKUP_PATH)
        v1_model = v1_bundle["model"]
        v1_pred = v1_model.predict(X_test)
        v1_prob = v1_model.predict_proba(X_test)[:, 1]
        version_history.append(
            {
                "version": "v1.0 (Colab Baseline)",
                "dataset_size": "~90 rows",
                "accuracy": round(float(accuracy_score(y_test, v1_pred)), 4),
                "precision": round(float(precision_score(y_test, v1_pred, zero_division=0)), 4),
                "recall": round(float(recall_score(y_test, v1_pred, zero_division=0)), 4),
                "f1_score": round(float(f1_score(y_test, v1_pred, zero_division=0)), 4),
                "roc_auc": round(float(roc_auc_score(y_test, v1_prob)), 4),
                "pr_auc": round(float(average_precision_score(y_test, v1_prob)), 4),
            }
        )

    for fold_idx, fold_acc in enumerate(cv_acc, start=1):
        pass

    version_history.append(
        {
            "version": "v2.0 (20k Clinical Cohort)",
            "dataset_size": f"{len(df):,} rows",
            "accuracy": round(acc, 4),
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1_score": round(f1, 4),
            "roc_auc": round(roc_auc, 4),
            "pr_auc": round(pr_auc, 4),
        }
    )

    # Feature baseline stats for live drift detection
    feature_baselines = {}
    for feat in FEATURES:
        col = X_train[feat].to_numpy()
        feature_baselines[feat] = {
            "mean": round(float(np.mean(col)), 4),
            "std": round(float(np.std(col) + 1e-6), 4),
            "min": round(float(np.min(col)), 4),
            "max": round(float(np.max(col)), 4),
        }

    report = {
        "active_model": {
            "version": "v2.0 (20k Clinical Cohort)",
            "model_type": type(model).__name__,
            "n_estimators": int(getattr(model, "n_estimators", 0)),
            "train_rows": int(len(X_train)),
            "test_rows": int(len(X_test)),
        },
        "metrics": {
            "accuracy": round(acc, 4),
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1_score": round(f1, 4),
            "roc_auc": round(roc_auc, 4),
            "pr_auc": round(pr_auc, 4),
            "brier_score": round(brier, 4),
            "ece": round(float(ece), 4),
            "cv_5fold_accuracy": round(float(np.mean(cv_acc)), 4),
        },
        "cv_folds": [
            {"label": f"Fold {i+1}", "accuracy": round(float(val), 4)}
            for i, val in enumerate(cv_acc)
        ],
        "calibration_curve": calibration_bins,
        "fairness_subgroups": subgroups,
        "fairness_summary": fairness_summary,
        "version_history": version_history,
        "feature_importances": {
            feat: int(imp) for feat, imp in zip(FEATURES, model.feature_importances_)
        },
        "feature_baselines": feature_baselines,
    }
    MONITORING_PATH.write_text(json.dumps(report, indent=2))
    return report


if __name__ == "__main__":
    rep = compute_monitoring_report()
    print("Saved monitoring report:", MONITORING_PATH)
    print("Metrics:", rep["metrics"])
    print("Fairness summary:", rep["fairness_summary"])
    print("Version comparison:", rep["version_history"])
