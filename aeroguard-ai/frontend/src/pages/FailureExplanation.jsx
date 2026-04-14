import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getExplanation } from "../services/api";
import { getSelectedEngine } from "../services/engineState";

function getSeverityColor(status = "") {
  const value = status.toLowerCase();
  if (value === "healthy") {
    return "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40";
  }
  if (value === "warning") {
    return "bg-amber-500/20 text-amber-300 border border-amber-400/40";
  }
  return "bg-rose-500/20 text-rose-300 border border-rose-400/40";
}

function getFeatureLabel(feature = "") {
  const map = {
    P30: "Pressure at HPC Outlet",
    NRf: "Corrected Fan Speed",
    phi: "Fuel Flow Ratio",
    BPR: "Bypass Ratio",
    Nf: "Fan Speed",
    Nc: "Core Speed",
  };
  return map[feature] || feature;
}

function getProbabilityColor(probability = 0) {
  if (probability < 0.4) return "text-emerald-300";
  if (probability < 0.7) return "text-amber-300";
  return "text-rose-300";
}

function formatPct(value) {
  return `${(Number(value || 0) * 100).toFixed(0)}%`;
}

function getImportanceColor(score = 0) {
  if (score > 0.6) return "#ef4444";
  if (score > 0.3) return "#f59e0b";
  return "#22c55e";
}

function getRiskBandColor(probability = 0) {
  if (probability < 0.4) return "#22c55e";
  if (probability < 0.7) return "#facc15";
  return "#ef4444";
}

