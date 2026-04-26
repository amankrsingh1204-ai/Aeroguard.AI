import { useState } from "react";
import MaintenanceTable from "../components/MaintenanceTable";
import { getSchedule, getScheduleAll } from "../services/api";
import { getSelectedEngine } from "../services/engineState";

export default function MaintenanceSchedule() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const engineId = getSelectedEngine();

  const fetchOne = async (event) => {
    event.preventDefault();
    if (!engineId) {
      setError("Select an engine first in Engine Manager.");
      return;
    }
    try {
      const row = await getSchedule(engineId);
      setItems([row]);
      setError("");
    } catch (error) {
      setItems([]);
      setError(error?.response?.data?.detail || "Unable to load schedule");
    }
  };

  const fetchAll = async () => {
    try {
      const data = await getScheduleAll();
      setItems(data.items || []);
      setError("");
    } catch (error) {
      setItems([]);
      setError(error?.response?.data?.detail || "Unable to load schedule list");
    }
  };

  return (
    <section>
      <h2>Maintenance Scheduling</h2>
      <p>Selected engine: {engineId || "None"}</p>
      <form className="card inline-form" onSubmit={fetchOne}>
        <button type="submit">Load One</button>
        <button type="button" onClick={fetchAll}>
          Load All
        </button>
      </form>
      {error && <div className="card error">{error}</div>}
      <MaintenanceTable items={items} />
    </section>
  );
}
