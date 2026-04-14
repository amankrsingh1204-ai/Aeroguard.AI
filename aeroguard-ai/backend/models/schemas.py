from __future__ import annotations

from typing import Dict, List, Optional

from pydantic import BaseModel, Field


class EngineInput(BaseModel):
    engine_id: Optional[str] = Field(default="ENG-001")
    T2: float
    T24: float
    T30: float
    T50: float
    P2: float
    P15: float
    P30: float
    Ps30: float
    Nf: float
    Nc: float
    NRf: float
    NRc: float
    epr: float
    phi: float
    BPR: float
    htBleed: float


# Backward-compatible name used across existing services/routes.
SensorInput = EngineInput


class EngineCreateRequest(BaseModel):
    engine_id: str
    engine_name: str


class EngineRecord(BaseModel):
    engine_id: str
    engine_name: str
    dataset_path: Optional[str] = None
    created_at: str


class DatasetUploadResponse(BaseModel):
    engine_id: str
    dataset_path: str
    rows: int
    columns: int
    validation_status: str


class TrainingResponse(BaseModel):
    engine_id: str
    selected_features: List[str]
    metrics: Dict[str, float]


class Explanation(BaseModel):
    top_features: List[str]
    feature_importance_scores: Dict[str, float] = Field(default_factory=dict)


class Maintenance(BaseModel):
    recommended_cycle: int
    priority: str


class PredictionResponse(BaseModel):
    engine_id: str
    failure_class: str
    failure_probability: float
    rul: float
    cluster: int
    status: str
    explanation: Explanation
    maintenance: Maintenance


class ModelPerformance(BaseModel):
    decision_tree_accuracy: float
    knn_accuracy: float
    naive_bayes_accuracy: float
    linear_regression_r2: float
    kmeans_silhouette: float


class RealtimePayload(BaseModel):
    engine_id: str
    timestamp: str
    failure_probability: float
    rul: float
    status: str
