from __future__ import annotations

import json
import shutil
import threading
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Tuple

import joblib
import numpy as np
from fastapi import HTTPException

from backend.models.schemas import PredictionResponse, SensorInput
from backend.services.db_service import db_service
from ml.explainability.explainer import get_top_features
from ml.inference.predict import classify_status, to_feature_vector
from ml.scheduling.scheduler import build_maintenance_plan
from ml.training.train_models import train_and_save_models, train_and_save_models_for_engine


class ModelService:
    def __init__(self) -> None:
        self.project_root = Path(__file__).resolve().parents[2]
        self.model_root = self.project_root / "models"
        self._engine_cache: Dict[str, Dict[str, object]] = {}
        self._training_jobs: Dict[str, Dict[str, object]] = {}
        self._training_lock = threading.Lock()

        # Warm up a default shared model for backward compatibility.
        default_metadata = self.model_root / "metadata.json"
        if not default_metadata.exists():
            train_and_save_models(self.project_root)

    def _get_model_dir(self, engine_id: str) -> Path:
        return self.model_root / engine_id

    def _load_bundle(self, model_dir: Path) -> Dict[str, object]:
        metadata_path = model_dir / "metadata.json"
        if not metadata_path.exists():
            raise HTTPException(
                status_code=404,
                detail="Model metadata not found for this engine. Train the engine first.",
            )

        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))

        bundle_path = model_dir / "model.pkl"
        models: Dict[str, object] = {}
        if bundle_path.exists():
            bundle = joblib.load(bundle_path)
            required = {
                "decision_tree",
                "knn",
                "naive_bayes",
                "linear_regression",
                "kmeans",
                "scaler",
            }
            if isinstance(bundle, dict) and required.issubset(bundle.keys()):
                models = {name: bundle[name] for name in required}

        if not models:
            for name in [
                "decision_tree",
                "knn",
                "naive_bayes",
                "linear_regression",
                "kmeans",
                "scaler",
            ]:
                models[name] = joblib.load(model_dir / f"{name}.joblib")

        explainer_path = model_dir / "explainer_tree.joblib"
        if explainer_path.exists():
            models["explainer_tree"] = joblib.load(explainer_path)

        return {
            "models": models,
            "metadata": metadata,
        }

    def _load_engine_bundle(self, engine_id: str) -> Dict[str, object]:
        if engine_id in self._engine_cache:
            return self._engine_cache[engine_id]

        model_dir = self._get_model_dir(engine_id)
        if not model_dir.exists():
            raise HTTPException(
                status_code=404,
                detail="No trained models for this engine. Upload dataset and train first.",
            )

        bundle = self._load_bundle(model_dir)
        self._engine_cache[engine_id] = bundle
        return bundle

    def train_engine(self, engine_id: str, dataset_paths: List[str]) -> Dict[str, object]:
        metadata = train_and_save_models_for_engine(self.project_root, engine_id, dataset_paths)
        if engine_id in self._engine_cache:
            del self._engine_cache[engine_id]
        return metadata

    def _update_training_job(self, engine_id: str, **kwargs: object) -> None:
        with self._training_lock:
            existing = self._training_jobs.get(engine_id, {})
            existing.update(kwargs)
            self._training_jobs[engine_id] = existing

    def _run_training_job(self, engine_id: str, dataset_paths: List[str]) -> None:
        self._update_training_job(
            engine_id,
            status="in_progress",
            progress=1,
            message="Starting training",
            started_at=datetime.utcnow().isoformat(),
            finished_at=None,
            metrics=None,
            selected_features=None,
            error=None,
        )

        try:
            metadata = train_and_save_models_for_engine(
                self.project_root,
                engine_id,
                dataset_paths,
                progress_cb=lambda progress, message: self._update_training_job(
                    engine_id,
                    status="in_progress",
                    progress=progress,
                    message=message,
                ),
            )

            if engine_id in self._engine_cache:
                del self._engine_cache[engine_id]

            self._update_training_job(
                engine_id,
                status="completed",
                progress=100,
                message="Training completed",
                finished_at=datetime.utcnow().isoformat(),
                metrics=metadata.get("metrics"),
                selected_features=metadata.get("selected_features"),
                error=None,
            )
        except Exception as exc:
            self._update_training_job(
                engine_id,
                status="failed",
                progress=100,
                message="Training failed",
                finished_at=datetime.utcnow().isoformat(),
                error=str(exc),
            )

    def start_training(self, engine_id: str, dataset_paths: List[str]) -> Dict[str, object]:
        current = self.get_training_status(engine_id)
        if current.get("status") == "in_progress":
            return current

        thread = threading.Thread(
            target=self._run_training_job,
            args=(engine_id, dataset_paths),
            daemon=True,
        )
        thread.start()

        return {
            "engine_id": engine_id,
            "status": "in_progress",
            "progress": 1,
            "message": "Starting training",
        }

    def get_training_status(self, engine_id: str) -> Dict[str, object]:
        with self._training_lock:
            status = self._training_jobs.get(engine_id)

        if not status:
            return {
                "engine_id": engine_id,
                "status": "not_started",
                "progress": 0,
                "message": "Training not started",
            }

        return {"engine_id": engine_id, **status}

    def remove_engine_artifacts(self, engine_id: str) -> None:
        model_dir = self._get_model_dir(engine_id)
        if model_dir.exists() and model_dir.is_dir():
            shutil.rmtree(model_dir, ignore_errors=True)

        self._engine_cache.pop(engine_id, None)
        with self._training_lock:
            self._training_jobs.pop(engine_id, None)

    def _extract_selected_features(self, payload: SensorInput, metadata: Dict[str, object], scaler: object) -> np.ndarray:
        raw = payload.model_dump()
        all_features = metadata["all_features"]
        selected_features = metadata["selected_features"]
        vector = to_feature_vector(raw)

        indices = [all_features.index(name) for name in selected_features]
        selected_vector = vector[:, indices]
        return scaler.transform(selected_vector)

    def _ensemble_probability(self, probs: Tuple[float, float, float]) -> float:
        # Weighted average: Decision Tree has slightly higher weight for interpretability.
        weights = np.array([0.4, 0.35, 0.25])
        raw = float(np.dot(weights, np.array(probs)))
        return self._regularize_probability(raw)

    def _regularize_probability(self, probability: float) -> float:
        """Prevent overconfident saturation while preserving ranking.

        Fast Bayesian-style odds shrinkage keeps values realistic without
        expensive calibration passes during training.
        """
        p = float(np.clip(probability, 1e-6, 1.0 - 1e-6))
        odds = p / (1.0 - p)
        shrunk = odds / (odds + 1.6)
        return float(np.clip(shrunk, 0.01, 0.99))

    def predict_batch(
        self,
        engine_id: str,
        feature_matrix: np.ndarray,
        include_explanation: bool = False,
    ) -> List[Dict[str, object]]:
        """Run vectorized inference for many rows already ordered by FEATURES."""
        if feature_matrix.size == 0:
            return []

        bundle = self._load_engine_bundle(engine_id)
        models = bundle["models"]
        metadata = bundle["metadata"]

        all_features = metadata["all_features"]
        selected_features = metadata["selected_features"]
        indices = [all_features.index(name) for name in selected_features]

        selected_matrix = feature_matrix[:, indices]
        selected_scaled = models["scaler"].transform(selected_matrix)

        dt = models["decision_tree"]
        knn = models["knn"]
        nb = models["naive_bayes"]
        lr = models["linear_regression"]
        km = models["kmeans"]

        dt_proba = dt.predict_proba(selected_scaled)
        knn_proba = knn.predict_proba(selected_scaled)
        nb_proba = nb.predict_proba(selected_scaled)

        p_failure_dt = (0.55 * dt_proba[:, 1]) + (0.90 * dt_proba[:, 2])
        p_failure_knn = (0.55 * knn_proba[:, 1]) + (0.90 * knn_proba[:, 2])
        p_failure_nb = (0.55 * nb_proba[:, 1]) + (0.90 * nb_proba[:, 2])
        failure_probability_raw = (0.4 * p_failure_dt) + (0.35 * p_failure_knn) + (0.25 * p_failure_nb)
        failure_probability = np.clip(
            failure_probability_raw / (failure_probability_raw + (1.0 - failure_probability_raw) * 1.6),
            0.01,
            0.99,
        )

        class_votes = np.vstack(
            [
                dt.predict(selected_scaled).astype(int),
                knn.predict(selected_scaled).astype(int),
                nb.predict(selected_scaled).astype(int),
            ]
        ).T
        voted_class_idx = np.array(
            [
                int(np.bincount(row, minlength=3).argmax())
                for row in class_votes
            ]
        )

        rul_raw = lr.predict(selected_scaled).astype(float)
        rul_bounds = metadata.get("rul_bounds", {"min": 10.0, "max": 220.0})
        rul_min = float(rul_bounds.get("min", 10.0))
        rul_max = float(rul_bounds.get("max", 220.0))
        if rul_min >= rul_max:
            rul_min, rul_max = 10.0, 220.0
        rul = np.clip(rul_raw, rul_min, rul_max)

        cluster = km.predict(selected_scaled).astype(int)

        results: List[Dict[str, object]] = []
        for i in range(len(feature_matrix)):
            fp = float(failure_probability[i])
            rul_value = float(rul[i])
            status = classify_status(fp, rul_value)
            maintenance = build_maintenance_plan(rul_value)

            if include_explanation:
                explanation = {
                    "top_features": selected_features[:3],
                    "feature_importance_scores": {},
                }
            else:
                explanation = {
                    "top_features": [],
                    "feature_importance_scores": {},
                }

            results.append(
                {
                    "engine_id": engine_id,
                    "failure_class": metadata["class_labels"][int(voted_class_idx[i])],
                    "failure_probability": round(fp, 4),
                    "rul": round(rul_value, 2),
                    "cluster": int(cluster[i]),
                    "status": status,
                    "explanation": explanation,
                    "maintenance": maintenance,
                }
            )

        return results

    def predict(
        self,
        engine_id: str,
        payload: SensorInput,
        persist: bool = True,
        include_explanation: bool = True,
    ) -> PredictionResponse:
        bundle = self._load_engine_bundle(engine_id)
        models = bundle["models"]
        metadata = bundle["metadata"]

        selected_scaled = self._extract_selected_features(payload, metadata, models["scaler"])

        dt = models["decision_tree"]
        knn = models["knn"]
        nb = models["naive_bayes"]
        lr = models["linear_regression"]
        km = models["kmeans"]

        dt_proba = dt.predict_proba(selected_scaled)[0]
        knn_proba = knn.predict_proba(selected_scaled)[0]
        nb_proba = nb.predict_proba(selected_scaled)[0]

        # Weighted severity risk from class probabilities (healthy, warning, critical).
        p_failure_dt = (0.55 * float(dt_proba[1])) + (0.90 * float(dt_proba[2]))
        p_failure_knn = (0.55 * float(knn_proba[1])) + (0.90 * float(knn_proba[2]))
        p_failure_nb = (0.55 * float(nb_proba[1])) + (0.90 * float(nb_proba[2]))

        failure_probability = self._ensemble_probability(
            (p_failure_dt, p_failure_knn, p_failure_nb)
        )

        class_votes = [
            int(dt.predict(selected_scaled)[0]),
            int(knn.predict(selected_scaled)[0]),
            int(nb.predict(selected_scaled)[0]),
        ]
        voted_class_idx = max(set(class_votes), key=class_votes.count)
        failure_class = metadata["class_labels"][voted_class_idx]

        rul_raw = float(lr.predict(selected_scaled)[0])
        rul_bounds = metadata.get("rul_bounds", {"min": 10.0, "max": 220.0})
        rul_min = float(rul_bounds.get("min", 10.0))
        rul_max = float(rul_bounds.get("max", 220.0))
        if rul_min >= rul_max:
            rul_min, rul_max = 10.0, 220.0
        rul = float(np.clip(rul_raw, rul_min, rul_max))
        cluster = int(km.predict(selected_scaled)[0])
        status = classify_status(failure_probability, rul)

        if include_explanation:
            raw_dict = payload.model_dump()
            explainer_tree = models.get("explainer_tree", dt)
            dt_importances = getattr(
                explainer_tree,
                "feature_importances_",
                np.zeros(len(metadata["selected_features"])),
            )
            top_features = get_top_features(
                raw_features=raw_dict,
                feature_order=metadata["all_features"],
                selected_features=metadata["selected_features"],
                dt_importances=dt_importances,
                top_n=3,
            )
            feature_importance_scores = {
                metadata["selected_features"][i]: round(float(value), 6)
                for i, value in enumerate(dt_importances)
                if i < len(metadata["selected_features"])
            }
        else:
            top_features = []
            feature_importance_scores = {}

        maintenance = build_maintenance_plan(rul)
        result = PredictionResponse(
            engine_id=engine_id,
            failure_class=failure_class,
            failure_probability=round(failure_probability, 4),
            rul=round(rul, 2),
            cluster=cluster,
            status=status,
            explanation={
                "top_features": top_features,
                "feature_importance_scores": feature_importance_scores,
            },
            maintenance=maintenance,
        )

        if persist:
            db_service.save_prediction(
                {
                    "engine_id": engine_id,
                    "timestamp": datetime.utcnow().isoformat(),
                    "failure_class": result.failure_class,
                    "failure_probability": result.failure_probability,
                    "rul": result.rul,
                    "cluster": result.cluster,
                    "status": result.status,
                    "top_features": ",".join(result.explanation.top_features),
                    "feature_importance_scores": json.dumps(feature_importance_scores),
                    "recommended_cycle": result.maintenance.recommended_cycle,
                    "priority": result.maintenance.priority,
                }
            )
        return result

    def models_info(self, engine_id: str) -> Dict[str, object]:
        bundle = self._load_engine_bundle(engine_id)
        metadata = bundle["metadata"]
        return {
            "engine_id": engine_id,
            "models": [
                "decision_tree",
                "knn",
                "naive_bayes",
                "linear_regression",
                "kmeans",
            ],
            "selected_features": metadata["selected_features"],
            "information_gain": metadata["info_gain"],
        }

    def model_performance(self, engine_id: str) -> Dict[str, object]:
        bundle = self._load_engine_bundle(engine_id)
        return bundle["metadata"]["metrics"]

    def predict_single_model(self, engine_id: str, model_name: str, payload: SensorInput) -> Dict[str, object]:
        bundle = self._load_engine_bundle(engine_id)
        models = bundle["models"]
        metadata = bundle["metadata"]
        selected_scaled = self._extract_selected_features(payload, metadata, models["scaler"])

        if model_name not in {
            "decision_tree",
            "knn",
            "naive_bayes",
            "linear_regression",
            "kmeans",
        }:
            raise HTTPException(status_code=404, detail=f"Model '{model_name}' not found")

        model = models[model_name]
        if model_name in {"decision_tree", "knn", "naive_bayes"}:
            pred_idx = int(model.predict(selected_scaled)[0])
            probs = model.predict_proba(selected_scaled)[0].tolist()
            return {
                "engine_id": engine_id,
                "model": model_name,
                "predicted_class": metadata["class_labels"][pred_idx],
                "probabilities": {
                    metadata["class_labels"][i]: round(float(p), 4)
                    for i, p in enumerate(probs)
                },
            }

        if model_name == "linear_regression":
            return {
                "engine_id": engine_id,
                "model": model_name,
                "rul": round(float(model.predict(selected_scaled)[0]), 2),
            }

        return {
            "engine_id": engine_id,
            "model": model_name,
            "cluster": int(model.predict(selected_scaled)[0]),
        }

    def explain_engine(self, engine_id: str) -> Dict[str, object]:
        row = db_service.get_latest_prediction(engine_id)
        if not row:
            raise HTTPException(status_code=404, detail="No prediction found for this engine_id")

        return {
            "engine_id": engine_id,
            "top_features": [item for item in row["top_features"].split(",") if item],
            "feature_importance_scores": json.loads(row["feature_importance_scores"] or "{}"),
            "status": row["status"],
            "failure_probability": row["failure_probability"],
        }

    def schedule_engine(self, engine_id: str) -> Dict[str, object]:
        row = db_service.get_latest_prediction(engine_id)
        if not row:
            raise HTTPException(status_code=404, detail="No prediction found for this engine_id")

        return {
            "engine_id": engine_id,
            "rul": row["rul"],
            "maintenance": {
                "recommended_cycle": row["recommended_cycle"],
                "priority": row["priority"],
            },
            "status": row["status"],
        }

    def schedule_all(self) -> Dict[str, object]:
        rows = db_service.get_latest_for_all_engines()
        return {
            "count": len(rows),
            "items": [
                {
                    "engine_id": row["engine_id"],
                    "rul": row["rul"],
                    "maintenance": {
                        "recommended_cycle": row["recommended_cycle"],
                        "priority": row["priority"],
                    },
                    "status": row["status"],
                }
                for row in rows
            ],
        }

    def generate_report(self, engine_id: str) -> Dict[str, object]:
        engine = db_service.get_engine(engine_id)
        if not engine:
            raise HTTPException(status_code=404, detail="Engine not found")

        latest = db_service.get_latest_prediction(engine_id)
        if not latest:
            raise HTTPException(status_code=404, detail="No prediction found for this engine_id")

        metrics = self.model_performance(engine_id)
        top_features = [item for item in latest["top_features"].split(",") if item]

        return {
            "generated_at": datetime.utcnow().isoformat(),
            "engine": {
                "engine_id": engine["engine_id"],
                "engine_name": engine["engine_name"],
                "dataset_path": engine.get("dataset_path"),
            },
            "prediction": {
                "timestamp": latest["timestamp"],
                "failure_class": latest["failure_class"],
                "failure_probability": latest["failure_probability"],
                "rul": latest["rul"],
                "status": latest["status"],
                "cluster": latest["cluster"],
            },
            "explanation": {
                "top_features": top_features,
                "feature_importance_scores": json.loads(latest["feature_importance_scores"] or "{}"),
            },
            "maintenance": {
                "recommended_cycle": latest["recommended_cycle"],
                "priority": latest["priority"],
            },
            "model_performance": metrics,
        }


model_service = ModelService()
