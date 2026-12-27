import type { JsonObject } from "@imhogen/engine/db/schema"

// Prelim Layout (P5a.5), Definitive Spec (P5b.1-2) and CAD Clash & DFMA (S02.3.3)
// of the cassava peeler, as the sheet 02C has them, without its empty rows. The kept
// IDs are not here, as the app gives them in this order.

type Row = Record<string, string | number>

const rowsOf = <Key extends string>(
  keys: readonly Key[],
  rows: readonly (readonly (string | number)[])[]
): Row[] =>
  rows.map((row) =>
    Object.fromEntries(keys.map((key, index) => [key, row[index]!]))
  )

const overallSize = rowsOf(
  ["dimension", "allowed", "setBy", "machine"],
  [
    ["Length", 850, "RQN-02", 820],
    ["Width", 700, "RQN-02", 660],
    ["Height", 950, "RQN-02", 910],
  ]
)

// Leaves CG-14 out, so it shows under "Groups not in any zone".
const zones = rowsOf(
  [
    "name",
    "groups",
    "length",
    "width",
    "height",
    "datum",
    "clearance",
    "mass",
    "status",
  ],
  [
    [
      "Base Frame & Feet",
      "CG-01, CG-12, CG-13",
      820,
      660,
      450,
      "Floor / Datum A",
      ">= 20 mm feet",
      21.5,
      "Locked",
    ],
    [
      "Peeling/Grating Chamber",
      "CG-02, CG-07",
      480,
      380,
      380,
      "Drum Axis C/L",
      "2.0 mm radial gap",
      14.2,
      "Locked",
    ],
    [
      "Feed Hopper Bay",
      "CG-06",
      340,
      280,
      300,
      "Top Rim Datum B",
      "35 deg feed slope",
      4.5,
      "Locked",
    ],
    [
      "Shaft & Bearing Mounts",
      "CG-03, CG-04",
      560,
      140,
      140,
      "Coaxial C/L",
      "H7/g6 bearing fit",
      6.8,
      "Locked",
    ],
    [
      "Motor & V-Belt Bay",
      "CG-05, CG-10",
      380,
      280,
      260,
      "Lower Rear Rail",
      ">= 12 mm guard gap",
      14,
      "Locked",
    ],
    [
      "Spray, Chute & Control",
      "CG-08, CG-09, CG-11",
      360,
      300,
      240,
      "Front Splash Zone",
      "IP54 isolation",
      3.4,
      "Locked",
    ],
  ]
)

export const samplePrelimLayout: JsonObject = {
  overallSize,
  zones,
}

// 12 parts totalling GHS 4,280 (GHS 80 over the 4,200 cap). Parts with no math model
// put the sheet's strength note in Other Strength Basis.
const parts: Row[] = [
  ...rowsOf(
    [
      "name",
      "material",
      "treatment",
      "models",
      "cadFileName",
      "quantity",
      "unitCost",
      "tolerance",
    ],
    [
      [
        "Base Frame Weldment",
        "S235JR Mild Steel",
        "Epoxy Food Coat",
        "MM-6, MM-7",
        "IGA-CP-FRM-001.iam",
        1,
        520,
        "ISO 2768-mK; ±1.0 mm",
      ],
      [
        "Peeling/Grating Drum",
        "AISI 304 SS",
        "Laser Perf + Passiv",
        "MM-1",
        "IGA-CP-DRM-001.ipt",
        1,
        680,
        "±0.5 mm runout",
      ],
      [
        "Main Drum Shaft (Ø30)",
        "AISI 316L SS",
        "Stress-Relieved",
        "MM-3, MM-4",
        "IGA-CP-DRM-002.ipt",
        1,
        290,
        "Ø30 g6 bearing seat",
      ],
      [
        "Pillow Block UCP206",
        "Cast / 52100 Steel",
        "Sealed COTS",
        "MM-8",
        "COTS-BRG-UCP206.ipt",
        2,
        140,
        "H7 housing; grease fit",
      ],
      [
        "1.5 kW Electric Motor",
        "COTS Motor",
        "IP54 Factory",
        "MM-2",
        "COTS-MTR-1500W.iam",
        1,
        950,
        "Coaxial / belt align",
      ],
      [
        "SPA V-Belt & Pulleys",
        "Cast Iron / Rubber",
        "Balanced COTS",
        "MM-2",
        "COTS-DRV-SPA25.iam",
        1,
        260,
        "2.5:1 ratio; ±0.5 mm",
      ],
      [
        "Drum Shell & Housing",
        "AISI 304 SS",
        "Rolled 2B",
        "MM-5",
        "IGA-CP-HSG-001.ipt",
        1,
        410,
        "2.0 ±0.5 mm drum gap",
      ],
    ]
  ),
  ...rowsOf(
    [
      "name",
      "material",
      "treatment",
      "otherBasis",
      "cadFileName",
      "quantity",
      "unitCost",
      "tolerance",
    ],
    [
      [
        "Feed Hopper Chute",
        "AISI 304 SS",
        "2B Brushed",
        "CAD Geom",
        "IGA-CP-FED-001.ipt",
        1,
        220,
        "35 deg ±1 deg",
      ],
      [
        "Discharge Chute",
        "AISI 304 SS",
        "Electropolished",
        "Hygiene",
        "IGA-CP-DIS-001.ipt",
        1,
        180,
        "Ra <= 1.6 um",
      ],
      [
        "Water Spray Manifold",
        "AISI 304 SS",
        "TIG Welded",
        "Flow",
        "IGA-CP-WTR-001.iam",
        1,
        130,
        "2.0 L/min @ 1.5 bar",
      ],
      [
        "Interlocked Belt Guard",
        "AISI 304 SS",
        "Deburred R>=1.5",
        "ISO 12100",
        "IGA-CP-SAF-001.ipt",
        1,
        145,
        ">=12 mm clearance",
      ],
      [
        "E-Stop & IP54 Panel",
        "Steel / Polymer",
        "IP54 Sealed",
        "IEC 60204",
        "COTS-ELC-IP54.iam",
        1,
        215,
        "<=3.0 s stop",
      ],
    ]
  ),
]

