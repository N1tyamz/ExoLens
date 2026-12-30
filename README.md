<div align="center">

<!-- Animated Deep-Space Observatory Hero Banner -->
<img src="./assets/exolens-banner.svg" alt="ExoLens Animated Banner" width="100%" />

<br/>

<!-- Animated Typing Headline -->
<a href="https://exolens-109339326499.asia-south1.run.app">
  <img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=600&size=20&duration=2800&pause=1100&color=22D3EE&center=true&vCenter=true&width=760&lines=Real+NASA+Kepler+%26+TESS+Light+Curve+Analyzer;Box+Least+Squares+Periodogram+%2B+Phase-Folding+Engine;PyTorch+1D-CNN+Trained+with+Focal+Loss+(AUC+0.9999);Kepler-10+b+Detected+at+97.93%25+Confidence+(SNR+41.1%CF%83)!" alt="Typing SVG" />
</a>

<br/>

<!-- Live CTA & Status Badges -->
<a href="https://exolens-109339326499.asia-south1.run.app">
  <img src="https://img.shields.io/badge/LIVE_APP-Launch_ExoLens-22d3ee?style=for-the-badge&logo=googlecloud&logoColor=02060f" alt="Live Demo" />
</a>
<img src="https://img.shields.io/badge/PyTorch-1D--CNN-ee4c2c?style=for-the-badge&logo=pytorch&logoColor=white" alt="PyTorch 1D-CNN" />
<img src="https://img.shields.io/badge/FastAPI-Backend-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" />
<img src="https://img.shields.io/badge/Next.js_14-Observatory_UI-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js" />
<img src="https://img.shields.io/badge/NASA_Open_Data-MAST_%2B_TAP-0B3D91?style=for-the-badge&logo=nasa&logoColor=white" alt="NASA Open Data" />
<img src="https://img.shields.io/badge/Val_ROC--AUC-0.9999-10b981?style=for-the-badge" alt="ROC-AUC 0.9999" />

<br/>

