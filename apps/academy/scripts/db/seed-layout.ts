import type { JsonObject } from "@imhogen/engine/db/schema"

// Constr Reqs & Loads (P5a.1-2) and Math & Constr Groups (P5a.3-4) of the cassava
// peeler, as the sheet 02C has them, without its empty rows. The IDs are not here, as the
// app gives them in this order.

type Row = Record<string, string | number>

const rowsOf = <Key extends string>(
  keys: readonly Key[],
  rows: readonly (readonly (string | number)[])[]
): Row[] =>
  rows.map((row) =>
    Object.fromEntries(keys.map((key, index) => [key, row[index]!]))
  )

const requirements = rowsOf(
  [
    "group",
    "statement",
    "links",
    "propertyClass",
    "tolerance",
    "priority",
    "method",
  ],
  [
    [
      "Frame & Table Assy",
      "Support wet cassava batch (15 kg) and drive loads without permanent deformation.",
      "FID-01, ORG-01",
      "Structural",
      "FoS >= 2.0",
      "F",
      "MM-6, MM-7",
    ],
    [
      "Frame & Table Assy",
      "Fit within student workshop benchtop footprint (850 x 700 x 950 mm max).",
      "ORG-01",
      "Geometry",
      "850x700x950 mm",
      "F",
      "3D CAD Envelope",
    ],
    [
      "Feed Hopper Assy",
      "Guide raw cassava tubers (40–110 mm dia) smoothly into peeling drum without bridging.",
      "FID-02, ORG-02",
      "Geometry",
      "35 deg chute",
      "F",
      "CAD Kinematic",
    ],
    [
      "Peeling/Grating Drum",
      "Maintain 1.5–2.5 mm radial clearance between abrasive drum and housing wall.",
      "FID-05, ORG-03",
      "Geometry",
      "2.0 ±0.5 mm",
      "F",
      "MM-5 / Tolerance",
    ],
    [
      "Peeling/Grating Drum",
      "Sustain nominal drum speed of 450 rpm under full continuous tuber load.",
      "FID-06, ORG-03",
      "Performance",
      "450 ±20 rpm",
      "F",
      "MM-1 Drum Speed",
    ],
    [
      "Drive & Transmission",
      "Convert 1.5 kW single-phase motor power to drum torque via V-belt reduction.",
      "FID-07, ORG-04",
      "Energy",
      "1.5 kW / 2.5:1",
      "F",
      "MM-2 Power/Torque",
    ],
    [
      "Main Drum Shaft",
      "Transmit peak shock torque without torsional yielding or keyway shear.",
      "FID-07, ORG-04",
      "Structural",
      "H7/k6 key; FoS>=2",
      "F",
      "MM-3 Shaft Torsion",
    ],
    [
      "Pillow Block Bearings",
      "Support radial + axial drum loads for >=10,000 hrs L10 bearing fatigue life.",
      "EFID-04, ORG-04",
      "Reliability",
      "L10 >= 10,000 hr",
      "F",
      "MM-8 Bearing Life",
    ],
    [
      "Water Spray & Wash",
      "Provide continuous low-flow rinse (2 L/min) and full washdown drainage.",
      "FID-08, ORG-05",
      "Environmental",
      "Ra <= 1.6 um",
      "F",
      "Hygiene Audit",
    ],
    [
      "Discharge Chute",
      "Discharge 100% peeled/grated output cleanly into collection bin without snagging.",
      "FID-09, ORG-06",
      "Functional",
      ">= 40 deg slope",
      "F",
      "Capacity Calc",
    ],
    [
      "Safety Guarding",
      "Enclose rotating V-belt, pulley, and drum pinch zones with interlocked cover.",
      "FID-11, ORG-07",
      "Safety",
      "ISO 12100 IP54",
      "F",
      "Guard Clearance",
    ],
    [
      "Electrical Control",
      "Isolate 230V AC supply and stop drum motion within <= 3.0 s via E-Stop.",
      "FID-12, ORG-07",
      "Safety",
      "<= 3.0 s stop",
      "F",
      "IEC 60204 Test",
    ],
    [
      "Fastening & Maint",
      "Allow drum removal and belt tensioning by 1 student using metric hand tools <= 25 min.",
      "EFID-02, ORG-01",
      "Serviceability",
      "<= 25 min",
      "S",
      "DFMA Trial",
    ],
    [
      "Material Hygiene",
      "All food-contact surfaces fabricated from food-grade AISI 304 stainless steel.",
      "EFID-05, ORG-03",
      "Material",
      "AISI 304 SS",
      "F",
      "BOM Spec Check",
    ],
    [
      "Ergonomic Lift",
      "Keep total dry machine mass <= 65.0 kg for two-person lab relocation.",
      "ORG-01",
      "Ergonomics",
      "<= 65.0 kg",
      "S",
      "BOM Mass Roll-up",
    ],
  ]
)

