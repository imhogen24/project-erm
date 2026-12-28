import type { JsonObject } from "@imhogen/engine/db/schema"

import { NOT_RUN } from "@/lib/failed-tests"
import { AT_LEAST, AT_MOST } from "@/lib/spec-lists"
import { BUILD_SAFETY, PROTO_KIT, TEST_VS_SPEC } from "@/lib/tool-id"
import {
  CLOSED,
  COMPLETE,
  FAIL,
  IN_PROGRESS,
  KITTED,
  MAJOR,
  MINOR,
  NO,
  NOT_YET,
  OPEN,
  PASS,
  PENDING,
  RUN,
  YES,
} from "@/workbooks/02F/lists"
import { tableOf } from "@/lib/gate"

import { samplePartsDrawing } from "./parts"
import { sampleSpec } from "./spec"

// The answers of the sixth phase of a product design project (02F), from its sheet: as
// the sheet has them, with the emergency stop still being wired and one deviation open,
// and with everything passed.

const BETA = "Beta (Prod-Rep)"

const HYBRID = "Hybrid Make/Buy"

type KitTuple = [
  name: string,
  parts: string,
  tier: string,
  makeBuy: string,
  cost: number,
]

const kits: JsonObject[] = (
  [
    [
      "Base Frame & SS304 Feed Hopper",
      "BOM-01, BOM-02",
      BETA,
      "In-House Make",
      860,
    ],
    [
      "Peeling Drum & Abrasive SS304 Liner",
      "BOM-03, BOM-04",
      BETA,
      HYBRID,
      740,
    ],
    [
      "Grating Drum, Ø25 316L Shaft & UCP205",
      "BOM-05, BOM-06, BOM-07",
      BETA,
      HYBRID,
      810,
    ],
    [
      "1.5 kW 1-Ph Motor, Belt Pulleys & Guard",
      "BOM-09, BOM-10, BOM-11",
      "Beta (COTS)",
      "Vendor Buy",
      980,
    ],
    [
      "2.0 mm Upper Guard & Discharge Chute",
      "BOM-08, BOM-12, BOM-13, BOM-16",
      BETA,
      "In-House Make",
      470,
    ],
    [
      "IP54 E-Stop Switch Box, Cable & Fasteners",
      "BOM-14, BOM-15, BOM-17, BOM-18",
      "Alpha/Beta",
      "Vendor Buy",
      420,
    ],
  ] satisfies KitTuple[]
).map(([name, parts, tier, makeBuy, cost]) => ({
  name,
  parts,
  tier,
  makeBuy,
  quantity: 1,
  cost,
  certified: YES,
  status: KITTED,
}))

type StepTuple = [
  operation: string,
  owner: string,
  holdPoint: string,
  estimatedHours: number,
  actualHours: number,
]

const steps: JsonObject[] = (
  [
    [
      "Laser-cut & bend SS304 hopper, chute & 2.0 mm belt/drum guard",
      "TE",
      "Flatness ±0.5 mm",
      7,
      7.5,
    ],
    [
      "Weld 40x40x3 SHS frame in jig & apply food-safe epoxy coat",
      "TE",
      "Squareness ±1.0 mm",
      9,
      9.5,
    ],
    [
      "CNC-turn Ø25 mm 316L shaft (H7/g6) & keyway for grating drum",
      "CA",
      "Micrometer journal check",
      5,
      5,
    ],
    [
      "TIG-weld peeling drum abrasive tabs & electropolish SS304 chute",
      "TE",
      "Ra <=1.6 µm visual",
      6,
      6.5,
    ],
    [
      "Assemble rails, UCP205 bearings, 1.5 kW motor, belts & guards",
      "TE",
      "0.10 mm drum runout",
      8,
      8.5,
    ],
    [
      "Wire IP54 E-stop switch box, earth continuity & pre-test guard check",
      "PL",
      "LOTO & >=180° probe",
      4,
      4,
    ],
  ] satisfies StepTuple[]
).map(([operation, owner, holdPoint, estimatedHours, actualHours]) => ({
  operation,
  owner,
  filesReady: YES,
  holdPoint,
  estimatedHours,
  actualHours,
  status: COMPLETE,
}))

type DeviationTuple = [
  part: string,
  type: string,
  observation: string,
  severity: string,
  owner: string,
]