**[Explore Live Observatory → `exolens-109339326499.asia-south1.run.app`](https://exolens-109339326499.asia-south1.run.app)**

</div>

---

## Live Orbital Transit & Light Curve Synchronization

<div align="center">
  <img src="./assets/transit-animation.svg" alt="Synchronized Orbital Transit and Phase-Folded Light Curve Animation" width="100%" />
</div>

> Watch an exoplanet cross the limb-darkened disc of its host star while the exact **U-shaped flux dip** unfolds in real time below it. Every chart in the hosted app renders on high-DPI native Canvas for silky-smooth playback, drag-to-zoom, hover telemetry, and zero bloat (`172 KB` max chunk, gzipped, instant `Kepler-10b` preload).

---

## End-to-End Astrophysics & Deep Learning Pipeline

<div align="center">
  <img src="./assets/pipeline-flow.svg" alt="ExoLens Animated Data and ML Pipeline" width="100%" />
</div>

### Physics & Math Engine

- **Transit Depth → Planet-to-Star Radius Ratio**
  $$\frac{\Delta F}{F} \approx \left(\frac{R_p}{R_\star}\right)^2 \implies R_p = R_\star \sqrt{\frac{\Delta F}{F}}$$
- **Signal-to-Noise Ratio (SNR)**
  $$\text{SNR} = \frac{\delta}{\sigma} \sqrt{N_{\text{transit}}}$$
  where $\delta = \Delta F / F$, $\sigma$ is the robust out-of-transit scatter (`MAD × 1.4826`), and $N_{\text{transit}}$ is the number of cadences inside the transit window.
- **Transit Morphology Diagnostics:** Distinguishes **U-shaped** flat-bottomed planetary transits from **V-shaped** grazing eclipsing binaries via boxiness ratio and secondary-eclipse detection near phase $\pm 0.5$.

---

## Verified Real NASA Results

Tested live against real NASA MAST photometry (`lightkurve`) and NASA Exoplanet Archive TAP API ground truth:

| Target | NASA Disposition | 1D-CNN Score | ExoLens Verdict | BLS Period | NASA Period | Depth (ppm) | Est. Radius | SNR |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Kepler-10 b** (`KIC 11904151`) | `CONFIRMED` | **97.93%** | `TRANSIT DETECTED` | `0.8377 d` | `0.8375 d` | `165.8 ppm` | `1.50 R⊕` (ref `1.47 R⊕`) | **`41.06 σ`** |
| **KOI-882.01** (`KIC 7377033`) | `FALSE POSITIVE` (`ss=1`) | **46.67%** | `CANDIDATE / REVIEW` | `1.9569 d` | `1.9568 d` | `19,089 ppm` | `9.09 R⊕` | `14.96 σ` |
| **Custom `.csv` Upload** (`2.4 d`, `4000 ppm`) | — | **98.88%** | `TRANSIT DETECTED` | `2.4054 d` | `2.4000 d` | `3,942.5 ppm` | `6.85 R⊕` | `198.79 σ` |

> **Exact Cross-Runtime Parity:** The trained PyTorch checkpoint ([`backend/checkpoints/exoplanet_cnn.pt`](./backend/checkpoints/exoplanet_cnn.pt)) folds BatchNorm running stats into Conv1d weights for the lightweight Cloud Run server ([`frontend/data/cnn_weights.json`](./frontend/data/cnn_weights.json)) — verified bit-for-bit (`0.979286` vs `0.979286` on `Kepler-10`).

---

## Key Features

- **Live Observatory UI (`Next.js 14` + `Tailwind CSS`):** Deep-space dark theme with subtle starfield/nebula accents, monospace telemetry cards, loading skeletons, and shareable target links (`?target=Kepler-10`).
- **Interactive Native Canvas Visualizations:**
  1. **Live 2D Orbital Transit Simulator** (Play/Pause, `0.5×`/`1×`/`2×` speed, phase scrub slider, limb darkening tinted by host $T_{\text{eff}}$).
  2. **Phase-Folded Transit Dip** (201-bin CNN input curve, raw folded cadences, dashed BLS box model, live synced amber playhead).
  3. **Raw vs. Flattened Light Curve** (Overlay/Flattened/Raw toggles, drag-to-zoom, hover readouts, double-click reset).
  4. **BLS Periodogram Spectrum** (Box Least Squares power peak visualization).
  5. **Relative Planet Size Comparison** (square-root scaled lineup vs. Earth, Neptune, and Jupiter).
- **Imbalance-Aware PyTorch 1D-CNN (`train.py`):** Handles the ~1-in-136 transit occurrence rate with **Focal Loss** (or `BCEWithLogitsLoss(pos_weight=...)`), Kepler 29.4-min finite-cadence smearing, stellar granulation noise, and phase-symmetry augmentations (`val_roc_auc = 0.9999`, `val_f1 = 0.9794`).
- **Two-Tier Caching & Custom Uploads:** Pre-warmed NASA targets load instantaneously; upload your own `.csv`/`.tsv` (or `.fits` on the local Python backend) for live inference.

---

## Repository Structure

<details>
<summary><b>Click to expand directory tree</b></summary>

```text
.
├── assets/
│   ├── exolens-banner.svg        # Animated deep-space observatory hero banner
│   ├── transit-animation.svg     # Synced orbital transit + live U-shaped flux dip
│   └── pipeline-flow.svg         # Animated 5-stage astrophysics + 1D-CNN pipeline
├── backend/
│   ├── requirements.txt
│   ├── model.py                  # PyTorch ExoplanetTransitCNN + FocalLoss + checkpoint I/O
│   ├── data_pipeline.py          # Physics engine, lightkurve MAST, BLS, TAP API, cache
│   ├── train.py                  # Focal Loss / pos_weight training + augmentations
│   ├── main.py                   # FastAPI server (/api/health, /presets, /analyze, /upload)
│   ├── checkpoints/              # Trained weights (exoplanet_cnn.pt) & metrics.json
│   └── cache/                    # Warmed NASA MAST light-curve JSON cache
└── frontend/
    ├── package.json
    ├── server.js                 # Unified Cloud Run Express server + exact JS 1D-CNN engine
    ├── data/                     # Exported folded-BN CNN weights & warmed NASA presets
    └── src/
        ├── app/                  # layout.tsx, globals.css, page.tsx
        ├── components/           # OrbitalSimulator, PhaseFoldedChart, LightCurveChart,
        │                         # BlsPeriodogramChart, PlanetSizeComparison, PhysicsBreakdown...
        └── lib/                  # Typed API client & TypeScript interfaces
```

</details>

---

## Run Locally

### 1. Python Backend (`FastAPI` + `PyTorch` + `lightkurve` + `.fits`)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Optional: retrain the 1D-CNN checkpoint with Focal Loss
python train.py --epochs 24 --samples 6000 --pos-ratio 0.08 --loss focal

# Start FastAPI on http://localhost:8000
uvicorn main:app --reload --port 8000
```

### 2. Next.js Frontend

```bash
cd frontend
npm install
npm run dev
```

### 3. Verify End-to-End with `Kepler-10`

```bash
curl -s -X POST http://localhost:8000/api/analyze \
  -H "Content-Type: application/json" \
  -d '{"target_name": "Kepler-10"}' \
  | jq '{display_name, ml_verdict, ml_confidence_score, orbital_period, transit_depth_ppm, estimated_planet_radius_earth, snr}'
```

---

<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:02060f,50:083344,100:02060f&height=110&section=footer&text=Built+for+Exoplanet+Discovery&fontSize=18&fontColor=a5f3fc&animation=twinkling&fontAlignY=62" width="100%" alt="Animated footer" />

**Data Sources:** [NASA MAST Archive](https://archive.stsci.edu/kepler/) · [NASA Exoplanet Archive TAP API](https://exoplanetarchive.ipac.caltech.edu/TAP/sync) · [lightkurve](https://lightkurve.github.io/lightkurve/)

</div>