const loads = rowsOf(
  ["loadCase", "assembly", "nominal", "factor", "unit", "basis"],
  [
    [
      "Gravity + Batch Load (15 kg cassava + 18 kg drum/shaft)",
      "Frame & Bearings (ORG-01/04)",
      324,
      1.25,
      "N",
      "Static",
    ],
    [
      "Continuous Drum Peeling/Grating Tangential Force (1.5 kW @ 450 rpm)",
      "Drum & Shaft (ORG-03/04)",
      212.2,
      1.5,
      "N",
      "Fatigue",
    ],
    [
      "Peak Tuber Jam Impact Shock Torque (1.5 kW @ 450 rpm)",
      "Shaft Keyway & Pulley",
      31.83,
      2.5,
      "N.m",
      "Shock",
    ],
    [
      "Manual Hopper Lid & Guard Latch Force",
      "Hopper & Guard (ORG-02/07)",
      30,
      1.4,
      "N",
      "Ergonomic",
    ],
    [
      "Washdown Spray & Tropical Ambient (20–38 C)",
      "Enclosure & SS304 Zones",
      38,
      1.15,
      "C",
      "IP54",
    ],
    [
      "Static Tipping Stability at Full Batch Eccentricity",
      "Base Frame & Feet (ORG-01)",
      580,
      2,
      "N",
      "Stability",
    ],
  ]
)

const verified = (rows: readonly Row[]) =>
  rows.map((row) => ({ ...row, status: "Verified" }))

export const sampleConstrReqs: JsonObject = {
  requirements,
  loads: verified(loads),
}