const deviations: JsonObject[] = (
  [
    [
      "BOM-05",
      "Alignment Shim",
      "Added 0.5 mm SS shim under rear UCP205 block for belt alignment",
      MINOR,
      "TE",
    ],
    [
      "BOM-12",
      "Mount Slot Mod",
      "Opened 3rd mount slot +1.5 mm for smooth thumb-screw seating",
      MAJOR,
      "CA",
    ],
    [
      "BOM-07",
      "Deburr / Fit",
      "Hand-lapped keyway edge for smooth H7/k6 pulley hub slide",
      MINOR,
      "TE",
    ],
    [
      "BOM-02",
      "Edge Deburr",
      "Added food-grade silicone edge trim on cassava feed lip",
      MINOR,
      "TE",
    ],
    [
      "BOM-14",
      "Strain Relief",
      "Added internal P-clip strain relief inside IP54 enclosure",
      MINOR,
      "PL",
    ],
  ] satisfies DeviationTuple[]
).map(([part, type, observation, severity, owner]) => ({
  part,
  type,
  observation,
  cadSynced: YES,
  severity,
  owner,
  status: CLOSED,
}))

type CheckTuple = [
  item: string,
  target: string,
  measured: string,
  method: string,
  owner: string,
]

const checks: JsonObject[] = (
  [
    [
      "Belt & Drum Guard Probe Check",
      "Zero finger access (>=180° hood)",
      "10 mm max gap; 0 access",
      "ISO 12100 probe",
      "TE",
    ],
    [
      "E-Stop & Earth Continuity (LOTO)",
      "< 0.1 Ohm earth; <=3.0 s stop",
      "0.04 Ohm; 2.3 s coast-down",
      "Multimeter & timer",
      "PL",
    ],
    [
      "Peeling & Grating Drum Concentricity",
      "<= 0.10 mm radial runout",
      "0.07 mm radial runout",
      "Dial indicator",
      "TE",
    ],
    [
      "V-Belt Tension & Pulley Alignment",
      "<= 1.0 mm straightedge offset",
      "0.4 mm offset; 8 mm defl",
      "Straightedge & gauge",
      "TE",
    ],
    [
      "Benchtop Anti-Vibration Feet Seating",
      "0 wobble on flat workshop bench",
      "0 wobble (4 feet)",
      "Spirit level",
      "TE",
    ],
  ] satisfies CheckTuple[]
).map(([item, target, measured, method, owner]) => ({
  item,
  target,
  measured,
  method,
  owner,
  result: PASS,
}))

const withRow = (
  rows: readonly JsonObject[],
  at: number,
  cells: JsonObject
): JsonObject[] =>
  rows.map((row, index) => (index === at ? { ...row, ...cells } : row))

// Ready to pass to saveScreen, which gives the kept IDs. P6.2 is without its drawing.
export const sampleProtoKitPassed: JsonObject = { kits, steps }

export const sampleBuildSafetyPassed: JsonObject = {
  differs: YES,
  deviations,
  checks,
}

// The same as on the sheet: TRV-06 in work, and DEV-02 open and not in the CAD yet.
export const sampleProtoKit: JsonObject = {
  kits,
  steps: withRow(steps, 5, { status: IN_PROGRESS }),
}

export const sampleBuildSafety: JsonObject = {
  ...sampleBuildSafetyPassed,
  deviations: withRow(deviations, 1, { cadSynced: PENDING, status: OPEN }),
}

// DS-022 and DS-023, which a prototype is tested against.
export const testedSpecs: JsonObject[] = [
  {
    property: "Pr1 Function",
    parameter: "Peeling efficiency on fresh tubers",
    priority: "F",
    comparison: AT_LEAST,
    target: 92,
    unit: "%",
    method: "Weighed skin left on the tuber",
    sources: "LP-001",
  },
  {
    property: "Pr3 Operational",
    parameter: "Water leaking from the lower chute after a 20-hour washdown",
    priority: "S",
    comparison: AT_MOST,
    target: 0,
    unit: "drops/min",
    method: "Counted drops at the lip",
    sources: "LP-010",
  },
]

// The Master Design Spec with those two, as it is saved, for tests that put it there.
export const sampleTestedSpec: JsonObject = {
  ...sampleSpec,
  specifications: [
    ...tableOf(sampleSpec, "specifications"),
    ...testedSpecs,
  ].map((row, index) => ({
    id: `DS-${String(index + 1).padStart(3, "0")}`,
    ...row,
  })),
}

type TestTuple = [
  metric: string,
  spec: string,
  kind: "Performance" | "Safety",
  reference: string,
  // What passes the target, and what fails it.
  passes: number,
  fails: number,
  observations: string,
]

