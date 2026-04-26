import { useEffect, useState } from "react";
import { createEngine, deleteEngine, listEngines } from "../services/api";
import { getSelectedEngine, setSelectedEngine } from "../services/engineState";

export default function EngineManager() {
  const [engineId, setEngineId] = useState("");
  const [engineName, setEngineName] = useState("");
  const [engines, setEngines] = useState([]);
  const [selected, setSelected] = useState(getSelectedEngine());
  const [message, setMessage] = useState("");

  const refresh = async () => {
    const data = await listEngines();
    setEngines(data.items || []);
  };

  useEffect(() => {
    refresh().catch(console.error);
  }, []);

  const onCreate = async (event) => {
    event.preventDefault();
    try {
      await createEngine({ engine_id: engineId, engine_name: engineName });
      setMessage("Engine created.");
      setEngineId("");
      setEngineName("");
      await refresh();
    } catch (error) {
      setMessage(error?.response?.data?.detail || "Failed to create engine");
    }
  };

  const onSelect = (id) => {
    setSelected(id);
    setSelectedEngine(id);
    setMessage(`Selected engine ${id}`);
  };

  const onDelete = async (id) => {
    const confirmed = window.confirm(
      `Delete engine ${id}? This removes linked datasets, predictions, and trained models for this engine.`
    );
    if (!confirmed) return;

    try {
      await deleteEngine(id);
      if (selected === id) {
        setSelected("");
        setSelectedEngine("");
      }
      setMessage(`Engine ${id} deleted.`);
      await refresh();
    } catch (error) {
      setMessage(error?.response?.data?.detail || "Failed to delete engine");
    }
  };

  return (
    <section>
      <h2>Engine Manager</h2>
      <form className="card inline-form" onSubmit={onCreate}>
        <input placeholder="Engine ID" value={engineId} onChange={(e) => setEngineId(e.target.value)} required />
        <input placeholder="Engine Name" value={engineName} onChange={(e) => setEngineName(e.target.value)} required />
        <button type="submit">Create Engine</button>
      </form>

      <div className="card">
        <h3>Available Engines</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Engine ID</th>
                <th>Name</th>
                <th>Datasets</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {engines.map((engine) => (
                <tr key={engine.engine_id}>
                  <td>{engine.engine_id}</td>
                  <td>{engine.engine_name}</td>
                  <td>{engine.dataset_count || 0}</td>
                  <td>{new Date(engine.created_at).toLocaleString()}</td>
                  <td>
                    <div className="inline-form">
                      <button type="button" onClick={() => onSelect(engine.engine_id)}>
                        {selected === engine.engine_id ? "Selected" : "Select"}
                      </button>
                      <button type="button" onClick={() => onDelete(engine.engine_id)}>
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {message && <div className="card">{message}</div>}
    </section>
  );
}
