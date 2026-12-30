"use client";

import React from "react";
import type { AnalysisResult } from "@/lib/types";

interface AnalysisHistoryProps {
  history: AnalysisResult[];
  activeTarget: string | null;
  onSelect: (result: AnalysisResult) => void;
}

export function AnalysisHistory({
  history,
  activeTarget,
  onSelect,
}: AnalysisHistoryProps) {
  if (history.length <= 1) return null;

  return (
    <section className="space-y-2.5" aria-label="Session analysis history">
      <div className="telemetry-label">Session Telemetry History</div>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {history.map((item) => {
          const active =
            activeTarget?.toLowerCase() === item.target_name.toLowerCase();
          return (
            <button
              key={item.target_name}
              type="button"
              onClick={() => onSelect(item)}
              className={`obs-panel-subtle flex items-center justify-between gap-3 p-3 text-left transition ${
                active
                  ? "border-cyan-400/55 bg-cyan-400/10"
                  : "hover:border-slate-500/60"
              }`}
            >
              <div className="min-w-0">
                <div className="truncate font-mono text-xs font-medium text-white">
                  {item.display_name}
                </div>
                <div className="font-mono text-[10px] text-slate-400">
                  P {item.orbital_period.toFixed(2)}d · SNR {item.snr.toFixed(1)}σ
                </div>
              </div>
              <div className="shrink-0 text-right font-mono text-xs">
                <div
                  className={
                    item.ml_confidence_score >= 65
                      ? "text-emerald-300"
                      : item.ml_confidence_score >= 40
                      ? "text-amber-300"
                      : "text-rose-300"
                  }
                >
                  {item.ml_confidence_score.toFixed(0)}%
                </div>
                <div className="text-[9px] text-slate-500">CNN</div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
