from __future__ import annotations

import json
from pathlib import Path
from typing import Callable, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.cluster import KMeans
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LinearRegression
from sklearn.metrics import accuracy_score, r2_score, silhouette_score
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import GaussianNB
from sklearn.neighbors import KNeighborsClassifier
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier

from ml.preprocessing.feature_selection import select_features_information_gain

RANDOM_STATE = 42
TEMPERATURE: List[str] = ["T2", "T24", "T30", "T50"]
PRESSURE: List[str] = ["P2", "P15", "P30", "Ps30"]
SPEED: List[str] = ["Nf", "Nc", "NRf", "NRc"]
PERFORMANCE: List[str] = ["epr", "phi", "BPR", "htBleed"]
DEMAND: List[str] = []
BLEED: List[str] = []

FEATURES: List[str] = TEMPERATURE + PRESSURE + SPEED + PERFORMANCE + DEMAND + BLEED

# CMAPSS raw row token mapping:
# [unit, cycle, op1, op2, op3, s1..s21]
CMAPSS_TOKEN_INDEX: Dict[str, int] = {
    "T2": 5,
    "T24": 6,
    "T30": 7,
    "T50": 8,
    "P2": 9,
    "P15": 10,
    "P30": 11,
    "Ps30": 15,
    "Nf": 12,
    "Nc": 13,
    "NRf": 17,
    "NRc": 18,
    "epr": 14,
    "phi": 16,
    "BPR": 19,
    "htBleed": 21,
}


def _recover_sensor_frame_from_packed_rows(df: pd.DataFrame) -> pd.DataFrame:
    """Recover CMAPSS-style rows packed into the first CSV column.

    Some uploaded files have a comma header row but whitespace-delimited data rows,
    causing all numeric fields to end up inside the first column.
    """
    if not FEATURES or FEATURES[0] not in df.columns:
        return pd.DataFrame(columns=FEATURES)

    first_col = df[FEATURES[0]].astype(str).str.strip()
    token_lists = first_col.str.split()
    token_count = token_lists.str.len().fillna(0)

    # Need enough tokens to cover CMAPSS sensor positions.
    if int(token_count.max()) < max(CMAPSS_TOKEN_INDEX.values()) + 1:
        return pd.DataFrame(columns=FEATURES)

    recovered = {}
    for feature in FEATURES:
        idx = CMAPSS_TOKEN_INDEX[feature]
        recovered[feature] = pd.to_numeric(token_lists.str[idx], errors="coerce")

    recovered_df = pd.DataFrame(recovered)
    return recovered_df.dropna(axis=0)


def _build_labels_from_dataframe(df: pd.DataFrame) -> Dict[str, np.ndarray]:
    rng = np.random.default_rng(RANDOM_STATE)
    latent_degradation = rng.normal(0, 1.0, len(df))

    risk = (
        0.0032 * (df["T50"].to_numpy() - 830)
        + 0.0040 * (df["T30"].to_numpy() - 700)
        + 0.0420 * (df["P30"].to_numpy() - 33)
        + 0.0200 * (df["Ps30"].to_numpy() - 35)
        + 0.00035 * (df["Nc"].to_numpy() - 9000)
        + 0.0400 * (df["epr"].to_numpy() - 1.75)
        + 0.00180 * (df["htBleed"].to_numpy() - 400)
        + 0.00120 * (df["NRf"].to_numpy() - 101)
        + 0.12 * latent_degradation
    )
    risk += rng.normal(0, 0.10, len(df))

    q1, q2 = np.quantile(risk, [0.50, 0.82])
    y_class = np.where(risk < q1, 0, np.where(risk < q2, 1, 2))

    risk_min = float(risk.min())
    risk_max = float(risk.max())
    risk_norm = (risk - risk_min) / (risk_max - risk_min + 1e-8)
    rul = 190 - (risk_norm * 155) - (latent_degradation * 5) + rng.normal(0, 6, len(df))
    rul = np.clip(rul, 10, 220)
    return {"y_class": y_class, "rul": rul}


