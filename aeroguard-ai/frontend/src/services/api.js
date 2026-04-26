import axios from "axios";

const API_BASE = "http://localhost:8000";

export const api = axios.create({
  baseURL: API_BASE,
  timeout: 10000,
});

export const createEngine = async (payload) => {
  const { data } = await api.post("/api/engine/create", payload);
  return data;
};

export const listEngines = async () => {
  const { data } = await api.get("/api/engine/list");
  return data;
};

export const getEngine = async (engineId) => {
  const { data } = await api.get(`/api/engine/${engineId}`);
  return data;
};

export const deleteEngine = async (engineId) => {
  const { data } = await api.delete(`/api/engine/${engineId}`);
  return data;
};

export const uploadDataset = async (engineId, files) => {
  const formData = new FormData();
  formData.append("engine_id", engineId);
  const normalized = Array.isArray(files) ? files : [files];
  normalized.filter(Boolean).forEach((file) => {
    formData.append("files", file);
  });

  const { data } = await api.post("/api/upload-dataset", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 180000,
  });
  return data;
};

export const trainEngine = async (engineId) => {
  const { data } = await api.post(`/api/train/${engineId}`, null, {
    // Training can take longer on large uploaded datasets.
    timeout: 180000,
  });
  return data;
};

export const startTraining = async (engineId) => {
  const { data } = await api.post(`/api/train/${engineId}/start`);
  return data;
};

export const getTrainingStatus = async (engineId) => {
  const { data } = await api.get(`/api/train/${engineId}/status`);
  return data;
};

export const predictEnsemble = async (engineId, payload) => {
  const { data } = await api.post(`/api/predict/ensemble/${engineId}`, payload);
  return data;
};

export const predictFromCsv = async (engineId, file, onProgress) => {
  const formData = new FormData();
  formData.append("file", file);
  const { data } = await api.post(`/api/predict/upload/${engineId}`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 180000,
    onUploadProgress: (event) => {
      if (!onProgress || !event.total) return;
      // Reserve final 10% for server-side processing after upload finishes.
      const uploadPct = Math.round((event.loaded * 90) / event.total);
      onProgress(Math.max(1, Math.min(90, uploadPct)), "Uploading CSV...");
    },
  });
  return data;
};

export const getModels = async (engineId) => {
  const { data } = await api.get(`/api/models/${engineId}`);
  return data;
};

export const getModelPerformance = async (engineId) => {
  const { data } = await api.get(`/api/models/performance/${engineId}`);
  return data;
};

export const getExplanation = async (engineId) => {
  const { data } = await api.get(`/api/explain/${engineId}`);
  return data;
};

export const getSchedule = async (engineId) => {
  const { data } = await api.get(`/api/schedule/${engineId}`);
  return data;
};

export const getScheduleAll = async () => {
  const { data } = await api.get("/api/schedule/all");
  return data;
};

export const getEngineReport = async (engineId) => {
  const { data } = await api.get(`/api/report/${engineId}`);
  return data;
};
