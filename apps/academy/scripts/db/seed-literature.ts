import type { JsonObject } from "@/db/schema"

// The sheet's sample of 04C, P3.1 and P3.2: the filled rows of its tables. The app gives
// the IDs as it saves them.

const reviews = [
  [
    "Drying Kinetics & Models",
    "Thin-layer & pneumatic flash-drying kinetics for wet cassava mash (45%->12% WB)",
    "RQ-01, OBJ-01",
    "Systematic",
    "EN, 2015–2026",
  ],
  [
    "Solar-Biomass Hybridization",
    "Collector-to-biomass flue heat exchanger coupling & thermal buffering",
    "RQ-02, OBJ-02",
    "Systematic",
    "EN, 2016–2026",
  ],
  [
    "Food-Grade Starch & Cyanide",
    "Gelatinization ceiling (<65 °C) & residual HCN volatility in HQCF",
    "RQ-03, RQ-04",
    "Targeted",
    "EN, 2014–2026",
  ],
  [
    "Prior-Art Patent Guardrail",
    "Strictly technical prior-art review; NEVER a legal patentability or FTO opinion",
    "RQ-01, RQ-02, RQ-03, RQ-04, RQ-05",
    "Technical Only",
    "Global Patents",
  ],
] as const

const searches = [
  [
    "ScienceDirect / Scopus",
    '("cassava" OR "manioc") AND ("flash dryer" OR "pneumatic") AND "kinetics"',
    "2015–2026, Peer-Rev",
    "2026-12-10",
    48,
    6,
  ],
  [
    "IEEE Xplore / Springer",
    '("solar thermal" AND "biomass") AND ("hybrid dryer" OR "heat exchanger")',
    "2016–2026, Eng/Energy",
    "2026-12-10",
    36,
    8,
  ],
  [
    "Google Patents / Espacenet",
    '("pneumatic flash dryer" AND "starch") OR ("solar biomass" AND "cassava")',
    "IPC F26B / A23L",
    "2026-12-11",
    24,
    5,
  ],
  [
    "FAO / CODEX / ISO Stds",
    '"High Quality Cassava Flour" AND ("moisture" OR "cyanide" OR "CODEX 176")',
    "Active Standards",
    "2026-12-11",
    12,
    2,
  ],
  [
    "Citation Snowballing",
    "Backward/forward citation chase from top 4 included flash-drying papers",
    "2014–2026, Manual",
    "2026-12-12",
    14,
    4,
  ],
] as const

const JOURNAL = "Journal Paper"

const PATENT = "Patent (Tech)"

const STANDARD = "Standard / Code"

// The last cell is the reason of an excluded one, which the sheet has in its title.
const sources = [
  [
    "Aregbesola et al. (2021)",
    "Pneumatic Flash Drying of Cassava Mash (J. Food Eng. 10.1016/j.jfe.2021)",
    JOURNAL,
    "RQ-01",
    "Included",
    "High",
  ],
  [
    "Ndirangu & Osei (2023)",
    "Hybrid Solar-Biomass Air Heater Thermal Efficiency (Renew. Energy)",
    JOURNAL,
    "RQ-02",
    "Included",
    "High",
  ],
  [
    "FAO / WHO CODEX (2019)",
    "CXS 176-1989 Standard for Edible Cassava Flour (Moisture <=12%, HCN <=10 mg/kg)",
    STANDARD,
    "RQ-03",
    "Included",
    "High",
  ],
  [
    "Okafor et al. (2020)",
    "Starch Gelatinization Thresholds in Flash-Dried HQCF (LWT Food Sci.)",
    JOURNAL,
    "RQ-03",
    "Included",
    "High",
  ],
  [
    "IITA / Adebayo (2022)",
    "Field Performance of Small-Scale Cassava Flash Dryers in West Africa",
    "Technical Report",
    "RQ-04",
    "Included",
    "Medium",
  ],
  [
    "EP3418669A1 (2019)",
    "Pneumatic Flash Dryer with Cyclone Heat Recovery (Tech Prior Art Only)",
    PATENT,
    "RQ-01",
    "Included",
    "Medium",
  ],
  [
    "WO2021144820A1 (2021)",
    "Solar-Assisted Biomass Flue Gas Heat Exchanger (Tech Prior Art Only)",
    PATENT,
    "RQ-02",
    "Included",
    "Medium",
  ],
  [
    "ASABE S352.2 (2020)",
    "Moisture Measurement — Unground Grain & Root Flour Oven Method",
    STANDARD,
    "RQ-04",
    "Included",
    "High",
  ],
  [
    "Kofi & Mensah (2018)",
    "Open-Sun Drying of Sliced Cassava Chips",
    JOURNAL,
    "RQ-01",
    "Excluded (Screen)",
    "Medium",
    "Wrong regime",
  ],
  [
    "CN109855312A (2019)",
    "Microwave Vacuum Starch Dryer",
    PATENT,
    "RQ-02",
    "Excluded (Full)",
    "Low",
    "Off-grid cost ceiling",
  ],
] as const

export const sampleSearch: JsonObject = {
  reviews: reviews.map(([dimension, scope, answers, depth, languageYears]) => ({
    dimension,
    scope,
    answers,
    depth,
    languageYears,
    techOnly: "Yes",
    status: "Locked",
  })),
  searches: searches.map(
    ([database, query, filters, searchDate, found, duplicates]) => ({
      database,
      query,
      filters,
      searchDate,
      found,
      duplicates,
      status: "Executed",
    })
  ),
}

export const sampleScreening: JsonObject = {
  sources: sources.map(
    ([author, title, type, questions, stage, quality, reason]) => ({
      author,
      title,
      type,
      questions,
      stage,
      quality,
      ...(reason !== undefined && { reason }),
    })
  ),
  droppedUnlisted: 99,
}
