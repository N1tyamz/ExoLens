"""
ExoLens Astrophysics & NASA Open Data Pipeline.

Handles:
1. Fetching real Kepler / K2 / TESS light curves via `lightkurve` from NASA MAST.
2. Cleaning, flattening/detrending, normalizing, BLS periodogram search, and phase-folding.
3. Physics calculations:
   - Transit depth:  ΔF / F ≈ (R_p / R_★)^2
   - Planet radius:  R_p = R_★ * sqrt(ΔF / F)
   - SNR:            SNR = (δ / σ) * sqrt(N_transit)
   - Shape analysis: U-shaped (planetary transit) vs. V-shaped (grazing / eclipsing binary)
4. Querying NASA Exoplanet Archive TAP API (pscomppars + cumulative KOI tables).
5. Parsing user-uploaded .csv or .fits light-curve files.
6. Local memory + disk caching.
"""

from __future__ import annotations

import hashlib
import io
import json
import logging
import math
import re
import tempfile
import warnings
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

import httpx
import numpy as np
import pandas as pd
from astropy.io import fits
from astropy.timeseries import BoxLeastSquares

from model import INPUT_LENGTH

logger = logging.getLogger("exolens.pipeline")

# IAU 2015 nominal solar / Earth equatorial radius ratio
R_SUN_M = 6.957e8
R_EARTH_M = 6.3781e6
R_SUN_TO_R_EARTH = R_SUN_M / R_EARTH_M  # ~109.076

CACHE_DIR = Path(__file__).parent / "cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)
TAP_SYNC_URL = "https://exoplanetarchive.ipac.caltech.edu/TAP/sync"

# In-memory cache for sub-millisecond repeat lookups
_MEMORY_CACHE: Dict[str, Dict[str, Any]] = {}


def _sanitize_cache_key(name: str) -> str:
    clean = re.sub(r"[^a-zA-Z0-9_-]+", "_", name.strip().lower()).strip("_")
    digest = hashlib.sha1(name.strip().lower().encode("utf-8")).hexdigest()[:8]
    return f"{clean[:48]}_{digest}"


def _read_disk_cache(target_name: str) -> Optional[Dict[str, Any]]:
    key = _sanitize_cache_key(target_name)
    if key in _MEMORY_CACHE:
        return dict(_MEMORY_CACHE[key])
    path = CACHE_DIR / f"{key}.json"
    if path.exists():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            _MEMORY_CACHE[key] = data
            return dict(data)
        except Exception as exc:
            logger.warning("Failed to read cache %s: %s", path, exc)
    return None


def _write_disk_cache(target_name: str, payload: Dict[str, Any]) -> None:
    key = _sanitize_cache_key(target_name)
    _MEMORY_CACHE[key] = payload
    path = CACHE_DIR / f"{key}.json"
    try:
        path.write_text(json.dumps(payload), encoding="utf-8")
    except Exception as exc:
        logger.warning("Failed to write cache %s: %s", path, exc)


def _safe_float(val: Any, default: Optional[float] = None) -> Optional[float]:
    try:
        f = float(val)
        if math.isfinite(f):
            return f
    except (TypeError, ValueError):
        pass
    return default


def _downsample_xy(
    x: np.ndarray, y: np.ndarray, max_points: int = 1200
) -> Tuple[List[float], List[float]]:
    if len(x) <= max_points:
        return [round(float(v), 6) for v in x], [round(float(v), 7) for v in y]
    idx = np.linspace(0, len(x) - 1, max_points, dtype=int)
    return [round(float(v), 6) for v in x[idx]], [round(float(v), 7) for v in y[idx]]


def _downsample_binned(
    x: np.ndarray, y: np.ndarray, bins: int = INPUT_LENGTH
) -> Tuple[np.ndarray, np.ndarray]:
    """Bin sorted phase array into fixed-length median curve, interpolating gaps."""
    edges = np.linspace(-0.5, 0.5, bins + 1)
    centers = 0.5 * (edges[:-1] + edges[1:])
    binned = np.full(bins, np.nan, dtype=np.float64)

    bin_idx = np.digitize(x, edges) - 1
    for i in range(bins):
        mask = bin_idx == i
        if np.any(mask):
            binned[i] = float(np.nanmedian(y[mask]))

    valid = np.isfinite(binned)
    if np.sum(valid) < 5:
        return centers, np.ones(bins, dtype=np.float64)

    if not np.all(valid):
        # Circular-like interpolation so edges connect smoothly
        valid_x = centers[valid]
        valid_y = binned[valid]
        binned = np.interp(centers, valid_x, valid_y, left=valid_y[0], right=valid_y[-1])

    return centers, binned