def generate_synthetic_engine_data(samples: int = 1500) -> Dict[str, np.ndarray]:
    rng = np.random.default_rng(RANDOM_STATE)

    # Synthetic turbofan-like telemetry values across active sensors.
    values = {
        "T2": rng.normal(520, 18, samples),
        "T24": rng.normal(610, 25, samples),
        "T30": rng.normal(710, 30, samples),
        "T50": rng.normal(840, 35, samples),
        "P2": rng.normal(15.5, 1.1, samples),
        "P15": rng.normal(22.0, 1.4, samples),
        "P30": rng.normal(34.0, 2.4, samples),
        "Ps30": rng.normal(36.0, 2.3, samples),
        "Nf": rng.normal(8600, 650, samples),
        "Nc": rng.normal(9050, 700, samples),
        "NRf": rng.normal(102.0, 4.5, samples),
        "NRc": rng.normal(100.0, 4.5, samples),
        "epr": rng.normal(1.80, 0.11, samples),
        "phi": rng.normal(0.95, 0.10, samples),
        "BPR": rng.normal(5.0, 0.55, samples),
        "htBleed": rng.normal(420.0, 35.0, samples),
    }

    X = np.column_stack([values[name] for name in FEATURES])

    risk = (
        0.0032 * (values["T50"] - 830)
        + 0.0040 * (values["T30"] - 700)
        + 0.0420 * (values["P30"] - 33)
        + 0.0200 * (values["Ps30"] - 35)
        + 0.00035 * (values["Nc"] - 9000)
        + 0.0400 * (values["epr"] - 1.75)
        + 0.00180 * (values["htBleed"] - 400)
        + 0.00120 * (values["NRf"] - 101)
    )
    risk += rng.normal(0, 0.15, samples)

    # 3-class label for classifiers: healthy, warning, critical
    y_class = np.where(risk < 0.35, 0, np.where(risk < 0.85, 1, 2))

    # RUL target (cycles): lower RUL for higher modeled risk.
    rul = np.clip(150 - (risk * 80) + rng.normal(0, 8, samples), 5, 180)

    return {"X": X, "y_class": y_class, "rul": rul}


