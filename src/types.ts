export interface Config {
  gemini: { base_url: string; model: string; fallback_models: string[]; timeout_seconds: number; max_calls_per_run: number; manual_models: string[]; manual_max_calls: number; retries_per_model: number; backoff_ms: number };
  openscad: { timeout_seconds: number };
  printer: { name: string; bed_x: number; bed_y: number; bed_z: number; bed_margin: number };
  validation: { min_wall_mm: number; wall_sample_points: number; wall_fail_fraction: number; overhang_angle_deg: number; overhang_support_fraction: number };
  repair: { max_attempts: number };
  dedup: { window_days: number; unique_kind_days: number }
  market: { pla_inr_per_kg: number; density_g_cm3: number; fill_factor: number; grams_per_hour: number; electricity_inr_per_hour: number; shipping_inr: [number, number] }
  freeform: { max_retries: number; daily_attempts: number; models: string[]; previews_dir: string };
  calendar: { enabled: boolean; events_file: string; lead_days_min: number; lead_days_max: number };
  content: { blocked_terms: string[]; licence: LicenceConfig; disclose_ai: boolean; owner: string };
  publish: { categories: Record<string, string>; makerworld_upload_url: string; printables_upload_url: string };
  limits: Limits;
  buttons: { repo: string; workflow: string; ref: string; state_branch: string; max_dispatches_per_day: number; cooldown_seconds: number; manual_calls_per_day: number; allowed_actions: string[]; max_ideas_listed: number };
  paths: { templates: string; staged: string; history: string; status: string; site: string };
}

export interface LicenceOption { name: string; summary: string; terms: string; fallback: string | null }
export interface LicenceConfig { default: string; by_template: Record<string, string>; options: Record<string, LicenceOption> }

export type ParamValue = number | number[] | string;
export type Params = Record<string, ParamValue>;

export interface ParamSpec {
  type: "number" | "int" | "list" | "choice";
  min?: number; max?: number; step?: number; min_len?: number; max_len?: number; item_min?: number; item_max?: number;
  options?: string[]; option_notes?: Record<string, string>;
  unit?: string; group?: string;
  default: ParamValue; description: string;
}
export interface PartSpec { name: string; check_wall: boolean; supports?: boolean; colour_hint?: string }
export interface Schema {
  name: string; summary: string; customizable: boolean; parts: PartSpec[]; params: Record<string, ParamSpec>; presets?: Preset[];
  offline: Listing; print: { layer_height: number; infill_percent: number; walls: number; supports: boolean; notes: string };
}
export interface Preset { name: string; params: Record<string, ParamValue> }
export interface Listing { title: string; description: string; tags: string[] }
export interface Proposal extends Listing { params: Params }

export interface ModelLimit { rpm: number; tpm: number; rpd: number }
export interface Limits {
  gemini: { measured_from: string; reset_timezone: string; models: Record<string, ModelLimit> };
  actions: { free_minutes_per_month: number; source: string; est_minutes_scheduled_run: number; est_minutes_generate_run: number; est_minutes_ci_run: number };
  vercel: { deploys_per_day: number; source: string };
  reserve: { scheduled_weekdays: number[]; scheduled_calls_on_primary_model: number; scheduled_runs_per_month: number; ci_runs_per_month: number; generate_calls_per_idea: number; deploys_per_day: number };
}