def normalize_for_cnn(folded_flux: np.ndarray, out_of_transit_sigma: float) -> np.ndarray:
    """Normalize a phase-folded curve for scale-invariant 1D-CNN transit detection.

    Centers the out-of-transit baseline around 0 and scales by max(dip_depth, 4*noise_floor)
    so that:
    - Real planetary transits (whether Earth-sized 150 ppm or Jupiter-sized 1%) exhibit a
      clean dip to -1.0 with quiet baseline ~0.0, letting the CNN focus on U-shape vs V-shape
      and secondary eclipses.
    - Pure noise curves (no coherent dip) stay tightly bounded around 0.0 ± 0.3.
    """
    arr = np.asarray(folded_flux, dtype=np.float64)
    # Use outer phase baseline to avoid biasing median if a wide dip is present
    n = len(arr)
    edge = max(5, n // 6)
    baseline_pts = np.concatenate([arr[edge : n // 2 - edge], arr[n // 2 + edge : n - edge]])
    baseline = float(np.nanmedian(baseline_pts)) if len(baseline_pts) >= 6 else float(np.nanmedian(arr))
    centered = arr - baseline

    # Robust noise scatter on baseline-centered curve
    mad_binned = 1.4826 * float(np.nanmedian(np.abs(centered)))
    noise_floor = max(mad_binned, out_of_transit_sigma * 0.25, 1e-5)

    # Measure downward excursion near phase 0 (or overall 2nd percentile)
    dip_amp = max(0.0, float(-np.nanpercentile(centered, 2)))
    scale = max(dip_amp, 4.5 * noise_floor)

    scaled = centered / scale
    return np.clip(scaled, -1.5, 1.0).astype(np.float32)


def classify_transit_shape(
    phase: np.ndarray,
    folded_flux: np.ndarray,
    duration_phase: float,
    depth: float,
) -> Dict[str, Any]:
    """Estimate whether the phase-folded dip is U-shaped (boxy) or V-shaped (peaked/grazing)."""
    if depth <= 0 or duration_phase <= 0:
        return {
            "shape_class": "NONE",
            "boxiness_ratio": 0.0,
            "secondary_eclipse_depth": 0.0,
            "secondary_eclipse_flag": False,
        }

    in_win = np.abs(phase) <= max(duration_phase * 0.75, 0.025)
    p_win = phase[in_win]
    f_win = folded_flux[in_win]
    if len(f_win) < 6:
        return {
            "shape_class": "AMBIGUOUS",
            "boxiness_ratio": 0.5,
            "secondary_eclipse_depth": 0.0,
            "secondary_eclipse_flag": False,
        }

    baseline = float(np.nanmedian(folded_flux[np.abs(phase) > max(duration_phase * 1.5, 0.12)]))
    if not math.isfinite(baseline):
        baseline = 1.0
    dip = baseline - f_win
    peak_dip = float(np.nanpercentile(dip, 95))
    if peak_dip <= 1e-6:
        return {
            "shape_class": "NONE",
            "boxiness_ratio": 0.0,
            "secondary_eclipse_depth": 0.0,
            "secondary_eclipse_flag": False,
        }

    # Boxiness: fraction of half-depth width that stays below 80% of full depth
    w_50 = np.sum(dip >= 0.45 * peak_dip)
    w_80 = np.sum(dip >= 0.78 * peak_dip)
    boxiness = float(w_80 / max(w_50, 1))

    # Secondary eclipse check near phase ±0.5
    sec_mask = np.abs(phase) >= 0.44
    sec_depth = 0.0
    sec_flag = False
    if np.sum(sec_mask) >= 5:
        sec_flux = float(np.nanpercentile(folded_flux[sec_mask], 15))
        sec_depth = max(0.0, baseline - sec_flux)
        sec_flag = sec_depth > max(0.18 * depth, 0.0008)

    if sec_flag:
        shape_class = "V-SHAPED / BINARY"
    elif boxiness >= 0.46:
        shape_class = "U-SHAPED"
    elif boxiness >= 0.28:
        shape_class = "TRANSITIONAL"
    else:
        shape_class = "V-SHAPED"

    return {
        "shape_class": shape_class,
        "boxiness_ratio": round(boxiness, 3),
        "secondary_eclipse_depth": round(sec_depth, 6),
        "secondary_eclipse_flag": bool(sec_flag),
    }


def query_nasa_tap(target_name: str) -> Optional[Dict[str, Any]]:
    """Query NASA Exoplanet Archive TAP API for ground-truth metadata.

    Checks `pscomppars` (Confirmed Planets) first, then `cumulative` (KOI table for
    Candidates and False Positives).
    """
    clean = target_name.strip()
    # Normalize common patterns
    host_candidate = re.sub(r"\s+[b-h]$", "", clean, flags=re.IGNORECASE).strip()
    kic_match = re.search(r"KIC\s*(\d+)", clean, flags=re.IGNORECASE)
    koi_match = re.search(r"KOI[\s-]*(\d+(?:\.\d+)?)", clean, flags=re.IGNORECASE)
    escaped_clean = clean.replace("'", "''")
    escaped_host = host_candidate.replace("'", "''")

    queries: List[Tuple[str, str]] = []

    if kic_match:
        kepid = kic_match.group(1)
        queries.append(
            (
                "koi",
                f"select kepid, kepoi_name, kepler_name, koi_disposition, koi_period, "
                f"koi_time0bk, koi_duration, koi_depth, koi_prad, koi_srad, koi_steff, "
                f"koi_teq, koi_score, koi_fpflag_nt, koi_fpflag_ss, koi_fpflag_co, koi_fpflag_ec "
                f"from cumulative where kepid={kepid} order by koi_depth desc",
            )
        )
    elif koi_match:
        koi_val = koi_match.group(1)
        koi_num = koi_val.split(".")[0]
        queries.append(
            (
                "koi",
                f"select kepid, kepoi_name, kepler_name, koi_disposition, koi_period, "
                f"koi_time0bk, koi_duration, koi_depth, koi_prad, koi_srad, koi_steff, "
                f"koi_teq, koi_score, koi_fpflag_nt, koi_fpflag_ss, koi_fpflag_co, koi_fpflag_ec "
                f"from cumulative where kepoi_name like 'K{int(koi_num):05d}%' order by kepoi_name asc",
            )
        )
    else:
        queries.append(
            (
                "pscomppars",
                f"select pl_name, hostname, pl_orbper, pl_rade, pl_trandep, pl_trandur, "
                f"pl_eqt, st_rad, st_teff, sy_dist, disc_year, discoverymethod "
                f"from pscomppars where upper(pl_name)='{escaped_clean.upper()}' "
                f"or upper(hostname)='{escaped_host.upper()}' order by pl_orbper asc",
            )
        )
        queries.append(
            (
                "koi",
                f"select kepid, kepoi_name, kepler_name, koi_disposition, koi_period, "
                f"koi_time0bk, koi_duration, koi_depth, koi_prad, koi_srad, koi_steff, "
                f"koi_teq, koi_score, koi_fpflag_nt, koi_fpflag_ss, koi_fpflag_co, koi_fpflag_ec "
                f"from cumulative where upper(kepler_name) like '{escaped_host.upper()}%' "
                f"order by koi_period asc",
            )
        )

    with httpx.Client(timeout=15.0, follow_redirects=True) as client:
        for table_kind, adql in queries:
            try:
                url = f"{TAP_SYNC_URL}?query={quote(adql)}&format=json"
                resp = client.get(url)
                if resp.status_code != 200:
                    continue
                rows = resp.json()
                if not rows:
                    continue
                row = rows[0]
                if table_kind == "pscomppars":
                    # If user specified exact planet (e.g. Kepler-10b), prefer exact match
                    for r in rows:
                        if str(r.get("pl_name", "")).lower() == clean.lower():
                            row = r
                            break
                    return {
                        "source": "NASA Exoplanet Archive (pscomppars)",
                        "planet_name": row.get("pl_name"),
                        "host_name": row.get("hostname"),
                        "disposition": "CONFIRMED",
                        "orbital_period_days": _safe_float(row.get("pl_orbper")),
                        "planet_radius_earth": _safe_float(row.get("pl_rade")),
                        "transit_depth_pct": _safe_float(row.get("pl_trandep")),
                        "transit_duration_hours": _safe_float(row.get("pl_trandur")),
                        "equilibrium_temp_k": _safe_float(row.get("pl_eqt")),
                        "stellar_radius_sun": _safe_float(row.get("st_rad"), 1.0),
                        "stellar_teff_k": _safe_float(row.get("st_teff")),
                        "distance_pc": _safe_float(row.get("sy_dist")),
                        "discovery_year": row.get("disc_year"),
                        "discovery_method": row.get("discoverymethod"),
                        "koi_name": None,
                        "kepid": None,
                        "koi_score": None,
                        "fp_flags": {},
                    }
                else:
                    disp = str(row.get("koi_disposition") or "UNKNOWN").upper()
                    depth_ppm = _safe_float(row.get("koi_depth"))
                    return {
                        "source": "NASA Exoplanet Archive (KOI cumulative)",
                        "planet_name": row.get("kepler_name") or row.get("kepoi_name"),
                        "host_name": f"KIC {row.get('kepid')}" if row.get("kepid") else clean,
                        "disposition": disp,
                        "orbital_period_days": _safe_float(row.get("koi_period")),
                        "planet_radius_earth": _safe_float(row.get("koi_prad")),
                        "transit_depth_pct": (depth_ppm / 1e4) if depth_ppm is not None else None,
                        "transit_duration_hours": _safe_float(row.get("koi_duration")),
                        "equilibrium_temp_k": _safe_float(row.get("koi_teq")),
                        "stellar_radius_sun": _safe_float(row.get("koi_srad"), 1.0),
                        "stellar_teff_k": _safe_float(row.get("koi_steff")),
                        "distance_pc": None,
                        "discovery_year": None,
                        "discovery_method": "Transit",
                        "koi_name": row.get("kepoi_name"),
                        "kepid": row.get("kepid"),
                        "koi_score": _safe_float(row.get("koi_score")),
                        "fp_flags": {
                            "not_transit_like": bool(row.get("koi_fpflag_nt")),
                            "stellar_eclipse": bool(row.get("koi_fpflag_ss")),
                            "centroid_offset": bool(row.get("koi_fpflag_co")),
                            "ephemeris_match": bool(row.get("koi_fpflag_ec")),
                        },
                    }
            except Exception as exc:
                logger.warning("NASA TAP query failed (%s): %s", table_kind, exc)

    return None


def _compute_bls_and_fold(
    time: np.ndarray,
    raw_flux: np.ndarray,
    flat_flux: np.ndarray,
    known_period: Optional[float] = None,
    stellar_radius_sun: float = 1.0,
) -> Dict[str, Any]:
    """Run Box Least Squares periodogram, phase-fold, and compute transit physics."""
    # Ensure sorted finite arrays
    mask = np.isfinite(time) & np.isfinite(raw_flux) & np.isfinite(flat_flux)
    time = np.asarray(time[mask], dtype=np.float64)
    raw_flux = np.asarray(raw_flux[mask], dtype=np.float64)
    flat_flux = np.asarray(flat_flux[mask], dtype=np.float64)

    order = np.argsort(time)
    time, raw_flux, flat_flux = time[order], raw_flux[order], flat_flux[order]

    # Normalize flattened flux to median 1.0
    med_flat = float(np.nanmedian(flat_flux))
    if med_flat > 0 and math.isfinite(med_flat):
        flat_flux = flat_flux / med_flat
    med_raw = float(np.nanmedian(raw_flux))
    if med_raw > 0 and math.isfinite(med_raw):
        raw_flux_norm = raw_flux / med_raw
    else:
        raw_flux_norm = raw_flux

    baseline_days = float(time[-1] - time[0]) if len(time) > 1 else 0.0
    cadence_days = float(np.nanmedian(np.diff(time))) if len(time) > 2 else 0.0204

    # BLS search grid (fast, scientifically sound)
    min_p = max(0.4, cadence_days * 15.0)
    max_p = max(min_p + 1.0, min(baseline_days * 0.48, 60.0))

    period_source = "BLS"
    best_period = 1.0
    best_t0 = float(time[0])
    best_duration = max(0.05, cadence_days * 3.0)
    bls_power_max = 0.0
    bls_depth = 0.0

    # If the ground-truth period is longer than the single-sector/quarter baseline permits,
    # phase-fold at the known period when a real transit window is present.
    use_known_long_period = (
        known_period is not None
        and baseline_days > 0
        and known_period > baseline_days * 0.45
    )

    # Cap durations strictly below min_p * 0.5
    durations = np.array([0.04, 0.06, 0.08, 0.12, 0.16, 0.22, 0.30], dtype=np.float64)
    durations = durations[durations < min_p * 0.5]
    if len(durations) == 0:
        durations = np.array([max(0.02, min_p * 0.15)], dtype=np.float64)

    try:
        bls = BoxLeastSquares(time, flat_flux)
        if use_known_long_period and known_period is not None:
            # Fine search around known period to lock onto exact epoch t0 & depth
            period_grid = np.array([known_period], dtype=np.float64)
            res = bls.power(period_grid, durations, oversample=10)
            period_source = "BLS_EPOCH_LOCK"
        else:
            # Broad automated BLS periodogram across short-to-medium periods
            res = bls.autopower(
                durations,
                minimum_period=min_p,
                maximum_period=max_p,
                frequency_factor=1.5,
            )

        best_idx = int(np.nanargmax(res.power))
        best_period = float(res.period[best_idx])
        best_t0 = float(res.transit_time[best_idx])
        best_duration = float(res.duration[best_idx])
        bls_power_max = float(res.power[best_idx])
        bls_depth = max(0.0, float(res.depth[best_idx]))
    except Exception as exc:
        logger.warning("BLS computation fallback: %s", exc)
        if known_period and known_period > 0:
            best_period = float(known_period)
            period_source = "TAP_FALLBACK"
            best_t0 = float(time[int(np.argmin(flat_flux))])
        else:
            best_period = max(min_p, min(10.0, baseline_days * 0.25))
            best_t0 = float(time[int(np.argmin(flat_flux))])
            period_source = "ARGMIN_FALLBACK"

    # Compute phase in [-0.5, 0.5] centered on t0
    phase = ((time - best_t0 + 0.5 * best_period) % best_period) / best_period - 0.5
    sort_p = np.argsort(phase)
    phase_sorted = phase[sort_p]
    flux_sorted = flat_flux[sort_p]

    # Separate in-transit vs. out-of-transit points
    duration_phase = min(0.25, max(0.015, best_duration / best_period))
    in_transit_mask = np.abs(phase_sorted) <= 0.5 * duration_phase
    out_transit_mask = np.abs(phase_sorted) > max(1.0 * duration_phase, 0.08)

    if np.sum(out_transit_mask) < 10:
        out_transit_mask = ~in_transit_mask

    out_flux = flux_sorted[out_transit_mask]
    baseline_flux = float(np.nanmedian(out_flux)) if len(out_flux) > 0 else 1.0
    mad = 1.4826 * float(np.nanmedian(np.abs(out_flux - baseline_flux))) if len(out_flux) > 0 else 0.001
    sigma = max(mad, 1e-6)

    # Transit depth δ = ΔF / F
    if np.sum(in_transit_mask) >= 3:
        in_flux_med = float(np.nanmedian(flux_sorted[in_transit_mask]))
        measured_depth = max(0.0, baseline_flux - in_flux_med)
        n_transit = int(np.sum(in_transit_mask))
    else:
        measured_depth = 0.0
        n_transit = 0

    transit_depth = max(measured_depth, bls_depth * 0.9 if bls_depth > 0 else 0.0)
    # Physics equations:
    # ΔF / F ≈ (R_p / R_★)^2  =>  R_p = R_★ * sqrt(ΔF / F)
    rp_over_rs = math.sqrt(max(0.0, transit_depth))
    estimated_radius_earth = stellar_radius_sun * R_SUN_TO_R_EARTH * rp_over_rs

    # SNR = (δ / σ) * sqrt(N_transit)
    snr = (transit_depth / sigma) * math.sqrt(max(n_transit, 1)) if transit_depth > 0 else 0.0

    # Bin phase-folded curve to INPUT_LENGTH for chart + CNN inference
    binned_phase, binned_flux = _downsample_binned(phase_sorted, flux_sorted, bins=INPUT_LENGTH)
    cnn_input = normalize_for_cnn(binned_flux, sigma)

    shape_info = classify_transit_shape(binned_phase, binned_flux, duration_phase, transit_depth)

    # Also build a clean phase-folded scatter sample (max 900 pts) for Plotly overlay
    scatter_phase, scatter_flux = _downsample_xy(phase_sorted, flux_sorted, max_points=900)
    raw_t, raw_f = _downsample_xy(time, raw_flux_norm, max_points=1000)
    flat_t, flat_f = _downsample_xy(time, flat_flux, max_points=1000)

    # Build simple BLS transit box model overlay for visual comparison
    model_overlay = [
        round(float(baseline_flux - transit_depth if abs(p) <= 0.5 * duration_phase else baseline_flux), 7)
        for p in binned_phase
    ]

    return {
        "time": flat_t,
        "raw_flux": raw_f,
        "flux": flat_f,
        "phase": [round(float(p), 5) for p in binned_phase],
        "folded_flux": [round(float(f), 7) for f in binned_flux],
        "folded_model": model_overlay,
        "phase_scatter": scatter_phase,
        "folded_flux_scatter": scatter_flux,
        "orbital_period": round(best_period, 6),
        "period_source": period_source,
        "transit_epoch_t0": round(best_t0, 6),
        "transit_duration_hours": round(best_duration * 24.0, 3),
        "duration_phase": round(duration_phase, 5),
        "transit_depth": round(transit_depth, 7),
        "transit_depth_ppm": round(transit_depth * 1e6, 2),
        "rp_over_rs": round(rp_over_rs, 5),
        "estimated_planet_radius_earth": round(estimated_radius_earth, 3),
        "stellar_radius_sun": round(stellar_radius_sun, 4),
        "noise_sigma": round(sigma, 7),
        "noise_sigma_ppm": round(sigma * 1e6, 2),
        "n_transit_points": n_transit,
        "total_points": int(len(time)),
        "baseline_days": round(baseline_days, 2),
        "bls_power": round(bls_power_max, 5),
        "snr": round(snr, 2),
        "shape": shape_info,
        "_cnn_input": cnn_input,  # stripped before JSON serialization
    }


def _fetch_lightkurve(target_name: str, mission_hint: Optional[str] = None) -> Tuple[np.ndarray, np.ndarray, np.ndarray, Dict[str, Any]]:
    """Fetch and flatten a real NASA light curve via lightkurve from MAST."""
    import lightkurve as lk

    warnings.filterwarnings("ignore", category=UserWarning)
    query = re.sub(r"\s+[b-h]$", "", target_name.strip(), flags=re.IGNORECASE).strip()

    # Determine mission search order
    upper = query.upper()
    if mission_hint:
        missions = [mission_hint]
    elif upper.startswith("TIC") or upper.startswith("TOI"):
        missions = ["TESS", "Kepler", "K2"]
    elif "TRAPPIST" in upper:
        missions = ["K2", "TESS", "Kepler"]
    else:
        missions = ["Kepler", "TESS", "K2"]

    search_res = None
    used_mission = missions[0]
    for m in missions:
        try:
            if m == "Kepler":
                res = lk.search_lightcurve(query, mission="Kepler", author="Kepler", exptime=1800)
                if len(res) == 0:
                    res = lk.search_lightcurve(query, mission="Kepler")
            elif m == "TESS":
                res = lk.search_lightcurve(query, mission="TESS", author="SPOC")
                if len(res) == 0:
                    res = lk.search_lightcurve(query, mission="TESS")
            else:
                res = lk.search_lightcurve(query, mission=m)
            if len(res) > 0:
                search_res = res
                used_mission = m
                break
        except Exception as exc:
            logger.warning("Search failed for %s on %s: %s", query, m, exc)

    if search_res is None or len(search_res) == 0:
        raise ValueError(f"No NASA MAST light curves found for '{target_name}'.")

    # Prefer up to 2 quarters/sectors for a clean balance of SNR and fast live response
    n_download = min(2, len(search_res))
    if n_download == 1:
        lc = search_res[0].download()
    else:
        lc_col = search_res[:n_download].download_all()
        lc = lc_col.stitch()

    if lc is None:
        raise ValueError(f"Failed to download light curve data for '{target_name}'.")

    lc = lc.remove_nans()
    # Remove only extreme upward flares / cosmic rays, preserving deep transit dips!
    lc = lc.remove_outliers(sigma_lower=25.0, sigma_upper=5.0)

    raw_time = np.asarray(lc.time.value, dtype=np.float64)
    raw_flux = np.asarray(lc.flux.value, dtype=np.float64)

    # Flatten/detrend stellar variability with odd window_length scaled to cadence
    n_pts = len(raw_time)
    win_len = int(min(max(101, n_pts // 12), 401))
    if win_len % 2 == 0:
        win_len += 1
    if win_len >= n_pts:
        win_len = max(5, (n_pts // 2) | 1)

    flat_lc = lc.flatten(window_length=win_len).remove_nans()
    flat_time = np.asarray(flat_lc.time.value, dtype=np.float64)
    flat_flux = np.asarray(flat_lc.flux.value, dtype=np.float64)

    # Align raw_flux to flat_time if flatten dropped any edge points
    if len(flat_time) != len(raw_time):
        raw_flux_aligned = np.interp(flat_time, raw_time, raw_flux)
        time_out = flat_time
        raw_out = raw_flux_aligned
    else:
        time_out = raw_time
        raw_out = raw_flux

    # Extract provenance metadata
    quarter_info = ""
    try:
        mission_label = str(lc.meta.get("MISSION", used_mission))
        obj_label = str(lc.meta.get("OBJECT", query))
        if n_download > 1:
            quarter_info = f"{n_download} quarters/sectors stitched"
        else:
            q = lc.meta.get("QUARTER") or lc.meta.get("SECTOR")
            quarter_info = f"{'Q' if used_mission == 'Kepler' else 'S'}{q}" if q is not None else "1 segment"
    except Exception:
        mission_label = used_mission
        obj_label = query
        quarter_info = f"{n_download} segment(s)"

    meta = {
        "mission": mission_label,
        "object_id": obj_label,
        "segments_used": n_download,
        "segments_available": int(len(search_res)),
        "segment_label": quarter_info,
        "data_source": "NASA MAST (lightkurve)",
    }
    return time_out, raw_out, flat_flux, meta


def analyze_target(
    target_name: str,
    model_fn,
    force_refresh: bool = False,
) -> Dict[str, Any]:
    """Full end-to-end target analysis with caching, TAP metadata, BLS, and 1D-CNN."""
    cleaned_name = target_name.strip()
    if not cleaned_name:
        raise ValueError("Target name must not be empty.")

    if not force_refresh:
        cached = _read_disk_cache(cleaned_name)
        if cached is not None:
            cached["cache_hit"] = True
            return cached

    # 1. Ground-truth metadata from NASA Exoplanet Archive TAP API
    nasa_meta = query_nasa_tap(cleaned_name)
    known_period = nasa_meta.get("orbital_period_days") if nasa_meta else None
    stellar_radius_sun = (
        float(nasa_meta["stellar_radius_sun"])
        if nasa_meta and nasa_meta.get("stellar_radius_sun")
        else 1.0
    )

    # 2. Fetch real light curve via lightkurve
    # Note: if user passed "Kepler-10b", strip trailing planet letter for MAST search
    time, raw_flux, flat_flux, lc_meta = _fetch_lightkurve(cleaned_name)

    # 3. BLS periodogram, phase-folding, and physics calculations
    analysis = _compute_bls_and_fold(
        time=time,
        raw_flux=raw_flux,
        flat_flux=flat_flux,
        known_period=known_period,
        stellar_radius_sun=stellar_radius_sun,
    )
    cnn_input = analysis.pop("_cnn_input")

    # 4. PyTorch 1D-CNN inference
    prob = float(model_fn(cnn_input))
    confidence_pct = round(prob * 100.0, 2)

    # Determine ML verdict combining CNN score + physical sanity checks
    if confidence_pct >= 65.0 and analysis["snr"] >= 5.0:
        verdict = "TRANSIT DETECTED"
    elif confidence_pct >= 40.0 or analysis["shape"]["secondary_eclipse_flag"]:
        verdict = "CANDIDATE / REVIEW"
    else:
        verdict = "NO TRANSIT / NON-PLANETARY"

    result: Dict[str, Any] = {
        "target_name": cleaned_name,
        "display_name": (nasa_meta.get("planet_name") if nasa_meta else None) or cleaned_name,
        "cache_hit": False,
        "lightcurve_meta": lc_meta,
        "nasa_metadata": nasa_meta,
        "ml_verdict": verdict,
        "ml_probability": round(prob, 4),
        "ml_confidence_score": confidence_pct,
        **analysis,
    }

    _write_disk_cache(cleaned_name, result)
    return result


def parse_uploaded_lightcurve(
    filename: str,
    content: bytes,
    model_fn,
    stellar_radius_sun: float = 1.0,
) -> Dict[str, Any]:
    """Parse a user-uploaded .csv or .fits light curve and run BLS + 1D-CNN inference."""
    lower = filename.lower()
    time: np.ndarray
    raw_flux: np.ndarray

    if lower.endswith(".fits") or lower.endswith(".fit"):
        with tempfile.NamedTemporaryFile(suffix=".fits", delete=True) as tmp:
            tmp.write(content)
            tmp.flush()
            try:
                import lightkurve as lk

                lc = lk.read(tmp.name).remove_nans()
                time = np.asarray(lc.time.value, dtype=np.float64)
                raw_flux = np.asarray(lc.flux.value, dtype=np.float64)
            except Exception:
                with fits.open(tmp.name) as hdul:
                    data = hdul[1].data if len(hdul) > 1 else hdul[0].data
                    names = {c.lower(): c for c in data.names}
                    t_col = names.get("time") or names.get("bjd") or names.get("jd") or data.names[0]
                    f_col = (
                        names.get("pdcsap_flux")
                        or names.get("sap_flux")
                        or names.get("flux")
                        or data.names[1]
                    )
                    time = np.asarray(data[t_col], dtype=np.float64)
                    raw_flux = np.asarray(data[f_col], dtype=np.float64)
    elif lower.endswith(".csv") or lower.endswith(".txt") or lower.endswith(".tsv"):
        text = content.decode("utf-8", errors="ignore")
        sep = "\t" if lower.endswith(".tsv") else None
        df = pd.read_csv(io.StringIO(text), comment="#", sep=sep, engine="python")
        cols = {c.strip().lower(): c for c in df.columns}
        t_col = (
            cols.get("time")
            or cols.get("bjd")
            or cols.get("btjd")
            or cols.get("bkjd")
            or cols.get("jd")
            or df.columns[0]
        )
        f_col = (
            cols.get("flux")
            or cols.get("pdcsap_flux")
            or cols.get("sap_flux")
            or cols.get("normalized_flux")
            or df.columns[1]
        )
        time = pd.to_numeric(df[t_col], errors="coerce").to_numpy(dtype=np.float64)
        raw_flux = pd.to_numeric(df[f_col], errors="coerce").to_numpy(dtype=np.float64)
    else:
        raise ValueError("Unsupported file format. Upload a .csv, .tsv, .txt, or .fits file.")

    valid = np.isfinite(time) & np.isfinite(raw_flux)
    time = time[valid]
    raw_flux = raw_flux[valid]
    if len(time) < 30:
        raise ValueError("Light curve must contain at least 30 valid (time, flux) data points.")

    order = np.argsort(time)
    time, raw_flux = time[order], raw_flux[order]

    # Simple Savitzky-Golay / rolling-median detrending
    win = int(min(max(21, len(time) // 15), 201))
    if win % 2 == 0:
        win += 1
    med = float(np.nanmedian(raw_flux))
    norm_raw = raw_flux / med if med != 0 else raw_flux
    trend = pd.Series(norm_raw).rolling(window=win, center=True, min_periods=5).median().to_numpy()
    trend = np.where(np.isfinite(trend) & (trend > 0), trend, 1.0)
    flat_flux = norm_raw / trend

    analysis = _compute_bls_and_fold(
        time=time,
        raw_flux=norm_raw,
        flat_flux=flat_flux,
        known_period=None,
        stellar_radius_sun=stellar_radius_sun,
    )
    cnn_input = analysis.pop("_cnn_input")
    prob = float(model_fn(cnn_input))
    confidence_pct = round(prob * 100.0, 2)

    if confidence_pct >= 65.0 and analysis["snr"] >= 5.0:
        verdict = "TRANSIT DETECTED"
    elif confidence_pct >= 40.0 or analysis["shape"]["secondary_eclipse_flag"]:
        verdict = "CANDIDATE / REVIEW"
    else:
        verdict = "NO TRANSIT / NON-PLANETARY"

    return {
        "target_name": filename,
        "display_name": Path(filename).stem,
        "cache_hit": False,
        "lightcurve_meta": {
            "mission": "USER UPLOAD",
            "object_id": filename,
            "segments_used": 1,
            "segments_available": 1,
            "segment_label": f"{len(time)} cadences",
            "data_source": "Custom Upload",
        },
        "nasa_metadata": None,
        "ml_verdict": verdict,
        "ml_probability": round(prob, 4),
        "ml_confidence_score": confidence_pct,
        **analysis,
    }
