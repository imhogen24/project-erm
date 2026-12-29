import type { ActionContext } from "@imhogen/engine/context"
import {
  withGivenIds,
  withIdsGivenBy,
  withoutLastNumbers,
} from "@imhogen/engine/records/kept-ids"
import type { ToolRecord } from "@imhogen/engine/records/record"
import { currentRecordId } from "@imhogen/engine/records/screen"

import { toolRecords, type JsonObject } from "@/db/schema"
import { samplePartsDrawing } from "@/samples/parts"
import { AT_MOST } from "@/lib/spec-lists"
import {
  ANALYSIS_AND_NCR,
  DOE_PLAN,
  INSTRUMENT_LOG,
  PRE_TEST,
  RAW_TEST_DATA,
  RESEARCH_AIMS,
  SUBSYSTEMS_AND_TRL,
} from "@/lib/tool-id"
import { readTestPlan } from "@/server/test-plan/read-plan"
import { approvePlan, askForPlanApproval } from "@/server/test-plan/review-plan"
import { YES } from "@/workbooks/settled-tables"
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
import { VALID } from "@/workbooks/04F/run-log-table"
import { CLOSED } from "@/workbooks/04F/ncr-table"
import { REFUTED, SUPPORTED } from "@/workbooks/04F/verdicts"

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

const checkRows = [
  [
    "Thermocouple & Pyranometer Calibrated",
    "INS-01, INS-05",
    "",
    "TE",
    "Cal Valid",
    "Valid to 2027-06",
    "Certificates attached in Vault",
  ],
  [
    "Halogen Moisture Analyzer & Scale Zeroed",
    "INS-03",
    "",
    "TE",
    "±0.1% MC",
    "±0.08% check wt",
    "Verified with 10 g ref standard",
  ],
  [
    "Biomass Gasifier CO & Flare Interlock",
    "",
    "ISO 17025 / EHS",
    "TE",
    "Trip <50 ppm",
    "Tested 35 ppm",
    "Emergency E-stop & damper verified",
  ],
  [
    "Thermal PPE & High-Temp Duct Shielding",
    "",
    "EHS Lab SOP",
    "TE",
    "Surface <55°C",
    "48°C max guard",
    "Heat gloves & face shields staged",
  ],
  [
    "Wet Cassava Mash Feedstock Homogeneity",
    "",
    "VAR-01 Control",
    "DE",
    "42.0 ±0.5% WB",
    "42.1% WB avg",
    "3-bag composite sample verified",
  ],
] as const

const quantityRows = [
  ["Final Outlet Moisture", "% WB", 11.4, 0.12, 0.08],
  ["Dryer Inlet Air Temp", "°C", 150, 0.85, 1.1],
  ["Wet Mash Feed Rate", "kg/hr", 975, 9.5, 8],
  ["Biomass Fuel Mass Rate", "kg/hr", 42, 0.35, 0.4],
  ["Specific Energy SEC", "MJ/kg H2O", 3.95, 0.04, 0.05],
] as const

// P6.2 with every check cleared, without its photo.
export const samplePreTest: JsonObject = {
  checks: checkRows.map(
    ([item, instruments, reference, owner, target, actual, notes]) => ({
      item,
      instruments,
      reference,
      owner,
      target,
      actual,
      checkedOn: "2026-12-16",
      cleared: YES,
      notes,
    })
  ),
  uncertainty: quantityRows.map(([quantity, unit, nominal, typeA, typeB]) => ({
    quantity,
    unit,
    nominal,
    typeA,
    typeB,
  })),
}

// What each run of the plan reached and measured, in its order. The sheet gives no start
// time and no ambient temperature, so those are made up.
const testRows = [
  ["2026-12-16", "09:00", 29, [130.2, 1148, 30], [42.1, 14.8, 2.8, 1595]],
  ["2026-12-16", "10:30", 30, [130.5, 1152, 70], [42, 14.1, 2.9, 1560]],
  ["2026-12-16", "12:00", 32, [129.8, 802, 30], [42.2, 12.9, 3.1, 1165]],
  ["2026-12-16", "13:30", 33, [130.1, 798, 70], [41.9, 12.4, 3.2, 1140]],
  ["2026-12-16", "15:00", 32, [140, 975, 50], [42, 11.9, 3.8, 1345]],
  ["2026-12-17", "08:30", 27, [149.8, 804, 30], [42.1, 10.6, 4.7, 1185]],
  ["2026-12-17", "10:00", 29, [150.4, 1146, 70], [42, 11.4, 4.3, 1525]],
  ["2026-12-17", "11:30", 31, [149.9, 1150, 30], [42.1, 11.7, 4.4, 1540]],
  ["2026-12-17", "13:00", 33, [150.2, 800, 70], [41.9, 10.3, 4.8, 1160]],
  ["2026-12-17", "14:30", 32, [140.3, 972, 50], [42, 11.8, 3.9, 1338]],
] as const

const runId = (index: number) => `RUN-${String(index + 1).padStart(2, "0")}`

