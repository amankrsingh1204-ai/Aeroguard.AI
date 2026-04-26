import { useState } from "react";
import { uploadDataset } from "../services/api";
import { getSelectedEngine } from "../services/engineState";

export default function DatasetUpload() {
  const [files, setFiles] = useState([]);
  const [result, setResult] = useState(null);
  const engineId = getSelectedEngine();

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!engineId) {
      setResult({ error: "Select an engine first in Engine Manager." });
      return;
    }
    if (!files.length) {
      setResult({ error: "Choose at least one CSV file first." });
      return;
    }

    try {
      const data = await uploadDataset(engineId, files);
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
        <input
          type="file"
          accept=".csv"
          multiple
          onChange={(e) => setFiles(Array.from(e.target.files || []))}
        />
        <button type="submit">Upload Dataset(s)</button>
      </form>

      {!!files.length && (
        <div className="card">
          <p>Selected files: {files.length}</p>
          <pre>{JSON.stringify(files.map((item) => item.name), null, 2)}</pre>
        </div>
      )}

      {result && (
        <div className="card">
          <pre>{JSON.stringify(result, null, 2)}</pre>
        </div>
      )}
    </section>
  );
}
