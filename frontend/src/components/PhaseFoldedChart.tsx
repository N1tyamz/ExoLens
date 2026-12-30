"use client";

import React, { useEffect, useRef, useState } from "react";
import type { AnalysisResult } from "@/lib/types";

interface PhaseFoldedChartProps {
  data: AnalysisResult;
  currentPhase: number;
}

function sampleFolded(data: AnalysisResult, phase: number): number {
  const ps = data.phase;
  const fs = data.folded_flux;
  if (!ps.length || !fs.length) return 1.0;
  if (phase <= ps[0]) return fs[0];
  if (phase >= ps[ps.length - 1]) return fs[fs.length - 1];
  let lo = 0;
  let hi = ps.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ps[mid] <= phase) lo = mid;
    else hi = mid;
  }
  const t = (phase - ps[lo]) / Math.max(ps[hi] - ps[lo], 1e-6);
  return fs[lo] * (1 - t) + fs[hi] * t;
}

export function PhaseFoldedChart({ data, currentPhase }: PhaseFoldedChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoverPhase, setHoverPhase] = useState<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 560;
    const h = canvas.clientHeight || 310;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const pad = { l: 64, r: 16, t: 22, b: 40 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;

    const allY = [...data.folded_flux, ...data.folded_flux_scatter];
    let yMin = Infinity;
    let yMax = -Infinity;
    for (let i = 0; i < allY.length; i++) {
      if (allY[i] < yMin) yMin = allY[i];
      if (allY[i] > yMax) yMax = allY[i];
    }
    const yPad = Math.max((yMax - yMin) * 0.14, 0.0001);
    yMin -= yPad;
    yMax += yPad;

    const xToPx = (x: number) => pad.l + (x + 0.5) * pw;
    const yToPx = (y: number) => pad.t + (1 - (y - yMin) / Math.max(yMax - yMin, 1e-8)) * ph;

    // Gridlines + axis ticks
    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    for (let i = 0; i <= 4; i++) {
      const yv = yMin + (i / 4) * (yMax - yMin);
      const py = yToPx(yv);
      ctx.strokeStyle = "rgba(51, 65, 85, 0.4)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.l, py);
      ctx.lineTo(w - pad.r, py);
      ctx.stroke();
      ctx.fillStyle = "#94a3b8";
      ctx.textAlign = "right";
      ctx.fillText(yv.toFixed(4), pad.l - 8, py + 4);
    }

    for (const xv of [-0.5, -0.25, 0, 0.25, 0.5]) {
      const px = xToPx(xv);
      ctx.strokeStyle = xv === 0 ? "rgba(34, 211, 238, 0.35)" : "rgba(51, 65, 85, 0.32)";
      ctx.beginPath();
      ctx.moveTo(px, pad.t);
      ctx.lineTo(px, h - pad.b);
      ctx.stroke();
      ctx.fillStyle = "#94a3b8";
      ctx.textAlign = "center";
      ctx.fillText(xv.toFixed(2), px, h - pad.b + 16);
    }

    ctx.fillStyle = "#64748b";
    ctx.textAlign = "center";
    ctx.fillText("Orbital Phase (φ = 0 centered on transit)", pad.l + pw / 2, h - 6);

    // Transit dip highlight window
    const halfDur = Math.max(data.duration_phase * 0.55, 0.015);
    ctx.fillStyle = "rgba(34, 211, 238, 0.08)";
    ctx.fillRect(xToPx(-halfDur), pad.t, xToPx(halfDur) - xToPx(-halfDur), ph);
    ctx.strokeStyle = "rgba(34, 211, 238, 0.28)";
    ctx.strokeRect(xToPx(-halfDur), pad.t, xToPx(halfDur) - xToPx(-halfDur), ph);

    // Folded scatter cadences
    ctx.fillStyle = "rgba(148, 163, 184, 0.34)";
    for (let i = 0; i < data.phase_scatter.length; i++) {
      ctx.beginPath();
      ctx.arc(xToPx(data.phase_scatter[i]), yToPx(data.folded_flux_scatter[i]), 1.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // BLS Box Model overlay
    ctx.save();
    ctx.strokeStyle = "rgba(245, 158, 11, 0.85)";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    for (let i = 0; i < data.phase.length; i++) {
      const px = xToPx(data.phase[i]);
      const py = yToPx(data.folded_model[i]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    // Binned 201-pt curve
    ctx.strokeStyle = "#22d3ee";
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    for (let i = 0; i < data.phase.length; i++) {
      const px = xToPx(data.phase[i]);
      const py = yToPx(data.folded_flux[i]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Live synchronized playhead (zero Plotly relayout cost!)
    const lpx = xToPx(currentPhase);
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lpx, pad.t);
    ctx.lineTo(lpx, h - pad.b);
    ctx.stroke();

    const fy = sampleFolded(data, currentPhase);
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.arc(lpx, yToPx(fy), 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#02060f";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Legend inline top-left
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "left";
    ctx.fillStyle = "#22d3ee";
    ctx.fillText("— Binned (201 pts)", pad.l + 4, 13);
    ctx.fillStyle = "#f59e0b";
    ctx.fillText("--- BLS Model", pad.l + 128, 13);
    ctx.fillStyle = "#94a3b8";
    ctx.fillText("● Cadences", pad.l + 224, 13);

    ctx.restore();
  }, [data, currentPhase]);

  const hoverFlux = hoverPhase !== null ? sampleFolded(data, hoverPhase) : null;

  return (
    <div className="obs-panel flex h-full flex-col p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-white">
            Phase-Folded Transit Dip
          </h3>
          <p className="text-[11px] text-slate-400">
            Exact 201-bin curve fed to 1D-CNN · morphology:{" "}
            <strong className="font-mono text-cyan-300">
              {data.shape.shape_class}
            </strong>{" "}
            (boxiness {data.shape.boxiness_ratio.toFixed(2)})
          </p>
        </div>
        <span className="font-mono text-[10px] text-amber-300">
          Amber line = live simulator phase
        </span>
      </div>

      <div className="relative flex-1 overflow-hidden rounded-xl border border-slate-800/80 bg-space-950/75">
        <canvas
          ref={canvasRef}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const frac = (e.clientX - rect.left - 64) / Math.max(rect.width - 80, 1);
            setHoverPhase(Math.max(-0.5, Math.min(0.5, frac - 0.5)));
          }}
          onMouseLeave={() => setHoverPhase(null)}
          className="block h-[310px] w-full cursor-crosshair"
          aria-label="Phase-folded light curve transit dip chart"
        />
        {hoverPhase !== null && hoverFlux !== null && (
          <div className="pointer-events-none absolute right-3 top-3 rounded-lg border border-slate-700/70 bg-space-900/95 px-2.5 py-1.5 font-mono text-[11px] text-slate-200 shadow-lg">
            φ = {hoverPhase.toFixed(4)} · Flux {hoverFlux.toFixed(6)}
          </div>
        )}
      </div>
    </div>
  );
}
