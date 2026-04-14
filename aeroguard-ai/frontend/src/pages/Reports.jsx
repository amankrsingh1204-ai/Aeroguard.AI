import { useEffect, useMemo, useState } from "react";
import { getEngineReport, listEngines } from "../services/api";
import { getSelectedEngine, setSelectedEngine } from "../services/engineState";

function formatPct(value) {
  return `${(Number(value || 0) * 100).toFixed(2)}%`;
}

function formatDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

function topFeatureRows(explanation) {
  const scores = explanation?.feature_importance_scores || {};
  const entries = Object.entries(scores)
    .map(([name, score]) => ({ name, score: Number(score) || 0 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
  return entries;
}

export default function Reports() {
  const [engines, setEngines] = useState([]);
  const [engineId, setEngineId] = useState(getSelectedEngine());
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = await listEngines();
        if (!active) return;
        const items = data?.items || [];
        setEngines(items);
        if (!engineId && items.length > 0) {
          const initial = items[0].engine_id;
          setEngineId(initial);
          setSelectedEngine(initial);
        }
      } catch {
        if (active) setError("Unable to load engines.");
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [engineId]);

  const featureRows = useMemo(() => topFeatureRows(report?.explanation), [report]);

  const handleGenerate = async () => {
    setError("");
    setReport(null);
    if (!engineId) {
      setError("Select an engine to generate report.");
      return;
    }

    setLoading(true);
    try {
      const data = await getEngineReport(engineId);
      setReport(data);
    } catch (err) {
      setError(err?.response?.data?.detail || "Failed to generate report. Run prediction first.");
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!report) return;
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF();

    let y = 16;
    const line = (label, value = "") => {
      doc.setFontSize(11);
      doc.text(`${label}: ${String(value ?? "-")}`, 14, y);
      y += 7;
    };

    doc.setFontSize(18);
    doc.text("AeroGuardian Predictive Maintenance Report", 14, y);
    y += 10;

    line("Generated At", formatDate(report.generated_at));
    line("Engine", `${report.engine?.engine_name || "-"} (${report.engine?.engine_id || "-"})`);
    line("Prediction Time", formatDate(report.prediction?.timestamp));
    line("Status", report.prediction?.status);
    line("Failure Class", report.prediction?.failure_class);
    line("Failure Probability", formatPct(report.prediction?.failure_probability));
    line("RUL", report.prediction?.rul);
    line("Cluster", report.prediction?.cluster);
    line("Recommended Cycle", report.maintenance?.recommended_cycle);
    line("Priority", report.maintenance?.priority);

    y += 4;
    doc.setFontSize(13);
    doc.text("Top Features", 14, y);
    y += 8;

    featureRows.forEach((item) => {
      if (y > 275) {
        doc.addPage();
        y = 16;
      }
      line(item.name, `${(item.score * 100).toFixed(2)}%`);
    });

    y += 4;
    if (y > 260) {
      doc.addPage();
      y = 16;
    }
    doc.setFontSize(13);
    doc.text("Model Performance", 14, y);
    y += 8;

    Object.entries(report.model_performance || {}).forEach(([model, metric]) => {
      if (y > 275) {
        doc.addPage();
        y = 16;
      }
      line(model, JSON.stringify(metric));
    });

    doc.save(`aeroguard-report-${report.engine?.engine_id || "engine"}.pdf`);
  };

  return (
    <section className="min-h-screen rounded-2xl bg-gradient-to-br from-slate-950 via-blue-950 to-violet-950 p-4 text-slate-100 md:p-6">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="rounded-xl border border-blue-400/20 bg-white/10 p-6 shadow-lg backdrop-blur-md">
          <h2 className="text-3xl font-bold">Reports</h2>
          <p className="mt-2 text-slate-300">Generate predictive maintenance report and download as PDF.</p>
        </div>

        <div className="rounded-xl border border-cyan-400/20 bg-white/10 p-6 shadow-lg backdrop-blur-md">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <select
              className="rounded-xl border border-slate-400/30 bg-slate-900/60 p-2"
              value={engineId}
              onChange={(e) => {
                const id = e.target.value;
                setEngineId(id);
                setSelectedEngine(id);
              }}
            >
              <option value="">Select Engine</option>
              {engines.map((engine) => (
                <option key={engine.engine_id} value={engine.engine_id}>
                  {engine.engine_name} ({engine.engine_id})
                </option>
              ))}
            </select>

            <button
              className="rounded-xl bg-cyan-500 px-4 py-2 font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-60"
              onClick={handleGenerate}
              disabled={loading}
            >
              {loading ? "Generating..." : "Generate Report"}
            </button>

            <button
              className="rounded-xl bg-emerald-500 px-4 py-2 font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
              onClick={handleDownloadPdf}
              disabled={!report}
            >
              Download PDF
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-4 text-rose-200">
            {error}
          </div>
        )}

        {report && (
          <div className="grid gap-6 lg:grid-cols-2">
            <article className="rounded-xl border border-blue-400/20 bg-white/10 p-6 shadow-lg backdrop-blur-md">
              <h3 className="mb-4 text-xl font-semibold">Engine & Prediction</h3>
              <div className="space-y-2 text-slate-200">
                <p>Engine: {report.engine?.engine_name} ({report.engine?.engine_id})</p>
                <p>Status: {String(report.prediction?.status || "-").toUpperCase()}</p>
                <p>Failure Class: {report.prediction?.failure_class}</p>
                <p>Failure Probability: {formatPct(report.prediction?.failure_probability)}</p>
                <p>RUL: {report.prediction?.rul}</p>
                <p>Generated: {formatDate(report.generated_at)}</p>
              </div>
            </article>

            <article className="rounded-xl border border-violet-400/20 bg-white/10 p-6 shadow-lg backdrop-blur-md">
              <h3 className="mb-4 text-xl font-semibold">Maintenance Plan</h3>
              <div className="space-y-2 text-slate-200">
                <p>Recommended Cycle: {report.maintenance?.recommended_cycle}</p>
                <p>Priority: {report.maintenance?.priority}</p>
                <p>Cluster: {report.prediction?.cluster}</p>
              </div>
            </article>

            <article className="rounded-xl border border-cyan-400/20 bg-white/10 p-6 shadow-lg backdrop-blur-md">
              <h3 className="mb-4 text-xl font-semibold">Feature Importance</h3>
              <div className="space-y-3">
                {featureRows.map((row) => (
                  <div key={row.name}>
                    <div className="mb-1 flex items-center justify-between text-sm text-slate-200">
                      <span>{row.name}</span>
                      <span>{(row.score * 100).toFixed(2)}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-700/60">
                      <div className="h-2 rounded-full bg-cyan-400" style={{ width: `${Math.max(4, row.score * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </article>

            <article className="rounded-xl border border-emerald-400/20 bg-white/10 p-6 shadow-lg backdrop-blur-md">
              <h3 className="mb-4 text-xl font-semibold">Model Performance</h3>
              <pre className="overflow-auto rounded-lg bg-slate-900/50 p-3 text-xs text-slate-200">
                {JSON.stringify(report.model_performance || {}, null, 2)}
              </pre>
            </article>
          </div>
        )}
      </div>
    </section>
  );
}
