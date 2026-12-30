"use client";

import React from "react";

/**
 * Subtle deep-space starfield & cyan/amber nebula atmosphere rendered purely with CSS
 * radial gradients so there is zero frame-rate impact on live canvas/Plotly rendering.
 */
export function StarfieldBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      {/* Primary deep-space radial nebula glows (cyan + subtle warm amber horizon) */}
      <div
        className="absolute -top-48 left-1/4 h-[520px] w-[720px] rounded-full opacity-[0.14] blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(34,211,238,0.65) 0%, rgba(14,116,144,0.18) 45%, transparent 72%)",
        }}
      />
      <div
        className="absolute -bottom-56 right-[-80px] h-[540px] w-[620px] rounded-full opacity-[0.09] blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(245,158,11,0.7) 0%, rgba(180,83,9,0.16) 45%, transparent 75%)",
        }}
      />

      {/* Crisp multi-depth starfield */}
      <div
        className="absolute inset-0 opacity-55"
        style={{
          backgroundImage: `
            radial-gradient(1px 1px at 8% 14%, rgba(226,232,240,0.85), transparent),
            radial-gradient(1.2px 1.2px at 18% 42%, rgba(186,230,253,0.75), transparent),
            radial-gradient(1px 1px at 26% 78%, rgba(226,232,240,0.5), transparent),
            radial-gradient(1.5px 1.5px at 34% 22%, rgba(254,243,199,0.7), transparent),
            radial-gradient(1px 1px at 44% 62%, rgba(226,232,240,0.45), transparent),
            radial-gradient(1.3px 1.3px at 56% 11%, rgba(207,250,254,0.8), transparent),
            radial-gradient(1px 1px at 67% 36%, rgba(226,232,240,0.55), transparent),
            radial-gradient(1.4px 1.4px at 78% 72%, rgba(253,230,138,0.6), transparent),
            radial-gradient(1px 1px at 86% 19%, rgba(226,232,240,0.75), transparent),
            radial-gradient(1.2px 1.2px at 93% 54%, rgba(165,243,252,0.7), transparent),
            radial-gradient(1px 1px at 12% 88%, rgba(226,232,240,0.45), transparent),
            radial-gradient(1px 1px at 49% 91%, rgba(226,232,240,0.4), transparent)
          `,
          backgroundSize: "520px 380px",
        }}
      />

      {/* Gentle top vignette for crisp typography contrast */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(2,6,15,0.4) 0%, rgba(2,6,15,0) 35%, rgba(2,6,15,0.65) 100%)",
        }}
      />
    </div>
  );
}
