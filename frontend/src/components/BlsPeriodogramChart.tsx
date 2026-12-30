"use client";

import React, { useEffect, useRef, useState } from "react";
import type { AnalysisResult } from "@/lib/types";

interface BlsPeriodogramChartProps {
  data: AnalysisResult;
}

export function BlsPeriodogramChart({ data }: BlsPeriodogramChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const periods = data.bls_periods || [];
  const powers = data.bls_powers || [];
  const hasData = periods.length > 1 && powers.length === periods.length;

  useEffect(() => {
    if (!hasData) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 560;
    const h = canvas.clientHeight || 235;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const pad = { l: 58, r: 16, t: 24, b: 38 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;

    const xMin = periods[0];
    const xMax = periods[periods.length - 1];
    const maxPow = Math.max(...powers, 1e-6);
    const yMax = maxPow * 1.24;

    const xToPx = (x: number) => pad.l + ((x - xMin) / Math.max(xMax - xMin, 1e-6)) * pw;
    const yToPx = (y: number) => pad.t + (1 - y / yMax) * ph;

    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    for (let i = 0; i <= 3; i++) {
      const yv = (i / 3) * yMax;
      const py = yToPx(yv);
      ctx.strokeStyle = "rgba(51, 65, 85, 0.38)";
      ctx.beginPath();
      ctx.moveTo(pad.l, py);
      ctx.lineTo(w - pad.r, py);
      ctx.stroke();
      ctx.fillStyle = "#94a3b8";
      ctx.textAlign = "right";
      ctx.fillText(yv.toFixed(yv < 0.01 ? 4 : 3), pad.l - 6, py + 4);
    }

    for (let i = 0; i <= 4; i++) {
      const xv = xMin + (i / 4) * (xMax - xMin);
      const px = xToPx(xv);
      ctx.strokeStyle = "rgba(51, 65, 85, 0.28)";
      ctx.beginPath();
      ctx.moveTo(px, pad.t);
      ctx.lineTo(px, h - pad.b);
      ctx.stroke();
      ctx.fillStyle = "#94a3b8";
      ctx.textAlign = "center";
      ctx.fillText(xv.toFixed(xv >= 10 ? 1 : 2), px, h - pad.b + 16);
    }

    ctx.fillStyle = "#64748b";
    ctx.textAlign = "center";
    ctx.fillText("Trial Orbital Period (days)", pad.l + pw / 2, h - 6);

    // Area fill under BLS spectrum
    ctx.beginPath();
    ctx.moveTo(xToPx(periods[0]), yToPx(0));
    for (let i = 0; i < periods.length; i++) {
      ctx.lineTo(xToPx(periods[i]), yToPx(powers[i]));
    }
    ctx.lineTo(xToPx(periods[periods.length - 1]), yToPx(0));
    ctx.closePath();
    ctx.fillStyle = "rgba(34, 211, 238, 0.12)";
    ctx.fill();

    // BLS power line
    ctx.strokeStyle = "#22d3ee";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < periods.length; i++) {
      const px = xToPx(periods[i]);
      const py = yToPx(powers[i]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Peak marker line + dot
    const peakX = xToPx(data.orbital_period);
    ctx.save();
    ctx.strokeStyle = "rgba(245, 158, 11, 0.55)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(peakX, pad.t);
    ctx.lineTo(peakX, h - pad.b);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.arc(peakX, yToPx(maxPow), 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = "#fbbf24";
    ctx.fillText(
      `Peak: ${data.orbital_period.toFixed(data.orbital_period >= 10 ? 2 : 4)} d`,
      Math.min(w - 50, Math.max(pad.l + 44, peakX)),
      Math.max(13, yToPx(maxPow) - 8)
    );

    if (hoverIdx !== null && periods[hoverIdx] !== undefined) {
      const hx = xToPx(periods[hoverIdx]);
      const hy = yToPx(powers[hoverIdx]);
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(hx, hy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }, [data, hasData, periods, powers, hoverIdx]);

  return (
    <div className="obs-panel flex h-full flex-col p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-white">
            BLS Periodogram Spectrum
          </h3>
          <p className="text-[11px] text-slate-400">
            Box Least Squares power peak isolating the dominant transit period
          </p>
        </div>
        <span className="rounded-md border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 font-mono text-[10px] text-amber-300">
          {data.period_source}
        </span>
      </div>

      {hasData ? (
        <div className="relative overflow-hidden rounded-xl border border-slate-800/80 bg-space-950/75">
          <canvas
            ref={canvasRef}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const frac = (e.clientX - rect.left - 58) / Math.max(rect.width - 74, 1);
              const idx = Math.round(Math.max(0, Math.min(1, frac)) * (periods.length - 1));
              setHoverIdx(idx);
            }}
            onMouseLeave={() => setHoverIdx(null)}
            className="block h-[235px] w-full cursor-crosshair"
            aria-label="Box Least Squares orbital periodogram chart"
          />
          {hoverIdx !== null && (
            <div className="pointer-events-none absolute right-3 top-3 rounded-lg border border-slate-700/70 bg-space-900/95 px-2.5 py-1 font-mono text-[11px] text-slate-200 shadow-lg">
              P={periods[hoverIdx].toFixed(3)} d · Power {powers[hoverIdx].toFixed(5)}
            </div>
          )}
        </div>
      ) : (
        <div className="obs-panel-subtle flex h-[235px] items-center justify-center font-mono text-xs text-slate-500">
          Periodogram spectrum unavailable for this target.
        </div>
      )}
    </div>
  );
}
