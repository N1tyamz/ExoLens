export interface LightCurveMeta {
  mission: string;
  object_id: string;
  segments_used: number;
  segments_available: number;
  segment_label: string;
  data_source: string;
}

export interface NasaMetadata {
  source: string;
  planet_name: string | null;
  host_name: string | null;
  disposition: string;
  orbital_period_days: number | null;
  planet_radius_earth: number | null;
  transit_depth_pct: number | null;
  transit_duration_hours: number | null;
  equilibrium_temp_k: number | null;
  stellar_radius_sun: number | null;
  stellar_teff_k: number | null;
  distance_pc: number | null;
  discovery_year: number | null;
  discovery_method: string | null;
  koi_name: string | null;
  kepid: number | null;
  koi_score: number | null;
  fp_flags: Record<string, boolean>;
}

export interface ShapeInfo {
  shape_class: string;
  boxiness_ratio: number;
  secondary_eclipse_depth: number;
  secondary_eclipse_flag: boolean;
}

export interface AnalysisResult {
  target_name: string;
  display_name: string;
  cache_hit: boolean;
  lightcurve_meta: LightCurveMeta;
  nasa_metadata: NasaMetadata | null;
  ml_verdict: string;
  ml_probability: number;
  ml_confidence_score: number;
  time: number[];
  raw_flux: number[];
  flux: number[];
  phase: number[];
  folded_flux: number[];
  folded_model: number[];
  phase_scatter: number[];
  folded_flux_scatter: number[];
  orbital_period: number;
  period_source: string;
  transit_epoch_t0: number;
  transit_duration_hours: number;
  duration_phase: number;
  transit_depth: number;
  transit_depth_ppm: number;
  rp_over_rs: number;
  estimated_planet_radius_earth: number;
  stellar_radius_sun: number;
  noise_sigma: number;
  noise_sigma_ppm: number;
  n_transit_points: number;
  total_points: number;
  baseline_days: number;
  bls_power: number;
  bls_periods?: number[];
  bls_powers?: number[];
  snr: number;
  shape: ShapeInfo;
}

export interface PresetTarget {
  id: string;
  label: string;
  query: string;
  tag: string;
  subtitle: string;
}

export interface HealthResponse {
  status: string;
  service: string;
  device: string;
  model: {
    loaded_from_checkpoint?: boolean;
    architecture?: string;
    metrics?: {
      val_roc_auc?: number;
      val_precision?: number;
      val_recall?: number;
      loss_function?: string;
      pos_ratio?: number;
    };
  };
  cached_targets: number;
}
