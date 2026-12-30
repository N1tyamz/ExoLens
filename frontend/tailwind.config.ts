import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        display: ["var(--font-space-grotesk)", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains-mono)", "ui-monospace", "monospace"],
      },
      colors: {
        space: {
          950: "#02060f",
          900: "#050b18",
          850: "#091224",
          800: "#0d1a31",
          700: "#152642",
        },
        cyanGlow: "#22d3ee",
        amberGlow: "#f59e0b",
      },
      boxShadow: {
        panel: "0 16px 40px -24px rgba(0, 0, 0, 0.85), inset 0 1px 0 0 rgba(255, 255, 255, 0.05)",
        cyanSoft: "0 0 24px -6px rgba(34, 211, 238, 0.35)",
        amberSoft: "0 0 24px -6px rgba(245, 158, 11, 0.32)",
      },
    },
  },
  plugins: [],
};

export default config;
