"use client";

import React from "react";
import { Database, Sigma } from "lucide-react";
import type { AnalysisResult } from "@/lib/types";

interface PhysicsBreakdownProps {
  data: AnalysisResult;
}

export function PhysicsBreakdown({ data }: PhysicsBreakdownProps) {
  const nasa = data.nasa_metadata;
  const rpRatioSq = data.rp_over_rs * data.rp_over_rs;

  const fpFlags = nasa?.fp_flags
    ? Object.entries(nasa.fp_flags).filter(([, v]) => v)
    : [];

  return (
    <section
      className="grid grid-cols-1 gap-4 lg:grid-cols-2"
      aria-label="Astrophysics Equations and NASA Ground Truth"
    >
      {/* Physics & Math Engine Panel */}
      <div className="obs-panel space-y-4 p-5">
        <div className="flex items-center gap-2">
          <Sigma className="h-4 w-4 text-cyan-400" />
          <h3 className="font-display text-sm font-semibold text-white">
            Transit Physics &amp; SNR Derivation
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* Equation 1: Transit Depth */}
          <div className="obs-panel-subtle space-y-2 p-3.5">
            <div className="telemetry-label">Transit Depth Relation</div>
            <div className="rounded-lg bg-space-950/90 px-3 py-2 font-mono text-xs text-cyan-200">
              ΔF / F ≈ (R<sub>p</sub> / R<sub>★</sub>)²
            </div>
            <div className="space-y-0.5 font-mono text-[11px] text-slate-300">
              <div>
                ΔF / F = <span className="text-white">{data.transit_depth.toFixed(6)}</span>{" "}
                <span className="text-slate-500">({data.transit_depth_ppm.toFixed(0)} ppm)</span>
              </div>
              <div>
                R<sub>p</sub> / R<sub>★</sub> = √ΔF/F ={" "}
                <span className="text-cyan-300">{data.rp_over_rs.toFixed(5)}</span>
              </div>
              <div>
                (R<sub>p</sub> / R<sub>★</sub>)² ={" "}
                <span className="text-slate-200">{rpRatioSq.toFixed(6)}</span>
              </div>
              <div>
                R<sub>p</sub> = {data.stellar_radius_sun.toFixed(2)} R☉ ×{" "}
                {data.rp_over_rs.toFixed(4)} ={" "}
                <strong className="text-cyan-200">
                  {data.estimated_planet_radius_earth.toFixed(2)} R⊕
                </strong>
              </div>
            </div>
          </div>

          {/* Equation 2: Signal-to-Noise Ratio */}
          <div className="obs-panel-subtle space-y-2 p-3.5">
            <div className="telemetry-label">Detection SNR</div>
            <div className="rounded-lg bg-space-950/90 px-3 py-2 font-mono text-xs text-amber-200">
              SNR = (δ / σ) · √N<sub>transit</sub>
            </div>
            <div className="space-y-0.5 font-mono text-[11px] text-slate-300">
              <div>
                δ = <span className="text-white">{data.transit_depth_ppm.toFixed(0)} ppm</span>
              </div>
              <div>
                σ = <span className="text-white">{data.noise_sigma_ppm.toFixed(0)} ppm</span>{" "}
                <span className="text-slate-500">(out-of-transit MAD)</span>
              </div>
              <div>
                N<sub>transit</sub> ={" "}
                <span className="text-white">{data.n_transit_points}</span> cadences
              </div>
              <div>
                SNR ={" "}
                <strong className="text-amber-300">
                  {data.snr.toFixed(2)} σ
                </strong>{" "}
                <span className="text-slate-500">(Kepler gate ≥ 7.1σ)</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3 font-mono text-[10px] text-slate-400">
          <span>Period solver: {data.period_source}</span>
          <span>BLS power: {data.bls_power.toFixed(4)}</span>
          <span>Duration: {data.transit_duration_hours.toFixed(2)} hrs</span>
          <span>t₀: {data.transit_epoch_t0.toFixed(3)} d</span>
        </div>
      </div>

      {/* NASA Exoplanet Archive Ground Truth Panel */}
      <div className="obs-panel space-y-4 p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-amber-400" />
            <h3 className="font-display text-sm font-semibold text-white">
              NASA Exoplanet Archive (TAP API)
            </h3>
          </div>
          {nasa && (
            <span className="font-mono text-[10px] text-slate-400">
              {nasa.source.includes("KOI") ? "KOI cumulative" : "pscomppars"}
            </span>
          )}
        </div>

        {nasa ? (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-xl border border-slate-800/80">
              <table className="w-full text-left font-mono text-xs">
                <thead className="bg-space-850/90 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-3.5 py-2">Parameter</th>
                    <th className="px-3.5 py-2 text-cyan-300">ExoLens</th>
                    <th className="px-3.5 py-2 text-amber-300">NASA Ref</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 bg-space-950/60 text-slate-200">
                  <tr>
                    <td className="px-3.5 py-2 text-slate-400">Disposition</td>
                    <td className="px-3.5 py-2">{data.ml_verdict}</td>
                    <td className="px-3.5 py-2 font-semibold">
                      {nasa.disposition}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3.5 py-2 text-slate-400">Orbital Period</td>
                    <td className="px-3.5 py-2">{data.orbital_period.toFixed(4)} d</td>
                    <td className="px-3.5 py-2">
                      {nasa.orbital_period_days
                        ? `${nasa.orbital_period_days.toFixed(4)} d`
                        : "—"}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3.5 py-2 text-slate-400">Planet Radius</td>
                    <td className="px-3.5 py-2">
                      {data.estimated_planet_radius_earth.toFixed(2)} R⊕
                    </td>
                    <td className="px-3.5 py-2">
                      {nasa.planet_radius_earth
                        ? `${nasa.planet_radius_earth.toFixed(2)} R⊕`
                        : "—"}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3.5 py-2 text-slate-400">Host Star R★ / Teff</td>
                    <td className="px-3.5 py-2">{data.stellar_radius_sun.toFixed(2)} R☉</td>
                    <td className="px-3.5 py-2">
                      {nasa.stellar_teff_k ? `${Math.round(nasa.stellar_teff_k)} K` : "—"}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3.5 py-2 text-slate-400">Eq. Temp (Teq)</td>
                    <td className="px-3.5 py-2">—</td>
                    <td className="px-3.5 py-2">
                      {nasa.equilibrium_temp_k
                        ? `${Math.round(nasa.equilibrium_temp_k)} K`
                        : "—"}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {fpFlags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                <span className="text-rose-300">KOI False-Positive Flags:</span>
                {fpFlags.map(([flag]) => (
                  <span
                    key={flag}
                    className="rounded border border-rose-400/35 bg-rose-500/15 px-2 py-0.5 text-rose-200"
                  >
                    {flag.replace(/_/g, " ")}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="obs-panel-subtle flex h-[170px] flex-col items-center justify-center p-6 text-center">
            <p className="font-mono text-xs text-slate-300">
              No NASA Exoplanet Archive match for this target.
            </p>
            <p className="mt-1.5 max-w-sm text-[11px] text-slate-500">
              For custom uploaded light curves or uncataloged stars, ExoLens runs
              pure BLS period finding + PyTorch 1D-CNN inference using your specified
              stellar radius (R★ = {data.stellar_radius_sun.toFixed(2)} R☉).
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
