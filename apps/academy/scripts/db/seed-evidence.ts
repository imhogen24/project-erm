import type { JsonObject } from "@/db/schema"

// The sheet's sample of 04C, P3.3 and P3.4: the filled rows of their tables. The app
// gives the IDs as it saves them.

const evidenceRows = [
  [
    "LIT-01",
    "RQ-01",
    "Lab-scale pneumatic flash column (80–140 C, 12–18 m/s air)",
    "Residence time 2.8–3.5 s achieves 45%->11.5% WB at 120 C inlet",
    "Tested on sieved <2 mm mash only",
    "Kinetics",
  ],
  [
    "LIT-02",
    "RQ-02",
    "Forced-convection solar collector + biomass furnace CFD & test",
    "Hybrid mode holds 115±5 C under 65% cloud cover; 58% thermal eff.",
    "Requires induced-draft blower 1.5 kW",
    "Thermal",
  ],
  [
    "LIT-03",
    "RQ-03",
    "International food-safety standard for edible HQCF",
    "Max moisture 12.0% WB; max total hydrocyanic acid 10 mg/kg",
    "Mandatory export & local food threshold",
    "Quality",
  ],
  [
    "LIT-04",
    "RQ-03",
    "DSC calorimetry & pasting viscosity across drying air temps",
    "Product temp >65 C causes premature starch gelatinization (>18%)",
    "Air inlet can reach 135 C if residence <3 s",
    "Quality",
  ],
  [
    "LIT-05",
    "RQ-04",
    "Multi-site survey of 14 small-scale flash dryers in West Africa",
    "Specific fuel consumption 2.4–3.8 MJ/kg water evaporated",
    "High variation from wet-cake lumpiness",
    "Energy",
  ],
  [
    "LIT-06",
    "RQ-01",
    "Technical prior-art review of cyclone heat recovery flash column",
    "Recirculating 25% exhaust air cuts fuel use 14% with cyclone trap",
    "Fine starch carryover risk if cyclone <96%",
    "Kinetics",
  ],
  [
    "LIT-07",
    "RQ-02",
    "Technical prior-art review of shell-and-tube flue heat exchanger",
    "SS304 tube bank prevents smoke taint in food-grade drying air",
    "Needs weekly soot-brush access hatch",
    "Thermal",
  ],
  [
    "LIT-08",
    "RQ-04",
    "Standardized gravimetric moisture oven protocol (130 C, 1 hr)",
    "Reference benchmark for calibrating field halogen moisture analyzer",
    "Sample mass 2–3 g +/- 0.001 g",
    "Method",
  ],
] as const

const priorArtRows = [
  [
    "EP3418669A1",
    "Single-pass vertical flash tube + exhaust recycle",
    "120–150 C, 15 m/s",
    "Low residence time (<3 s)",
    "No solar pre-heat integration",
  ],
  [
    "WO2021144820A1",
    "Solar collector + biomass flue shell-and-tube HX",
    "70–130 C, Indirect",
    "Zero smoke taint in food",
    "Batch cabinet only; slow drying",
  ],
  [
    "IITA Flash Dryer v3",
    "Diesel/kerosene direct-fired pneumatic column",
    "130–160 C, 500 kg/hr",
    "Proven West Africa cassava use",
    "High fossil fuel cost; no solar",
  ],
  [
    "Cabinet Tray Dryer",
    "Natural/forced convection batch trays",
    "60–75 C, 8–12 hrs",
    "Simple low-CAPEX build",
    "Violates <4 hr hygiene/HCN speed",
  ],
] as const

const themeRows = [
  [
    "Pneumatic Drying Kinetics",
    "2.8–3.5 s residence at 115–130 C dries <2 mm mash to <=12% WB",
    "Lump dispersion varies strongly above 45% initial moisture",
    "Require pre-dewatering <=42% & hammer mill",
    "EVD-01, EVD-05",
    "Low",
  ],
  [
    "Solar-Biomass Coupling",
    "Indirect SS304 HX avoids smoke taint while stabilizing 115 C",
    "Solar fraction drops from 45% to 12% during overcast days",
    "Size biomass burner for 100% peak backup",
    "EVD-02, EVD-07",
    "Medium",
  ],
  [
    "Starch & HCN Quality",
    "Product temp <65 C preserves native starch & meets CODEX 176",
    "Rapid flash drying vs. slow HCN volatilization trade-off",
    "Test mash pH & pre-fermentation in P6 DoE",
    "EVD-03, EVD-04",
    "Medium",
  ],
  [
    "Exhaust Heat Recovery",
    "25% cyclone exhaust recycle saves ~14% thermal fuel input",
    "Cyclone fines carryover increases above 18 m/s duct velocity",
    "Cap cyclone velocity & check in P4/P5",
    "EVD-06, EVD-08",
    "Low",
  ],
] as const

const gapRows = [
  [
    "Exact solar-vs-biomass CAPEX/OPEX break-even",
    "Literature lacks local West African biomass & collector pricing",
    "P4",
    "MCDA & Cost Benchmark",
    "AN",
    "High",
  ],
  [
    "Optimal inlet temp (115 vs 130 C) for <10 mg/kg HCN",
    "Conflicting residence-time vs. HCN kinetics in wet mash",
    "P6",
    "2^3 Factorial Bench Test",
    "TE",
    "High",
  ],
  [
    "Overall plant energy closure & fan sizing margin",
    "Requires full thermodynamic & psychrometric feasibility check",
    "P5",
    "Go/No-Go Energy Model",
    "DE",
    "Medium",
  ],
  [
    "Cyclone fines loss rate at 1,000 kg/hr scale",
    "Lab papers tested <50 kg/hr columns only",
    "P7",
    "Pilot Cyclone PoC Run",
    "TE",
    "Medium",
  ],
] as const

export const sampleEvidence: JsonObject = {
  evidence: evidenceRows.map(
    ([source, questions, methodology, findings, assumptions, theme]) => ({
      source,
      questions,
      methodology,
      findings,
      assumptions,
      theme,
      verified: "Yes",
    })
  ),
  priorArt: priorArtRows.map(
    ([reference, mechanism, window, strength, gap]) => ({
      reference,
      mechanism,
      window,
      strength,
      gap,
      legalClaim: "No (Tech Only)",
      status: "Reviewed",
    })
  ),
}

export const sampleSynthesis: JsonObject = {
  themes: themeRows.map(
    ([theme, consensus, conflicts, implication, evidence, uncertainty]) => ({
      theme,
      consensus,
      conflicts,
      implication,
      evidence,
      uncertainty,
      verified: "Yes",
    })
  ),
  gaps: gapRows.map(
    ([question, whyOpen, downstream, method, owner, priority]) => ({
      question,
      whyOpen,
      downstream,
      method,
      owner,
      priority,
      routed: "Yes",
    })
  ),
}