export default function FailureExplanation() {
  const [result, setResult] = useState(null);
  const engineId = getSelectedEngine();

  const sortedImportance = useMemo(() => {
    if (!result || result.error || !result.feature_importance_scores) return [];
    return Object.entries(result.feature_importance_scores)
      .map(([feature, score]) => ({ feature, score: Number(score) || 0 }))
      .sort((a, b) => b.score - a.score);
  }, [result]);

  const importancePercentages = useMemo(() => {
    if (!sortedImportance.length) return [];
    const total = sortedImportance.reduce((sum, item) => sum + Math.max(item.score, 0), 0) || 1;
    return sortedImportance.map((item) => ({
      ...item,
      pct: (Math.max(item.score, 0) / total) * 100,
    }));
  }, [sortedImportance]);

  const importanceChartData = useMemo(
    () => sortedImportance.map((item) => ({
      feature: getFeatureLabel(item.feature),
      score: item.score,
    })),
    [sortedImportance]
  );

  const pieData = useMemo(
    () =>
      importancePercentages.map((item) => ({
        name: getFeatureLabel(item.feature),
        value: Number(item.pct.toFixed(2)),
      })),
    [importancePercentages]
  );

  const riskPct = Number(result?.failure_probability || 0) * 100;

  const gaugeSegments = useMemo(
    () => [
      { name: "Safe", value: 40, color: "#22c55e" },
      { name: "Caution", value: 30, color: "#facc15" },
      { name: "Critical", value: 30, color: "#ef4444" },
    ],
    []
  );

  const gaugeValueArc = useMemo(
    () => [
      {
        name: "risk",
        value: Math.max(0, Math.min(100, riskPct)),
        color: getRiskBandColor(Number(result?.failure_probability || 0)),
      },
      { name: "remaining", value: Math.max(0, 100 - Math.max(0, Math.min(100, riskPct))), color: "rgba(255,255,255,0.08)" },
    ],
    [riskPct, result]
  );

  const topFeatures = useMemo(() => {
    if (!result || result.error) return [];
    if (Array.isArray(result.top_features) && result.top_features.length > 0) {
      return result.top_features;
    }
    return sortedImportance.slice(0, 3).map((item) => item.feature);
  }, [result, sortedImportance]);

  const dominantFeature = sortedImportance.length > 0 ? sortedImportance[0].feature : null;

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!engineId) {
      setResult({ error: "Select an engine first in Engine Manager." });
      return;
    }
    try {
      const data = await getExplanation(engineId);
      setResult(data);
    } catch (error) {
      setResult({ error: "Run a prediction first for this engine_id." });
    }
  };

  return (
    <section className="min-h-screen rounded-2xl bg-gradient-to-br from-slate-950 via-blue-950 to-violet-950 p-4 text-slate-100 md:p-6">
      <div className="mx-auto max-w-7xl px-6 py-6 space-y-6">
        <div className="bg-white/10 backdrop-blur-lg p-6 rounded-xl shadow-lg">
          <h2 className="text-4xl font-bold mb-4 tracking-tight">🚨 Engine Health Insight</h2>
          <p className="text-lg text-slate-300">Selected engine: {engineId || "None"}</p>
        </div>

        <form className="bg-white/10 backdrop-blur-lg p-6 rounded-xl shadow-lg" onSubmit={onSubmit}>
          <button className="rounded-xl bg-cyan-500/80 px-5 py-3 text-lg font-semibold text-slate-950 transition hover:bg-cyan-400" type="submit">
            🔍 Explain Failure
          </button>
        </form>

        {result && !result.error && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-6">
              <article className="bg-white/10 backdrop-blur-lg p-6 rounded-xl shadow-lg transition duration-300 hover:-translate-y-1 hover:shadow-2xl">
                <h3 className="text-2xl font-semibold mb-4">📊 Engine Status</h3>
                <div className="flex flex-wrap items-center gap-3 text-lg">
                  <span className={`rounded-full px-4 py-2 font-semibold ${getSeverityColor(result.status)}`}>
                    {String(result.status || "critical").toUpperCase()}
                  </span>
                  <span className="text-slate-300">Engine ID: {result.engine_id}</span>
                </div>
                <p className="mt-6 text-lg text-slate-300">Failure Probability</p>
                <p className={`text-3xl font-bold ${getProbabilityColor(result.failure_probability)}`}>
                  {(Number(result.failure_probability || 0) * 100).toFixed(2)}%
                </p>
              </article>

              <article className="chart-card chart-fade-in">
                <h3 className="text-2xl font-semibold mb-4">🎯 Failure Risk Gauge</h3>
                <div className="relative h-80 md:h-96 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={gaugeSegments}
                        dataKey="value"
                        startAngle={180}
                        endAngle={0}
                        innerRadius={78}
                        outerRadius={130}
                        stroke="none"
                        paddingAngle={1}
                        animationDuration={850}
                      >
                        {gaugeSegments.map((seg) => (
                          <Cell key={seg.name} fill={seg.color} />
                        ))}
                      </Pie>
                      <Pie
                        data={gaugeValueArc}
                        dataKey="value"
                        startAngle={180}
                        endAngle={0}
                        innerRadius={58}
                        outerRadius={94}
                        stroke="none"
                        animationDuration={950}
                      >
                        {gaugeValueArc.map((seg) => (
                          <Cell key={seg.name} fill={seg.color} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center pt-8">
                    <div className="text-center">
                      <p className="text-lg text-slate-300">Risk</p>
                      <p className="text-3xl font-bold">{riskPct.toFixed(1)}%</p>
                    </div>
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center text-sm">
                  <span className="rounded bg-emerald-500/20 py-1 text-emerald-300">0-40</span>
                  <span className="rounded bg-amber-500/20 py-1 text-amber-300">40-70</span>
                  <span className="rounded bg-rose-500/20 py-1 text-rose-300">70-100</span>
                </div>
              </article>

              <article className="bg-white/10 backdrop-blur-lg p-6 rounded-xl shadow-lg transition duration-300 hover:-translate-y-1 hover:shadow-2xl">
                <h3 className="text-2xl font-semibold mb-4">🔎 Key Observation</h3>
                <p className="text-lg text-slate-200">
                  {dominantFeature
                    ? `${getFeatureLabel(dominantFeature)} is currently the strongest contributor to failure risk.`
                    : "No dominant feature is available yet. Run prediction again to collect explanation signals."}
                </p>
                <p className="mt-4 text-lg text-slate-300">
                  Predicted failure risk remains <span className="text-3xl font-bold">{formatPct(result.failure_probability)}</span> for this engine snapshot.
                </p>
              </article>
            </div>

            <div className="space-y-6">
              <article className="bg-white/10 backdrop-blur-lg p-6 rounded-xl shadow-lg transition duration-300 hover:-translate-y-1 hover:shadow-2xl">
                <h3 className="text-2xl font-semibold mb-4">⚙ Why this is happening</h3>
                <ul className="list-disc space-y-2 pl-6 text-lg text-slate-200">
                  {topFeatures.map((feature) => (
                    <li key={feature}>{getFeatureLabel(feature)}</li>
                  ))}
                </ul>
              </article>

              <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                <article className="chart-card chart-fade-in">
                  <h3 className="text-2xl font-semibold mb-4">📊 Feature Importance</h3>
                  <div className="h-80 md:h-96 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={importanceChartData} margin={{ top: 8, right: 12, left: 0, bottom: 36 }}>
                        <XAxis
                          dataKey="feature"
                          interval={0}
                          angle={-18}
                          textAnchor="end"
                          tick={{ fill: "#dbeafe", fontSize: 11 }}
                        />
                        <YAxis tick={{ fill: "#dbeafe", fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="score" radius={[6, 6, 0, 0]} animationDuration={900}>
                          {importanceChartData.map((row) => (
                            <Cell key={row.feature} fill={getImportanceColor(row.score)} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </article>

                <article className="chart-card chart-fade-in">
                  <h3 className="text-2xl font-semibold mb-4">🧩 Feature Contribution</h3>
                  <div className="h-80 md:h-96 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={pieData} dataKey="value" nameKey="name" outerRadius={125} innerRadius={58} animationDuration={900}>
                          {pieData.map((slice, index) => {
                            const palette = ["#22c55e", "#06b6d4", "#3b82f6", "#f59e0b", "#ef4444", "#a855f7"];
                            return <Cell key={slice.name} fill={palette[index % palette.length]} />;
                          })}
                        </Pie>
                        <Tooltip formatter={(value) => [`${value}%`, "Contribution"]} />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </article>
              </div>

              <article className="bg-white/10 backdrop-blur-lg p-6 rounded-xl shadow-lg transition duration-300 hover:-translate-y-1 hover:shadow-2xl">
                <h3 className="text-2xl font-semibold mb-4">🛠 Recommended Actions</h3>
                <ul className="grid gap-3 text-lg text-slate-200">
                  <li className="rounded-lg bg-slate-900/40 p-4">Inspect compressor section and HPC outlet pressure behavior.</li>
                  <li className="rounded-lg bg-slate-900/40 p-4">Verify fuel-air ratio stability and check injector performance.</li>
                  <li className="rounded-lg bg-slate-900/40 p-4">Track fan/core speed deltas over next operating cycles.</li>
                  <li className="rounded-lg bg-slate-900/40 p-4">Schedule preventive maintenance within the next planning window.</li>
                </ul>
              </article>
            </div>
          </div>
        )}

        {result?.error && (
          <div className="bg-white/10 backdrop-blur-lg p-6 rounded-xl shadow-lg border border-rose-400/40 text-rose-200 text-lg">
            {result.error}
          </div>
        )}
      </div>
    </section>
  );
}
