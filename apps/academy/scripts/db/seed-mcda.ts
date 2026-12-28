import type { JsonObject } from "@/db/schema"

// The sheet's sample of 04D, P4.3 and P4.4: the filled rows of their tables. The
// criteria and the options are named by the IDs that P4.1 and P4.2 gave theirs
// (seed-benchmark.ts), so those two are saved first.

const tradeoffRows = [
  [
    "ALT-03",
    "Lowest thermal energy (3.6 MJ/kg) & 88% renewable",
    "Requires solar-biomass switching control (TRL 6)",
    "High",
    "Yes — Top Candidate",
  ],
  [
    "ALT-02",
    "Low CAPEX ($62k) & local agro-waste fuel",
    "Higher specific energy & ash handling wear",
    "High",
    "Yes — Backup Option",
  ],
  [
    "ALT-01",
    "Proven 24/7 reliability (TRL 9) & whiteness",
    "100% fossil fuel OPEX & high carbon footprint",
    "High",
    "Reference Benchmark",
  ],
  [
    "ALT-04",
    "Lowest CAPEX ($38k) & 100% solar",
    "Fails 24/7 continuity & slows drying in wet season",
    "Medium",
    "Rejected",
  ],
] as const

const scenarioRows = [
  ["CAPEX-Dominated", "CRT-04", "CRT-02"],
  ["Energy-Efficiency Focus", "CRT-01", "CRT-05"],
  ["24/7 Ops Focus", "CRT-06", "CRT-02"],
] as const

const gapRows = [
  [
    "Confirm ETC solar collector fouling derating in dusty harmattan",
    "ALT-03",
    "Medium",
    "Include 15% fouling margin in thermal model",
    "P5",
    "AN",
  ],
  [
    "Verify cassava starch whiteness at 72 °C vs 78 °C flash inlet",
    "ALT-03",
    "High",
    "Run benchtop drying curve & Lab whiteness test",
    "P6",
    "TE",
  ],
  [
    "Obtain firm local quote for 250 kW biomass gasifier heat exchanger",
    "ALT-02, ALT-03",
    "Medium",
    "Request 2 local fabricator quotes for CAPEX",
    "P5",
    "PL",
  ],
  [
    "Validate grid outage hours/week for electric backup sizing",
    "ALT-05",
    "Low",
    "Log 30-day utility reliability baseline",
    "P5",
    "AN",
  ],
] as const

export const sampleMcda: JsonObject = {
  tradeoffs: tradeoffRows.map(
    ([alternative, advantage, limitation, confidence, feeds]) => ({
      alternative,
      advantage,
      limitation,
      confidence,
      feeds,
    })
  ),
}

// Its canvas is put in by the seed, as it needs a file.
export const sampleSensitivity: JsonObject = {
  scenarios: scenarioRows.map(([name, more, less]) => ({ name, more, less })),
  gaps: gapRows.map(([missing, targets, impact, action, phase, owner]) => ({
    missing,
    targets,
    impact,
    action,
    phase,
    owner,
    status: "Routed",
  })),
}
