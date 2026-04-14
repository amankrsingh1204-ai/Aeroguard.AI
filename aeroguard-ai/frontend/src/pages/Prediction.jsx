import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { predictFromCsv } from "../services/api";
import { getSelectedEngine } from "../services/engineState";

function getStatusColor(status = "warning") {
  const s = String(status).toLowerCase();
  if (s === "healthy") return "text-emerald-300 bg-emerald-500/20 border-emerald-400/40";
  if (s === "critical") return "text-rose-300 bg-rose-500/20 border-rose-400/40";
  return "text-amber-300 bg-amber-500/20 border-amber-400/40";
}

function getFeatureLabel(feature = "") {
  const map = {
    P30: "Pressure at HPC Outlet",
    NRf: "Corrected Fan Speed",
    phi: "Fuel Flow Ratio",
    BPR: "Bypass Ratio",
    Nf: "Fan Speed",
    Nc: "Core Speed",
    T2: "Fan Inlet Temperature",
    T24: "LPC Outlet Temperature",
    T30: "HPC Outlet Temperature",
    T50: "LPT Outlet Temperature",
    P2: "Fan Inlet Pressure",
    P15: "Bypass Duct Pressure",
    NRc: "Corrected Core Speed",
    Ps30: "Static Pressure at HPC Outlet",
    htBleed: "Bleed Enthalpy",
  };
  return map[feature] || feature;
}

function getStatusFromCounts(counts) {
  if ((counts.critical || 0) >= Math.max(counts.warning || 0, counts.healthy || 0)) return "critical";
  if ((counts.warning || 0) >= Math.max(counts.critical || 0, counts.healthy || 0)) return "warning";
  return "healthy";
}

const STATUS_COLORS = {
  healthy: "#22c55e",
  warning: "#facc15",
  critical: "#f43f5e",
};

function bucketRul(values = []) {
  const buckets = {
    "0-50": 0,
    "50-100": 0,
    "100-150": 0,
    "150+": 0,
  };

  values.forEach((rul) => {
    const value = Number(rul || 0);
    if (value < 50) buckets["0-50"] += 1;
    else if (value < 100) buckets["50-100"] += 1;
    else if (value < 150) buckets["100-150"] += 1;
    else buckets["150+"] += 1;
  });

  return Object.entries(buckets).map(([range, count]) => ({ range, count }));
}