def _train_from_arrays(
    X: np.ndarray,
    y_class: np.ndarray,
    y_rul: np.ndarray,
    model_dir: Path,
    progress_cb: Optional[Callable[[int, str], None]] = None,
) -> Dict[str, object]:
    def report(progress: int, message: str) -> None:
        if progress_cb:
            progress_cb(progress, message)

    report(10, "Selecting features using Information Gain")
    model_dir.mkdir(parents=True, exist_ok=True)

    X_selected, selected_features, info_gain_scores = select_features_information_gain(
        X, y_class, FEATURES, top_k=8
    )

    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X_selected)
    report(25, "Preparing train/test splits")

    X_train, X_test, y_train, y_test = train_test_split(
        X_scaled, y_class, test_size=0.25, random_state=RANDOM_STATE, stratify=y_class
    )

    knn_neighbors = max(5, min(15, int(np.sqrt(len(X_train))) | 1))
    dt = RandomForestClassifier(
        n_estimators=120,
        max_depth=12,
        min_samples_leaf=2,
        class_weight="balanced_subsample",
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    knn = KNeighborsClassifier(n_neighbors=knn_neighbors, weights="distance")
    nb = GaussianNB()

    # Keep an uncalibrated tree for transparent feature importances.
    explainer_tree = DecisionTreeClassifier(max_depth=8, random_state=RANDOM_STATE)
    explainer_tree.fit(X_train, y_train)

    # Calibrate classifier probabilities to reduce extreme 0/1 confidence outputs.
    class_counts = np.bincount(y_train)
    min_class_count = int(class_counts[class_counts > 0].min()) if np.any(class_counts > 0) else 0
    cv_folds = 3 if min_class_count >= 3 else (2 if min_class_count >= 2 else 0)
    # Calibration adds significant overhead on large training sets.
    calibrated = cv_folds >= 2 and len(X_train) <= 4000

    if calibrated:
        dt = CalibratedClassifierCV(
            estimator=RandomForestClassifier(
                n_estimators=120,
                max_depth=12,
                min_samples_leaf=2,
                class_weight="balanced_subsample",
                random_state=RANDOM_STATE,
                n_jobs=-1,
            ),
            method="sigmoid",
            cv=cv_folds,
        )
        knn = CalibratedClassifierCV(
            estimator=KNeighborsClassifier(n_neighbors=knn_neighbors, weights="distance"),
            method="sigmoid",
            cv=cv_folds,
        )
        nb = CalibratedClassifierCV(
            estimator=GaussianNB(),
            method="sigmoid",
            cv=cv_folds,
        )

    dt.fit(X_train, y_train)
    knn.fit(X_train, y_train)
    nb.fit(X_train, y_train)
    report(50, "Training regression and clustering models")

    Xr_train, Xr_test, yr_train, yr_test = train_test_split(
        X_scaled, y_rul, test_size=0.25, random_state=RANDOM_STATE
    )
    lr = LinearRegression()
    lr.fit(Xr_train, yr_train)

    km = KMeans(n_clusters=3, random_state=RANDOM_STATE, n_init=5)
    km.fit(X_scaled)
    report(70, "Evaluating model performance")

    # Silhouette on full very-large datasets can exhaust memory; use a bounded sample.
    silhouette_value = 0.0
    try:
        sample_size = min(4000, len(X_scaled))
        if sample_size >= 10:
            sample_rng = np.random.default_rng(RANDOM_STATE)
            sample_idx = sample_rng.choice(len(X_scaled), size=sample_size, replace=False)
            silhouette_value = float(silhouette_score(X_scaled[sample_idx], km.labels_[sample_idx]))
    except MemoryError:
        silhouette_value = 0.0

    metrics = {
        "decision_tree_accuracy": float(accuracy_score(y_test, dt.predict(X_test))),
        "knn_accuracy": float(accuracy_score(y_test, knn.predict(X_test))),
        "naive_bayes_accuracy": float(accuracy_score(y_test, nb.predict(X_test))),
        "linear_regression_r2": float(r2_score(yr_test, lr.predict(Xr_test))),
        "kmeans_silhouette": silhouette_value,
    }

    artifacts = {
        "decision_tree": dt,
        "knn": knn,
        "naive_bayes": nb,
        "explainer_tree": explainer_tree,
        "linear_regression": lr,
        "kmeans": km,
        "scaler": scaler,
        "selected_features": selected_features,
        "all_features": FEATURES,
        "class_labels": ["healthy", "warning", "critical"],
        "probability_calibrated": calibrated,
        "info_gain": {FEATURES[idx]: float(score) for idx, score in enumerate(info_gain_scores)},
        "metrics": metrics,
    }

    for name, model in artifacts.items():
        if name in {
            "selected_features",
            "all_features",
            "class_labels",
            "probability_calibrated",
            "info_gain",
            "metrics",
        }:
            continue
        joblib.dump(model, model_dir / f"{name}.joblib")
    report(90, "Saving model artifacts")

    joblib.dump(
        {
            "decision_tree": dt,
            "knn": knn,
            "naive_bayes": nb,
            "explainer_tree": explainer_tree,
            "linear_regression": lr,
            "kmeans": km,
            "scaler": scaler,
        },
        model_dir / "model.pkl",
    )

    metadata = {
        "selected_features": selected_features,
        "all_features": FEATURES,
        "class_labels": ["healthy", "warning", "critical"],
        "probability_calibrated": calibrated,
        "rul_bounds": {
            "min": float(np.percentile(y_rul, 1)),
            "max": float(np.percentile(y_rul, 99)),
        },
        "info_gain": artifacts["info_gain"],
        "metrics": metrics,
    }
    (model_dir / "metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    report(100, "Training completed")
    return metadata


def train_and_save_models(base_dir: Path) -> Dict[str, object]:
    model_dir = base_dir / "models"
    dataset = generate_synthetic_engine_data()
    return _train_from_arrays(dataset["X"], dataset["y_class"], dataset["rul"], model_dir)


def train_and_save_models_for_engine(
    base_dir: Path,
    engine_id: str,
    dataset_paths: List[str] | str,
    progress_cb: Optional[Callable[[int, str], None]] = None,
) -> Dict[str, object]:
    def report(progress: int, message: str) -> None:
        if progress_cb:
            progress_cb(progress, message)

    report(5, "Loading dataset")
    if isinstance(dataset_paths, str):
        dataset_path_list = [dataset_paths]
    else:
        dataset_path_list = [path for path in dataset_paths if path]

    if not dataset_path_list:
        raise ValueError("No dataset paths provided for training")

    frames: List[pd.DataFrame] = []
    for idx, dataset_path in enumerate(dataset_path_list, start=1):
        report(min(20, 5 + idx), f"Loading dataset {idx}/{len(dataset_path_list)}")
        df = pd.read_csv(dataset_path)
        missing = [name for name in FEATURES if name not in df.columns]
        if missing:
            dataset_name = Path(dataset_path).name
            raise ValueError(
                f"Dataset '{dataset_name}' missing required columns: {', '.join(missing)}"
            )

        sensor_frame = df[FEATURES].copy()
        sensor_frame = sensor_frame.apply(pd.to_numeric, errors="coerce")
        sensor_frame = sensor_frame.dropna(axis=0)

        if sensor_frame.empty:
            # Fallback for malformed CSV where values are packed as whitespace tokens in first column.
            report(22, f"Recovering packed CMAPSS rows from dataset {idx}")
            sensor_frame = _recover_sensor_frame_from_packed_rows(df)

        if sensor_frame.empty:
            dataset_name = Path(dataset_path).name
            raise ValueError(
                f"Dataset '{dataset_name}' has no valid numeric rows after cleanup"
            )

        frames.append(sensor_frame)

    report(25, "Merging datasets for unified training")
    sensor_frame = pd.concat(frames, ignore_index=True).drop_duplicates(ignore_index=True)

    if len(sensor_frame) < 120:
        raise ValueError(
            "Merged dataset is too small after cleaning (minimum 120 rows required)"
        )

    labels = _build_labels_from_dataframe(sensor_frame)
    X = sensor_frame.to_numpy(dtype=float)

    model_dir = base_dir / "models" / engine_id
    metadata = _train_from_arrays(
        X,
        labels["y_class"],
        labels["rul"],
        model_dir,
        progress_cb=progress_cb,
    )
    metadata["training_datasets"] = [str(Path(path)) for path in dataset_path_list]
    metadata["training_rows"] = int(sensor_frame.shape[0])
    (model_dir / "metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    return metadata


if __name__ == "__main__":
    project_root = Path(__file__).resolve().parents[2]
    result = train_and_save_models(project_root)
    print("Models trained and saved.")
    print(json.dumps(result, indent=2))
