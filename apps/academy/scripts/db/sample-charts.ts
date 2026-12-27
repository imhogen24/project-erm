import type { JsonObject } from "@imhogen/engine/db/schema"

// What S8 holds in the sample project, with the numbers of 03B, 03C, 03F and 04G.
export const sampleCharts: JsonObject = {
  takt: [
    { station: "Reception, Weighing & Mud Sorting", cycle: 16, takt: 25 },
    { station: "Rotary Drum Washing & Spray Rinse", cycle: 21, takt: 25 },
    { station: "Abrasive Peeling & Manual Trimming", cycle: 35, takt: 25 },
    { station: "Hammer-Mill Grating Unit", cycle: 14, takt: 25 },
    { station: "Hydraulic Press Dewatering", cycle: 48, takt: 25 },
  ],
  balance: [
    { unit: "100-WSH: Drum Washer", massIn: 2500, massOut: 2500 },
    { unit: "200-PEL: Abrasive Peeler", massIn: 1000, massOut: 1000 },
    { unit: "300-GRT: Hammer Grater", massIn: 850, massOut: 850 },
    { unit: "400-PRS: Hydraulic Press", massIn: 850, massOut: 850 },
    { unit: "500-DRY: Flash Dryer", massIn: 496, massOut: 496 },
  ],
  scenarios: [
    { setup: "Baseline: Current Layout + Single Press", throughput: 848 },
    { setup: "Layout B (U-Cell) + 2nd Hydraulic Press", throughput: 1085 },
    { setup: "Optimal: Layout B + 2x Press + Surge Hopper", throughput: 1210 },
    { setup: "Stress Test: +15% Peak + 10% Downtime", throughput: 1040 },
  ],
  highest: 12.5,
  trials: [
    {
      scenario: "Baseline Steady Hybrid (50% Solar / 50% Biomass)",
      moisture: 11.8,
    },
    { scenario: "Solar Cloud Drop -60% (Gasifier Auto-Ramp)", moisture: 12.1 },
    { scenario: "Solar Recovery +60% (Gasifier Turndown)", moisture: 11.5 },
    { scenario: "Peak Feed +10% (38.5 kg/hr Wet Mash)", moisture: 12.2 },
    { scenario: "Low Solar / 80% Biomass Night-Mode Sim", moisture: 11.9 },
    {
      scenario: "30-Min Continuous Endurance & Flour Taint Check",
      moisture: 11.6,
    },
  ],
}
