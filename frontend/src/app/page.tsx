"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, Telescope } from "lucide-react";
import {
  analyzeTarget,
  fetchHealth,
  fetchPresets,
  uploadLightCurve,
} from "@/lib/api";
import type { AnalysisResult, HealthResponse, PresetTarget } from "@/lib/types";
import { AnalysisHistory } from "@/components/AnalysisHistory";
import { BlsPeriodogramChart } from "@/components/BlsPeriodogramChart";
import { HeaderSearch } from "@/components/HeaderSearch";
import { LightCurveChart } from "@/components/LightCurveChart";
import { OrbitalSimulator } from "@/components/OrbitalSimulator";
import { PhaseFoldedChart } from "@/components/PhaseFoldedChart";
import { PhysicsBreakdown } from "@/components/PhysicsBreakdown";
import { PlanetSizeComparison } from "@/components/PlanetSizeComparison";
import { StarfieldBackdrop } from "@/components/StarfieldBackdrop";
import { TelemetryDashboard } from "@/components/TelemetryDashboard";
import DEFAULT_KEPLER_10 from "@/data/defaultTarget.json";

const INITIAL_TARGET = DEFAULT_KEPLER_10 as AnalysisResult;

const MemoLightCurveChart = React.memo(LightCurveChart);
const MemoBlsChart = React.memo(BlsPeriodogramChart);
const MemoSizeComparison = React.memo(PlanetSizeComparison);
const MemoPhysicsBreakdown = React.memo(PhysicsBreakdown);
const MemoTelemetry = React.memo(TelemetryDashboard);
const MemoHistory = React.memo(AnalysisHistory);

const FALLBACK_PRESETS: PresetTarget[] = [
  {
    id: "kepler-10",
    label: "Kepler-10b",
    query: "Kepler-10",
    tag: "CONFIRMED",
    subtitle: "Rocky super-Earth · P = 0.84 d",
  },
  {
    id: "kepler-22",
    label: "Kepler-22b",
    query: "Kepler-22",
    tag: "CONFIRMED",
    subtitle: "Habitable zone · P = 289.9 d",
  },
  {
    id: "kepler-452",
    label: "Kepler-452b",
    query: "Kepler-452",
    tag: "CONFIRMED",
    subtitle: "Earth's cousin · P = 384.8 d",
  },
  {
    id: "fp-binary",
    label: "KOI-882.01 (EB)",
    query: "KIC 7377033",
    tag: "FALSE POSITIVE",
    subtitle: "Eclipsing binary · koi_fpflag_ss=1",
  },
];

