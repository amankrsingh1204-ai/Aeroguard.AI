from __future__ import annotations

from typing import List, Tuple

import numpy as np
from sklearn.feature_selection import mutual_info_classif


def select_features_information_gain(
    X: np.ndarray,
    y: np.ndarray,
    feature_names: List[str],
    top_k: int = 4,
) -> Tuple[np.ndarray, List[str], np.ndarray]:
    """Select top-k features using Information Gain (mutual information)."""
    if top_k <= 0:
        raise ValueError("top_k must be greater than 0")

    scores = mutual_info_classif(X, y, discrete_features=False, random_state=42)
    ranked_indices = np.argsort(scores)[::-1]
    selected_indices = ranked_indices[: min(top_k, len(feature_names))]
    selected_feature_names = [feature_names[i] for i in selected_indices]
    X_selected = X[:, selected_indices]
    return X_selected, selected_feature_names, scores