export default function Prediction() {
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState("Idle");
  const engineId = getSelectedEngine();

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!engineId) {
      setResult({ error: "Select an engine first in Engine Manager." });
      return;
    }
    if (!file) {
      setResult({ error: "Please upload a CSV file for prediction." });
      return;
    }
    setLoading(true);
    setProgress(5);
    setProgressText("Preparing request...");
    try {
      const data = await predictFromCsv(engineId, file, (pct, text) => {
        setProgress(pct);
        setProgressText(text);
      });
      setProgress(95);
      setProgressText("Running model inference...");
      setResult(data);
      setProgress(100);
      setProgressText("Prediction completed");
    } catch (error) {
      setResult({ error: error?.response?.data?.detail || "Prediction failed" });
      setProgress(100);
      setProgressText("Prediction failed");
    } finally {
      setLoading(false);
    }
  };

  const predictionList =
    result && !result.error && Array.isArray(result.predictions) ? result.predictions : [];
  const averageRisk =
    predictionList.length > 0
      ? predictionList.reduce((sum, item) => sum + Number(item.failure_probability || 0), 0) /
        predictionList.length
      : 0;
  const averageRul =
    predictionList.length > 0
      ? predictionList.reduce((sum, item) => sum + Number(item.rul || 0), 0) / predictionList.length
      : 0;

  const statusCounts = predictionList.reduce(
    (acc, item) => {
      const key = item.status || "unknown";
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    },
    { healthy: 0, warning: 0, critical: 0 }
  );

  const overallStatus = useMemo(() => getStatusFromCounts(statusCounts), [statusCounts]);

  const chartData = useMemo(
    () => [
      { name: "Healthy", value: statusCounts.healthy || 0, key: "healthy" },
      { name: "Warning", value: statusCounts.warning || 0, key: "warning" },
      { name: "Critical", value: statusCounts.critical || 0, key: "critical" },
    ],
    [statusCounts]
  );

  const rulDistribution = useMemo(
    () => bucketRul(predictionList.map((item) => Number(item.rul || 0))),
    [predictionList]
  );

  const riskTrendData = useMemo(
    () =>
      predictionList.slice(0, 200).map((item, index) => ({
        idx: index + 1,
        risk: Number(item.failure_probability || 0) * 100,
      })),
    [predictionList]
  );

  const topRiskFactors = useMemo(() => {
    if (!predictionList.length) return [];
    const scoreMap = {};

    predictionList.slice(0, 150).forEach((pred) => {
      const importance = pred?.explanation?.feature_importance_scores || {};
      Object.entries(importance).forEach(([feature, score]) => {
        scoreMap[feature] = (scoreMap[feature] || 0) + Number(score || 0);
      });

      const tops = pred?.explanation?.top_features || [];
      tops.forEach((feature) => {
        scoreMap[feature] = (scoreMap[feature] || 0) + 0.02;
      });
    });

    return Object.entries(scoreMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([feature]) => feature);
  }, [predictionList]);

  const aiSummary = useMemo(() => {
    const riskPct = (averageRisk * 100).toFixed(1);
    const dominant = topRiskFactors.length ? getFeatureLabel(topRiskFactors[0]) : "engine telemetry";
    const statusLine =
      overallStatus === "healthy"
        ? "Most engines are operating in a healthy state"
        : overallStatus === "warning"
          ? "Most engines are operating in a warning state"
          : "A large portion of engines are in critical condition";
    return `${statusLine}, but ~${riskPct}% failure risk suggests moderate degradation. ${dominant} appears to be the main contributor.`;
  }, [averageRisk, overallStatus, topRiskFactors]);

  return (
    <section className="min-h-screen rounded-2xl bg-gradient-to-br from-slate-950 via-blue-950 to-violet-950 p-4 text-slate-100 md:p-6">
      <div className="mx-auto max-w-7xl space-y-4">
        <header className="rounded-xl border border-blue-400/20 bg-white/10 p-5 shadow-lg backdrop-blur-md">
          <h2 className="text-4xl font-bold tracking-tight">📈 Engine Prediction</h2>
          <p className="mt-1 text-lg text-slate-300">Selected engine: {engineId || "None"}</p>
        </header>

        <form className="rounded-xl border border-cyan-400/20 bg-white/10 p-4 shadow-lg backdrop-blur-md" onSubmit={onSubmit}>
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <input
              className="w-full rounded-xl border border-slate-400/30 bg-slate-900/60 p-2"
              type="file"
              accept=".csv"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              required
            />
            <button
              className="rounded-xl bg-cyan-500 px-4 py-2 text-lg font-semibold text-slate-950 transition hover:scale-105 hover:bg-cyan-400 disabled:opacity-70"
              type="submit"
              disabled={loading}
            >
              {loading ? "Predicting..." : "Predict from CSV"}
            </button>
          </div>
        </form>

        <div className="rounded-xl border border-blue-400/20 bg-white/10 p-4 shadow-lg backdrop-blur-md">
          <div className="h-3 overflow-hidden rounded-full bg-slate-700/60">
            <div
              className="h-3 rounded-full bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500 transition-all duration-700"
              style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
            />
          </div>
          <p className="mt-2 text-lg text-slate-200">Prediction Progress: {progress}% - {progress === 100 ? "Prediction Completed" : progressText}</p>
        </div>

      {result && !result.error && (
        <div className="prediction-results-layout">
          <div className="prediction-charts-column">
            <article className="chart-card chart-fade-in">
              <h3 className="text-xl font-semibold mb-4">📊 Health Distribution</h3>
              <div className="prediction-chart-body">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={chartData} dataKey="value" nameKey="name" innerRadius={70} outerRadius={120} paddingAngle={3} animationDuration={850}>
                      {chartData.map((entry) => (
                        <Cell key={entry.name} fill={STATUS_COLORS[entry.key]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <p className="text-lg text-slate-300">
                Healthy: {statusCounts.healthy || 0}, Warning: {statusCounts.warning || 0}, Critical: {statusCounts.critical || 0}
              </p>
            </article>

            <div className="prediction-secondary-charts">
              <article className="chart-card chart-fade-in">
                <h3 className="text-xl font-semibold mb-4">📉 RUL Distribution</h3>
                <div className="prediction-chart-body">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={rulDistribution}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" />
                      <XAxis dataKey="range" tick={{ fill: "#dbeafe", fontSize: 12 }} />
                      <YAxis tick={{ fill: "#dbeafe", fontSize: 12 }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="count" name="Engines" fill="#22d3ee" radius={[6, 6, 0, 0]} animationDuration={900} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </article>

              <article className="chart-card chart-fade-in">
                <h3 className="text-xl font-semibold mb-4">📈 Failure Risk Trend</h3>
                <div className="prediction-chart-body">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={riskTrendData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" />
                      <XAxis dataKey="idx" tick={{ fill: "#dbeafe", fontSize: 12 }} />
                      <YAxis tick={{ fill: "#dbeafe", fontSize: 12 }} unit="%" />
                      <Tooltip formatter={(value) => [`${Number(value).toFixed(2)}%`, "Failure Risk"]} />
                      <Legend />
                      <Line type="monotone" dataKey="risk" name="Failure Risk" stroke="#f43f5e" strokeWidth={3} dot={false} animationDuration={900} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </article>
            </div>

            <div className="prediction-left-bottom">
              <article className="bg-white/10 backdrop-blur-lg rounded-xl p-6 shadow-lg transition duration-300 hover:-translate-y-1 hover:shadow-2xl">
                <h3 className="text-xl font-semibold mb-4">🔍 Top Risk Factors</h3>
                <ul className="mt-3 space-y-2 text-slate-200">
                  {topRiskFactors.length > 0 ? (
                    topRiskFactors.map((feature) => (
                      <li key={feature} className="rounded-lg bg-slate-900/40 p-3 text-lg">
                        {getFeatureLabel(feature)}
                      </li>
                    ))
                  ) : (
                    <li className="rounded-lg bg-slate-900/40 p-3 text-lg">No risk factors available.</li>
                  )}
                </ul>
              </article>

              <article className="bg-white/10 backdrop-blur-lg rounded-xl p-6 shadow-lg transition duration-300 hover:-translate-y-1 hover:shadow-2xl">
                <h3 className="text-xl font-semibold mb-4">⚙ AI Summary</h3>
                <p className="mt-3 rounded-lg bg-slate-900/40 p-4 text-lg text-slate-200">{aiSummary}</p>
                <h4 className="mt-4 text-xl font-semibold mb-4">🛠 Recommended Actions</h4>
                <ul className="mt-2 list-disc space-y-2 pl-5 text-lg text-slate-200">
                  <li>Monitor engine speed variations</li>
                  <li>Inspect compressor pressure system</li>
                  <li>Plan maintenance within next RUL window</li>
                </ul>
              </article>
            </div>
          </div>

          <div className="prediction-insights-column">
            <article className="rounded-xl border border-rose-400/20 bg-white/10 p-5 shadow-lg backdrop-blur-md transition hover:scale-[1.02] hover:shadow-2xl">
              <h3 className="text-xl font-semibold mb-4">🚨 Overall Engine Health</h3>
              <p className="mt-3 text-lg text-slate-300">Failure Risk</p>
              <p className="text-4xl font-black text-rose-300">{(averageRisk * 100).toFixed(1)}%</p>
              <div className="mt-3 h-2 rounded-full bg-slate-700/60">
                <div
                  className="h-2 rounded-full bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500"
                  style={{ width: `${Math.max(3, averageRisk * 100)}%` }}
                />
              </div>
              <p className={`mt-3 inline-flex rounded-full border px-3 py-1 text-lg font-semibold ${getStatusColor(overallStatus)}`}>
                {overallStatus.toUpperCase()}
              </p>
              <p className="mt-3 text-lg text-slate-300">Average RUL</p>
              <p className="text-3xl font-bold text-cyan-300">{averageRul.toFixed(2)}</p>
            </article>

            <article className="rounded-xl border border-blue-400/20 bg-white/10 p-5 shadow-lg backdrop-blur-md transition hover:scale-[1.02] hover:shadow-2xl">
              <h3 className="text-xl font-semibold mb-4">📊 Batch Summary</h3>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-slate-900/40 p-3">
                  <p className="text-sm text-slate-300">Total Processed</p>
                  <p className="text-2xl font-bold text-cyan-300">{result.processed_rows}</p>
                </div>
                <div className="rounded-lg bg-slate-900/40 p-3">
                  <p className="text-sm text-slate-300">Predictions Made</p>
                  <p className="text-2xl font-bold text-emerald-300">{result.predicted_rows}</p>
                </div>
                <div className="rounded-lg bg-slate-900/40 p-3">
                  <p className="text-sm text-slate-300">Skipped Rows</p>
                  <p className="text-2xl font-bold text-amber-300">{result.skipped_rows}</p>
                </div>
                <div className="rounded-lg bg-slate-900/40 p-3">
                  <p className="text-sm text-slate-300">Dataset Rows</p>
                  <p className="text-2xl font-bold text-violet-300">{result.total_rows}</p>
                </div>
              </div>
            </article>
          </div>
          </div>
      )}

      {result?.error && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 p-4 text-rose-200 shadow-lg backdrop-blur-md">
          {result.error}
        </div>
      )}
      </div>
    </section>
  );
}
