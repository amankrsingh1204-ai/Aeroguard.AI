# AeroGuardian AI Predictive Maintenance

A multi-user full-stack classical ML platform for aircraft engine failure detection, RUL prediction, explainability, and maintenance scheduling.

## Stack
- Backend: FastAPI + SQLite
- Frontend: React + Vite + Recharts
- ML: scikit-learn
- Serialization: joblib

## Classical ML Models
1. Decision Tree (classification)
2. K-Nearest Neighbors (classification)
3. Naive Bayes (classification)
4. Simple Linear Regression (RUL prediction)
5. K-Means (unsupervised anomaly clustering)

Feature selection is done before training using Information Gain (`mutual_info_classif`).

## Project Structure

```text
aeroguard-ai
├── backend
│   ├── main.py
│   ├── api
│   ├── services
│   └── models
├── ml
│   ├── training
│   ├── inference
│   ├── preprocessing
│   ├── explainability
│   └── scheduling
├── frontend
│   ├── src/pages
│   ├── src/components
│   └── src/services
├── data
├── models
└── requirements.txt
```

## Backend Setup

```bash
cd aeroguard-ai
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn backend.main:app --reload --port 8000
```

## Frontend Setup

```bash
cd aeroguard-ai/frontend
npm install
npm run dev
```

Frontend URL: http://localhost:5173

## Engine Sensor Columns

The required turbofan feature columns for uploads/training are:

T2, T24, T30, T50,
P2, P15, P30, Ps30,
Nf, Nc, NRf, NRc,
epr, phi, BPR, htBleed

## SaaS API Endpoints

- `GET /health`
- `POST /api/engine/create`
- `GET /api/engine/list`
- `GET /api/engine/{engine_id}`
- `POST /api/upload-dataset`
- `POST /api/train/{engine_id}`
- `POST /api/train/{engine_id}/start`
- `GET /api/train/{engine_id}/status`
- `POST /api/predict/{engine_id}`
- `POST /api/predict/ensemble/{engine_id}`
- `POST /api/predict/{engine_id}/{model_name}`
- `GET /api/models/{engine_id}`
- `GET /api/models/performance/{engine_id}`
- `GET /api/explain/{engine_id}`
- `GET /api/schedule/{engine_id}`
- `GET /api/schedule/all`

## Recommended Workflow

1. Create engine.
2. Upload dataset CSV linked to that engine.
3. Train engine-specific models.
4. Run predictions, explanation, and schedule for that engine.

All artifacts are stored per engine in `models/{engine_id}/`.

Compatibility aliases are included for paths without slashes, e.g. `/apipredict`, `/apimodelsperformance`.

## Example Prediction Request

```json
{
  "engine_id": "ENG-001",
  "T2": 520,
  "T24": 610,
  "T30": 710,
  "T50": 840,
  "P2": 15.5,
  "P15": 22,
  "P30": 34,
  "Ps30": 36,
  "Nf": 8600,
  "Nc": 9050,
  "NRf": 102,
  "NRc": 100,
  "epr": 1.8,
  "phi": 0.95,
  "BPR": 5.0,
  "htBleed": 420
}
```

## Example Prediction Response

```json
{
  "failure_class": "warning",
  "failure_probability": 0.72,
  "rul": 45,
  "cluster": 2,
  "status": "critical",
  "explanation": {
    "top_features": ["T50", "P30", "epr"],
    "feature_importance_scores": {
      "T50": 0.44,
      "P30": 0.31,
      "epr": 0.18
    }
  },
  "maintenance": {
    "recommended_cycle": 40,
    "priority": "high"
  }
}
```
