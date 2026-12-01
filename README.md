# TECH-WARRIORS-RISK-LENS

**RiskLens** is a full-stack **Healthcare Risk Score Calculation** platform built around a Google Colab-trained **LightGBM** model (`risklens_model.pkl`). It connects a **React** clinical dashboard, a **Spring Boot** REST API, a **FastAPI** ML inference microservice, and a **MySQL 8** database.

---

## Tech Stack

| Layer | Technology | Port |
| :--- | :--- | :---: |
| **Frontend** | React 18, Vite 5, Lucide React | `5173` |
| **Backend API** | Java 21, Spring Boot 3.3.4 (Web, Data JPA, Validation, `RestClient`) | `8080` |
| **ML Microservice** | Python 3.13, FastAPI, Uvicorn, LightGBM 4.7.0, scikit-learn, joblib, pandas | `8000` |
| **Database** | MySQL 8.0 (`risklens_db.patient_assessments`) | `3306` |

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
    U["Clinician / User<br/>Browser UI"] -->|"1. Submit Patient Form<br/>(POST /api/assessments/predict)"| R["React + Vite Frontend<br/>localhost:5173"]
    R -->|"2. Vite /api Proxy"| SB["Spring Boot Backend<br/>localhost:8080"]
    SB -->|"3. Validate & Forward<br/>(POST /predict)"| FA["FastAPI ML Service<br/>localhost:8000"]
    FA -->|"4. Load & Score"| LGBM[("risklens_model.pkl<br/>LightGBM + TreeSHAP")]
    LGBM -->|"5. Score (0-100), Tier,<br/>Drivers & Recommendations"| FA
    FA -->|"6. JSON Prediction"| SB
    SB -->|"7. Persist Record"| DB[("MySQL 8<br/>risklens_db")]
    DB -->|"8. Saved Entity"| SB
    SB -->|"9. AssessmentResponse JSON"| R
    R -->|"10. Render Gauge, Drivers<br/>& History Table"| U
```

### End-to-End Request Sequence

```mermaid
sequenceDiagram
    autonumber
    participant User as React UI (:5173)
    participant API as Spring Boot (:8080)
    participant ML as FastAPI (:8000)
    participant DB as MySQL (:3306)

    User->>API: POST /api/assessments/predict (patient + 7 clinical inputs)
    API->>API: Validate DTO & normalize gender (F/M)
    API->>ML: POST /predict (snake_case clinical payload)
    ML->>ML: Encode GENDER_F/GENDER_M & run LGBMClassifier.predict_proba()
    ML->>ML: Compute TreeSHAP contributions via booster_.predict(pred_contrib=True)
    ML-->>API: risk_score, risk_probability, risk_level, risk_drivers, recommendations
    API->>DB: INSERT INTO patient_assessments (...)
    DB-->>API: Saved row with ID & timestamp
    API-->>User: HTTP 201 Created (AssessmentResponse)
```

---

## ML Model Architecture (`risklens_model.pkl`)

The model was trained in Google Colab and saved as a `joblib` dictionary containing:
- `model`: `LGBMClassifier` (`boosting_type='gbdt'`, `objective='binary'`, `n_estimators=100`, `max_depth=4`, `num_leaves=15`, `learning_rate=0.05`)
- `features`: 8 ordered input features (`AGE`, `PREVIOUS_VISITS`, `PREVIOUS_INPATIENTS`, `CONDITION_COUNT`, `MEDICATION_COUNT`, `DAYS_SINCE_LAST_VISIT`, `GENDER_F`, `GENDER_M`)

```mermaid
flowchart TD
    IN["Patient Inputs<br/>Age, Gender, Visits, Inpatients,<br/>Conditions, Meds, Days Gap"] --> ENC["Feature Vector (8 Columns)<br/>One-Hot Encode Gender → GENDER_F, GENDER_M"]
    ENC --> TREES["LightGBM Ensemble<br/>100 Decision Trees (max_depth=4, num_leaves=15)"]
    TREES --> SIG["Sum Leaf Log-Odds → Sigmoid<br/>p = predict_proba(X)[1]"]
    TREES --> SHAP["TreeSHAP Attribution<br/>booster_.predict(X, pred_contrib=True)"]
    SIG --> SCORE["Risk Score = round(p × 100, 2)"]
    SCORE --> TIER{"Risk Tier Classification"}
    TIER -->|"< 35"| LOW["LOW RISK"]
    TIER -->|"35 to < 65"| MOD["MODERATE RISK"]
    TIER -->|">= 65"| HIGH["HIGH RISK"]
    SHAP --> UI["Per-Patient Top Drivers<br/>(+ Increases Risk / - Decreases Risk)"]
