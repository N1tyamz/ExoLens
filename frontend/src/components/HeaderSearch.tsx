"use client";

import React, { useRef, useState } from "react";
import {
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import type { HealthResponse, PresetTarget } from "@/lib/types";

interface HeaderSearchProps {
  query: string;
  onQueryChange: (val: string) => void;
  onAnalyze: (targetName: string, forceRefresh?: boolean) => void;
  onUpload: (file: File, stellarRadiusSun: number) => void;
  presets: PresetTarget[];
  loading: boolean;
  health: HealthResponse | null;
  activeTarget: string | null;
}

export function HeaderSearch({
  query,
  onQueryChange,
  onAnalyze,
  onUpload,
  presets,
  loading,
  health,
  activeTarget,
}: HeaderSearchProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [stellarRadius, setStellarRadius] = useState("1.0");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || loading) return;
    onAnalyze(trimmed, false);
  };

  const handleUploadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || loading) return;
    const radius = parseFloat(stellarRadius) || 1.0;
    onUpload(selectedFile, radius);
    setUploadOpen(false);
    setSelectedFile(null);
  };

  const auc = health?.model?.metrics?.val_roc_auc;

  return (
    <header className="space-y-5">
      {/* Top Observatory Navigation Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div className="flex items-center gap-3.5">
          {/* Minimalist aperture / transit logo mark */}
          <div className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/30 bg-space-900 shadow-cyanSoft">
            <svg viewBox="0 0 36 36" className="h-6 w-6" aria-hidden="true">
              <circle
                cx="18"
                cy="18"
                r="10"
                fill="none"
                stroke="#f59e0b"
                strokeWidth="2.2"
              />
              <circle cx="18" cy="18" r="7.2" fill="#f59e0b" fillOpacity="0.28" />
              <line
                x1="2"
                y1="18"
                x2="34"
                y2="18"
                stroke="#22d3ee"
                strokeWidth="1.2"
                strokeOpacity="0.55"
              />
              <circle cx="22.5" cy="18" r="3.4" fill="#02060f" stroke="#22d3ee" strokeWidth="1.4" />
            </svg>
          </div>
          <div>
            <div className="flex items-baseline gap-2.5">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
                ExoLens
              </h1>
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-300/90">
                Kepler · TESS · 1D-CNN
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Real NASA MAST photometry, BLS periodograms, and neural transit detection
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {health && (
            <div className="obs-panel-subtle flex items-center gap-3 px-3 py-1.5 font-mono text-[11px] text-slate-300">
              <span className="flex items-center gap-1.5 text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                ONLINE
              </span>
              <span className="h-3 w-px bg-slate-700/80" />
              <span className="text-slate-400">
                CNN AUC{" "}
                <strong className="text-cyan-300">
                  {auc ? auc.toFixed(3) : "—"}
                </strong>
              </span>
              <span className="hidden h-3 w-px bg-slate-700/80 sm:inline-block" />
              <span className="hidden text-slate-400 sm:inline">
                CACHE{" "}
                <strong className="text-slate-200">
                  {health.cached_targets}
                </strong>
              </span>
            </div>
          )}

          <button
            id="upload-lightcurve-btn"
            type="button"
            onClick={() => setUploadOpen((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700/70 bg-space-850 px-3.5 py-2 font-mono text-xs text-slate-200 transition hover:border-cyan-400/50 hover:text-cyan-200"
          >
            <Upload className="h-3.5 w-3.5 text-cyan-400" />
            Upload CSV / FITS
          </button>
        </div>
      </div>

      {/* Collapsible Upload Drawer */}
      {uploadOpen && (
        <form
          onSubmit={handleUploadSubmit}
          className="obs-panel flex flex-wrap items-end justify-between gap-4 border-cyan-500/25 p-4"
        >
          <div className="flex-1 min-w-[220px] space-y-1.5">
            <label className="telemetry-label block">
              Custom Light-Curve File (.csv, .tsv, .fits)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.tsv,.txt,.fits,.fit"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-500/15 file:px-3 file:py-1.5 file:font-mono file:text-xs file:text-cyan-300 hover:file:bg-cyan-500/25"
            />
            <p className="text-[11px] text-slate-500">
              Expects columns like <code className="text-slate-400">time</code> and{" "}
              <code className="text-slate-400">flux</code> (or{" "}
              <code className="text-slate-400">PDCSAP_FLUX</code> in Kepler/TESS FITS).
            </p>
          </div>

          <div className="w-40 space-y-1.5">
            <label
              htmlFor="stellar-radius-input"
              className="telemetry-label block"
            >
              Host R★ (R☉)
            </label>
            <input
              id="stellar-radius-input"
              type="number"
              step="0.01"
              min="0.05"
              max="50"
              value={stellarRadius}
              onChange={(e) => setStellarRadius(e.target.value)}
              className="w-full rounded-lg border border-slate-700/70 bg-space-950 px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-400/60 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={!selectedFile || loading}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-400 px-4 py-2 font-mono text-xs font-semibold text-space-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Run Inference
            </button>
            <button
              type="button"
              onClick={() => setUploadOpen(false)}
              className="rounded-lg border border-slate-700/60 p-2 text-slate-400 hover:text-white"
              aria-label="Close upload drawer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </form>
      )}

      {/* Search Bar & One-Click Presets */}
      <div className="space-y-3">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-cyan-400/80" />
            <input
              id="target-search-input"
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Search star or Kepler/TESS ID (e.g. Kepler-10, KIC 11904151, Kepler-452, TRAPPIST-1)..."
              className="w-full rounded-xl border border-slate-700/70 bg-space-900/90 py-3 pl-11 pr-4 font-mono text-sm text-slate-100 placeholder:text-slate-500 shadow-inner transition focus:border-cyan-400/70 focus:outline-none focus:ring-2 focus:ring-cyan-400/20"
            />
          </div>

          <div className="flex gap-2">
            <button
              id="analyze-target-btn"
              type="submit"
              disabled={loading || !query.trim()}
              className="inline-flex min-w-[146px] items-center justify-center gap-2 rounded-xl bg-cyan-400 px-5 py-3 font-mono text-xs font-semibold uppercase tracking-wider text-space-950 shadow-cyanSoft transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Scanning...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Analyze Target
                </>
              )}
            </button>

            {activeTarget && (
              <button
                type="button"
                disabled={loading}
                onClick={() => onAnalyze(activeTarget, true)}
                title="Re-fetch fresh NASA MAST photometry (bypass cache)"
                className="inline-flex items-center justify-center rounded-xl border border-slate-700/70 bg-space-850 px-3 text-slate-400 transition hover:border-amber-400/50 hover:text-amber-300 disabled:opacity-40"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            )}
          </div>
        </form>

        {/* Presets Row */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="telemetry-label mr-1">Presets:</span>
          {presets.map((preset) => {
            const isActive =
              activeTarget?.toLowerCase() === preset.query.toLowerCase();
            const isFP = preset.tag.includes("FALSE");
            return (
              <button
                key={preset.id}
                type="button"
                disabled={loading}
                onClick={() => {
                  onQueryChange(preset.query);
                  onAnalyze(preset.query, false);
                }}
                className={`group flex items-center gap-2 rounded-lg border px-3 py-1.5 text-left transition ${
                  isActive
                    ? isFP
                      ? "border-rose-400/60 bg-rose-500/15 text-rose-100"
                      : "border-cyan-400/60 bg-cyan-400/12 text-cyan-100"
                    : "border-slate-700/50 bg-space-900/65 text-slate-300 hover:border-slate-500/70 hover:text-white"
                }`}
              >
                <span className="font-mono text-xs font-medium">
                  {preset.label}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider ${
                    isFP
                      ? "bg-rose-500/20 text-rose-300"
                      : "bg-emerald-500/15 text-emerald-300"
                  }`}
                >
                  {isFP ? "FP" : "CONF"}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
