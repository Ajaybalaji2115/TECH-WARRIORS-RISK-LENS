# TECH-WARRIORS-RISK-LENS

**RiskLens** is a full-stack **Clinical Healthcare Risk Score & Proactive Care Management Platform** powered by a **LightGBM** (`LGBMClassifier`) model with **TreeSHAP** explainability. It connects a **React** clinical dashboard, a **Spring Boot** REST API, a **FastAPI** ML microservice, and a **MySQL 8** database.

---

## Key Capabilities

- **3D Concentric-Ring Intro Splash** (`SplashLoader3D.jsx`) transitioning smoothly into the clinical dashboard.
- **Clinical Risk Assessment & Visualizations**: Real-time `0–100` risk scoring, `Clinical gauges`, `Score vs 100` donut breakdown, `Clinical Score` bar, and 4-step prediction pipeline.
- **Patient Risk Trend Monitoring**: Longitudinal SVG line chart, point & percentage change (`vs Previous` and `vs Baseline`), sudden spike/drop detection, and **Previous vs Current SHAP Contribution** comparison.
- **What-if Scenario Simulator**: Interactive sliders to test hypothetical clinical inputs via FastAPI LightGBM without modifying saved patient records, including reducing/increasing factor shifts and planning-only clinical disclaimers.
- **Intelligent Clinical Recommendation Engine**: Python rule-based knowledge base driven by LightGBM TreeSHAP contributions, with clinician **Approve / Defer / Reset** status persisted in MySQL.
- **Patient 360° Profile**: Dedicated multi-tab patient view (`Overview`, `Assessments`, `Medical History`, `Medications`, `Care Plan`, `Documents`) launched directly by clicking any patient in Assessment History.
- **Early Warning Alerts & Care Team Assignment**: Configurable thresholds (`High Risk >= 65`, `Escalation >= +12 pts`, `Missed Follow-up >= 90d`), multi-patient assignment to **Doctor / Nurse / Care Manager** (`Assign & Notify`), **Notification Bell & Drawer**, care plan task creation, and full assignment audit trail.
- **Model Performance & Fairness Dashboard**: Held-out test evaluation (`Accuracy`, `Precision`, `Recall`, `F1-Score`, `ROC-AUC`, `PR-AUC`, `Calibration Curve / ECE / Brier`), demographic fairness across Age Groups & Gender, `v1.0` vs `v2.0` model comparison, and live MySQL data quality & drift monitoring.

---

## Tech Stack

| Layer | Technology | Port |
| :--- | :--- | :---: |
| **Frontend** | React 18, Vite 5, Lucide React | `5173` |
| **Backend API** | Java 21, Spring Boot 3.3.4 (Web, Data JPA, Validation, `RestClient`) | `8080` |
| **ML Microservice** | Python 3.13, FastAPI, Uvicorn, LightGBM 4.7.0, scikit-learn, joblib, pandas | `8000` |
| **Database** | MySQL 8.0 (`risklens_db` — 8 tables auto-managed via Hibernate JPA) | `3306` |

---

## Architecture Diagrams

### Option 2: Package and Layering Diagram (Preferred)

![RiskLens Package and Layering Diagram](docs/diagrams/option2_package_layering_diagram.png)

### Option 1: System Block Architecture Diagram

![RiskLens System Block Architecture Diagram](docs/diagrams/option1_block_diagram.png)

---

## Project Workflow

```mermaid
flowchart LR
    U["Clinician / Admin<br/>Browser UI"] -->|"1. Clinical Form / What-if / Assign"| R["React + Vite Dashboard<br/>localhost:5173"]
    R -->|"2. Vite /api Proxy"| SB["Spring Boot Backend<br/>localhost:8080"]
    SB -->|"3. Score & Explain<br/>(POST /predict)"| FA["FastAPI ML Service<br/>localhost:8000"]
    FA -->|"4. LightGBM + TreeSHAP<br/>+ Rules Engine"| LGBM[("risklens_model.pkl<br/>400 Trees • 20k Cohort")]
    LGBM -->|"5. Score, SHAP Drivers<br/>& Recommendations"| FA
    FA -->|"6. JSON Prediction"| SB
    SB -->|"7. Persist & Trigger Alerts"| DB[("MySQL 8<br/>risklens_db")]
    DB -->|"8. Assessments, Alerts,<br/>Care Teams & Audit"| SB
    SB -->|"9. REST Response"| R
```

---

## ML Model Architecture (`risklens_model.pkl`)

Initially built in Google Colab (`risklens_model_colab_backup.pkl`) and retrained via [ml-service/train_model.py](ml-service/train_model.py) on a **20,000-row clinically calibrated cohort** (`16,000` train / `4,000` held-out test) preserving the exact 8-feature schema:
- `model`: `LGBMClassifier` (`boosting_type='gbdt'`, `objective='binary'`, `n_estimators=400`, `max_depth=6`, `num_leaves=31`, `learning_rate=0.04`)
- `features`: `AGE`, `PREVIOUS_VISITS`, `PREVIOUS_INPATIENTS`, `CONDITION_COUNT`, `MEDICATION_COUNT`, `DAYS_SINCE_LAST_VISIT`, `GENDER_F`, `GENDER_M`

