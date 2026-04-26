from __future__ import annotations

from io import StringIO
from pathlib import Path
from typing import List, Optional

import pandas as pd
from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from backend.models.schemas import EngineCreateRequest, SensorInput
from backend.services.db_service import db_service
from backend.services.model_service import model_service
from ml.inference.predict import FEATURES
from ml.training.train_models import CMAPSS_TOKEN_INDEX

router = APIRouter()


def _engine_dataset_paths(engine: dict) -> List[str]:
    paths = engine.get("dataset_paths") or []
    if not paths and engine.get("dataset_path"):
        return [engine["dataset_path"]]
    return paths


async def _save_and_validate_dataset(engine_id: str, upload: UploadFile, uploads_dir: Path) -> dict:
    if not upload.filename or not upload.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported")

    target_path = uploads_dir / f"{engine_id}_{upload.filename}"
    file_bytes = await upload.read()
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
        "dataset_path": str(target_path),
        "rows": int(df.shape[0]),
        "columns": int(df.shape[1]),
        "validation_status": "valid",
    }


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


@router.delete("/api/engine/{engine_id}")
def delete_engine(engine_id: str):
    _ensure_engine_exists(engine_id)

    deleted = db_service.delete_engine(engine_id)
    model_service.remove_engine_artifacts(engine_id)

    return {
        "engine_id": engine_id,
        **deleted,
        "message": "Engine deleted",
    }


@router.post("/api/upload-dataset")
async def upload_dataset(
    engine_id: str = Form(...),
    file: Optional[UploadFile] = File(default=None),
    files: Optional[List[UploadFile]] = File(default=None),
):
    _ensure_engine_exists(engine_id)

    uploads_dir = Path(__file__).resolve().parents[2] / "data" / "uploads"
    uploads_dir.mkdir(parents=True, exist_ok=True)

    uploads: List[UploadFile] = []
    if files:
        uploads.extend(files)
    if file:
        uploads.append(file)

    if not uploads:
        raise HTTPException(status_code=400, detail="Provide at least one CSV file")

    uploaded_items = []
    for upload in uploads:
        uploaded_items.append(await _save_and_validate_dataset(engine_id, upload, uploads_dir))

    latest = uploaded_items[-1]
    return {
        "engine_id": engine_id,
        "uploaded_count": len(uploaded_items),
        "datasets": uploaded_items,
        # Backward-compatible fields for existing single-file clients.
        "dataset_path": latest["dataset_path"],
        "rows": latest["rows"],
        "columns": latest["columns"],
        "validation_status": latest["validation_status"],
    }


@router.post("/api/train/{engine_id}")
def train_engine(engine_id: str):
    engine = _ensure_engine_exists(engine_id)
    dataset_paths = _engine_dataset_paths(engine)
    if not dataset_paths:
        raise HTTPException(status_code=400, detail="No dataset linked to this engine")

    try:
        metadata = model_service.train_engine(engine_id, dataset_paths)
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
    dataset_paths = _engine_dataset_paths(engine)
    if not dataset_paths:
        raise HTTPException(status_code=400, detail="No dataset linked to this engine")

    return model_service.start_training(engine_id, dataset_paths)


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

    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported")

    max_rows = 120
    try:
        file_bytes = await file.read()
        text = file_bytes.decode("utf-8", errors="ignore")
        lines = text.splitlines()
        if len(lines) <= 1:
            raise ValueError("CSV has no data rows")

        # Parse only the header + first N rows to keep prediction responsive.
        sampled_text = "\n".join(lines[: max_rows + 1])
        df = pd.read_csv(StringIO(sampled_text))
        total_rows_estimate = max(0, len(lines) - 1)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid CSV: {exc}") from exc

    missing = [name for name in FEATURES if name not in df.columns]
    if missing:
        # Allow CMAPSS-style rows where data is packed into a single whitespace-delimited column.
        first_col_name = str(df.columns[0]) if len(df.columns) else ""
        packed = df[first_col_name].astype(str).str.strip().str.split().head(max_rows) if first_col_name else pd.Series(dtype=object)
        max_tokens = int(packed.str.len().fillna(0).max()) if len(packed) else 0

        if max_tokens >= max(CMAPSS_TOKEN_INDEX.values()) + 1:
            recovered = {}
            for feature in FEATURES:
                recovered[feature] = pd.to_numeric(
                    packed.str[CMAPSS_TOKEN_INDEX[feature]],
                    errors="coerce",
                )
            working = pd.DataFrame(recovered)
        else:
            raise HTTPException(
                status_code=400,
                detail=f"Missing required columns: {', '.join(missing)}",
            )
    else:
        working = df[FEATURES].head(max_rows).copy()

    # Fallback when feature columns exist but values are still packed/non-numeric.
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

    # Vectorized numeric conversion is significantly faster than per-row coercion.
    numeric_working = working.apply(pd.to_numeric, errors="coerce")
    invalid_mask = numeric_working.isna().any(axis=1)

    predictions = []
    skipped = [
        {"row_index": int(idx), "reason": "Non-numeric or missing sensor values"}
        for idx in numeric_working.index[invalid_mask]
    ]
    valid_rows = numeric_working.loc[~invalid_mask, FEATURES]
    if not valid_rows.empty:
        first_idx = valid_rows.index[0]
        first_row = valid_rows.loc[first_idx]

        try:
            first_payload = {name: float(first_row[name]) for name in FEATURES}
            first_payload["engine_id"] = engine_id
            first_result = model_service.predict(
                engine_id,
                SensorInput(**first_payload),
                persist=True,
                include_explanation=True,
            )
            predictions.append(first_result.model_dump())
        except Exception as exc:
            skipped.append({"row_index": int(first_idx), "reason": str(exc)})

        remaining_rows = valid_rows.iloc[1:]
        if not remaining_rows.empty:
            try:
                batch_predictions = model_service.predict_batch(
                    engine_id,
                    remaining_rows.to_numpy(dtype=float),
                    include_explanation=False,
                )
                predictions.extend(batch_predictions)
            except Exception as exc:
                for idx in remaining_rows.index:
                    skipped.append({"row_index": int(idx), "reason": str(exc)})

    return {
        "engine_id": engine_id,
        "total_rows": int(total_rows_estimate),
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


@router.get("/api/schedule/all")
def schedule_all():
    return model_service.schedule_all()


@router.get("/api/schedule/{engine_id}")
def schedule_engine(engine_id: str):
    _ensure_engine_exists(engine_id)
    return model_service.schedule_engine(engine_id)


@router.get("/api/report/{engine_id}")
def report_engine(engine_id: str):
    _ensure_engine_exists(engine_id)
    return model_service.generate_report(engine_id)
