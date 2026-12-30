"""
ExoLens FastAPI Backend Server.

Endpoints:
- GET  /api/health   -> Model readiness, checkpoint metrics, cache status
- GET  /api/presets  -> One-click famous exoplanet & false positive target presets
- POST /api/analyze  -> Analyze star name / KIC ID via NASA MAST + BLS + TAP + 1D-CNN
- POST /api/upload   -> Analyze custom user-uploaded .csv or .fits light-curve file
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Optional

import torch
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from data_pipeline import CACHE_DIR, analyze_target, parse_uploaded_lightcurve
from model import DEFAULT_CHECKPOINT_PATH, ExoplanetTransitCNN, infer_transit_probability, load_model
from train import train as bootstrap_train

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("exolens.api")

PRESET_TARGETS: List[Dict[str, str]] = [
    {
        "id": "kepler-10",
        "label": "Kepler-10b",
        "query": "Kepler-10",
        "tag": "CONFIRMED",
        "subtitle": "Rocky super-Earth · P = 0.84 d",
    },
    {
        "id": "kepler-22",
        "label": "Kepler-22b",
        "query": "Kepler-22",
        "tag": "CONFIRMED",
        "subtitle": "Habitable zone · P = 289.9 d",
    },
    {
        "id": "kepler-452",
        "label": "Kepler-452b",
        "query": "Kepler-452",
        "tag": "CONFIRMED",
        "subtitle": "Earth's cousin · P = 384.8 d",
    },
    {
        "id": "fp-binary",
        "label": "KOI-882.01 (EB)",
        "query": "KIC 7377033",
        "tag": "FALSE POSITIVE",
        "subtitle": "Eclipsing binary · koi_fpflag_ss=1",
    },
]

_STATE: Dict[str, Any] = {
    "model": None,
    "model_meta": {},
    "device": None,
}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    if not DEFAULT_CHECKPOINT_PATH.exists():
        logger.info("No checkpoint found — running fast bootstrap training...")
        bootstrap_train(epochs=14, n_samples=3500, pos_ratio=0.08, loss_type="focal")

    model, meta = load_model(DEFAULT_CHECKPOINT_PATH, device=device)
    _STATE["model"] = model
    _STATE["model_meta"] = meta
    _STATE["device"] = device
    logger.info("ExoLens model ready on %s (checkpoint=%s)", device, meta.get("loaded_from_checkpoint"))
    yield


app = FastAPI(
    title="ExoLens API",
    description="Interactive NASA Kepler/TESS light curve analysis & PyTorch 1D-CNN transit detection API.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AnalyzeRequest(BaseModel):
    target_name: str = Field(..., min_length=1, max_length=80, examples=["Kepler-10"])
    force_refresh: bool = Field(default=False, description="Bypass local disk/memory cache")


def _predict_curve(curve):
    model: ExoplanetTransitCNN = _STATE["model"]
    device: Optional[torch.device] = _STATE["device"]
    return infer_transit_probability(model, curve, device=device)


@app.get("/api/health")
def health() -> Dict[str, Any]:
    cached_count = len(list(CACHE_DIR.glob("*.json")))
    return {
        "status": "ok",
        "service": "ExoLens API",
        "device": str(_STATE["device"]),
        "model": _STATE["model_meta"],
        "cached_targets": cached_count,
    }


@app.get("/api/presets")
def get_presets() -> Dict[str, Any]:
    return {"presets": PRESET_TARGETS}


@app.post("/api/analyze")
def analyze(req: AnalyzeRequest) -> Dict[str, Any]:
    if _STATE["model"] is None:
        raise HTTPException(status_code=503, detail="ML model is not loaded yet.")
    try:
        result = analyze_target(
            target_name=req.target_name,
            model_fn=_predict_curve,
            force_refresh=req.force_refresh,
        )
        return result
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Analysis failed for %s", req.target_name)
        raise HTTPException(status_code=500, detail=f"Pipeline error: {exc}") from exc


@app.post("/api/upload")
async def upload_lightcurve(
    file: UploadFile = File(...),
    stellar_radius_sun: float = Form(default=1.0),
) -> Dict[str, Any]:
    if _STATE["model"] is None:
        raise HTTPException(status_code=503, detail="ML model is not loaded yet.")
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing filename.")

    content = await file.read()
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > 25 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File exceeds 25 MB limit.")

    try:
        result = parse_uploaded_lightcurve(
            filename=file.filename,
            content=content,
            model_fn=_predict_curve,
            stellar_radius_sun=max(0.05, min(stellar_radius_sun, 50.0)),
        )
        return result
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Upload analysis failed for %s", file.filename)
        raise HTTPException(status_code=500, detail=f"Upload pipeline error: {exc}") from exc