// The six tests of the sheet. Its TST-06 failed with 4 drops a minute.
const tests: TestTuple[] = [
  [
    "Peeling Efficiency (Fresh Tubers)",
    "DS-022",
    "Performance",
    "MM-1 (22 m/s)",
    94.2,
    88,
    "Clean skin removal across 3 cassava sizes",
  ],
  [
    "Continuous Grating Throughput",
    "DS-001",
    "Performance",
    "MM-2 (1.5 kW)",
    168,
    140,
    "Zero motor bog-down under full hopper",
  ],
  [
    "Residual Pulp / Flesh Loss",
    "DS-002",
    "Performance",
    "MM-4 (Abrasive)",
    3.8,
    12,
    "Well within the target for flesh lost with the peel",
  ],
  [
    "E-Stop Coast-Down Stop Time",
    "DS-010",
    "Safety",
    "Braking Spec",
    2.3,
    3.4,
    "Meets ISO 12100 coast-down safety limit",
  ],
  [
    "Guard Harmonic & Acoustic Noise",
    "DS-012",
    "Safety",
    "SIM-05 (48.5 Hz)",
    75.1,
    80,
    "2.0 mm SS304 guard eliminates buzz",
  ],
  [
    "20-Hr Washdown & Hopper Seal",
    "DS-023",
    "Performance",
    "LP-010 Washdown",
    0,
    4,
    "Silicone seal bead needed on lower chute",
  ],
]

// The three change orders of the sheet. The first waits for TST-06 to be run again.
const waitingOrder: JsonObject = {
  change: "Add food-grade EPDM gasket + TIG seal weld on lower chute lip",
  category: "Material / Seal",
  links: "TST-06",
  cadRevB: YES,
  regression: "TST-06",
  testedAgain: NO,
  owner: "DE",
  status: OPEN,
}

const closedOrders: JsonObject[] = [
  {
    change: "Update DWG-07 & DXF-06 belt guard slot +1.5 mm for thumb screw",
    category: "CAD / Drawing",
    links: "DEV-02",
    cadRevB: YES,
    regression: "FIT-01",
    testedAgain: YES,
    owner: "CA",
    status: CLOSED,
  },
  {
    change: "Add 0.5 mm SS shim pack to BOM for rear UCP205 alignment",
    category: "Assembly / BOM",
    links: "DEV-01",
    cadRevB: YES,
    regression: "FIT-04",
    testedAgain: YES,
    owner: "TE",
    status: CLOSED,
  },
]

// The tests as they are saved: every one passed, but for those given by their ID on
// Fail, Not run or Not yet. Under them are the two closed change orders, about DEV-02 and
// DEV-01. Ready for saveScreen, without its drawing.
export const sampleTests = (
  results: Readonly<Record<string, string>> = {}
): JsonObject => ({
  tests: tests.map(
    ([metric, spec, kind, reference, passes, fails, observations], index) => {
      const result = results[`TST-0${index + 1}`]

      return {
        metric,
        spec,
        kind,
        reference,
        observations,
        ...(result === NOT_RUN || result === NOT_YET
          ? { ran: result }
          : { ran: RUN, measured: result === FAIL ? fails : passes }),
      }
    }
  ),
  changeOrders: closedOrders,
})

// As on the sheet, where only TST-06 failed, with its three change orders.
export const sampleTestsOfSheet: JsonObject = {
  ...sampleTests({ "TST-06": FAIL }),
  changeOrders: [waitingOrder, ...closedOrders],
}

// The same tests before the machine is cleared: planned, and none of them run.
export const sampleTestsPlanned: JsonObject = {
  tests: tests.map(([metric, spec, kind, reference]) => ({
    metric,
    spec,
    kind,
    reference,
    ran: NOT_YET,
  })),
}

const prefixes = {
  kits: "SRC",
  steps: "TRV",
  deviations: "DEV",
  checks: "FIT",
  tests: "TST",
  changeOrders: "ECO-P6",
}

// One of them with its kept IDs filled in, for pure tests.
export const prototypeSaved = (payload: JsonObject): JsonObject => ({
  ...payload,
  ...Object.fromEntries(
    Object.entries(prefixes).flatMap(([table, prefix]) =>
      payload[table] === undefined
        ? []
        : [
            [
              table,
              tableOf(payload, table).map((row, index) => ({
                id: `${prefix}-0${index + 1}`,
                ...row,
              })),
            ],
          ]
    )
  ),
})

// Complete set of answers for phase 02F with everything passed, for the tests that
// submit it (server/phases/testing.ts and the end-to-end helpers). Its tests name
// DS-022 and DS-023, so the project needs them in its Master Design Spec
// (`sampleTestedSpec`). A machine that is on hold takes only planned tests.

export function samplePrototypePhase({
  kit = sampleProtoKitPassed,
  safety = sampleBuildSafetyPassed,
  tests: ofTests = sampleTests(),
}: {
  kit?: JsonObject
  safety?: JsonObject
  tests?: JsonObject
} = {}): readonly (readonly [string, JsonObject])[] {
  return [
    [PROTO_KIT, kit],
    [BUILD_SAFETY, { ...safety, buildPhotos: samplePartsDrawing }],
    [TEST_VS_SPEC, { ...ofTests, testPhotos: samplePartsDrawing }],
  ]
}
