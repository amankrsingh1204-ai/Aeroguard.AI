import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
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
  {
    title: "Models Active",
    value: "5",
    sub: "+1 this week",
    sparkColor: "#f59fb9",
    sparkData: [
      { value: 42 },
      { value: 58 },
      { value: 51 },
      { value: 67 },
      { value: 54 },
      { value: 63 },
      { value: 55 },
      { value: 62 },
      { value: 59 },
      { value: 64 },
      { value: 57 },
      { value: 60 },
    ],
  },
  {
    title: "Engine Datasets",
    value: "12",
    sub: "2 new uploads",
    sparkColor: "#f28a42",
    sparkData: [
      { value: 38 },
      { value: 44 },
      { value: 41 },
      { value: 47 },
      { value: 40 },
      { value: 45 },
      { value: 43 },
      { value: 49 },
      { value: 42 },
      { value: 46 },
      { value: 44 },
      { value: 48 },
    ],
  },
  {
    title: "Predictions Today",
    value: "248",
    sub: "+18.2% vs yesterday",
    sparkColor: "#54b89a",
    sparkData: [
      { value: 36 },
      { value: 52 },
      { value: 40 },
      { value: 46 },
      { value: 44 },
      { value: 56 },
      { value: 49 },
      { value: 60 },
      { value: 42 },
      { value: 47 },
      { value: 58 },
      { value: 54 },
    ],
  },
  {
    title: "System Accuracy",
    value: "90.6%",
    sub: "+2.1% improvement",
    sparkColor: "#6f7c8f",
    sparkData: [
      { value: 45 },
      { value: 53 },
      { value: 48 },
      { value: 51 },
      { value: 47 },
      { value: 58 },
      { value: 54 },
      { value: 61 },
      { value: 50 },
      { value: 56 },
      { value: 60 },
      { value: 57 },
    ],
  },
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
  { name: "Healthy", value: 64, color: "#54b89a" },
  { name: "Warning", value: 20, color: "#f28a42" },
  { name: "Attention", value: 10, color: "#f59fb9" },
  { name: "Critical", value: 6, color: "#6f7c8f" },
];

const featureImportance = [
  { feature: "NF", value: 0.32 },
  { feature: "P30", value: 0.26 },
  { feature: "T2", value: 0.21 },
  { feature: "phi", value: 0.21 },
];

const quickActions = [
  { title: "New Prediction", desc: "Run engine prediction", icon: "brain" },
  { title: "Upload Dataset", desc: "Add new engine data", icon: "cloud" },
  { title: "Train Model", desc: "Retrain ML models", icon: "trend" },
  { title: "View Reports", desc: "Generate insights", icon: "report" },
];

function DashboardIcon({ name }) {
  if (name === "brain") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9.1 4.6a3 3 0 0 1 2.9 2.2 3.1 3.1 0 0 1 4.8 2.2c1.6.2 2.8 1.5 2.8 3.2a3 3 0 0 1-1.6 2.7 3.1 3.1 0 0 1-3.2 3 3.2 3.2 0 0 1-2.8-1.2 3.4 3.4 0 0 1-2.9 1.3A3.2 3.2 0 0 1 6 14.9a3 3 0 0 1-1.7-2.7c0-1.6 1.2-3 2.9-3.2.1-2.1 1.5-3.4 1.9-3.4Z" />
        <path d="M10 8.2v7M12 7.3v9M14 8.4v6.8M8 11.8h8" />
      </svg>
    );
  }

  if (name === "cloud") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 18h9.1a4 4 0 1 0-.4-8 5.2 5.2 0 0 0-10 1.5A3.4 3.4 0 0 0 7 18Z" />
        <path d="M12 10.2v6.8M9.7 14.7 12 17l2.3-2.3" />
      </svg>
    );
  }

  if (name === "trend") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4.5 18.5h15" />
        <path d="M6 15.3 9.2 12l2.6 2.3 5.4-5.8" />
        <path d="M14.7 8.5h2.5V11" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 3.8h8.2l3 3v13.4H7z" />
      <path d="M15.2 3.8v3H18" />
      <path d="M9.3 11h6.8M9.3 14h6.8M9.3 17h4.8" />
    </svg>
  );
}

