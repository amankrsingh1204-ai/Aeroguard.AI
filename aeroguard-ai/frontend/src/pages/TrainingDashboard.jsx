import { useEffect, useRef, useState } from "react";
import { getTrainingStatus, startTraining } from "../services/api";
import { getSelectedEngine } from "../services/engineState";

export default function TrainingDashboard() {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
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

  return (
    <section>
      <h2>Training Dashboard</h2>
      <p>Selected engine: {engineId || "None"}</p>

      <div className="card">
        <button type="button" onClick={onTrain} disabled={loading}>
          {loading ? "Training..." : "Train Model"}
        </button>
        <div className="progress-wrap">
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${Math.max(0, Math.min(100, status.progress || 0))}%` }} />
          </div>
          <p className="progress-label">
            {status.status || "not_started"} - {status.progress || 0}% - {status.message || ""}
          </p>
        </div>
      </div>

      {result && (
        <div className="card">
          <pre>{JSON.stringify(result, null, 2)}</pre>
        </div>
      )}
    </section>
  );
}
