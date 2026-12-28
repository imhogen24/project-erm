import type { ActionContext } from "@imhogen/engine/context"
import { withGivenIds, withIdsGivenBy } from "@imhogen/engine/records/kept-ids"
import type { ToolRecord } from "@imhogen/engine/records/record"
import { currentRecordId } from "@imhogen/engine/records/screen"

import { toolRecords, type JsonObject } from "@/db/schema"
import { AT_MOST } from "@/lib/spec-lists"
import {
  DOE_PLAN,
  INSTRUMENT_LOG,
  RESEARCH_AIMS,
  SUBSYSTEMS_AND_TRL,
} from "@/lib/tool-id"
import { readTestPlan } from "@/server/test-plan/read-plan"
import { approvePlan, askForPlanApproval } from "@/server/test-plan/review-plan"
import { doePlan } from "@/workbooks/04F/doe-plan"
import {
  FIXED_CONTROL,
  IF_REFUTED,
  JUDGED_ON,
  KINDS,
  LEVEL,
  OTHER_READING,
  RESPONSE,
  RUNS_JUDGED,
} from "@/workbooks/04F/doe-tables"
import { HYPOTHESIS_RESULT, REFUTED } from "@/workbooks/04F/verdicts"

import { sampleSubsystems } from "./seed-feasibility"
import { sampleInquiry } from "./seed-inquiry"
import { sampleInstruments } from "./seed-investigation"

// Complete answers for the screens of 04F, with the texts and the numbers of the sheet,
// for the seed and the tests. A stage that builds another screen of the phase adds its
// answers to `experimentAnswers`.

const factorRows = [
  [
    "Dryer Inlet Air Temperature",
    130,
    140,
    150,
    "°C",
    "PID-controlled Type-K TC array",
  ],
  [
    "Wet Mash Feed Rate",
    800,
    975,
    1150,
    "kg/hr",
    "VFD twin-screw feeder calibration",
  ],
  [
    "Biomass Thermal Share",
    30,
    50,
    70,
    "%",
    "Solar collector + gasifier damper",
  ],
] as const

// The levels of the three factors in the order the runs are done, and the replicates.
const runRows = [
  [130, 1150, 30, 2],
  [130, 1150, 70, 2],
  [130, 800, 30, 2],
  [130, 800, 70, 2],
  [140, 975, 50, 3],
  [150, 800, 30, 2],
  [150, 1150, 70, 2],
  [150, 1150, 30, 2],
  [150, 800, 70, 2],
  [140, 975, 50, 3],
] as const

// As a team saves it first. A new row has no ID yet, so its levels go under its place.
export const sampleDoePlan: JsonObject = {
  factors: factorRows.map(([name, low, center, high, unit, basis]) => ({
    name,
    low,
    center,
    high,
    unit,
    basis,
  })),
  measures: [
    {
      role: FIXED_CONTROL,
      name: "Initial Wet Mash Moisture",
      unit: "% WB",
      lowest: 41.5,
      highest: 42.5,
      basis: "Pre-dewatered hydraulic press cake",
    },
    {
      role: RESPONSE,
      name: "Final Outlet Flour Moisture",
      unit: "% WB",
      basis: "Halogen moisture analyzer (triplicate)",
    },
    {
      role: RESPONSE,
      name: "Starch Gelatinization",
      unit: "%",
      basis: "Lab DSC / Assay",
    },
    {
      role: OTHER_READING,
      name: "Heat Input",
      unit: "MJ/hr",
      basis: "Biomass mass + solar pyranometer",
    },
  ],
  derived: [
    {
      name: "Water Evaporated",
      unit: "kg/hr",
      kind: KINDS.water,
      first: "FAC-02",
      second: "VAR-01",
      third: "VAR-02",
    },
    {
      name: "Specific Energy Consumption",
      unit: "MJ/kg H2O",
      kind: KINDS.energy,
      first: "FAC-02",
      second: "VAR-01",
      third: "VAR-02",
      fourth: "VAR-04",
    },
  ],
  hypotheses: [
    {
      upstream: "RQ-02, GAP-F03",
      statement:
        "Hybrid 150°C air + 50% biomass maintains outlet cassava flour moisture <= 12.0% WB.",
      factor: "FAC-01",
      response: "VAR-02",
      runs: RUNS_JUDGED.high,
      levelOf: "FAC-01",
      judgedOn: JUDGED_ON.every,
      comparison: AT_MOST,
      target: 12,
      method: "2^3 DOE + Rep",
      ifRefuted: IF_REFUTED.disproves,
    },
    {
      upstream: "RQ-03, GAP-F04",
      statement:
        "Higher air temp (150°C) with short <4 s residence keeps starch gelatinization <= 5.0%.",
      factor: "FAC-01",
      response: "VAR-03",
      runs: RUNS_JUDGED.all,
      judgedOn: JUDGED_ON.every,
      comparison: AT_MOST,
      target: 5,
      method: "Lab DSC / Assay",
      ifRefuted: IF_REFUTED.disproves,
    },
    {
      upstream: "RQ-04, GAP-F01",
      statement:
        "Secondary cyclone + baffle holds specific drying energy <= 4.20 MJ/kg water evaporated.",
      factor: "FAC-03",
      response: "CAL-02",
      runs: RUNS_JUDGED.high,
      levelOf: "FAC-01",
      judgedOn: JUDGED_ON.mean,
      comparison: AT_MOST,
      target: 4.2,
      method: "Energy Balance",
      ifRefuted: IF_REFUTED.changes,
    },
    {
      upstream: "GAP-F02",
      statement:
        "Twin-screw feed rate (800–1,150 kg/hr) sustains uniform drying without cyclone choking.",
      factor: "FAC-02",
      response: "VAR-02",
      runs: RUNS_JUDGED.center,
      judgedOn: JUDGED_ON.difference,
      comparison: AT_MOST,
      target: 0.3,
      method: "Replicate Runs",
      ifRefuted: IF_REFUTED.changes,
    },
  ],
  runs: runRows.map(([, , , replicates]) => ({ replicates })),
  levels: {
    own: {},
    cells: Object.fromEntries(
      factorRows.map((_, factor) => [
        `#${factor}`,
        Object.fromEntries(
          runRows.map((levels, run) => [
            `#${run}`,
            { [LEVEL]: levels[factor]! },
          ])
        ),
      ])
    ),
  },
}

