import { idAtPlace } from "@imhogen/engine/fields/item-grid"

import type { JsonObject } from "@/db/schema"

// The sheet's sample of 04D, P4.1 and P4.2: the filled rows of their tables. The app
// gives the IDs as it saves them.

const boundaryRows = [
  [
    "Throughput Basis",
    "1,000 kg/hr wet cassava mash feed (42.0% -> 12.0% WB moisture)",
    "04A OBJ-01",
    "DE",
    "Exclude batch <200 kg/hr",
  ],
  [
    "Ambient & Energy",
    "30 °C, 75% RH ambient; 5.0 kWh/m²/day solar irradiance baseline",
    "04B DAT-01..05",
    "AN",
    "Normalize vendor kW/fuel",
  ],
  [
    "Product Quality",
    "Food-grade SS304 contact; <= 75 °C mash temp to preserve whiteness",
    "04C EVD-02",
    "DE",
    "Reject scorching >80 °C",
  ],
  [
    "Non-Feasibility Rule",
    "Benchmarking compares options only; feasibility proven in 04E (SW04)",
    "S01 Policy",
    "PL",
    "No premature Go/No-Go",
  ],
] as const

const LINEAR = "Linear min-max 1–5 across alts"

// The last five are the values of ALT-01 to ALT-05.
const criterionRows = [
  [
    "Technical",
    "Specific Thermal Energy Consumption",
    "MJ/kg H2O evap",
    "Lower Better",
    25,
    LINEAR,
    [4.8, 5.2, 3.6, 6.5, 3.9],
  ],
  [
    "Technical",
    "Solar / Renewable Thermal Fraction",
    "% Renewable",
    "Higher Better",
    20,
    LINEAR,
    [0, 65, 88, 100, 15],
  ],
  [
    "Quality",
    "Product Whiteness & Starch Retention",
    "1–5 Lab Score",
    "Higher Better",
    20,
    "5 = >=92% whiteness, 0 scorch",
    [4.2, 4, 4.7, 3.1, 4.8],
  ],
  [
    "Economic",
    "Estimated Installed CAPEX (1,000 kg/hr)",
    "USD ($k)",
    "Lower Better",
    15,
    LINEAR,
    [95, 62, 74, 38, 118],
  ],
  [
    "Operational",
    "Local Maintainability & Spares Access",
    "1–5 Field Score",
    "Higher Better",
    10,
    "5 = 100% local shop spares",
    [3.5, 4.4, 4.5, 4.8, 2.5],
  ],
  [
    "Market/Ops",
    "24/7 Weather-Independent Continuity",
    "1–5 Ops Score",
    "Higher Better",
    10,
    "5 = Full hybrid/grid backup",
    [4.8, 4.3, 4.6, 2, 3.2],
  ],
] as const

const optionRows = [
  [
    "Direct Diesel-Fired Flash Dryer (Baseline)",
    "Diesel",
    "Imported Commercial OEM",
    9,
    "Indep. Measured",
    "High",
    2025,
  ],
  [
    "Biomass-Only Indirect Air-Heater Flash Dryer",
    "Biomass",
    "Regional Agro-Tech Ltd",
    8,
    "Peer-Reviewed Lit",
    "High",
    2024,
  ],
  [
    "Hybrid Solar-Thermal (ETC) + Biomass Gasifier Flash Dryer",
    "Hybrid",
    "Proposed IGA-RD01 Target",
    6,
    "Indep. Measured",
    "High",
    2026,
  ],
  [
    "Pure Solar Greenhouse Tunnel Dryer (Batch)",
    "Solar",
    "Local NGO / Cooperative",
    8,
    "Peer-Reviewed Lit",
    "Medium",
    2024,
  ],
  [
    "Electric Resistance / Heat-Pump Rotary Dryer",
    "Electric",
    "Industrial Grid OEM",
    9,
    "Vendor Spec",
    "Medium",
    2025,
  ],
] as const

export const sampleCriteria: JsonObject = {
  boundaries: boundaryRows.map(
    ([dimension, basis, source, owner, guardrail]) => ({
      dimension,
      basis,
      source,
      owner,
      normalized: "Yes",
      guardrail,
      status: "Locked",
    })
  ),
  criteria: criterionRows.map(
    ([dimension, name, unit, direction, weight, scoringRule]) => ({
      dimension,
      name,
      unit,
      direction,
      weight,
      scoringRule,
      approved: "Yes",
    })
  ),
}

// An option has no ID before it is saved, so its values go under its place. P4.1 is
// saved first and has given the criteria theirs.
export const sampleRegistry: JsonObject = {
  alternatives: optionRows.map(
    ([
      technology,
      shortName,
      origin,
      trl,
      evidence,
      credibility,
      dataYear,
    ]) => ({
      technology,
      shortName,
      origin,
      trl,
      evidence,
      credibility,
      dataYear,
      included: "Yes",
    })
  ),
  rawData: {
    own: {},
    cells: Object.fromEntries(
      optionRows.map((_, option) => [
        idAtPlace(option),
        Object.fromEntries(
          criterionRows.map(([, , , , , , values], criterion) => [
            `CRT-0${criterion + 1}`,
            { value: values[option]! },
          ])
        ),
      ])
    ),
  },
}
