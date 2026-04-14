import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export default function FeatureImportanceChart({ topFeatures, importanceScores }) {
  const hasScores = importanceScores && Object.keys(importanceScores).length > 0;
  const data = hasScores
    ? Object.entries(importanceScores).map(([name, score]) => ({ name, score }))
    : (topFeatures || []).map((name, index) => ({
        name,
        score: 100 - index * 25,
      }));

  return (
    <div className="card chart-card">
      <h3>Top Contributing Features</h3>
      <ResponsiveContainer width="100%" height={250}>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="name" />
          <YAxis />
          <Tooltip />
          <Bar dataKey="score" fill="#ff9f1c" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