```

### Trained Feature Importances (Tree Split Counts)

| Rank | Feature | Split Count | Description |
| :---: | :--- | :---: | :--- |
| 1 | `DAYS_SINCE_LAST_VISIT` | `89` | Days elapsed since the last clinical encounter |
| 2 | `AGE` | `43` | Patient age in years |
| 3 | `MEDICATION_COUNT` | `35` | Number of active medications |
| 4 | `CONDITION_COUNT` | `11` | Number of documented active conditions |
| 5 | `PREVIOUS_VISITS` | `6` | Total prior clinical visits |
| 6 | `PREVIOUS_INPATIENTS` | `0` | Prior inpatient admissions (accepted in schema) |
| 7 | `GENDER_F` / `GENDER_M` | `0` | One-hot encoded gender flags (accepted in schema) |

---

## Repository Structure

```text
Jatayu/
├── ml-service/                 # FastAPI ML inference service (Port 8000)
│   ├── model/risklens_model.pkl
│   ├── main.py
│   ├── test_main.py
│   └── requirements.txt
├── backend/                    # Spring Boot REST API + JPA + MySQL (Port 8080)
│   ├── pom.xml
│   └── src/
│       ├── main/java/com/risklens/
│       └── main/resources/application.properties
├── frontend/                   # React + Vite dashboard (Port 5173)
│   ├── package.json
│   ├── vite.config.js
│   └── src/
├── start-all.ps1               # Launches all 3 services in PowerShell windows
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

Verify ML service:
- Health check: `http://127.0.0.1:8000/health`
- Model metadata: `http://127.0.0.1:8000/model-info`
- Swagger docs: `http://127.0.0.1:8000/docs`

### 2. Run the Backend API (Spring Boot + MySQL — Port `8080`)

Set your MySQL credentials (Spring Boot automatically creates `risklens_db` and the `patient_assessments` table on startup):

```powershell
cd backend
$env:MYSQL_USER = "root"
$env:MYSQL_PASSWORD = "<your_mysql_password>"
mvn spring-boot:run
```

Backend endpoints:
- `POST /api/assessments/predict` — Score patient via FastAPI and save to MySQL
- `GET /api/assessments` — List saved assessments (optional `?q=` search)
- `GET /api/assessments/{id}` — Get assessment details
- `DELETE /api/assessments/{id}` — Delete assessment
- `GET /api/stats` — Dashboard KPIs & ML model status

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
# ML service tests
python -m pytest ml-service/test_main.py -v

# Spring Boot controller tests
mvn -f backend/pom.xml test

# React production build
npm --prefix frontend run build
```

---

## Sample Test Profiles

| Profile | Age | Gender | Visits | Inpatients | Conditions | Meds | Days Gap | Expected Score & Tier |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Low Risk** | `48` | `M` | `5` | `0` | `3` | `4` | `90` | **24.76** (`LOW`) |
| **Moderate Risk** | `26` | `F` | `1` | `0` | `0` | `0` | `300` | **40.44** (`MODERATE`) |
| **High Risk** | `72` | `M` | `16` | `3` | `10` | `18` | `7` | **73.80** (`HIGH`) |
