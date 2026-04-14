import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const metricCards = [
  { title: "Models Active", value: "5", sub: "Classical ML Ensemble" },
  { title: "Engine Datasets", value: "12", sub: "Across registered engines" },
  { title: "Predictions Today", value: "248", sub: "Batch + on-demand" },
  { title: "System Accuracy", value: "90.6%", sub: "Rolling validation score" },
];

const radarData = [
  { model: "Decision Tree", score: 0.92 },
  { model: "KNN", score: 0.86 },
  { model: "Naive Bayes", score: 0.84 },
  { model: "Linear Regression", score: 0.81 },
  { model: "KMeans", score: 0.79 },
];

const recentPredictions = [
  { engine: "ENG-1204", prediction: "NF", health: "92.3%", status: "healthy", time: "10:44" },
  { engine: "ENG-1203", prediction: "P30", health: "78.6%", status: "warning", time: "10:42" },
  { engine: "ENG-1202", prediction: "T2", health: "65.2%", status: "attention", time: "10:40" },
  { engine: "ENG-1201", prediction: "NF", health: "94.1%", status: "healthy", time: "10:38" },
  { engine: "ENG-1200", prediction: "phi", health: "88.7%", status: "healthy", time: "10:35" },
];

const healthDistribution = [
  { name: "Healthy", value: 64, color: "#34d399" },
  { name: "Warning", value: 20, color: "#facc15" },
  { name: "Attention", value: 10, color: "#f97316" },
  { name: "Critical", value: 6, color: "#f43f5e" },
];

const featureImportance = [
  { feature: "NF", value: 0.32 },
  { feature: "P30", value: 0.26 },
  { feature: "T2", value: 0.21 },
  { feature: "phi", value: 0.21 },
];

const quickActions = [
  { title: "New Prediction", desc: "Run engine prediction" },
  { title: "Upload Dataset", desc: "Add new engine data" },
  { title: "Train Model", desc: "Retrain ML models" },
  { title: "View Reports", desc: "Generate insights" },
];

export default function Dashboard() {
  const [backgroundUrl, setBackgroundUrl] = useState("");

  useEffect(() => {
    const candidates = [
      "/dashboard-bg.jpg",
      "/dashboard-bg.jpeg",
      "/dashboard-bg.png",
      "/dashboard-bg.webp",
      "/plane-bg.jpg",
      "/plane-bg.png",
    ];

    let isMounted = true;

    const probe = (url) =>
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(url);
        img.onerror = () => resolve(null);
        img.src = url;
      });

    (async () => {
      for (const url of candidates) {
        const found = await probe(url);
        if (found) {
          if (isMounted) setBackgroundUrl(found);
          return;
        }
      }
      if (isMounted) setBackgroundUrl("");
    })();

    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <section
      className="dashboard-page dashboard-with-bg"
      style={{ "--dashboard-image": backgroundUrl ? `url('${backgroundUrl}')` : "none" }}
    >
      <header className="dashboard-header glass-card">
        <h2>
          System Dashboard <span className="pulse-icon">⌁</span>
        </h2>
        <p>Real-time overview of your engine health prediction system.</p>
      </header>

      <section className="metric-cards">
        {metricCards.map((card) => (
          <article key={card.title} className="metric-glow glass-card">
            <h3>{card.title}</h3>
            <strong>{card.value}</strong>
            <span>{card.sub}</span>
          </article>
        ))}
      </section>

      <section className="dashboard-grid mid-grid">
        <article className="chart-panel glass-card">
          <h3>Model Performance Overview</h3>
          <div style={{ width: "100%", height: 250 }}>
            <ResponsiveContainer>
              <RadarChart data={radarData} outerRadius="78%">
                <PolarGrid stroke="rgba(148,163,184,0.28)" />
                <PolarAngleAxis dataKey="model" tick={{ fill: "#cfe0ff", fontSize: 11 }} />
                <Radar
                  name="Score"
                  dataKey="score"
                  stroke="#38bdf8"
                  fill="#7c3aed"
                  fillOpacity={0.5}
                  strokeWidth={2}
                />
                <Tooltip />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="table-panel glass-card">
          <h3>Recent Predictions</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Engine ID</th>
                  <th>Prediction</th>
                  <th>Health Score</th>
                  <th>Status</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {recentPredictions.map((row) => (
                  <tr key={`${row.engine}-${row.time}`}>
                    <td>{row.engine}</td>
                    <td>{row.prediction}</td>
                    <td>{row.health}</td>
                    <td>
                      <span className={`status-chip status-${row.status}`}>{row.status}</span>
                    </td>
                    <td>{row.time}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <article className="donut-panel glass-card">
          <h3>Engine Health Distribution</h3>
          <div className="donut-wrap">
            <div style={{ width: 210, height: 210 }}>
              <ResponsiveContainer>
                <PieChart>
                  <Pie
                    data={healthDistribution}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={56}
                    outerRadius={88}
                    paddingAngle={2}
                  >
                    {healthDistribution.map((item) => (
                      <Cell key={item.name} fill={item.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => `${value}%`} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul>
              {healthDistribution.map((item) => (
                <li key={item.name}>
                  <span style={{ backgroundColor: item.color }} />
                  {item.name} {item.value}%
                </li>
              ))}
            </ul>
          </div>
        </article>
      </section>

      <section className="dashboard-grid bottom-grid">
        <article className="info-panel glass-card">
          <div className="system-copy">
            <h3>System Information</h3>
            <p>ML Ensemble: Classical AI stack</p>
            <p>Selected Features: NF, P30, T2, phi</p>
            <p>Last Training: May 21, 2025 08:30 PM</p>
            <p>Version: v2.4.1</p>
          </div>
          <div className="engine-art" />
        </article>

        <article className="feature-panel glass-card">
          <h3>Feature Importance</h3>
          <div style={{ width: "100%", height: 210 }}>
            <ResponsiveContainer>
              <BarChart data={featureImportance} layout="vertical" margin={{ top: 6, right: 14, left: 8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis type="number" tick={{ fill: "#cfe0ff", fontSize: 11 }} domain={[0, 0.32]} />
                <YAxis type="category" dataKey="feature" tick={{ fill: "#cfe0ff", fontSize: 11 }} width={48} />
                <Tooltip />
                <Bar dataKey="value" fill="#3b82f6" radius={[6, 6, 6, 6]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="quick-panel glass-card">
          <h3>Quick Actions</h3>
          <div className="quick-grid">
            {quickActions.map((action) => (
              <button key={action.title} type="button" className="quick-btn">
                <strong>{action.title}</strong>
                <span>{action.desc}</span>
              </button>
            ))}
          </div>
        </article>
      </section>
    </section>
  );
}