export const sampleDefinitiveSpec: JsonObject = {
  parts,
}

// Same parts with the motor at GHS 870 so the BOM totals GHS 4,200 (0 left).
export const sampleDefinitiveSpecSettled: JsonObject = {
  parts: parts.map((row) =>
    row.name === "1.5 kW Electric Motor" ? { ...row, unitCost: 870 } : row
  ),
}

const cad = rowsOf(
  ["packageName", "scope", "treeClean", "clashes", "fitsLocked", "bomLines"],
  [
    [
      "IGA-CP-FRM-000.iam",
      "40x40x3 SHS Base Frame & 4x M12 Leveling Feet",
      "Yes",
      0,
      "Yes",
      4,
    ],
    [
      "IGA-CP-DRM-000.iam",
      "Ø300 Perforated Drum, Ø30 g6 Shaft & 2x UCP206",
      "Yes",
      0,
      "Yes",
      5,
    ],
    [
      "IGA-CP-FED-000.iam",
      "Feed Hopper, Drum Housing & Discharge Chute",
      "Yes",
      0,
      "Yes",
      4,
    ],
    [
      "IGA-CP-WTR-000.iam",
      "Water Spray Manifold, Nozzles & Drain Valve",
      "Yes",
      0,
      "Yes",
      3,
    ],
    [
      "IGA-CP-DRV-000.iam",
      "1.5 kW Motor, SPA Pulleys, Belt & IP54 Panel",
      "Yes",
      0,
      "Yes",
      4,
    ],
    [
      "IGA-CP-SAF-000.iam",
      "Interlocked Belt Guard & Quick-Release Latches",
      "Yes",
      0,
      "No",
      2,
    ],
  ]
)

// DFM-03 has target 20 with DS-008 (first phase asks for at most 20 min); DFM-04 has
// DS-015; the others have no spec because the sheet's numbers point to other subjects.
const dfma: Row[] = [
  {
    id: "DFM-01",
    criterion: "Part Count Consolidation",
    basis: "Unique parts in Preliminary BOM",
    target: 30,
    unit: "Parts",
  },
  {
    id: "DFM-02",
    criterion: "Fastener Standardization",
    basis: "Standardized A2-70 stainless bolt sizes (M8/M10)",
    target: 3,
    actual: 2,
    unit: "Sizes",
  },
  {
    id: "DFM-03",
    criterion: "Maintenance Time",
    basis: "Single student hand-tool swap & clean",
    target: 20,
    actual: 18,
    unit: "Minutes",
    spec: "DS-008",
  },
  {
    id: "DFM-04",
    criterion: "Total Dry Machine Mass",
    basis: "Zone roll-up vs. 65.0 kg benchtop limit",
    unit: "kg",
    spec: "DS-015",
  },
  {
    id: "DFM-05",
    criterion: "Guard Interlock & Edges",
    basis: "Deburred R>=1.5 mm & captive latch check",
    target: 100,
    actual: 85,
    unit: "% Done",
  },
]

export const sampleCadDfma: JsonObject = {
  cad,
  dfma,
}

// Same CAD & DFMA with CAD-06 Fits Locked? = Yes and DFM-05 at 100%, so G-3.8 and
// G-3.9 pass.
export const sampleCadDfmaSettled: JsonObject = {
  cad: cad.map((row) =>
    row.packageName === "IGA-CP-SAF-000.iam"
      ? { ...row, fitsLocked: "Yes" }
      : row
  ),
  dfma: dfma.map((row) =>
    row.id === "DFM-05" ? { ...row, actual: 100 } : row
  ),
}
