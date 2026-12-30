"use client";

import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Link2,
  Orbit,
  Radio,
  ShieldAlert,
} from "lucide-react";
import type { AnalysisResult } from "@/lib/types";

interface TelemetryDashboardProps {
  data: AnalysisResult;
}

export function TelemetryDashboard({ data }: TelemetryDashboardProps) {
  const [copied, setCopied] = useState(false);
  const isConfirmed = data.nasa_metadata?.disposition === "CONFIRMED";
  const isFalsePositive = data.nasa_metadata?.disposition === "FALSE POSITIVE";
  const isDetected = data.ml_verdict === "TRANSIT DETECTED";
  const isReview = data.ml_verdict === "CANDIDATE / REVIEW";

  const conf = Math.min(100, Math.max(0, data.ml_confidence_score));
  const circumference = 2 * Math.PI * 26;
  const dashOffset = circumference * (1 - conf / 100);

  const verdictColor = isDetected
    ? "text-emerald-300"
    : isReview
    ? "text-amber-300"
    : "text-rose-300";

  const gaugeStroke = isDetected
    ? "#34d399"
    : isReview
    ? "#f59e0b"
    : "#f43f5e";

  const nasaRadius = data.nasa_metadata?.planet_radius_earth;
  const depthPct = data.transit_depth * 100;

  const handleShare = () => {
    const url = `${window.location.origin}${window.location.pathname}?target=${encodeURIComponent(data.target_name)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section className="space-y-4" aria-label="Telemetry Summary">
      {/* Target Banner Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-white">
            {data.display_name}
          </h2>
          {data.nasa_metadata && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider ${
                isConfirmed
                  ? "border-emerald-400/35 bg-emerald-500/12 text-emerald-300"
                  : isFalsePositive
                  ? "border-rose-400/35 bg-rose-500/12 text-rose-300"
                  : "border-amber-400/35 bg-amber-500/12 text-amber-300"
              }`}
            >
              {isConfirmed ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <AlertTriangle className="h-3 w-3" />
              )}
              NASA: {data.nasa_metadata.disposition}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/70 bg-space-850 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-300">
            <Radio className="h-3 w-3 text-cyan-400" />
            {data.lightcurve_meta.mission} · {data.lightcurve_meta.segment_label}
          </span>
          <span
            className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider ${
              data.cache_hit
                ? "border-cyan-400/30 bg-cyan-400/10 text-cyan-300"
                : "border-amber-400/30 bg-amber-400/10 text-amber-300"
            }`}
          >
            {data.cache_hit ? "Cached" : "Live Query"}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <p className="font-mono text-[11px] text-slate-400">
            {data.total_points.toLocaleString()} cadences ·{" "}
            {data.baseline_days.toFixed(1)} d baseline
          </p>
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/70 bg-space-850 px-2.5 py-1 font-mono text-[10px] text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-200"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Link2 className="h-3 w-3 text-cyan-400" />
                Share
              </>
            )}
          </button>
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {/* ML Verdict + Confidence Gauge */}
        <div className="obs-panel flex items-center gap-3.5 p-4 xl:col-span-2">
          <div className="relative h-16 w-16 shrink-0">
            <svg className="h-16 w-16 -rotate-90" viewBox="0 0 64 64">
              <circle
                cx="32"
                cy="32"
                r="26"
                fill="none"
                stroke="rgba(51,65,85,0.45)"
                strokeWidth="5"
              />
              <circle
                cx="32"
                cy="32"
                r="26"
                fill="none"
                stroke={gaugeStroke}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-all duration-700"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="telemetry-value text-sm font-semibold">
                {conf.toFixed(0)}%
              </span>
            </div>
          </div>

          <div className="min-w-0 space-y-1">
            <div className="telemetry-label flex items-center gap-1.5">
              {isDetected ? (
                <CheckCircle2 className="h-3 w-3 text-emerald-400" />
              ) : (
                <ShieldAlert className={`h-3 w-3 ${verdictColor}`} />
              )}
              1D-CNN Verdict
            </div>
            <div className={`font-display text-sm font-semibold leading-tight ${verdictColor}`}>
              {data.ml_verdict}
            </div>
            <div className="font-mono text-[11px] text-slate-400">
              p(transit) = {data.ml_probability.toFixed(4)}
            </div>
          </div>
        </div>

        {/* Planet Radius */}
        <div className="obs-panel flex flex-col justify-between p-4">
          <div className="telemetry-label flex items-center gap-1.5">
            <Orbit className="h-3 w-3 text-cyan-400" />
            Planet Radius
          </div>
          <div className="mt-2">
            <div className="telemetry-value text-2xl font-semibold text-cyan-200">
              {data.estimated_planet_radius_earth.toFixed(2)}
              <span className="ml-1 text-xs font-normal text-slate-400">R⊕</span>
            </div>
            <div className="mt-1 font-mono text-[10px] text-slate-400">
              {nasaRadius
                ? `NASA ref: ${nasaRadius.toFixed(2)} R⊕`
                : `R★ = ${data.stellar_radius_sun.toFixed(2)} R☉`}
            </div>
          </div>
        </div>

        {/* Transit Depth */}
        <div className="obs-panel flex flex-col justify-between p-4">
          <div className="telemetry-label">Transit Depth (ΔF/F)</div>
          <div className="mt-2">
            <div className="telemetry-value text-2xl font-semibold">
              {data.transit_depth_ppm >= 1000
                ? `${depthPct.toFixed(3)}%`
                : `${data.transit_depth_ppm.toFixed(0)}`}
              {data.transit_depth_ppm < 1000 && (
                <span className="ml-1 text-xs font-normal text-slate-400">ppm</span>
              )}
            </div>
            <div className="mt-1 font-mono text-[10px] text-slate-400">
              Rp/R★ = {data.rp_over_rs.toFixed(4)}
            </div>
          </div>
        </div>

        {/* SNR */}
        <div className="obs-panel flex flex-col justify-between p-4">
          <div className="telemetry-label flex items-center gap-1.5">
            <Activity className="h-3 w-3 text-amber-400" />
            Signal-to-Noise
          </div>
          <div className="mt-2">
            <div
              className={`telemetry-value text-2xl font-semibold ${
                data.snr >= 7.1
                  ? "text-emerald-300"
                  : data.snr >= 4
                  ? "text-amber-300"
                  : "text-slate-300"
              }`}
            >
              {data.snr.toFixed(1)}
              <span className="ml-1 text-xs font-normal text-slate-400">σ</span>
            </div>
            <div className="mt-1 font-mono text-[10px] text-slate-400">
              N = {data.n_transit_points} pts in transit
            </div>
          </div>
        </div>

        {/* Orbital Period & Morphology */}
        <div className="obs-panel flex flex-col justify-between p-4">
          <div className="telemetry-label flex items-center gap-1.5">
            <Clock className="h-3 w-3 text-cyan-400" />
            Orbital Period
          </div>
          <div className="mt-2">
            <div className="telemetry-value text-2xl font-semibold">
              {data.orbital_period >= 10
                ? data.orbital_period.toFixed(2)
                : data.orbital_period.toFixed(4)}
              <span className="ml-1 text-xs font-normal text-slate-400">d</span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-1 font-mono text-[10px]">
              <span className="truncate text-slate-400">{data.shape.shape_class}</span>
              {data.shape.secondary_eclipse_flag && (
                <span className="text-rose-400" title="Secondary eclipse detected near phase ±0.5">
                  2° DIP
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