// Those without a calculation have what the sheet writes in its place, and its Key
// Metric. The app works out the results of the others.
const groups = [
  ...rowsOf(
    ["name", "action", "form", "requirements", "models"],
    [
      [
        "Base Frame Weldment",
        "Support all assemblies rigidly",
        "40x40x3 mm S235JR SHS welded frame",
        "RQN-01",
        "MM-6, MM-7",
      ],
      [
        "Peeling/Grating Drum",
        "Abrade skin & grate cassava",
        "Ø300 mm x 450 mm AISI 304 perforated drum",
        "RQN-04, RQN-05",
        "MM-1",
      ],
      [
        "Main Drum Shaft",
        "Support drum & transmit torque",
        "Ø30 mm AISI 316L shaft + H7/k6 keyway",
        "RQN-07",
        "MM-3",
      ],
      [
        "Pillow Block Bearings",
        "Support rotating drum shaft",
        "2x UCP206 bearings bolted to frame",
        "RQN-08",
        "MM-8",
      ],
      [
        "Motor & V-Belt Drive",
        "Deliver 1.5 kW at 2.5:1 ratio",
        "1.5 kW 1400 rpm motor + SPA dual V-belt",
        "RQN-06",
        "MM-2",
      ],
    ]
  ),
  ...rowsOf(
    ["name", "action", "form", "requirements", "otherBasis", "keyMetric"],
    [
      [
        "Feed Hopper Chute",
        "Guide tubers safely into drum",
        "2.0 mm AISI 304 sloped chute (35 deg)",
        "RQN-03",
        "CAD Geom",
        "15 kg batch",
      ],
    ]
  ),
  ...rowsOf(
    ["name", "action", "form", "requirements", "models"],
    [
      [
        "Drum Housing & Clearance",
        "Contain splash & set peel gap",
        "2.0 mm AISI 304 rolled shell (2.0 mm gap)",
        "RQN-04",
        "MM-5",
      ],
    ]
  ),
  ...rowsOf(
    ["name", "action", "form", "requirements", "otherBasis", "keyMetric"],
    [
      [
        "Water Spray Manifold",
        "Rinse starch & peelings",
        "Ø15 mm SS304 pipe + 4x flat-fan nozzles",
        "RQN-09",
        "Flow Calc",
        "2.0 L/min",
      ],
      [
        "Discharge Chute",
        "Direct clean pulp/peeled tuber",
        "2.0 mm AISI 304 tray (40 deg slope)",
        "RQN-10",
        "Capacity",
        "Ra <= 1.6 um",
      ],
      [
        "Belt & Drum Guards",
        "Prevent hand/clothing contact",
        "1.5 mm SS304 interlocked cover",
        "RQN-11",
        "ISO 12100",
        ">=12 mm gap",
      ],
      [
        "E-Stop & IP54 Box",
        "Isolate power & stop <= 3.0 s",
        "IP54 steel enclosure + mushroom E-Stop",
        "RQN-12",
        "IEC 60204",
        "2.1 s stop",
      ],
    ]
  ),
  ...rowsOf(
    ["name", "action", "form", "requirements", "models"],
    [
      [
        "Anti-Vibration Feet",
        "Isolate frame & stabilize",
        "4x M12 rubber leveling pads",
        "RQN-01",
        "MM-7",
      ],
    ]
  ),
  ...rowsOf(
    ["name", "action", "form", "requirements", "otherBasis", "keyMetric"],
    [
      [
        "Fastening System",
        "Enable <=25 min maintenance",
        "Standardized M8 & M10 A2-70 SS bolts",
        "RQN-13",
        "Bolt Preload",
        "2 sizes",
      ],
    ]
  ),
  ...rowsOf(
    ["name", "action", "form", "requirements", "models"],
    [
      [
        "Overall Machine Envelope",
        "Fit workshop benchtop limits",
        "820 x 660 x 910 mm overall frame",
        "RQN-02, RQN-15",
        "MM-6, MM-7",
      ],
    ]
  ),
]

// The sheet has the results. The inputs it does not give were chosen to give those: the
// shell radius, the runout, the span and modulus of the beam, both moments, and the
// rating and load of the bearing.
const calculations: Row[] = [
  {
    purpose: "Drum peripheral speed",
    equation: "Surface speed, V = π·D·N / 60",
    diameter: 300,
    speed: 450,
    limit: 10,
  },
  {
    purpose: "Drum shaft torque",
    equation: "Shaft torque, T = P / (2π·N / 60)",
    power: 1500,
    speed: 450,
    limit: 65,
  },
  {
    purpose: "Shaft torsional shear stress",
    equation: "Torsional stress in a solid shaft, τ = T·r / J",
    torque: 31.83,
    diameter: 30,
    limit: 120,
  },
  {
    purpose: "Shaft bending stress under drum load",
    equation: "Bending stress in a solid shaft, σ = M·c / I",
    bendingMoment: 85,
    diameter: 30,
    limit: 205,
  },
  {
    purpose: "Drum-to-wall radial clearance tolerance",
    equation: "Radial clearance, c = R_shell − R_drum − runout",
    shellRadius: 152,
    drumRadius: 150,
    runout: 0.5,
    targetClearance: 2,
    limit: 1,
  },
  {
    purpose: "Frame beam mid-span deflection",
    equation: "Beam deflection at mid-span, δ = P·L³ / (48·E·I)",
    load: 405,
    span: 800,
    modulus: 200,
    secondMoment: 101972,
    limit: 1,
  },
  {
    purpose: "Static tipping stability factor",
    equation: "Tipping stability, SF = M_restoring / M_overturning",
    restoringMoment: 190,
    overturningMoment: 50,
  },
  {
    purpose: "UCP206 bearing L10 fatigue life",
    equation: "Bearing life, L10 = (C / P)³·10⁶ / (60·N·1000)",
    dynamicRating: 19.5,
    bearingLoad: 2.238,
    speed: 450,
    limit: 10,
  },
]

export const sampleMathGroups: JsonObject = {
  groups: verified(groups),
  calculations,
}
