import { useState } from "react";
import { uploadDataset } from "../services/api";
import { getSelectedEngine } from "../services/engineState";

export default function DatasetUpload() {
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const engineId = getSelectedEngine();

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!engineId) {
      setResult({ error: "Select an engine first in Engine Manager." });
      return;
    }
    if (!file) {
      setResult({ error: "Choose a CSV file first." });
      return;
    }

    try {
      const data = await uploadDataset(engineId, file);
      setResult(data);
    } catch (error) {
      setResult({ error: error?.response?.data?.detail || "Upload failed" });
    }
  };

  return (
    <section>
      <h2>Dataset Upload</h2>
      <p>Selected engine: {engineId || "None"}</p>

      <form className="card inline-form" onSubmit={onSubmit}>
        <input type="file" accept=".csv" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        <button type="submit">Upload Dataset</button>
      </form>

      {result && (
        <div className="card">
          <pre>{JSON.stringify(result, null, 2)}</pre>
        </div>
      )}
    </section>
  );
}
