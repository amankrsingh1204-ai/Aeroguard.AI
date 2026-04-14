from __future__ import annotations

from pathlib import Path

import pandas as pd
from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from backend.models.schemas import EngineCreateRequest, SensorInput
from backend.services.db_service import db_service
from backend.services.model_service import model_service
from ml.inference.predict import FEATURES
from ml.training.train_models import CMAPSS_TOKEN_INDEX

router = APIRouter()


def _ensure_engine_exists(engine_id: str) -> dict:
    engine = db_service.get_engine(engine_id)
    if not engine:
        raise HTTPException(status_code=404, detail="Engine not found")
    return engine


@router.get("/health")
@router.get("health", include_in_schema=False)
def health() -> dict:
    return {"status": "ok", "service": "AeroGuardian API"}


@router.post("/api/engine/create")
def create_engine(payload: EngineCreateRequest):
    if db_service.get_engine(payload.engine_id):
        raise HTTPException(status_code=409, detail="engine_id already exists")
    return db_service.create_engine(payload.engine_id, payload.engine_name)


@router.get("/api/engine/list")
def list_engines():
    return {"items": db_service.list_engines()}


@router.get("/api/engine/{engine_id}")
def get_engine(engine_id: str):
    return _ensure_engine_exists(engine_id)


@router.post("/api/upload-dataset")
async def upload_dataset(engine_id: str = Form(...), file: UploadFile = File(...)):
    _ensure_engine_exists(engine_id)

    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported")

    uploads_dir = Path(__file__).resolve().parents[2] / "data" / "uploads"
    uploads_dir.mkdir(parents=True, exist_ok=True)

    target_path = uploads_dir / f"{engine_id}_{file.filename}"
    file_bytes = await file.read()
    target_path.write_bytes(file_bytes)

    try:
        df = pd.read_csv(target_path)
    except Exception as exc:
        target_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=f"Invalid CSV: {exc}") from exc

    missing = [name for name in FEATURES if name not in df.columns]
    if missing:
        target_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=400,
            detail=f"Missing required columns: {', '.join(missing)}",
        )

    db_service.link_dataset(engine_id, str(target_path), "valid")
    return {
        "engine_id": engine_id,
        "dataset_path": str(target_path),
        "rows": int(df.shape[0]),
        "columns": int(df.shape[1]),
        "validation_status": "valid",
    }


@router.post("/api/train/{engine_id}")
def train_engine(engine_id: str):
    engine = _ensure_engine_exists(engine_id)
    if not engine.get("dataset_path"):
        raise HTTPException(status_code=400, detail="No dataset linked to this engine")

    try:
        metadata = model_service.train_engine(engine_id, engine["dataset_path"])
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {
        "engine_id": engine_id,
        "selected_features": metadata["selected_features"],
        "metrics": metadata["metrics"],
    }


@router.post("/api/train/{engine_id}/start")
def start_train_engine(engine_id: str):
    engine = _ensure_engine_exists(engine_id)
    if not engine.get("dataset_path"):
        raise HTTPException(status_code=400, detail="No dataset linked to this engine")

    return model_service.start_training(engine_id, engine["dataset_path"])


@router.get("/api/train/{engine_id}/status")
def train_engine_status(engine_id: str):
    _ensure_engine_exists(engine_id)
    return model_service.get_training_status(engine_id)


@router.post("/api/predict/{engine_id}")
def predict_for_engine(engine_id: str, payload: SensorInput):
    _ensure_engine_exists(engine_id)
    return model_service.predict(engine_id, payload)


@router.post("/api/predict/upload/{engine_id}")
async def predict_upload(engine_id: str, file: UploadFile = File(...)):
    _ensure_engine_exists(engine_id)

    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported")

    try:
        df = pd.read_csv(file.file)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid CSV: {exc}") from exc

    missing = [name for name in FEATURES if name not in df.columns]
    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"Missing required columns: {', '.join(missing)}",
        )

    max_rows = 500
    working = df[FEATURES].head(max_rows).copy()

    # Fallback for CMAPSS-style rows packed into the first column.
    probe = working.apply(pd.to_numeric, errors="coerce")
    if probe.dropna(axis=0).empty and FEATURES[0] in df.columns:
        packed = df[FEATURES[0]].astype(str).str.strip().str.split().head(max_rows)
        if int(packed.str.len().fillna(0).max()) >= max(CMAPSS_TOKEN_INDEX.values()) + 1:
            recovered = {}
            for feature in FEATURES:
                recovered[feature] = pd.to_numeric(
                    packed.str[CMAPSS_TOKEN_INDEX[feature]],
                    errors="coerce",
                )
            working = pd.DataFrame(recovered)

    predictions = []
    skipped = []
    for idx, row in working.iterrows():
        numeric = pd.to_numeric(row, errors="coerce")
        if numeric.isna().any():
            skipped.append({"row_index": int(idx), "reason": "Non-numeric or missing sensor values"})
            continue

        payload_dict = {name: float(numeric[name]) for name in FEATURES}
        payload_dict["engine_id"] = engine_id
        try:
            result = model_service.predict(engine_id, SensorInput(**payload_dict))
            predictions.append(result.model_dump())
        except Exception as exc:
            skipped.append({"row_index": int(idx), "reason": str(exc)})

    return {
        "engine_id": engine_id,
        "total_rows": int(df.shape[0]),
        "processed_rows": int(working.shape[0]),
        "predicted_rows": len(predictions),
        "skipped_rows": len(skipped),
        "max_rows_limit": max_rows,
        "predictions": predictions,
        "skipped": skipped,
    }


@router.post("/api/predict/ensemble/{engine_id}")
def predict_ensemble(engine_id: str, payload: SensorInput):
    _ensure_engine_exists(engine_id)
    return model_service.predict(engine_id, payload)


@router.post("/api/predict/{engine_id}/{model_name}")
def predict_single_model(engine_id: str, model_name: str, payload: SensorInput):
    _ensure_engine_exists(engine_id)
    return model_service.predict_single_model(engine_id, model_name, payload)


@router.get("/api/models/{engine_id}")
def list_models(engine_id: str):
    _ensure_engine_exists(engine_id)
    return model_service.models_info(engine_id)


@router.get("/api/models/performance/{engine_id}")
def model_performance(engine_id: str):
    _ensure_engine_exists(engine_id)
    return model_service.model_performance(engine_id)


@router.get("/api/explain/{engine_id}")
def explain(engine_id: str):
    _ensure_engine_exists(engine_id)
    return model_service.explain_engine(engine_id)


@router.get("/api/schedule/{engine_id}")
def schedule_engine(engine_id: str):
    _ensure_engine_exists(engine_id)
    return model_service.schedule_engine(engine_id)


@router.get("/api/schedule/all")
def schedule_all():
    return model_service.schedule_all()


@router.get("/api/report/{engine_id}")
def report_engine(engine_id: str):
    _ensure_engine_exists(engine_id)
    return model_service.generate_report(engine_id)
