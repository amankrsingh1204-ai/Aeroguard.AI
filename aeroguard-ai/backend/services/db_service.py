from __future__ import annotations

import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional


class DatabaseService:
    def __init__(self) -> None:
        project_root = Path(__file__).resolve().parents[2]
        db_dir = project_root / "data"
        db_dir.mkdir(parents=True, exist_ok=True)
        self.db_path = db_dir / "aeroguardian.db"
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self.db_path)

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS engines (
                    engine_id TEXT PRIMARY KEY,
                    engine_name TEXT NOT NULL,
                    dataset_path TEXT,
                    created_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS datasets (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    engine_id TEXT NOT NULL,
                    dataset_path TEXT NOT NULL,
                    uploaded_at TEXT NOT NULL,
                    validation_status TEXT NOT NULL,
                    FOREIGN KEY(engine_id) REFERENCES engines(engine_id)
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS predictions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    engine_id TEXT NOT NULL,
                    timestamp TEXT NOT NULL,
                    failure_class TEXT NOT NULL,
                    failure_probability REAL NOT NULL,
                    rul REAL NOT NULL,
                    cluster INTEGER NOT NULL,
                    status TEXT NOT NULL,
                    top_features TEXT NOT NULL,
                    feature_importance_scores TEXT NOT NULL DEFAULT '{}',
                    recommended_cycle INTEGER NOT NULL,
                    priority TEXT NOT NULL
                )
                """
            )

            existing_cols = {
                row[1] for row in conn.execute("PRAGMA table_info(predictions)").fetchall()
            }
            if "feature_importance_scores" not in existing_cols:
                conn.execute(
                    "ALTER TABLE predictions ADD COLUMN feature_importance_scores TEXT NOT NULL DEFAULT '{}'"
                )

            conn.commit()

    def create_engine(self, engine_id: str, engine_name: str) -> Dict[str, object]:
        created_at = datetime.utcnow().isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO engines (engine_id, engine_name, dataset_path, created_at)
                VALUES (?, ?, NULL, ?)
                """,
                (engine_id, engine_name, created_at),
            )
            conn.commit()
        return {
            "engine_id": engine_id,
            "engine_name": engine_name,
            "dataset_path": None,
            "dataset_paths": [],
            "dataset_count": 0,
            "created_at": created_at,
        }

    def _list_dataset_paths(self, conn: sqlite3.Connection, engine_id: str) -> List[str]:
        rows = conn.execute(
            """
            SELECT dataset_path
            FROM datasets
            WHERE engine_id = ? AND validation_status = 'valid'
            ORDER BY id ASC
            """,
            (engine_id,),
        ).fetchall()
        return [row[0] for row in rows]

    def get_engine(self, engine_id: str) -> Optional[Dict[str, object]]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT engine_id, engine_name, dataset_path, created_at FROM engines WHERE engine_id = ?",
                (engine_id,),
            ).fetchone()
            dataset_paths = self._list_dataset_paths(conn, engine_id) if row is not None else []
        if row is None:
            return None
        return {
            "engine_id": row[0],
            "engine_name": row[1],
            "dataset_path": row[2],
            "dataset_paths": dataset_paths,
            "dataset_count": len(dataset_paths),
            "created_at": row[3],
        }

    def list_engines(self) -> List[Dict[str, object]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT
                    e.engine_id,
                    e.engine_name,
                    e.dataset_path,
                    e.created_at,
                    (
                        SELECT COUNT(*)
                        FROM datasets d
                        WHERE d.engine_id = e.engine_id AND d.validation_status = 'valid'
                    ) AS dataset_count
                FROM engines e
                ORDER BY e.created_at DESC
                """
            ).fetchall()
        return [
            {
                "engine_id": row[0],
                "engine_name": row[1],
                "dataset_path": row[2],
                "created_at": row[3],
                "dataset_count": int(row[4] or 0),
            }
            for row in rows
        ]

    def delete_engine(self, engine_id: str) -> Dict[str, int]:
        with self._connect() as conn:
            dataset_count = int(
                conn.execute(
                    "SELECT COUNT(*) FROM datasets WHERE engine_id = ?",
                    (engine_id,),
                ).fetchone()[0]
            )
            prediction_count = int(
                conn.execute(
                    "SELECT COUNT(*) FROM predictions WHERE engine_id = ?",
                    (engine_id,),
                ).fetchone()[0]
            )

            conn.execute("DELETE FROM datasets WHERE engine_id = ?", (engine_id,))
            conn.execute("DELETE FROM predictions WHERE engine_id = ?", (engine_id,))
            deleted_engines = conn.execute(
                "DELETE FROM engines WHERE engine_id = ?",
                (engine_id,),
            ).rowcount
            conn.commit()

        return {
            "deleted_engines": int(deleted_engines or 0),
            "deleted_datasets": dataset_count,
            "deleted_predictions": prediction_count,
        }

    def list_engine_datasets(self, engine_id: str) -> List[Dict[str, object]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, dataset_path, uploaded_at, validation_status
                FROM datasets
                WHERE engine_id = ?
                ORDER BY id ASC
                """,
                (engine_id,),
            ).fetchall()

        return [
            {
                "id": row[0],
                "dataset_path": row[1],
                "uploaded_at": row[2],
                "validation_status": row[3],
            }
            for row in rows
        ]

    def link_dataset(self, engine_id: str, dataset_path: str, validation_status: str) -> None:
        uploaded_at = datetime.utcnow().isoformat()
        with self._connect() as conn:
            conn.execute(
                "UPDATE engines SET dataset_path = ? WHERE engine_id = ?",
                (dataset_path, engine_id),
            )
            conn.execute(
                """
                INSERT INTO datasets (engine_id, dataset_path, uploaded_at, validation_status)
                VALUES (?, ?, ?, ?)
                """,
                (engine_id, dataset_path, uploaded_at, validation_status),
            )
            conn.commit()

    def save_prediction(self, payload: Dict[str, object]) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO predictions (
                    engine_id,
                    timestamp,
                    failure_class,
                    failure_probability,
                    rul,
                    cluster,
                    status,
                    top_features,
                    feature_importance_scores,
                    recommended_cycle,
                    priority
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload["engine_id"],
                    payload["timestamp"],
                    payload["failure_class"],
                    payload["failure_probability"],
                    payload["rul"],
                    payload["cluster"],
                    payload["status"],
                    payload["top_features"],
                    payload["feature_importance_scores"],
                    payload["recommended_cycle"],
                    payload["priority"],
                ),
            )
            conn.commit()

    def get_latest_prediction(self, engine_id: str) -> Optional[Dict[str, object]]:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT engine_id, timestamp, failure_class, failure_probability, rul, cluster,
                      status, top_features, feature_importance_scores, recommended_cycle, priority
                FROM predictions
                WHERE engine_id = ?
                ORDER BY id DESC
                LIMIT 1
                """,
                (engine_id,),
            ).fetchone()

        if row is None:
            return None

        return {
            "engine_id": row[0],
            "timestamp": row[1],
            "failure_class": row[2],
            "failure_probability": row[3],
            "rul": row[4],
            "cluster": row[5],
            "status": row[6],
            "top_features": row[7],
            "feature_importance_scores": row[8],
            "recommended_cycle": row[9],
            "priority": row[10],
        }

    def get_latest_for_all_engines(self) -> List[Dict[str, object]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT p.engine_id, p.timestamp, p.failure_class, p.failure_probability,
                       p.rul, p.cluster, p.status, p.top_features,
                      p.feature_importance_scores, p.recommended_cycle, p.priority
                FROM predictions p
                JOIN (
                    SELECT engine_id, MAX(id) AS max_id
                    FROM predictions
                    GROUP BY engine_id
                ) latest ON p.id = latest.max_id
                ORDER BY p.engine_id
                """
            ).fetchall()

        return [
            {
                "engine_id": row[0],
                "timestamp": row[1],
                "failure_class": row[2],
                "failure_probability": row[3],
                "rul": row[4],
                "cluster": row[5],
                "status": row[6],
                "top_features": row[7],
                "feature_importance_scores": row[8],
                "recommended_cycle": row[9],
                "priority": row[10],
            }
            for row in rows
        ]


db_service = DatabaseService()