### Held-Out Test Performance (4,000 Patients)

| Metric | Value |
| :--- | :--- |
| **Test Accuracy** | **95.90%** |
| **Precision** | **96.81%** |
| **Recall** | **97.03%** |
| **F1-Score** | **96.92%** |
| **ROC-AUC** | **0.9943** (`5-Fold CV: 0.9941 ± 0.0003`) |
| **PR-AUC** | **0.9972** |
| **Brier Score / ECE** | **0.0290** / **1.00%** |

### Trained Feature Importances (Tree Split Counts)

| Rank | Feature | Split Count | Description |
| :---: | :--- | :---: | :--- |
| 1 | `AGE` | `3,233` | Patient age in years |
| 2 | `DAYS_SINCE_LAST_VISIT` | `3,109` | Days elapsed since the last clinical encounter |
| 3 | `MEDICATION_COUNT` | `1,695` | Number of active medications |
| 4 | `PREVIOUS_VISITS` | `1,370` | Total prior clinical visits |
| 5 | `CONDITION_COUNT` | `977` | Number of documented active conditions |
| 6 | `PREVIOUS_INPATIENTS` | `976` | Prior inpatient hospital admissions |
| 7 | `GENDER_F` / `GENDER_M` | `170` / `64` | One-hot encoded gender flags |

---

## Repository Structure

```text
Jatayu/
├── ml-service/                         # FastAPI ML inference & monitoring service (Port 8000)
│   ├── data/risklens_training_10k.csv  # 20,000-row clinical training & test cohort
│   ├── model/
│   │   ├── risklens_model.pkl          # Active 400-tree LightGBM model bundle
│   │   ├── risklens_model_colab_backup.pkl
│   │   ├── model_metrics.json
│   │   └── monitoring_report.json
│   ├── main.py                         # FastAPI endpoints (/health, /model-info, /predict, /model-monitoring)
│   ├── recommendations_engine.py       # SHAP-driven clinical recommendation rules engine
│   ├── train_model.py                  # Reproducible 20k LightGBM training pipeline
│   ├── evaluate_monitoring.py          # Calibration, PR-AUC, and demographic fairness evaluator
│   └── test_main.py
├── backend/                            # Spring Boot 3.3.4 REST API + JPA + MySQL (Port 8080)
│   ├── pom.xml
│   └── src/main/java/com/risklens/
│       ├── controller/                 # RiskAssessmentController & AlertsCareTeamController
│       ├── service/                    # Scoring, Trend, Simulator, 360 Profile, Alerts & Drift
│       ├── model/                      # PatientAssessment, CareUser, RiskAlert, CareTeamAssignment, etc.
│       ├── repository/
│       └── dto/
├── frontend/                           # React 18 + Vite 5 Clinical Dashboard (Port 5173)
│   └── src/components/
│       ├── SplashLoader3D.jsx          # 3D concentric-ring loading screen
│       ├── VisualizationsPanel.jsx     # Clinical gauges, Score vs 100 donut & flow pipeline
│       ├── RiskTrendPanel.jsx          # Longitudinal chart & Previous vs Current SHAP comparison
│       ├── WhatIfSimulator.jsx         # Interactive slider-based What-if comparison
│       ├── RecommendationsPanel.jsx    # Prioritized recommendations with clinician approval
│       ├── PatientProfile360.jsx       # Full 6-tab Patient 360° Profile
│       ├── AlertsCareTeamsPanel.jsx    # Early warning alerts & Assign & Notify workflow
│       └── ModelMonitoringDashboard.jsx# Performance, calibration, fairness & data drift dashboard
├── docs/diagrams/                      # Architecture diagram PNGs
├── start-all.ps1                       # Launches all 3 services in PowerShell windows
└── README.md
```

---

## How to Run the Project

### Prerequisites
- **Python 3.10+** (with `pip`)
- **Java 21** & **Maven 3.9+**
- **Node.js 18+** & **npm**
- **MySQL 8.0** running on `localhost:3306`

### 1. Run the ML Model Service (FastAPI — Port `8000`)

```powershell
cd ml-service
pip install -r requirements.txt
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

### 2. Run the Backend API (Spring Boot + MySQL — Port `8080`)

Set your MySQL credentials (Spring Boot automatically creates `risklens_db` and all tables on startup):

```powershell
cd backend
$env:MYSQL_USER = "root"
$env:MYSQL_PASSWORD = "<your_mysql_password>"
mvn spring-boot:run
```

### 3. Run the Frontend (React + Vite — Port `5173`)

```powershell
cd frontend
npm install
npm run dev
```

Open **`http://localhost:5173`** in your browser.

### Optional: Launch Everything in One Command (Windows PowerShell)

```powershell
.\start-all.ps1 -MysqlUser root -MysqlPassword "<your_mysql_password>"
```

---

## Verification & Tests

```powershell
# ML service & recommendation engine tests
python -m pytest ml-service/test_main.py -v

# Spring Boot controller, trend, simulator, profile & care team tests
mvn -f backend/pom.xml test

# React production build
npm --prefix frontend run build
```