// The same as it is kept, with the IDs its save gave it.
export const sampleDoePlanSaved = withIdsGivenBy(
  doePlan,
  undefined,
  sampleDoePlan
)

type Outcome = "Supported" | typeof REFUTED

// What the team fills in on each screen of the phase, for its outcome.
export const experimentAnswers = (
  outcome: Outcome
): { toolId: string; values: JsonObject }[] => [
  { toolId: DOE_PLAN, values: sampleDoePlan },
  { toolId: HYPOTHESIS_RESULT, values: { verdict: outcome } },
]

// The rows of earlier phases that the screens of 04F pick.
const pickedFrom = [
  { toolId: RESEARCH_AIMS, values: sampleInquiry },
  { toolId: INSTRUMENT_LOG, values: sampleInstruments },
  { toolId: SUBSYSTEMS_AND_TRL, values: sampleSubsystems },
]

// Has the plan approved through the app's own steps: asks unless it waits already, and
// does nothing for one that is approved.
async function passPlan(
  projectId: string,
  {
    team,
    lecturer,
    now,
  }: { team: ActionContext; lecturer: ActionContext; now: Date }
) {
  const read = () => readTestPlan({ ctx: team, input: { projectId } })

  const { state } = await read()

  if (state !== "waiting" && state !== "approved") {
    await askForPlanApproval({ ctx: team, input: { projectId }, now })
  }

  if (state !== "approved") {
    await approvePlan({
      ctx: lecturer,
      input: { projectId, hash: (await read()).hash! },
      now,
    })
  }
}

// Fills in the open phase of a project for an outcome, with an approved plan. Of a
// project whose earlier phases were approved with no records, it keeps the rows that the
// screens pick. A plan that is there stays as it is.
export async function fillExperiments({
  projectId,
  outcome,
  save,
  ...people
}: {
  projectId: string
  outcome: Outcome
  // Saves one screen as the team.
  save: (toolId: string, values: JsonObject) => Promise<ToolRecord>
  team: ActionContext
  lecturer: ActionContext
  now: Date
}): Promise<void> {
  const { database } = people.team

  const has = async (toolId: string) =>
    Boolean(await currentRecordId(database, projectId, toolId))

  for (const { toolId, values } of pickedFrom) {
    if (!(await has(toolId))) {
      await database.insert(toolRecords).values({
        projectId,
        toolId,
        state: "locked",
        payload: withGivenIds(toolId, undefined, values),
      })
    }
  }

  for (const { toolId, values } of experimentAnswers(outcome)) {
    if (toolId !== DOE_PLAN || !(await has(toolId))) {
      await save(toolId, values)
    }

    if (toolId === DOE_PLAN) {
      await passPlan(projectId, people)
    }
  }
}
