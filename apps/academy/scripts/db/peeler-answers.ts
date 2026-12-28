import type { JsonObject } from "@/db/schema"
import type { SigningRole } from "@/lib/phase-signers"
import {
  ASSY_TREE,
  BUILD_SAFETY,
  CAD_CLASH_DFMA,
  CONSTR_REQS,
  DEFINITIVE_SPEC,
  EDDMS_QA,
  FEA_RESULTS,
  MASTER_BOM,
  MASTER_SPEC,
  MATH_GROUPS,
  MESH_PARITY,
  PRELIM_LAYOUT,
  PROTO_KIT,
  TEST_VS_SPEC,
  VV_CHARTER,
} from "@/lib/tool-id"
import { tableOf } from "@/lib/gate"
import { sampleChoiceSettled } from "@/samples/concept-choice"
import { sampleDrawingQaReady } from "@/samples/drawings"
import { sampleAssyTree, sampleMasterBom } from "@/samples/parts"
import {
  sampleBuildSafetyPassed,
  sampleProtoKitPassed,
  sampleTests,
  testedSpecs,
} from "@/samples/prototype"
import { CLOSED } from "@/workbooks/02D/lists"
import { AUDIT_ROWS } from "@/workbooks/02G/parity-tables"

import type { HandedPhase } from "./hand-in-phases"
import {
  firstPhase,
  limitsSetBy,
  mensahBonsu,
  secondPhase,
  type SeedPerson,
  type SeedReview,
  type SeedScreens,
} from "./seed-data"
import { sampleConstrReqs, sampleMathGroups } from "./seed-layout"
import {
  sampleCadDfmaSettled,
  sampleDefinitiveSpecSettled,
  samplePrelimLayout,
} from "./seed-layout-rest"
import { sampleMeshParity } from "./seed-mesh-parity"
import { sampleCharter, sampleResults } from "./seed-simulation"

// What the team of a cassava peeler filled in on the screens of its third, fourth, fifth
// and sixth phase, with everything passed, for the samples that are past them.

type Records = SeedScreens["records"]

export const conceptSigners: SigningRole[] = ["PL", "DE", "AN"]

export const layoutSigners: SigningRole[] = ["DE", "AN", "CA"]

export const partsSigners: SigningRole[] = ["PL", "DE", "CA"]

export const prototypeSigners: SigningRole[] = ["PL", "CA", "TE"]

const settledResults: JsonObject = {
  ...sampleResults,
  hotspots: tableOf(sampleResults, "hotspots").map((row) => ({
    ...row,
    status: CLOSED,
  })),
}

export const layoutRecords = (by: SeedPerson): Records => [
  { by, toolId: CONSTR_REQS, values: sampleConstrReqs },
  { by, toolId: MATH_GROUPS, values: sampleMathGroups },
  {
    by,
    toolId: PRELIM_LAYOUT,
    values: samplePrelimLayout,
    drawings: [{ field: "layoutSketch", picture: "prelim-layout" }],
  },
  {
    by,
    toolId: DEFINITIVE_SPEC,
    values: sampleDefinitiveSpecSettled,
    drawings: [{ field: "definitiveLayout", picture: "definitive-fits" }],
  },
  { by, toolId: CAD_CLASH_DFMA, values: sampleCadDfmaSettled },
]

export const simulationRecords = (by: SeedPerson): Records => [
  { by, toolId: VV_CHARTER, values: sampleCharter },
  {
    by,
    toolId: MESH_PARITY,
    values: sampleMeshParity,
    drawings: [{ field: "meshCanvas", picture: "mesh-density" }],
  },
  {
    by,
    toolId: FEA_RESULTS,
    values: settledResults,
    drawings: [{ field: "contourPlots", picture: "fea-contours" }],
  },
]

export const partsRecords = (
  by: SeedPerson,
  drawingQa: JsonObject = sampleDrawingQaReady
): Records => [
  { by, toolId: MASTER_BOM, values: sampleMasterBom },
  {
    by,
    toolId: ASSY_TREE,
    values: sampleAssyTree,
    drawings: [{ field: "explodedView", picture: "exploded-assembly" }],
  },
  {
    by,
    toolId: EDDMS_QA,
    values: drawingQa,
    drawings: [{ field: "generalAssembly", picture: "general-assembly" }],
  },
]

export const prototypeRecords = (
  by: SeedPerson,
  {
    kit,
    safety,
    tests,
    hasPhotos = true,
  }: {
    kit: JsonObject
    safety: JsonObject
    tests: JsonObject
    // Left out before anything was tested.
    hasPhotos?: boolean
  }
): Records => [
  { by, toolId: PROTO_KIT, values: kit },
  {
    by,
    toolId: BUILD_SAFETY,
    values: safety,
    drawings: [{ field: "buildPhotos", picture: "prototype-build" }],
  },
  {
    by,
    toolId: TEST_VS_SPEC,
    values: tests,
    ...(hasPhotos && {
      drawings: [{ field: "testPhotos", picture: "test-rig" }],
    }),
  },
]

// The first phase of a project whose prototype is tested, with those two in its Master
// Design Spec.
export const withTestedSpecs = (records: Records): Records =>
  records.map((record) =>
    record.toolId === MASTER_SPEC
      ? {
          ...record,
          values: {
            ...record.values,
            specifications: [
              ...tableOf(record.values, "specifications"),
              ...testedSpecs,
            ],
          },
        }
      : record
  )

export const prototypeCap: SeedReview["limits"][number] = {
  by: mensahBonsu,
  limit: "prototype_budget_cap",
  value: "4500",
  reason: "The department pays for one prototype up to this amount.",
}