// The numbers of all runs as a grid holds them, by the prefix of its columns.
const gridOf = (prefix: string, runs: readonly (readonly number[])[]) => ({
  own: {},
  cells: Object.fromEntries(
    runs[0]!.map((_, item) => [
      `${prefix}0${item + 1}`,
      Object.fromEntries(
        runs.map((values, run) => [runId(run), { [LEVEL]: values[item]! }])
      ),
    ])
  ),
})

// P6.3 with every run on Valid. It can be saved once testing is cleared.
export const sampleTestData: JsonObject = {
  log: testRows.map(([date, time, ambient], index) => ({
    id: runId(index),
    date,
    time,
    ambient,
    instruments: "INS-01, INS-03, INS-05",
    replicates: runRows[index]![3],
    status: VALID,
  })),
  reached: gridOf(
    "FAC-",
    testRows.map((row) => row[3])
  ),
  measured: gridOf(
    "VAR-",
    testRows.map((row) => row[4])
  ),
}

type Outcome = typeof SUPPORTED | typeof REFUTED

// The final moisture of RUN-08 over the 12% of EXP-01, which disproves the idea.
const REFUTING_MOISTURE = 12.3

export const refutingTestData: JsonObject = {
  ...sampleTestData,
  measured: gridOf(
    "VAR-",
    testRows.map(([, , , , [before, after, ...rest]], run) => [
      before,
      runId(run) === "RUN-08" ? REFUTING_MOISTURE : after,
      ...rest,
    ])
  ),
}

const deviationRows = [
  [
    "RUN-02",
    "Brief +4°C inlet spike (2 min) during damper switch",
    "Manual damper step",
    "Added 15-min thermal soak before sampling",
    "None (post-soak)",
    "TE",
  ],
  [
    "RUN-07",
    "Minor mash bridging at hopper throat",
    "42% cake cohesiveness",
    "Engaged 30 Hz bin vibrator",
    "Valid steady state",
    "TE",
  ],
  [
    "PRE-01, INS-01",
    "TC-02 drifted +0.6°C vs ice-bath check",
    "Lead oxidation",
    "Replaced TC-02 probe & re-verified",
    "Within ±1.5°C spec",
    "AN",
  ],
] as const

// P6.4 with the three deviations of the sheet, without its plots.
export const sampleAnalysis: JsonObject = {
  conclusion:
    "At 150°C every run dried the flour to 11.7% moisture or less, for 4.01 MJ per kg of water, and the starch stayed below 5% gelatinized. Hotter air lowers the final moisture by 2.55 points and a higher feed rate raises it by 1.45. The two center runs differ by 0.1, so the results repeat.",
  anyDeviation: YES,
  ncrs: deviationRows.map(
    ([affected, deviation, cause, action, impact, owner]) => ({
      affected,
      deviation,
      cause,
      action,
      impact,
      owner,
      status: CLOSED,
    })
  ),
}

const REFUTED_CONCLUSION =
  "One of the four runs at 150°C left the flour at 12.3% moisture, over the 12% it must stay under. The dryer does not hold the target at the highest feed rate, so the idea does not work as it was planned."

// P6.4 when the tests disprove the idea, without its plots.
export const refutingAnalysis: JsonObject = {
  ...sampleAnalysis,
  conclusion: REFUTED_CONCLUSION,
}

// What the team fills in on each screen of the phase, for its outcome.
export const experimentAnswers = (
  outcome: Outcome
): { toolId: string; values: JsonObject }[] => [
  { toolId: DOE_PLAN, values: sampleDoePlan },
  {
    toolId: PRE_TEST,
    values: { ...samplePreTest, rigPhoto: samplePartsDrawing },
  },
  {
    toolId: RAW_TEST_DATA,
    values: outcome === REFUTED ? refutingTestData : sampleTestData,
  },
  {
    toolId: ANALYSIS_AND_NCR,
    values: {
      ...(outcome === REFUTED ? refutingAnalysis : sampleAnalysis),
      plots: samplePartsDrawing,
    },
  },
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

// Keeps the rows of earlier phases that a phase picks, for a project whose earlier phases
// were approved with no records.
export async function keepPicked(
  database: ActionContext["database"],
  projectId: string,
  screens: readonly { toolId: string; values: JsonObject }[]
): Promise<void> {
  for (const { toolId, values } of screens) {
    if (!(await currentRecordId(database, projectId, toolId))) {
      await database.insert(toolRecords).values({
        projectId,
        toolId,
        state: "locked",
        payload: withGivenIds(toolId, undefined, values),
      })
    }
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

  await keepPicked(database, projectId, pickedFrom)

  for (const { toolId, values } of experimentAnswers(outcome)) {
    if (!(await has(toolId))) {
      await save(toolId, values)
    } else if (toolId !== DOE_PLAN) {
      // Its rows keep the IDs of the first time, as another screen may name them.
      await save(
        toolId,
        withoutLastNumbers(toolId, withGivenIds(toolId, undefined, values))
      )
    }

    if (toolId === DOE_PLAN) {
      await passPlan(projectId, people)
    }
  }
}
