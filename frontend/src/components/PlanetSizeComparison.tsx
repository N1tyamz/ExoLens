"use client";

import React from "react";
import type { AnalysisResult } from "@/lib/types";

interface PlanetSizeComparisonProps {
  data: AnalysisResult;
}

function classifyWorld(radiusEarth: number, isFalsePositive: boolean): {
  label: string;
  note: string;
  tone: string;
} {
  if (isFalsePositive || radiusEarth >= 16) {
    return {
      label: "Stellar / Eclipsing Companion",
      note: "Transit depth indicates likely binary star or grazing eclipse rather than a planet.",
      tone: "text-rose-300 border-rose-400/35 bg-rose-500/12",
    };
  }
  if (radiusEarth < 1.25) {
    return {
      label: "Earth-Sized Terrestrial",
      note: "Consistent with a dense rocky world comparable in size to Earth.",
      tone: "text-emerald-300 border-emerald-400/35 bg-emerald-500/12",
    };
  }
  if (radiusEarth < 2.0) {
    return {
      label: "Super-Earth",
      note: "Larger than Earth yet likely retaining a rocky mantle and thin atmosphere.",
      tone: "text-cyan-300 border-cyan-400/35 bg-cyan-400/12",
    };
  }
  if (radiusEarth < 4.5) {
    return {
      label: "Sub-Neptune",
      note: "Intermediate volatile-rich world with a substantial hydrogen/helium or steam envelope.",
      tone: "text-sky-300 border-sky-400/35 bg-sky-400/12",
    };
  }
  return {
    label: "Gas Giant",
    note: "Jupiter/Saturn-scale giant planet casting a deep photometric transit dip.",
    tone: "text-amber-300 border-amber-400/35 bg-amber-500/12",
  };
}

export function PlanetSizeComparison({ data }: PlanetSizeComparisonProps) {
  const rp = Math.max(0.2, data.estimated_planet_radius_earth);
  const isFP = data.nasa_metadata?.disposition === "FALSE POSITIVE";
  const worldClass = classifyWorld(rp, isFP);

  // Relative visual radii using square-root scale so both Earth (1 R⊕) and Jupiter (11.2 R⊕) stay readable
  const refs = [
    { name: "Earth", r: 1.0, color: "#38bdf8", glow: "rgba(56,189,248,0.28)" },
    { name: "Neptune", r: 3.88, color: "#60a5fa", glow: "rgba(96,165,250,0.25)" },
    { name: "Jupiter", r: 11.2, color: "#f59e0b", glow: "rgba(245,158,11,0.22)" },
  ];

  const maxR = Math.max(11.2, rp);
  const pxFor = (earthR: number) => {
    const frac = Math.sqrt(earthR / maxR);
    return Math.max(10, Math.round(frac * 38));
  };

  const detectedPx = pxFor(rp);

  return (
    <div className="obs-panel flex h-full flex-col justify-between p-4">
      <div className="flex flex-wrap items-start justify-between gap-2 pb-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-white">
            Relative Scale Comparison
          </h3>
          <p className="text-[11px] text-slate-400">
            Square-root scaled silhouette against Solar System benchmarks
          </p>
        </div>
        <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${worldClass.tone}`}>
          {worldClass.label}
        </span>
      </div>

      {/* SVG Scale Lineup */}
      <div className="obs-panel-subtle flex items-center justify-around gap-2 px-3 py-5">
        {refs.map((ref) => {
          const rad = pxFor(ref.r);
          return (
            <div key={ref.name} className="flex flex-col items-center gap-2">
              <div className="flex h-[84px] items-center justify-center">
                <svg width={rad * 2 + 12} height={rad * 2 + 12} viewBox={`0 0 ${rad * 2 + 12} ${rad * 2 + 12}`}>
                  <circle
                    cx={rad + 6}
                    cy={rad + 6}
                    r={rad}
                    fill={ref.glow}
                    stroke={ref.color}
                    strokeWidth="1.5"
                    strokeOpacity="0.85"
                  />
                </svg>
              </div>
              <div className="text-center font-mono">
                <div className="text-[11px] text-slate-200">{ref.name}</div>
                <div className="text-[10px] text-slate-500">{ref.r.toFixed(ref.r < 2 ? 1 : 2)} R⊕</div>
              </div>
            </div>
          );
        })}

        <div className="h-20 w-px bg-slate-700/60" />

        {/* Detected Target */}
        <div className="flex flex-col items-center gap-2">
          <div className="flex h-[84px] items-center justify-center">
            <svg
              width={detectedPx * 2 + 16}
              height={detectedPx * 2 + 16}
              viewBox={`0 0 ${detectedPx * 2 + 16} ${detectedPx * 2 + 16}`}
            >
              <circle
                cx={detectedPx + 8}
                cy={detectedPx + 8}
                r={detectedPx + 3}
                fill="none"
                stroke={isFP ? "#f43f5e" : "#22d3ee"}
                strokeOpacity="0.28"
                strokeDasharray="3 3"
              />
              <circle
                cx={detectedPx + 8}
                cy={detectedPx + 8}
                r={detectedPx}
                fill={isFP ? "rgba(244,63,94,0.22)" : "rgba(34,211,238,0.22)"}
                stroke={isFP ? "#f43f5e" : "#22d3ee"}
                strokeWidth="2"
              />
            </svg>
          </div>
          <div className="text-center font-mono">
            <div className="max-w-[110px] truncate text-[11px] font-semibold text-white">
              {data.display_name}
            </div>
            <div className={`text-[10px] font-semibold ${isFP ? "text-rose-300" : "text-cyan-300"}`}>
              {rp.toFixed(2)} R⊕
            </div>
          </div>
        </div>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-slate-400">
        {worldClass.note}
      </p>
    </div>
  );
}
