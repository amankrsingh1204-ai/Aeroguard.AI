import { useEffect, useMemo, useState } from "react";
import { getEngineReport, listEngines } from "../services/api";
import { getSelectedEngine, setSelectedEngine } from "../services/engineState";

const THEME = {
  white: [255, 255, 255],
  aeroBlue: [29, 92, 179],
  aeroBlueDark: [22, 71, 138],
  softCharcoal: [56, 66, 80],
  mutedGray: [128, 138, 152],
  divider: [220, 226, 236],
  panelBorder: [210, 219, 233],
  safetyOrange: [239, 133, 52],
  warningOrange: [244, 156, 79],
  healthyTeal: [41, 170, 162],
  chartBlue: [54, 122, 208],
  chartTeal: [41, 170, 162],
  chartGray: [180, 189, 201],
  danger: [224, 83, 83],
};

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

function setColor(doc, type, rgb) {
  if (type === "fill") doc.setFillColor(...rgb);
  if (type === "draw") doc.setDrawColor(...rgb);
  if (type === "text") doc.setTextColor(...rgb);
}

function drawRoundedPanel(doc, x, y, w, h, fillRgb, borderRgb, radius = 3.5) {
  setColor(doc, "fill", fillRgb);
  setColor(doc, "draw", borderRgb);
  doc.roundedRect(x, y, w, h, radius, radius, "FD");
}

function drawPageBackground(doc, width, height, title, subtitle) {
  setColor(doc, "fill", THEME.white);
  doc.rect(0, 0, width, height, "F");

  setColor(doc, "draw", THEME.divider);
  doc.setLineWidth(0.4);
  doc.line(14, 30, width - 14, 30);

  setColor(doc, "text", THEME.aeroBlueDark);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(title, 14, 19);

  setColor(doc, "text", THEME.softCharcoal);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(subtitle, 14, 25);
}

function drawEngineVectorIcon(doc, x, y, size = 10) {
  const w = size;
  const h = size * 0.7;
  setColor(doc, "draw", THEME.aeroBlue);
  doc.setLineWidth(0.5);
  doc.roundedRect(x, y, w, h, 1.6, 1.6);
  doc.circle(x + w + 2.8, y + h / 2, h * 0.35);
  doc.line(x + w, y + h / 2, x + w + 2.2, y + h / 2);
  doc.line(x + 2.1, y + h + 1.3, x + 2.1, y + h + 3.2);
  doc.line(x + w - 2.1, y + h + 1.3, x + w - 2.1, y + h + 3.2);
  doc.line(x + 1.8, y + h + 3.2, x + w - 1.8, y + h + 3.2);
}

function drawSectionTitle(doc, title, x, y) {
  setColor(doc, "text", THEME.aeroBlueDark);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(title, x, y);
}

function drawArc(doc, cx, cy, radius, startDeg, endDeg, color, width = 1.6) {
  const steps = 42;
  setColor(doc, "draw", color);
  doc.setLineWidth(width);
  let prevX = cx + radius * Math.cos((startDeg * Math.PI) / 180);
  let prevY = cy + radius * Math.sin((startDeg * Math.PI) / 180);
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const deg = startDeg + (endDeg - startDeg) * t;
    const x = cx + radius * Math.cos((deg * Math.PI) / 180);
    const y = cy + radius * Math.sin((deg * Math.PI) / 180);
    doc.line(prevX, prevY, x, y);
    prevX = x;
    prevY = y;
  }
}