export default function HomePage() {
  const [query, setQuery] = useState("Kepler-10");
  const [presets, setPresets] = useState<PresetTarget[]>(FALLBACK_PRESETS);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  // Instant zero-spinner first paint with real NASA Kepler-10 photometry
  const [data, setData] = useState<AnalysisResult | null>(INITIAL_TARGET);
  const [history, setHistory] = useState<AnalysisResult[]>([INITIAL_TARGET]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Synchronized orbital transit simulator state
  const [currentPhase, setCurrentPhase] = useState(-0.18);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const lastFrameRef = useRef<number | null>(null);
  const lastEmitRef = useRef<number>(0);

  const syncUrlTarget = useCallback((targetName: string) => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("target", targetName);
      window.history.replaceState({}, "", url.toString());
    } catch {
      // ignore in restricted contexts
    }
  }, []);

  const runAnalysis = useCallback(
    async (targetName: string, forceRefresh = false) => {
      setLoading(true);
      setError(null);
      try {
        const res = await analyzeTarget(targetName, forceRefresh);
        setData(res);
        setQuery(res.target_name);
        setCurrentPhase(-0.18);
        syncUrlTarget(res.target_name);
        setHistory((prev) => {
          const filtered = prev.filter(
            (item) =>
              item.target_name.toLowerCase() !== res.target_name.toLowerCase()
          );
          return [res, ...filtered].slice(0, 8);
        });
        fetchHealth().then(setHealth).catch(() => {});
      } catch (err: any) {
        setError(
          err?.message ||
            "Could not complete target analysis. Please try another Kepler/TESS ID or preset."
        );
      } finally {
        setLoading(false);
      }
    },
    [syncUrlTarget]
  );

  const runUpload = useCallback(async (file: File, stellarRadiusSun: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await uploadLightCurve(file, stellarRadiusSun);
      setData(res);
      setQuery(res.display_name);
      setCurrentPhase(-0.18);
      setHistory((prev) => [res, ...prev].slice(0, 8));
    } catch (err: any) {
      setError(err?.message || "Failed to analyze uploaded light-curve file.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Load health & presets in background; only fetch if URL specifies a non-default target
  useEffect(() => {
    fetchHealth().then(setHealth).catch(() => {});
    fetchPresets()
      .then((list) => {
        if (list.length) setPresets(list);
      })
      .catch(() => {});

    const params = new URLSearchParams(window.location.search);
    const initial = params.get("target")?.trim();
    if (initial && initial.toLowerCase() !== "kepler-10") {
      setQuery(initial);
      runAnalysis(initial, false);
    }
  }, [runAnalysis]);

  // Smooth ~30 fps orbital simulator synced to phase-folded plot (zero Plotly relayout overhead!)
  useEffect(() => {
    if (!playing || !data) {
      lastFrameRef.current = null;
      return;
    }

    let rafId = 0;
    const tick = (ts: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = ts;
      }
      if (ts - lastEmitRef.current >= 32) {
        const dt = Math.min(0.08, (ts - lastFrameRef.current) / 1000);
        lastFrameRef.current = ts;
        lastEmitRef.current = ts;

        setCurrentPhase((prev) => {
          const nearTransit = Math.abs(prev) < Math.max(data.duration_phase, 0.08);
          const baseRate = nearTransit ? 0.055 : 0.14;
          let next = prev + dt * baseRate * speed;
          if (next > 0.5) next = -0.5;
          return next;
        });
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, speed, data]);

  return (
    <main className="relative min-h-screen px-4 py-6 sm:px-6 lg:px-8">
      <StarfieldBackdrop />

      <div className="mx-auto max-w-[1440px] space-y-6">
        <HeaderSearch
          query={query}
          onQueryChange={setQuery}
          onAnalyze={runAnalysis}
          onUpload={runUpload}
          presets={presets}
          loading={loading}
          health={health}
          activeTarget={data?.target_name ?? null}
        />

        {/* Error Alert Banner */}
        {error && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-rose-300">
                Telemetry Pipeline Notice
              </p>
              <p className="mt-1 text-xs text-rose-100/90">{error}</p>
            </div>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && !data && (
          <div className="space-y-4">
            <div className="obs-panel flex flex-col items-center justify-center gap-4 py-14 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-cyan-400" />
              <div className="space-y-1">
                <p className="font-display text-base font-medium text-white">
                  Analyzing NASA photometry for {query}...
                </p>
                <p className="font-mono text-xs text-slate-400">
                  Detrending flux · BLS periodogram · Phase-folding · 1D-CNN inference
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="obs-panel h-24 animate-pulse bg-space-900/50"
                />
              ))}
            </div>
          </div>
        )}

        {/* Empty Fallback */}
        {!loading && !data && !error && (
          <div className="obs-panel flex flex-col items-center justify-center gap-3 py-20 text-center">
            <Telescope className="h-10 w-10 text-cyan-400/70" />
            <p className="font-display text-base text-white">
              Select a preset star or search any Kepler / TESS target
            </p>
          </div>
        )}

        {/* Main Observatory Workspace */}
        {data && (
          <div
            className={`space-y-6 transition-opacity duration-300 ${
              loading ? "opacity-65" : "opacity-100"
            }`}
          >
            <MemoTelemetry data={data} />

            {/* Synchronized Orbital Simulator + Phase-Folded Transit Dip */}
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              <div className="xl:col-span-5">
                <OrbitalSimulator
                  data={data}
                  currentPhase={currentPhase}
                  onPhaseChange={(p) => setCurrentPhase(p)}
                  playing={playing}
                  onTogglePlay={() => setPlaying((v) => !v)}
                  speed={speed}
                  onSpeedChange={setSpeed}
                />
              </div>
              <div className="xl:col-span-7">
                <PhaseFoldedChart data={data} currentPhase={currentPhase} />
              </div>
            </div>

            {/* Full-Width Raw vs. Flattened Light Curve */}
            <MemoLightCurveChart data={data} />

            {/* BLS Periodogram + Relative Planet Size Comparison */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <MemoBlsChart data={data} />
              </div>
              <div className="lg:col-span-5">
                <MemoSizeComparison data={data} />
              </div>
            </div>

            {/* Equations & NASA TAP Ground Truth */}
            <MemoPhysicsBreakdown data={data} />

            {/* Quick-switch Session History */}
            <MemoHistory
              history={history}
              activeTarget={data.target_name}
              onSelect={(item) => {
                setData(item);
                setQuery(item.target_name);
                syncUrlTarget(item.target_name);
                setCurrentPhase(-0.18);
              }}
            />
          </div>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 pt-4 font-mono text-[10px] text-slate-500">
          <span>
            ExoLens · Open photometry via NASA MAST &amp; NASA Exoplanet Archive TAP API
          </span>
          <span>Transit detection · BLS periodograms · 1D-CNN inference</span>
        </footer>
      </div>
    </main>
  );
}
