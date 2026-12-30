"use client";

import React, { useEffect, useRef, useState } from "react";
import type { AnalysisResult } from "@/lib/types";

interface LightCurveChartProps {
  data: AnalysisResult;
}

type ViewMode = "overlay" | "flattened" | "raw";

export function LightCurveChart({ data }: LightCurveChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<ViewMode>("overlay");
  const [zoom, setZoom] = useState<[number, number] | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const dragStartRef = useRef<number | null>(null);
  const [dragBox, setDragBox] = useState<[number, number] | null>(null);

  useEffect(() => {
    setZoom(null);
  }, [data.target_name]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 900;
    const h = canvas.clientHeight || 280;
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

    const tMin = zoom ? zoom[0] : data.time[0];
    const tMax = zoom ? zoom[1] : data.time[data.time.length - 1];

    const idxs: number[] = [];
    let yMin = Infinity;
    let yMax = -Infinity;
    for (let i = 0; i < data.time.length; i++) {
      if (data.time[i] >= tMin && data.time[i] <= tMax) {
        idxs.push(i);
        if (mode !== "flattened") {
          if (data.raw_flux[i] < yMin) yMin = data.raw_flux[i];
          if (data.raw_flux[i] > yMax) yMax = data.raw_flux[i];
        }
        if (mode !== "raw") {
          if (data.flux[i] < yMin) yMin = data.flux[i];
          if (data.flux[i] > yMax) yMax = data.flux[i];
        }
      }
    }
    if (!idxs.length) {
      ctx.restore();
      return;
    }
    const yPad = Math.max((yMax - yMin) * 0.14, 0.0001);
    yMin -= yPad;
    yMax += yPad;

    const xToPx = (x: number) => pad.l + ((x - tMin) / Math.max(tMax - tMin, 1e-6)) * pw;
    const yToPx = (y: number) => pad.t + (1 - (y - yMin) / Math.max(yMax - yMin, 1e-8)) * ph;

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

    for (let i = 0; i <= 5; i++) {
      const tv = tMin + (i / 5) * (tMax - tMin);
      const px = xToPx(tv);
      ctx.strokeStyle = "rgba(51, 65, 85, 0.3)";
      ctx.beginPath();
      ctx.moveTo(px, pad.t);
      ctx.lineTo(px, h - pad.b);
      ctx.stroke();
      ctx.fillStyle = "#94a3b8";
      ctx.textAlign = "center";
      ctx.fillText(tv.toFixed(1), px, h - pad.b + 16);
    }

    ctx.fillStyle = "#64748b";
    ctx.textAlign = "center";
    const xTitle = data.lightcurve_meta.mission.toUpperCase().includes("TESS")
      ? "Observation Time (BTJD days)"
      : "Observation Time (BKJD days)";
    ctx.fillText(xTitle, pad.l + pw / 2, h - 6);

    if (mode === "overlay" || mode === "raw") {
      ctx.strokeStyle = mode === "overlay" ? "rgba(245, 158, 11, 0.58)" : "#f59e0b";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      idxs.forEach((idx, k) => {
        const px = xToPx(data.time[idx]);
        const py = yToPx(data.raw_flux[idx]);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    if (mode === "overlay" || mode === "flattened") {
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      idxs.forEach((idx, k) => {
        const px = xToPx(data.time[idx]);
        const py = yToPx(data.flux[idx]);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    if (dragBox) {
      const x0 = Math.min(dragBox[0], dragBox[1]);
      const x1 = Math.max(dragBox[0], dragBox[1]);
      ctx.fillStyle = "rgba(34, 211, 238, 0.14)";
      ctx.fillRect(x0, pad.t, x1 - x0, ph);
    }

    if (hoverTime !== null && !dragBox) {
      let best = idxs[0];
      let bestD = Infinity;
      for (const i of idxs) {
        const d = Math.abs(data.time[i] - hoverTime);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      const px = xToPx(data.time[best]);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
      ctx.beginPath();
      ctx.moveTo(px, pad.t);
      ctx.lineTo(px, h - pad.b);
      ctx.stroke();
    }

    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "left";
    if (mode !== "flattened") {
      ctx.fillStyle = "#f59e0b";
      ctx.fillText("— Raw Flux", pad.l + 4, 13);
    }
    if (mode !== "raw") {
      ctx.fillStyle = "#22d3ee";
      ctx.fillText("— Flattened Flux", pad.l + (mode === "overlay" ? 86 : 4), 13);
    }

    ctx.restore();
  }, [data, mode, zoom, hoverTime, dragBox]);

  const pxToTime = (x: number, rect: DOMRect) => {
    const tMin = zoom ? zoom[0] : data.time[0];
    const tMax = zoom ? zoom[1] : data.time[data.time.length - 1];
    return tMin + ((x - 64) / Math.max(rect.width - 80, 1)) * (tMax - tMin);
  };

  let hoverReadout: { t: number; flat: number; raw: number } | null = null;
  if (hoverTime !== null && data.time.length) {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < data.time.length; i++) {
      const d = Math.abs(data.time[i] - hoverTime);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    hoverReadout = { t: data.time[best], flat: data.flux[best], raw: data.raw_flux[best] };
  }

  return (
    <section className="obs-panel p-4" aria-label="Raw versus flattened light curve">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-white">
            Raw vs. Flattened Light Curve
          </h3>
          <p className="text-[11px] text-slate-400">
            Drag to zoom into transits · double-click to reset view
            {zoom ? " (zoomed)" : ""}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {zoom && (
            <button
              type="button"
              onClick={() => setZoom(null)}
              className="rounded-md border border-slate-700/70 px-2.5 py-1 font-mono text-[10px] text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200"
            >
              Reset Zoom
            </button>
          )}
          <div className="flex items-center gap-1 rounded-lg border border-slate-700/60 bg-space-950 p-0.5 font-mono text-[11px]">
            {(
              [
                { id: "overlay", label: "Overlay" },
                { id: "flattened", label: "Flattened" },
                { id: "raw", label: "Raw" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setMode(item.id)}
                className={`rounded-md px-3 py-1 transition ${
                  mode === item.id
                    ? "bg-cyan-400/18 text-cyan-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-slate-800/80 bg-space-950/75">
        <canvas
          ref={canvasRef}
          onMouseDown={(e) => {
            const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
            dragStartRef.current = x;
            setDragBox([x, x]);
          }}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const x = e.clientX - rect.left;
            if (dragStartRef.current !== null) {
              setDragBox([dragStartRef.current, x]);
            } else {
              setHoverTime(pxToTime(x, rect));
            }
          }}
          onMouseUp={(e) => {
            if (dragStartRef.current !== null && dragBox) {
              const rect = e.currentTarget.getBoundingClientRect();
              if (Math.abs(dragBox[1] - dragBox[0]) > 18) {
                const t0 = pxToTime(Math.min(dragBox[0], dragBox[1]), rect);
                const t1 = pxToTime(Math.max(dragBox[0], dragBox[1]), rect);
                if (t1 > t0) setZoom([t0, t1]);
              }
            }
            dragStartRef.current = null;
            setDragBox(null);
          }}
          onMouseLeave={() => {
            setHoverTime(null);
            dragStartRef.current = null;
            setDragBox(null);
          }}
          onDoubleClick={() => setZoom(null)}
          className="block h-[280px] w-full cursor-crosshair"
          aria-label="Zoomable telescope light curve chart"
        />
        {hoverReadout && !dragBox && (
          <div className="pointer-events-none absolute right-3 top-3 rounded-lg border border-slate-700/70 bg-space-900/95 px-2.5 py-1.5 font-mono text-[11px] text-slate-200 shadow-lg">
            t={hoverReadout.t.toFixed(2)} d · Flat {hoverReadout.flat.toFixed(5)} · Raw {hoverReadout.raw.toFixed(5)}
          </div>
        )}
      </div>
    </section>
  );
}
