from __future__ import annotations

from typing import Dict, List

import numpy as np


def get_top_features(
    raw_features: Dict[str, float],
    feature_order: List[str],
    selected_features: List[str],
    dt_importances: np.ndarray,
    top_n: int = 3,
) -> List[str]:
    """Return top contributing features using feature value and tree importance."""
    selected_scores = []
    for idx, name in enumerate(selected_features):
        original_scale_value = abs(raw_features.get(name, 0.0))
        importance = float(dt_importances[idx]) if idx < len(dt_importances) else 0.0
        combined_score = original_scale_value * (importance + 1e-6)
        selected_scores.append((name, combined_score))

    selected_scores.sort(key=lambda item: item[1], reverse=True)
    return [name for name, _ in selected_scores[:top_n]]
