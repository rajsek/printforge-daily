/** Sale estimates for a model. Cost comes from code (volume x density x price per kg); buyer and price are AI opinion. All of it is an ESTIMATE, not market data and not a slicer result. */
import { volume, type Mesh } from "./mesh.ts";
import type { Config } from "./types.ts";
import type { Sale } from "./freeform.ts";

export interface CostEstimate { grams: number; print_hours: number; material_inr: number; electricity_inr: number; unit_cost_inr: number; shipping_inr: [number, number]; margin_inr: [number, number]; assumptions: string; estimate: true }

export function costEstimate(mesh: Mesh, sale: Sale, cfg: Config): CostEstimate {
  const m = cfg.market, v = volume(mesh) / 1000; // cm3
  const grams = Math.round(v * m.density_g_cm3 * m.fill_factor * 10) / 10;
  const hours = Math.round((grams / m.grams_per_hour) * 10) / 10;
  const material = Math.round((grams * m.pla_inr_per_kg) / 1000 * 10) / 10, power = Math.round(hours * m.electricity_inr_per_hour * 10) / 10;
  const unit = Math.round((material + power) * 10) / 10;
  const ship = m.shipping_inr;
  return {
    grams, print_hours: hours, material_inr: material, electricity_inr: power, unit_cost_inr: unit, shipping_inr: ship,
    margin_inr: [Math.round(sale.price_min_inr - unit - ship[1]), Math.round(sale.price_max_inr - unit - ship[0])], estimate: true,
    assumptions: `PLA ${m.pla_inr_per_kg} INR/kg, density ${m.density_g_cm3} g/cm3, ${Math.round(m.fill_factor * 100)}% of the solid volume as filament (walls plus infill guess), ${m.grams_per_hour} g per print hour, electricity ${m.electricity_inr_per_hour} INR/h, shipping ${ship[0]}-${ship[1]} INR per parcel. Excludes marketplace fees, packaging, taxes and your time.`,
  };
}