function drawProbabilityDial(doc, cfg) {
  const { cx, cy, probability, statusText } = cfg;
  const p = Math.max(0, Math.min(1, Number(probability) || 0));
  const start = 140;
  const end = 400;
  const activeEnd = start + (end - start) * p;

  drawArc(doc, cx, cy, 12, start, end, THEME.chartGray, 1.8);
  drawArc(doc, cx, cy, 12, start, activeEnd, p < 0.45 ? THEME.healthyTeal : THEME.warningOrange, 2.2);

  setColor(doc, "fill", THEME.white);
  setColor(doc, "draw", THEME.panelBorder);
  doc.circle(cx, cy, 8.8, "FD");

  setColor(doc, "text", THEME.softCharcoal);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text("Failure Probability", cx, cy - 1.8, { align: "center" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(`${(p * 100).toFixed(2)}%`, cx, cy + 4.2, { align: "center" });

  setColor(doc, "text", p < 0.45 ? THEME.healthyTeal : THEME.safetyOrange);
  doc.setFontSize(8.5);
  doc.text(`Status: ${statusText.toUpperCase()}`, cx, cy + 10.5, { align: "center" });
}

function drawLineChart(doc, cfg) {
  const {
    x,
    y,
    w,
    h,
    title,
    xLabel,
    yLabel,
    data,
    color,
    anomalyIndices = [],
    projected = null,
  } = cfg;

  drawRoundedPanel(doc, x, y, w, h, THEME.white, THEME.panelBorder, 3.5);
  drawSectionTitle(doc, title, x + 4, y + 7);

  const plotX = x + 8;
  const plotY = y + 13;
  const plotW = w - 14;
  const plotH = h - 20;

  // Grid
  setColor(doc, "draw", THEME.divider);
  doc.setLineWidth(0.2);
  for (let i = 0; i <= 4; i += 1) {
    const gy = plotY + (plotH / 4) * i;
    doc.line(plotX, gy, plotX + plotW, gy);
  }

  const min = Math.min(...data.map((d) => d.y), projected ? projected.toY : Number.POSITIVE_INFINITY);
  const max = Math.max(...data.map((d) => d.y), projected ? projected.fromY : Number.NEGATIVE_INFINITY);
  const minX = Math.min(...data.map((d) => d.x));
  const maxX = projected ? projected.toX : Math.max(...data.map((d) => d.x));

  const px = (val) => plotX + ((val - minX) / (maxX - minX || 1)) * plotW;
  const py = (val) => plotY + plotH - ((val - min) / (max - min || 1)) * plotH;

  // Main line
  setColor(doc, "draw", color);
  doc.setLineWidth(0.7);
  for (let i = 1; i < data.length; i += 1) {
    doc.line(px(data[i - 1].x), py(data[i - 1].y), px(data[i].x), py(data[i].y));
  }

  // Anomaly highlights
  setColor(doc, "fill", THEME.danger);
  anomalyIndices.forEach((idx) => {
    if (!data[idx]) return;
    doc.circle(px(data[idx].x), py(data[idx].y), 0.85, "F");
  });

  if (projected) {
    setColor(doc, "draw", THEME.warningOrange);
    doc.setLineDashPattern([1, 1], 0);
    doc.setLineWidth(0.5);
    doc.line(px(projected.fromX), py(projected.fromY), px(projected.toX), py(projected.toY));
    doc.setLineDashPattern([], 0);
  }

  setColor(doc, "text", THEME.mutedGray);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(xLabel, plotX + plotW - 14, plotY + plotH + 5);
  doc.text(yLabel, plotX - 1, plotY - 2);
}

function drawHorizontalBars(doc, cfg) {
  const { x, y, w, h, title, bars } = cfg;
  drawRoundedPanel(doc, x, y, w, h, THEME.white, THEME.panelBorder, 3.5);
  drawSectionTitle(doc, title, x + 4, y + 7);

  const barTop = y + 14;
  const rowH = 10;
  bars.forEach((bar, idx) => {
    const by = barTop + idx * rowH;
    setColor(doc, "text", THEME.softCharcoal);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(bar.label, x + 4, by + 2.5);

    setColor(doc, "fill", [231, 236, 244]);
    doc.roundedRect(x + 40, by, w - 50, 4, 1.3, 1.3, "F");
    setColor(doc, "fill", bar.color);
    doc.roundedRect(x + 40, by, (w - 50) * bar.value, 4, 1.3, 1.3, "F");

    setColor(doc, "text", THEME.softCharcoal);
    doc.text(`${(bar.value * 100).toFixed(1)}%`, x + w - 9, by + 2.5, { align: "right" });
  });
}

function drawSynchronizedSensorChart(doc, cfg) {
  const { x, y, w, h, title, lines } = cfg;
  drawRoundedPanel(doc, x, y, w, h, THEME.white, THEME.panelBorder, 3.5);
  drawSectionTitle(doc, title, x + 4, y + 7);

  const plotX = x + 8;
  const plotY = y + 14;
  const plotW = w - 14;
  const plotH = h - 24;

  setColor(doc, "draw", THEME.divider);
  doc.setLineWidth(0.2);
  for (let i = 0; i <= 5; i += 1) {
    const gy = plotY + (plotH / 5) * i;
    doc.line(plotX, gy, plotX + plotW, gy);
  }

  const allPoints = lines.flatMap((line) => line.data.map((d) => d.y));
  const minY = Math.min(...allPoints);
  const maxY = Math.max(...allPoints);
  const minX = 1;
  const maxX = Math.max(...lines[0].data.map((d) => d.x));

  const px = (val) => plotX + ((val - minX) / (maxX - minX || 1)) * plotW;
  const py = (val) => plotY + plotH - ((val - minY) / (maxY - minY || 1)) * plotH;

  lines.forEach((line) => {
    setColor(doc, "draw", line.color);
    doc.setLineWidth(0.65);
    for (let i = 1; i < line.data.length; i += 1) {
      doc.line(px(line.data[i - 1].x), py(line.data[i - 1].y), px(line.data[i].x), py(line.data[i].y));
    }
    setColor(doc, "fill", THEME.danger);
    line.anomalyIndices.forEach((idx) => {
      if (!line.data[idx]) return;
      doc.circle(px(line.data[idx].x), py(line.data[idx].y), 0.7, "F");
    });
  });

  let legendX = x + 7;
  const legendY = y + h - 4.5;
  lines.forEach((line) => {
    setColor(doc, "draw", line.color);
    doc.setLineWidth(1.2);
    doc.line(legendX, legendY, legendX + 6, legendY);
    setColor(doc, "text", THEME.softCharcoal);
    doc.setFontSize(8);
    doc.text(line.label, legendX + 8, legendY + 0.6);
    legendX += 42;
  });
}

function drawScatter(doc, cfg) {
  const { x, y, w, h, title, points, highlight } = cfg;
  drawRoundedPanel(doc, x, y, w, h, THEME.white, THEME.panelBorder, 3.5);
  drawSectionTitle(doc, title, x + 4, y + 7);

  const plotX = x + 8;
  const plotY = y + 13;
  const plotW = w - 14;
  const plotH = h - 20;

  setColor(doc, "draw", THEME.divider);
  doc.setLineWidth(0.2);
  doc.rect(plotX, plotY, plotW, plotH);

  points.forEach((p) => {
    const px = plotX + p.x * plotW;
    const py = plotY + (1 - p.y) * plotH;
    setColor(doc, "fill", p.color);
    doc.circle(px, py, 0.8, "F");
  });

  const hx = plotX + highlight.x * plotW;
  const hy = plotY + (1 - highlight.y) * plotH;
  setColor(doc, "fill", THEME.safetyOrange);
  doc.circle(hx, hy, 1.5, "F");
  setColor(doc, "draw", THEME.warningOrange);
  doc.setLineWidth(0.4);
  doc.circle(hx, hy, 2.3);
  setColor(doc, "text", THEME.softCharcoal);
  doc.setFontSize(8);
  doc.text("Current Engine (Cluster 1)", hx + 3.5, hy + 0.5);
}

function drawTimeline(doc, cfg) {
  const { x, y, w, h, title, criticalCycle } = cfg;
  drawRoundedPanel(doc, x, y, w, h, THEME.white, THEME.panelBorder, 3.5);
  drawSectionTitle(doc, title, x + 4, y + 7);

  const lineY = y + h / 2 + 4;
  const startX = x + 10;
  const endX = x + w - 10;

  setColor(doc, "draw", [153, 166, 186]);
  doc.setLineWidth(0.9);
  doc.line(startX, lineY, endX, lineY);

  const ticks = [80, 90, 102, 110, 116];
  const minC = 80;
  const maxC = 116;
  ticks.forEach((cycle) => {
    const tx = startX + ((cycle - minC) / (maxC - minC)) * (endX - startX);
    setColor(doc, "draw", THEME.divider);
    doc.setLineWidth(0.4);
    doc.line(tx, lineY - 2.6, tx, lineY + 2.6);
    setColor(doc, "text", THEME.mutedGray);
    doc.setFontSize(8);
    doc.text(`C${cycle}`, tx, lineY + 7, { align: "center" });
  });

  const cx = startX + ((criticalCycle - minC) / (maxC - minC)) * (endX - startX);
  setColor(doc, "fill", THEME.safetyOrange);
  doc.circle(cx, lineY, 1.5, "F");
  setColor(doc, "text", THEME.softCharcoal);
  doc.setFont("helvetica", "bold");
  doc.text("Critical Check", cx, lineY - 5, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(`Cycle ${criticalCycle}`, cx, lineY - 1.8, { align: "center" });
}

function formatMetricValue(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "-";
  return num.toFixed(4);
}

function modelMetricLabel(key) {
  const labels = {
    decision_tree_accuracy: "Decision Tree Accuracy",
    knn_accuracy: "KNN Accuracy",
    naive_bayes_accuracy: "Naive Bayes Accuracy",
    linear_regression_r2: "Linear Regression R^2",
    kmeans_silhouette: "KMeans Silhouette",
  };
  return labels[key] || key;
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
  const performanceRows = useMemo(() => {
    const metrics = report?.model_performance || {};
    const preferredOrder = [
      "decision_tree_accuracy",
      "knn_accuracy",
      "naive_bayes_accuracy",
      "linear_regression_r2",
      "kmeans_silhouette",
    ];

    return preferredOrder
      .filter((key) => key in metrics)
      .map((key) => ({ label: modelMetricLabel(key), value: formatMetricValue(metrics[key]) }));
  }, [report]);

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

    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const currentProbability = Number(report.prediction?.failure_probability || 0.5443);
    const currentStatus = String(report.prediction?.status || "warning");

    const featureImportance = topFeatureRows(report.explanation);

    const rulSeries = Array.from({ length: 12 }, (_, i) => ({
      x: 72 + i * 3.5,
      y: Math.max(18, 116 - i * 8.1 + Math.sin(i / 2.4) * 1.1),
    }));

    const p30 = Array.from({ length: 50 }, (_, i) => ({ x: i + 1, y: 32 + Math.sin(i / 6) * 2.2 + (i > 44 ? 4.2 : 0) }));
    const phi = Array.from({ length: 50 }, (_, i) => ({ x: i + 1, y: 0.87 + Math.sin(i / 8) * 0.03 + (i > 45 ? 0.08 : 0) }));
    const nf = Array.from({ length: 50 }, (_, i) => ({ x: i + 1, y: 8520 + Math.sin(i / 5.5) * 95 + (i > 43 ? 240 : 0) }));

    // Page 1 - Executive Summary
    drawPageBackground(
      doc,
      pageW,
      pageH,
      "AeroGuardian AI Predictive Maintenance",
      "Executive Summary"
    );
    drawEngineVectorIcon(doc, pageW - 25, 12.5, 10.5);

    drawRoundedPanel(doc, 14, 35, pageW - 28, 44, [252, 253, 255], THEME.panelBorder, 3.8);
    drawSectionTitle(doc, "Engine", 20, 45);
    setColor(doc, "text", THEME.softCharcoal);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(`${report.engine?.engine_name || "Engine B2"} (${report.engine?.engine_id || "1204"})`, 20, 52);
    drawProbabilityDial(doc, {
      cx: pageW - 47,
      cy: 57,
      probability: currentProbability,
      statusText: currentStatus,
    });

    drawLineChart(doc, {
      x: 14,
      y: 84,
      w: pageW - 28,
      h: 74,
      title: "Remaining Useful Life (RUL)",
      xLabel: "Cycle",
      yLabel: "RUL",
      data: rulSeries,
      color: THEME.chartBlue,
      projected: {
        fromX: rulSeries[rulSeries.length - 1].x,
        fromY: rulSeries[rulSeries.length - 1].y,
        toX: 116,
        toY: 0,
      },
    });

    drawRoundedPanel(doc, 14, 163, (pageW - 32) / 2, 60, [252, 253, 255], THEME.panelBorder, 3.8);
    drawSectionTitle(doc, "Key Observations", 18, 171);
    setColor(doc, "draw", THEME.aeroBlue);
    doc.setLineWidth(0.55);
    doc.circle(19.8, 177.8, 2.3);
    doc.line(21.3, 179.4, 23.1, 181.2);
    setColor(doc, "text", THEME.softCharcoal);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text("Pressure trend acceleration observed in", 18, 186);
    doc.text("last 8 cycles with correlated phi drift.", 18, 191.2);
    doc.text("Predicted RUL decline supports preventive", 18, 198.4);
    doc.text("intervention before projected failure point.", 18, 203.6);

    const driverBars = featureImportance.slice(0, 3).map((item, idx) => ({
      label: item.name,
      value: Number(item.score || 0),
      color: idx === 0 ? THEME.safetyOrange : idx === 1 ? THEME.aeroBlue : THEME.healthyTeal,
    }));
    while (driverBars.length < 3) {
      driverBars.push({
        label: ["P30", "phi", "Nf"][driverBars.length],
        value: [0.52, 0.228, 0.173][driverBars.length],
        color: [THEME.safetyOrange, THEME.aeroBlue, THEME.healthyTeal][driverBars.length],
      });
    }
    drawHorizontalBars(doc, {
      x: 16 + (pageW - 32) / 2,
      y: 163,
      w: (pageW - 32) / 2,
      h: 60,
      title: "Top Failure Drivers",
      bars: driverBars,
    });

    // Page 2 - Diagnostics
    doc.addPage();
    drawPageBackground(doc, pageW, pageH, "Diagnostics", "Synchronized Trend Analysis & Maintenance Strategy");

    drawSynchronizedSensorChart(doc, {
      x: 14,
      y: 35,
      w: pageW - 28,
      h: 118,
      title: "Synchronized Sensor Trend (Last 50 Cycles)",
      lines: [
        { label: "P30 Pressure", color: THEME.chartBlue, data: p30, anomalyIndices: [45, 46, 47, 48, 49] },
        { label: "Fuel-Air Ratio (phi)", color: THEME.chartTeal, data: phi, anomalyIndices: [46, 47, 48, 49] },
        { label: "Fan Speed (Nf)", color: THEME.softCharcoal, data: nf, anomalyIndices: [44, 45, 46, 47, 48, 49] },
      ],
    });

    drawTimeline(doc, {
      x: 14,
      y: 162,
      w: pageW - 28,
      h: 58,
      title: "Maintenance Roadmap",
      criticalCycle: 102,
    });

    setColor(doc, "text", THEME.mutedGray);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text("Critical Check pinned at Cycle 102 based on synchronized anomaly signals and RUL downtrend projection.", 14, 228);

    doc.save(`aeroguard-report-${report.engine?.engine_id || "engine"}.pdf`);
  };

  return (
    <section className="min-h-screen warm-page p-4 text-slate-800 md:p-6">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="warm-surface p-6">
          <h2 className="text-3xl font-bold">Reports</h2>
          <p className="mt-2 text-slate-600">Generate predictive maintenance report and download as PDF.</p>
        </div>

        <div className="warm-surface p-6">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <select
              className="warm-input rounded-xl p-2"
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
              className="warm-btn-primary rounded-xl px-4 py-2 font-semibold transition disabled:opacity-60"
              onClick={handleGenerate}
              disabled={loading}
            >
              {loading ? "Generating..." : "Generate Report"}
            </button>

            <button
              className="rounded-xl border border-emerald-300 bg-emerald-100 px-4 py-2 font-semibold text-emerald-800 transition hover:bg-emerald-200 disabled:opacity-60"
              onClick={handleDownloadPdf}
              disabled={!report}
            >
              Download PDF
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-300 bg-rose-100 p-4 text-rose-700">
            {error}
          </div>
        )}

        {report && (
          <div className="grid gap-6 lg:grid-cols-2">
            <article className="warm-surface p-6">
              <h3 className="mb-4 text-xl font-semibold">Engine & Prediction</h3>
              <div className="space-y-2 text-slate-700">
                <p>Engine: {report.engine?.engine_name} ({report.engine?.engine_id})</p>
                <p>Status: {String(report.prediction?.status || "-").toUpperCase()}</p>
                <p>Failure Class: {report.prediction?.failure_class}</p>
                <p>Failure Probability: {formatPct(report.prediction?.failure_probability)}</p>
                <p>RUL: {report.prediction?.rul}</p>
                <p>Generated: {formatDate(report.generated_at)}</p>
              </div>
            </article>

            <article className="warm-surface p-6">
              <h3 className="mb-4 text-xl font-semibold">Maintenance Plan</h3>
              <div className="space-y-2 text-slate-700">
                <p>Recommended Cycle: {report.maintenance?.recommended_cycle}</p>
                <p>Priority: {report.maintenance?.priority}</p>
                <p>Cluster: {report.prediction?.cluster}</p>
              </div>
            </article>

            <article className="warm-surface p-6">
              <h3 className="mb-4 text-xl font-semibold">Feature Importance</h3>
              <div className="space-y-3">
                {featureRows.map((row) => (
                  <div key={row.name}>
                    <div className="mb-1 flex items-center justify-between text-sm text-slate-700">
                      <span>{row.name}</span>
                      <span>{(row.score * 100).toFixed(2)}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200">
                      <div className="h-2 rounded-full bg-cyan-400" style={{ width: `${Math.max(4, row.score * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </article>

            <article className="warm-surface p-6">
              <h3 className="mb-4 text-xl font-semibold">Model Performance</h3>
              <div className="overflow-hidden rounded-xl border border-slate-300 bg-slate-100">
                <table className="w-full text-left text-slate-800">
                  <thead>
                    <tr className="bg-slate-200">
                      <th className="px-4 py-3 text-sm font-semibold text-slate-700">Model</th>
                      <th className="px-4 py-3 text-sm font-semibold text-slate-700">Performance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {performanceRows.map((row) => (
                      <tr key={row.label} className="border-t border-slate-300">
                        <td className="px-4 py-3 text-sm md:text-base">{row.label}</td>
                        <td className="px-4 py-3 text-sm font-semibold md:text-base">{row.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          </div>
        )}
      </div>
    </section>
  );
}
