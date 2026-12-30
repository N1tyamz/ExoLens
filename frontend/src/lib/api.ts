import type { AnalysisResult, HealthResponse, PresetTarget } from "./types";

// Same-origin by default when served by Cloud Run unified server; override for split local dev.
const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/api/health`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Health check failed (${res.status})`);
  }
  return res.json();
}

export async function fetchPresets(): Promise<PresetTarget[]> {
  const res = await fetch(`${API_BASE}/api/presets`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Presets request failed (${res.status})`);
  }
  const data = await res.json();
  return data.presets || [];
}

export async function analyzeTarget(
  targetName: string,
  forceRefresh = false
): Promise<AnalysisResult> {
  const res = await fetch(`${API_BASE}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      target_name: targetName,
      force_refresh: forceRefresh,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || `Analysis failed (${res.status})`);
  }
  return res.json();
}

export async function uploadLightCurve(
  file: File,
  stellarRadiusSun = 1.0
): Promise<AnalysisResult> {
  const form = new FormData();
  form.append("file", file);
  form.append("stellar_radius_sun", String(stellarRadiusSun));

  const res = await fetch(`${API_BASE}/api/upload`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || `Upload failed (${res.status})`);
  }
  return res.json();
}