type PhaseDays = Record<
  "02A" | "02B" | "02C" | "02D" | "02E" | "02F",
  readonly [submitted: number, approved: number]
>

const defaultPhaseDays: PhaseDays = {
  "02A": [30, 28],
  "02B": [25, 23],
  "02C": [20, 18],
  "02D": [15, 13],
  "02E": [10, 8],
  "02F": [5, 3],
}

// Complete P1 to P6 answers and limits (budget cap, maximum dry mass and prototype
// budget cap) with everything passed, ready to pass to `handInPhases` so a product
// design sample reaches an open P7 through the app's own steps.
export function completeProductPhases(
  by: SeedPerson,
  days: PhaseDays = defaultPhaseDays
): HandedPhase[] {
  const limits: NonNullable<HandedPhase["limits"]> = [
    ...limitsSetBy(mensahBonsu),
    prototypeCap,
  ].map(({ limit, value, reason }) => ({ limit, value, reason }))

  return [
    {
      workbook: "02A",
      roles: conceptSigners,
      records: withTestedSpecs(firstPhase(by, by)),
      limits,
      submitted: days["02A"][0],
      approved: days["02A"][1],
    },
    {
      workbook: "02B",
      roles: conceptSigners,
      records: secondPhase(by, sampleChoiceSettled),
      submitted: days["02B"][0],
      approved: days["02B"][1],
    },
    {
      workbook: "02C",
      roles: layoutSigners,
      records: layoutRecords(by),
      submitted: days["02C"][0],
      approved: days["02C"][1],
    },
    {
      workbook: "02D",
      roles: conceptSigners,
      records: simulationRecords(by),
      submitted: days["02D"][0],
      approved: days["02D"][1],
    },
    {
      workbook: "02E",
      roles: partsSigners,
      records: partsRecords(by),
      submitted: days["02E"][0],
      approved: days["02E"][1],
    },
    {
      workbook: "02F",
      roles: prototypeSigners,
      records: prototypeRecords(by, {
        kit: sampleProtoKitPassed,
        safety: sampleBuildSafetyPassed,
        tests: sampleTests(),
      }),
      submitted: days["02F"][0],
      approved: days["02F"][1],
    },
  ]
}

// Explanations for the 15 P1.6 specifications not shown by prototype tests or DFMA
// checks. With `all: false`, DS-021 stays empty so one specification waits to be
// explained; with `all: true`, every specification is settled.
export function sampleParityValues({
  all = true,
}: { all?: boolean } = {}): JsonObject {
  const explained: [id: string, otherwise: string][] = [
    [
      "DS-003",
      "Checked by sieve mesh pass on grated test batch; 92% passed 2.5 mm aperture.",
    ],
    [
      "DS-004",
      "Verified with caliper gauge across 30 sample roots fed through the hopper throat.",
    ],
    [
      "DS-005",
      "Calculated from motor pulley ratio (MM-1) and confirmed at 5.4 m/s by tachometer.",
    ],
    [
      "DS-006",
      "Confirmed at 1,350 rpm with optical tachometer under no-load and loaded runs.",
    ],
    [
      "DS-007",
      "Measured 1,120 mm from workshop floor to hopper lip on the GA drawing and built frame.",
    ],
    [
      "DS-009",
      "Supplier mill certificates for SS304 hopper, drum and chute sheet attached in P5 BOM.",
    ],
    [
      "DS-011",
      "Confirmed IP55 rating from the starter and interlock enclosure datasheet, page 2.",
    ],
    [
      "DS-013",
      "Verified by shaft torsion hand calculation (MM-3) and ASME V&V 10 FEA in P4.",
    ],
    [
      "DS-014",
      "Measured 1,160 mm overall length on Rev B GA drawing (DWG-01) and built frame.",
    ],
    [
      "DS-016",
      "Read from the 1.5 kW single-phase motor nameplate and datasheet, page 1.",
    ],
    [
      "DS-017",
      "Confirmed from costed Master BOM (P6.1): GHS 4,125 total, well within ceiling.",
    ],
    [
      "DS-018",
      "Calculated from Master BOM material breakdown: 91% steel and aluminium by mass.",
    ],
    [
      "DS-019",
      "Measured 760 mm overall width on Rev B GA drawing (DWG-01) and built frame.",
    ],
    [
      "DS-020",
      "Measured 1,150 mm overall height on Rev B GA drawing (DWG-01) and built frame.",
    ],
  ]

  if (all) {
    explained.push([
      "DS-021",
      "Confirmed 230 V single-phase rating on the motor nameplate and workshop mains check.",
    ])
  }

  return {
    specifications: explained.map(([id, otherwise]) => ({ id, otherwise })),
    audits: [
      { ...AUDIT_ROWS[0]!, check: "Pass", explanation: "" },
      {
        ...AUDIT_ROWS[1]!,
        check: "Pass",
        explanation:
          "ORG-08: the interlock box is bought ready-made and fixed to CG-07. MM-4: hopper volume sizing informs CG-01 geometry directly.",
      },
      { ...AUDIT_ROWS[2]!, check: "Pass", explanation: "" },
      { ...AUDIT_ROWS[3]!, check: "Pass", explanation: "" },
      all
        ? {
            ...AUDIT_ROWS[4]!,
            check: "Pass",
            explanation:
              "Verified Rev B drawings, deviations and closed ECOs match the prototype.",
          }
        : {
            ...AUDIT_ROWS[4]!,
            check: "Pending",
            explanation: "Check the seal of ECO-P6-01 against Rev B.",
          },
    ],
  }
}
