import { NavLink, Route, Routes } from "react-router-dom";
import Dashboard from "./pages/Dashboard";
import Prediction from "./pages/Prediction";
import FailureExplanation from "./pages/FailureExplanation";
import MaintenanceSchedule from "./pages/MaintenanceSchedule";
import EngineManager from "./pages/EngineManager";
import DatasetUpload from "./pages/DatasetUpload";
import TrainingDashboard from "./pages/TrainingDashboard";
import Reports from "./pages/Reports";

const navItems = [
  ["/", "Dashboard", "⌂"],
  ["/engines", "Engine Manager", "⚙"],
  ["/upload", "Dataset Upload", "⇪"],
  ["/training", "Training Dashboard", "⌁"],
  ["/prediction", "Prediction", "◉"],
  ["/explanation", "Failure Explanation", "◌"],
  ["/schedule", "Maintenance Schedule", "◷"],
  ["/reports", "Reports", "▤"],
];

export default function App() {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <h1>AeroGuardian</h1>
        <p>AI-Powered Engine Predictive Maintenance</p>
        <nav>
          {navItems.map(([to, label, icon]) => (
            <NavLink key={to} to={to} end={to === "/"}>
              <span className="nav-icon">{icon}</span>
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>

      <main className="content">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/engines" element={<EngineManager />} />
          <Route path="/upload" element={<DatasetUpload />} />
          <Route path="/training" element={<TrainingDashboard />} />
          <Route path="/prediction" element={<Prediction />} />
          <Route path="/explanation" element={<FailureExplanation />} />
          <Route path="/schedule" element={<MaintenanceSchedule />} />
          <Route path="/reports" element={<Reports />} />
        </Routes>
      </main>
    </div>
  );
}
