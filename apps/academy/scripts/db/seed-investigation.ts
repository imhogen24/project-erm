import type { JsonObject } from "@/db/schema"

// The sheet's sample of 04B, P2.1 to P2.3: the filled rows of its tables. The app gives
// the IDs as it saves them, and works out every result.

const objectives = [
  [
    "Characterize ambient solar irradiance & collector air inlet temperature profile",
    "RQ-01, GAP-01",
    "Irradiance (W/m2) & Temp (C)",
    "15-min log",
    "INS-01, INS-05",
  ],
  [
    "Measure biomass furnace flue-gas heat transfer & exhaust temperature stability",
    "RQ-02, GAP-02",
    "Flue Temp (C) & Air Vel (m/s)",
    "10-min log",
    "INS-01, INS-02",
  ],
  [
    "Determine cassava mash equilibrium moisture curve under flash-drying airflow",
    "RQ-03, GAP-03",
    "Moisture (% WB) vs. Time",
    "Per batch (3x)",
    "INS-03",
  ],
  [
    "Quantify local cassava peel & palm kernel shell higher heating value (HHV)",
    "RQ-04, GAP-04",
    "Calorific Value (MJ/kg)",
    "3 samples/fuel",
    "INS-04",
  ],
  [
    "Record actual workshop airflow pressure drop across cyclone separator",
    "RQ-05, GAP-02",
    "Air Velocity (m/s) & Delta-P",
    "Hourly",
    "INS-02",
  ],
] as const

const protocols = [
  [
    "Solar Collector & Ambient Pyranometer Logging",
    "Campus Solar Rig",
    "UV glasses, insulated gloves",
    "TE",
    "CSV / Logger",
  ],
  [
    "Biomass Combustor Flue & Airflow Traverse",
    "Thermo Lab Bay 2",
    "Heat gloves, respirator, CO monitor",
    "TE, AN",
    "Field Log + CSV",
  ],
  [
    "Halogen Moisture Analyzer Mash Sampling",
    "Food Process Lab",
    "Lab coat, food-safe gloves",
    "AN",
    "Digital Printout",
  ],
  [
    "Bomb Calorimeter Fuel HHV Testing",
    "Chem Eng Lab 1",
    "Safety shield, O2 cylinder SOP",
    "DE, TE",
    "Lab Sheet",
  ],
] as const

const sources = [
  [
    "2024 Campus Solar Dryer Commissioning Log",
    "Mech Eng Dept",
    "Rev 01 (2024)",
    "Baseline collector thermal efficiency (42%)",
    "Yes",
  ],
  [
    "National Met Agency Solar Irradiance Table",
    "Met Office",
    "2025 Dataset",
    "Monthly GHI reference for Kumasi/Accra",
    "Yes",
  ],
  [
    "Local Co-op Cassava Mash Moisture Records",
    "Agro Co-op",
    "2025 Log",
    "Press cake moisture range (41%–48% WB)",
    "Yes",
  ],
  [
    "Legacy 2019 Wood-Stove Sketch (Unverified)",
    "Student Archive",
    "Undated",
    "Outdated dimensions; excluded from baseline",
    "No",
  ],
  [
    "ASHRAE / FAO Biomass Fuel Property Handbook",
    "FAO / Standard",
    "2022 Ed.",
    "Benchmark HHV for palm kernel shell",
    "Yes",
  ],
] as const

const limitations = [
  [
    "Peak rainy-season cloud cover reduces solar gain by ~35%",
    "Measured Fact",
    "Requires biomass backup",
    "Route to P5 Hybrid Sizing (AC-RD.P5)",
    "AN",
  ],
  [
    "Co-op operator claim of 15 kg/hr wood burn is unweighed",
    "Stakeholder Est.",
    "Cannot use for MEB",
    "Replaced by INS-04 & scale test",
    "DE",
  ],
  [
    "Cyclone fines carryover above 18 m/s not yet tested",
    "Known Gap",
    "Affects P6 DoE matrix",
    "Include airflow factor in AC-RD.P6",
    "TE",
  ],
  [
    "Long-term 30-day corrosion on mild steel ducting",
    "Known Gap",
    "Outside SW40 window",
    "Flag for AC-RD.P3 literature check",
    "DE",
  ],
] as const

const instruments = [
  [
    "Type-K Thermocouple Array + 4-Ch Logger",
    "CAL-THM-2026-11",
    "2026-09-15",
    365,
  ],
  [
    "Hot-Wire Digital Anemometer (0–30 m/s)",
    "CAL-ANM-2026-04",
    "2026-08-10",
    365,
  ],
  ["Halogen Moisture Analyzer (±0.05%)", "CAL-MST-2026-08", "2026-10-01", 180],
  [
    "Oxygen Bomb Calorimeter (Lab Standard)",
    "CAL-CAL-2026-02",
    "2026-07-20",
    365,
  ],
  ["Silicon Pyranometer (0–1500 W/m2)", "CAL-PYR-2026-09", "2026-11-01", 365],
] as const

export const samplePlan: JsonObject = {
  objectives: objectives.map(
    ([objective, answers, parameter, frequency, assigned]) => ({
      objective,
      answers,
      parameter,
      frequency,
      instruments: assigned,
      locked: "Yes",
    })
  ),
  protocols: protocols.map(([protocol, location, safety, lead, format]) => ({
    protocol,
    location,
    safety,
    lead,
    format,
    cleared: "Yes",
  })),
}

export const sampleSources: JsonObject = {
  sources: sources.map(([title, origin, revision, relevance, usable]) => ({
    title,
    origin,
    revision,
    relevance,
    verified: "Yes",
    usable,
  })),
  limitations: limitations.map(
    ([description, evidence, impact, mitigation, owner]) => ({
      description,
      evidence,
      impact,
      mitigation,
      owner,
      status: "Closed",
    })
  ),
}

export const sampleInstruments: JsonObject = {
  reportDate: "2026-12-17",
  instruments: instruments.map(([name, certificate, lastCal, interval]) => ({
    name,
    certificate,
    lastCal,
    interval,
  })),
}
