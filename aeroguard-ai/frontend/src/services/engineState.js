const KEY = "aeroguardian:selectedEngine";

export function getSelectedEngine() {
  return localStorage.getItem(KEY) || "";
}

export function setSelectedEngine(engineId) {
  localStorage.setItem(KEY, engineId || "");
}
