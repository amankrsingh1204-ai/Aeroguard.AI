import { useEffect, useMemo, useRef, useState } from "react";
import { getTrainingStatus, startTraining } from "../services/api";
import { getSelectedEngine } from "../services/engineState";

const METRIC_META = [
  {
    key: "decision_tree_accuracy",
    label: "Decision Tree",
    tailLabel: "Accuracy",
    display: (value) => `${(value * 100).toFixed(1)}%`,
  },
  {
    key: "knn_accuracy",
    label: "KNN",
    tailLabel: "Accuracy",
    display: (value) => `${(value * 100).toFixed(1)}%`,
  },
  {
    key: "naive_bayes_accuracy",
    label: "Naive Bayes",
    tailLabel: "Accuracy",
    display: (value) => `${(value * 100).toFixed(1)}%`,
  },
  {
    key: "linear_regression_r2",
    label: "Linear Regression",
    tailLabel: "R^2 Score",
    display: (value) => `${(value * 100).toFixed(1)}%`,
  },
  {
    key: "kmeans_silhouette",
    label: "K-Means Clustering",
    tailLabel: "Silhouette Score",
    display: (value) => value.toFixed(2),
  },
];

function formatRelativeTime(timestamp) {
  if (!timestamp) return "-";
  const value = new Date(timestamp);
  if (Number.isNaN(value.getTime())) return "-";

  const diffMs = Date.now() - value.getTime();
  if (diffMs < 45_000) return "Just now";
  if (diffMs < 60 * 60 * 1000) return `${Math.max(1, Math.floor(diffMs / 60000))} min ago`;

  return value.toLocaleString();
}

function formatStatusLabel(statusValue) {
  if (statusValue === "completed") return "Completed";
  if (statusValue === "failed") return "Failed";
  if (statusValue === "in_progress") return "In Progress";
  return "Not Started";
}

export default function TrainingDashboard() {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showRaw, setShowRaw] = useState(false);
  const [status, setStatus] = useState({
    status: "not_started",
    progress: 0,
    message: "Training not started",
  });
  const pollingRef = useRef(null);
  const engineId = getSelectedEngine();

  const stopPolling = () => {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  };

  const pollStatus = async () => {
    if (!engineId) return;
    try {
      const data = await getTrainingStatus(engineId);
      setStatus(data);

      if (data.status === "completed") {
        stopPolling();
        setLoading(false);
        setResult({
          engine_id: engineId,
          selected_features: data.selected_features || [],
          metrics: data.metrics || {},
        });
      }

      if (data.status === "failed") {
        stopPolling();
        setLoading(false);
        setResult({ error: data.error || data.message || "Training failed" });
      }
    } catch (error) {
      stopPolling();
      setLoading(false);
      setResult({ error: error?.response?.data?.detail || error?.message || "Training status check failed" });
    }
  };

  useEffect(() => {
    stopPolling();
    setResult(null);
    setStatus({ status: "not_started", progress: 0, message: "Training not started" });
    if (engineId) {
      pollStatus().catch(() => null);
    }
    return () => stopPolling();
  }, [engineId]);

  const onTrain = async () => {
    if (!engineId) {
      setResult({ error: "Select an engine first in Engine Manager." });
      return;
    }
    setLoading(true);
    try {
      const data = await startTraining(engineId);
      setStatus(data);
      stopPolling();
      pollingRef.current = setInterval(() => {
        pollStatus().catch(() => null);
      }, 1500);
    } catch (error) {
      setResult({
        error:
          error?.response?.data?.detail ||
          error?.message ||
          "Training failed",
      });
      setLoading(false);
    }
  };

  const selectedFeatures = result?.selected_features || status?.selected_features || [];
  const metricRows = useMemo(() => {
    const metrics = result?.metrics || status?.metrics || {};
    return METRIC_META.filter((item) => metrics[item.key] !== undefined).map((item) => {
      const value = Number(metrics[item.key] || 0);
      return {
        ...item,
        value,
        barWidth: Math.max(8, Math.min(100, value * 100)),
      };
    });
  }, [result, status]);

  const bestMetric = useMemo(() => {
    if (!metricRows.length) return null;
    return [...metricRows].sort((a, b) => b.value - a.value)[0];
  }, [metricRows]);

  const weakestMetric = useMemo(() => {
    if (!metricRows.length) return null;
    return [...metricRows].sort((a, b) => a.value - b.value)[0];
  }, [metricRows]);

  return (
    <section className="training-page">
      <div className="training-shell glass-card">
        <header className="training-hero">
          <h2>Training Dashboard</h2>
          <p>Engine ID: {engineId || "None"}</p>
        </header>

        <article className="training-status-card">
          <div className="training-status-copy">
            <h3>Model Training Status</h3>
            <p>
              Status:
              <span className={`train-status-pill train-status-${status.status || "not_started"}`}>
                {status.status === "completed" ? "✔" : status.status === "failed" ? "✖" : "●"}
                {formatStatusLabel(status.status)}
              </span>
            </p>
            <p className="train-progress-line">Progress: {Math.max(0, Math.min(100, status.progress || 0))}%</p>
            <div className="training-progress-wrap">
              <div className="training-progress-fill" style={{ width: `${Math.max(0, Math.min(100, status.progress || 0))}%` }} />
            </div>
            <p>Last Run: {formatRelativeTime(status.finished_at || status.started_at)}</p>
          </div>

          <button type="button" className="train-hero-button" onClick={onTrain} disabled={loading || !engineId}>
            {loading ? "Training..." : "Train Model"}
          </button>
        </article>

        <div className="training-grid">
          <div className="training-left-column">
            <article className="training-card">
              <h3>Input Features Used</h3>
              <div className="feature-chip-grid">
                {(selectedFeatures.length ? selectedFeatures : ["P30", "phi", "epr", "Nf", "T2", "T50", "P2", "P15"]).map((feature) => (
                  <span key={feature} className="feature-chip">{String(feature).toUpperCase()}</span>
                ))}
              </div>
            </article>

            <article className="training-card">
              <h3>Quick Insights</h3>
              <div className="insight-row">
                <span className="insight-icon">★</span>
                <div>
                  <p>Best Performing Model:</p>
                  <strong>{bestMetric ? `${bestMetric.label} (${bestMetric.display(bestMetric.value)})` : "-"}</strong>
                </div>
              </div>
              <div className="insight-row">
                <span className="insight-icon warn">⚠</span>
                <div>
                  <p>Needs Improvement:</p>
                  <strong>{weakestMetric ? `${weakestMetric.label} (${weakestMetric.display(weakestMetric.value)})` : "-"}</strong>
                </div>
              </div>
            </article>
          </div>

          <article className="training-card metrics-card">
            <h3>Model Performance Metrics</h3>
            <div className="metric-stack">
              {metricRows.length === 0 && <p className="muted">Run training to view model metrics.</p>}
              {metricRows.map((row) => (
                <div key={row.key} className="metric-row">
                  <div className="metric-header">
                    <span>{row.label}</span>
                    <span>
                      {row.display(row.value)} <small>{row.tailLabel}</small>
                    </span>
                  </div>
                  <div className="metric-progress-track">
                    <div className="metric-progress-fill" style={{ width: `${row.barWidth}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </article>
        </div>

        <button type="button" className="raw-toggle" onClick={() => setShowRaw((prev) => !prev)}>
          {showRaw ? "Hide Raw Data" : "Show Raw Data"}
        </button>

        {showRaw && (
          <div className="training-card raw-data-card">
            <pre>{JSON.stringify(result || { status }, null, 2)}</pre>
          </div>
        )}
      </div>
    </section>
  );
}
