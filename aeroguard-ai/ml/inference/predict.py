from __future__ import annotations

from typing import Dict, List

import numpy as np


TEMPERATURE: List[str] = ["T2", "T24", "T30", "T50"]
PRESSURE: List[str] = ["P2", "P15", "P30", "Ps30"]
SPEED: List[str] = ["Nf", "Nc", "NRf", "NRc"]
PERFORMANCE: List[str] = ["epr", "phi", "BPR", "htBleed"]
DEMAND: List[str] = []
BLEED: List[str] = []

FEATURES: List[str] = TEMPERATURE + PRESSURE + SPEED + PERFORMANCE + DEMAND + BLEED

CLASS_LABELS = ["healthy", "warning", "critical"]


def to_feature_vector(payload: Dict[str, float]) -> np.ndarray:
    return np.array([payload[name] for name in FEATURES], dtype=float).reshape(1, -1)


def classify_status(failure_probability: float, rul: float) -> str:
    rul_norm = max(0.0, min(1.0, rul / 220.0))
    risk_index = (0.70 * failure_probability) + (0.30 * (1.0 - rul_norm))

    if risk_index >= 0.70:
        return "critical"
    if risk_index >= 0.45:
        return "warning"
    return "healthy"
