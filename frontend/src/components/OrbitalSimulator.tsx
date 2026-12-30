"use client";

import React, { useEffect, useRef } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import type { AnalysisResult } from "@/lib/types";

interface OrbitalSimulatorProps {
  data: AnalysisResult;
  currentPhase: number;
  onPhaseChange: (phase: number) => void;
  playing: boolean;
  onTogglePlay: () => void;
  speed: number;
  onSpeedChange: (speed: number) => void;
}

/**
 * Interpolate normalized folded flux at an arbitrary phase in [-0.5, 0.5].
 */
function sampleFoldedFlux(data: AnalysisResult, phase: number): number {
  const ps = data.phase;
  const fs = data.folded_flux;
  if (!ps.length || !fs.length) return 1.0;
  if (phase <= ps[0]) return fs[0];
  if (phase >= ps[ps.length - 1]) return fs[fs.length - 1];

  // Binary search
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

export function OrbitalSimulator({
  data,
  currentPhase,
  onPhaseChange,
  playing,
  onTogglePlay,
  speed,
  onSpeedChange,
}: OrbitalSimulatorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const currentFlux = sampleFoldedFlux(data, currentPhase);
  const fluxDropPpm = Math.max(0, (1.0 - currentFlux) * 1e6);
  const inTransit = Math.abs(currentPhase) <= Math.max(data.duration_phase * 0.6, 0.025);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 380;
    const height = canvas.clientHeight || 270;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const cx = width * 0.5;
    const cy = height * 0.52;
    const starR = Math.min(width, height) * 0.27;

    // Slight dimming factor scaled visually so even rocky planets show a subtle glow response
    const normDip = data.transit_depth > 0
      ? Math.min(1, Math.max(0, (1.0 - currentFlux) / Math.max(data.transit_depth, 1e-4)))
      : 0;

    // Choose star color subtly from stellar effective temperature (T_eff)
    const teff = data.nasa_metadata?.stellar_teff_k ?? 5778;
    const starColorCore = teff > 6500 ? "#f0f9ff" : teff < 4300 ? "#ffedd5" : "#fefce8";
    const starColorMid = teff > 6500 ? "#7dd3fc" : teff < 4300 ? "#fb923c" : "#fbbf24";
    const starColorEdge = teff > 6500 ? "#0284c7" : teff < 4300 ? "#c2410c" : "#b45309";

    // Subtle background telemetry grid lines
    ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(16, cy);
    ctx.lineTo(width - 16, cy);
    ctx.stroke();

    // Dashed orbital ellipse plane (front/back inclination perspective)
    const orbitRx = Math.min(width * 0.43, starR * 2.75);
    const orbitRy = starR * 0.34;
    ctx.save();
    ctx.strokeStyle = "rgba(34, 211, 238, 0.22)";
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, orbitRx, orbitRy, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Angle along orbit: phase=0 is front-center (in transit!)
    const theta = currentPhase * Math.PI * 2;
    const px = cx + Math.sin(theta) * orbitRx;
    const py = cy + Math.cos(theta) * orbitRy * 0.22; // nearly edge-on transit geometry
    const isInFront = Math.cos(theta) >= 0;

    // Planet radius: proportional to sqrt(depth) = Rp/R★ with readable visual floor
    const rawPlanetR = starR * Math.max(data.rp_over_rs, 0.015);
    const planetR = Math.min(starR * 0.42, Math.max(rawPlanetR, 6.5));

    const drawPlanet = () => {
      ctx.save();
      // Subtle atmospheric cyan rim on silhouette when crossing the star
      const grad = ctx.createRadialGradient(
        px - planetR * 0.25,
        py - planetR * 0.25,
        planetR * 0.1,
        px,
        py,
        planetR
      );
      grad.addColorStop(0, isInFront ? "#0c1527" : "#1e293b");
      grad.addColorStop(1, "#02060f");

      ctx.beginPath();
      ctx.arc(px, py, planetR, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.lineWidth = inTransit ? 1.8 : 1.1;
      ctx.strokeStyle = inTransit
        ? "rgba(34, 211, 238, 0.9)"
        : "rgba(148, 163, 184, 0.45)";
      ctx.stroke();

      if (inTransit) {
        ctx.shadowColor = "rgba(34, 211, 238, 0.8)";
        ctx.shadowBlur = 12;
        ctx.stroke();
      }
      ctx.restore();
    };

    // If behind star, draw planet first
    if (!isInFront) {
      drawPlanet();
    }

    // Star outer corona glow (dims gently during transit)
    const coronaAlpha = 0.42 - normDip * 0.18;
    const corona = ctx.createRadialGradient(cx, cy, starR * 0.65, cx, cy, starR * 2.05);
    corona.addColorStop(0, teff > 6500 ? `rgba(125,211,252,${coronaAlpha})` : `rgba(251,191,36,${coronaAlpha})`);
    corona.addColorStop(0.5, `rgba(245,158,11,${coronaAlpha * 0.28})`);
    corona.addColorStop(1, "rgba(2,6,15,0)");
    ctx.fillStyle = corona;
    ctx.beginPath();
    ctx.arc(cx, cy, starR * 2.05, 0, Math.PI * 2);
    ctx.fill();

    // Limb-darkened stellar disc
    const starGrad = ctx.createRadialGradient(
      cx - starR * 0.12,
      cy - starR * 0.12,
      starR * 0.08,
      cx,
      cy,
      starR
    );
    starGrad.addColorStop(0, starColorCore);
    starGrad.addColorStop(0.68, starColorMid);
    starGrad.addColorStop(1, starColorEdge);

    ctx.beginPath();
    ctx.arc(cx, cy, starR, 0, Math.PI * 2);
    ctx.fillStyle = starGrad;
    ctx.fill();

    // Subtle transit chord highlight line
    ctx.save();
    ctx.strokeStyle = inTransit
      ? "rgba(34, 211, 238, 0.55)"
      : "rgba(34, 211, 238, 0.14)";
    ctx.lineWidth = inTransit ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(cx - orbitRx, cy + orbitRy * 0.22);
    ctx.lineTo(cx + orbitRx, cy + orbitRy * 0.22);
    ctx.stroke();
    ctx.restore();

    // If in front of star, draw transiting silhouette on top
    if (isInFront) {
      drawPlanet();
    }

    // Minimal corner HUD labels inside canvas
    ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillStyle = "rgba(148, 163, 184, 0.8)";
    ctx.textAlign = "left";
    ctx.fillText(`R★ ${data.stellar_radius_sun.toFixed(2)} R☉  ·  Teff ${Math.round(teff)} K`, 14, 22);

    ctx.textAlign = "right";
    ctx.fillStyle = inTransit ? "#22d3ee" : "rgba(148, 163, 184, 0.7)";
    ctx.fillText(inTransit ? "● IN TRANSIT" : "○ OUT OF TRANSIT", width - 14, 22);

    // Live brightness bar across bottom of canvas
    const barW = width - 28;
    const barY = height - 18;
    ctx.fillStyle = "rgba(30, 41, 59, 0.7)";
    ctx.fillRect(14, barY, barW, 4);
    const brightFrac = Math.max(0.08, Math.min(1, 1 - normDip * 0.65));
    ctx.fillStyle = inTransit ? "#22d3ee" : "#f59e0b";
    ctx.fillRect(14, barY, barW * brightFrac, 4);

    ctx.restore();
  }, [data, currentPhase, currentFlux, inTransit]);

  return (
    <div className="obs-panel flex h-full flex-col justify-between p-4">
      <div className="flex items-center justify-between gap-2 pb-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-white">
            Live Orbital Transit Simulator
          </h3>
          <p className="text-[11px] text-slate-400">
            Synced to phase-folded light curve (planet scaled for visibility)
          </p>
        </div>
        <span
          className={`rounded-md border px-2 py-0.5 font-mono text-[10px] ${
            inTransit
              ? "border-cyan-400/45 bg-cyan-400/15 text-cyan-300"
              : "border-slate-700/60 bg-space-850 text-slate-400"
          }`}
        >
          φ = {currentPhase >= 0 ? "+" : ""}
          {currentPhase.toFixed(3)}
        </span>
      </div>

      {/* Canvas Viewport */}
      <div className="relative overflow-hidden rounded-xl border border-slate-800/80 bg-space-950/90">
        <canvas
          ref={canvasRef}
          className="h-[250px] w-full block"
          aria-label="Animated 2D exoplanet orbital transit across host star"
        />
      </div>

      {/* Live Flux Readout & Controls */}
      <div className="mt-3 space-y-3">
        <div className="flex items-center justify-between font-mono text-[11px]">
          <span className="text-slate-400">
            Rel. Flux:{" "}
            <strong className={inTransit ? "text-cyan-300" : "text-amber-300"}>
              {currentFlux.toFixed(6)}
            </strong>
          </span>
          <span className="text-slate-400">
            ΔF:{" "}
            <strong className="text-slate-200">
              {fluxDropPpm.toFixed(0)} ppm
            </strong>
          </span>
        </div>

        <input
          type="range"
          min={-0.5}
          max={0.5}
          step={0.002}
          value={currentPhase}
          onChange={(e) => onPhaseChange(parseFloat(e.target.value))}
          className="phase-slider w-full"
          aria-label="Scrub orbital phase"
        />

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              id="toggle-orbit-play"
              type="button"
              onClick={onTogglePlay}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-400/12 px-3 py-1.5 font-mono text-[11px] font-medium text-cyan-200 transition hover:bg-cyan-400/20"
            >
              {playing ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Play
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onPhaseChange(-0.18)}
              className="inline-flex items-center justify-center rounded-lg border border-slate-700/70 bg-space-850 p-1.5 text-slate-400 transition hover:text-white"
              title="Jump just before ingress"
              aria-label="Reset phase before ingress"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-space-950 p-0.5 font-mono text-[10px]">
            {[0.5, 1, 2].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onSpeedChange(s)}
                className={`rounded px-2 py-1 transition ${
                  speed === s
                    ? "bg-slate-700/80 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {s}×
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