export default function Dashboard() {
  const [backgroundUrl, setBackgroundUrl] = useState("");
  const [systemImageUrl, setSystemImageUrl] = useState("");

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

  useEffect(() => {
    const candidates = [
      "/system-engine.png",
      "/system-engine.jpg",
      "/system-information-engine.png",
      "/engine-system-info.png",
      "/engine-art.png",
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
          if (isMounted) setSystemImageUrl(found);
          return;
        }
      }
      if (isMounted) setSystemImageUrl("");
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
          <article key={card.title} className="metric-glow glass-card" style={{ "--metric-color": card.sparkColor }}>
            <h3>{card.title}</h3>
            <strong>{card.value}</strong>
            <span>{card.sub}</span>
            <div className="metric-sparkline" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={card.sparkData} margin={{ top: 2, right: 0, left: 0, bottom: 2 }}>
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke={card.sparkColor}
                    strokeWidth={2.2}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </article>
        ))}
      </section>

      <section className="dashboard-grid mid-grid">
        <article className="chart-panel glass-card">
          <h3>Model Performance Overview</h3>
          <div style={{ width: "100%", height: 250 }}>
            <ResponsiveContainer>
              <RadarChart data={radarData} outerRadius="78%">
                <PolarGrid stroke="rgba(142,151,165,0.38)" />
                <PolarAngleAxis dataKey="model" tick={{ fill: "#4f5f73", fontSize: 11 }} />
                <Radar
                  name="Score"
                  dataKey="score"
                  stroke="#f08fb0"
                  fill="#f4a7c1"
                  fillOpacity={0.42}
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
            <h3 className="panel-title panel-title-info">
              <span className="title-icon">i</span>
              <span>System Information</span>
            </h3>
            <div className="system-rows">
              <p className="system-row">
                <span>ML Ensemble</span>
                <strong>Classical ML Ensemble</strong>
              </p>
              <p className="system-row">
                <span>Selected Features</span>
                <strong>NF, P30, T2, phi</strong>
              </p>
              <p className="system-row">
                <span>Last Training</span>
                <strong>May 21, 2025 08:30 PM</strong>
              </p>
              <p className="system-row">
                <span>Version</span>
                <strong>v2.4.1</strong>
              </p>
            </div>
          </div>
          <div
            className={`engine-art${systemImageUrl ? " has-image" : ""}`}
            style={{ "--system-info-image": systemImageUrl ? `url('${systemImageUrl}')` : "none" }}
          />
        </article>

        <article className="feature-panel glass-card">
          <h3>Feature Importance</h3>
          <div style={{ width: "100%", height: 210 }}>
            <ResponsiveContainer>
              <BarChart data={featureImportance} layout="vertical" margin={{ top: 6, right: 14, left: 8, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.35)" />
                  <XAxis type="number" tick={{ fill: "#5a687b", fontSize: 11 }} domain={[0, 0.32]} />
                  <YAxis type="category" dataKey="feature" tick={{ fill: "#5a687b", fontSize: 11 }} width={48} />
                <Tooltip />
                  <Bar dataKey="value" fill="#54b89a" radius={[6, 6, 6, 6]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="quick-panel glass-card">
          <h3 className="panel-title panel-title-warn">
            <span className="title-icon">⚡</span>
            <span>Quick Actions</span>
          </h3>
          <div className="quick-grid">
            {quickActions.map((action) => (
              <button key={action.title} type="button" className="quick-btn">
                <span className="quick-icon" aria-hidden="true">
                  <DashboardIcon name={action.icon} />
                </span>
                <span className="quick-copy">
                  <strong>{action.title}</strong>
                  <span>{action.desc}</span>
                </span>
              </button>
            ))}
          </div>
        </article>
      </section>
    </section>
  );
}
