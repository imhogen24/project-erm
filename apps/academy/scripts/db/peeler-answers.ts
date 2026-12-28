import type { JsonObject } from "@/db/schema"
import type { SigningRole } from "@/lib/phase-signers"
import { AT_LEAST, AT_MOST } from "@/lib/spec-lists"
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
  VV_CHARTER,
} from "@/lib/tool-id"
import { tableOf } from "@/lib/gate"
import { sampleDrawingQaReady } from "@/samples/drawings"
import { sampleAssyTree, sampleMasterBom } from "@/samples/parts"
import { CLOSED } from "@/workbooks/02D/lists"

import {
  mensahBonsu,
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
  { kit, safety }: { kit: JsonObject; safety: JsonObject }
): Records => [
  { by, toolId: PROTO_KIT, values: kit },
  {
    by,
    toolId: BUILD_SAFETY,
    values: safety,
    drawings: [{ field: "buildPhotos", picture: "prototype-build" }],
  },
]

// DS-022 and DS-023, which a prototype is tested against.
const testedSpecs: JsonObject[] = [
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
