import { itemGridOf } from "@imhogen/engine/fields/item-grid"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { aiRequests, type JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import type { SigningRole } from "@/lib/phase-signers"
import {
  DATA_REPORT,
  FIELD_LOG,
  INSTRUMENT_LOG,
  INVESTIGATION_PLAN,
  POC_EVAL,
  PRE_TEST,
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RAW_TEST_DATA,
  RIG_AND_BOM,
  SOURCE_LOG,
  TRIAL_LOG,
} from "@/lib/tool-id"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { checkScreen } from "@/server/ai-check/check-screen"
import type { ScreenAiAnswer, WarningAdvice } from "@/server/ai-check/schema"
import { OUTSIDE_RANGE } from "@/workbooks/04B/ai-check"
import { instruments } from "@/workbooks/04B/instrument-table"
import { readings } from "@/workbooks/04B/reading-table"
import {
  CHECK_MISSES_TARGET,
  LEFT_OUT_FOR_RESULT,
} from "@/workbooks/04F/ai-check"
import { LEVEL } from "@/workbooks/04F/doe-tables"
import { checks, uncertainty } from "@/workbooks/04F/pre-test-tables"
import { EXCLUDED, log, reached } from "@/workbooks/04F/run-log-table"
import { MORE_THAN_A_RIG } from "@/workbooks/04G/ai-check"
import { boundaries } from "@/workbooks/04G/proof-tables"

import { handInPhases } from "../hand-in-phases"
import { beforePlan, reachExperiments, screensAs } from "../reach-experiments"
import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
  type SeedReview,
  type SeedScreens,
} from "../seed-data"
import { samplePreTest, sampleTestData } from "../seed-experiments"
import { sampleParameters, sampleReadings } from "../seed-field-readings"
import {
  sampleInstruments,
  samplePlan,
  sampleSources,
} from "../seed-investigation"
import {
  sampleFailedEval,
  sampleFailedTrials,
  sampleInspection,
  sampleProof,
  sampleRig,
} from "../seed-proof"
import { fillScreens } from "../seed-screens"
import { sampleProject, type IdOf } from "../seed-supervisors"
import { benchmarkSample } from "./rdp-433"
import type { Sample } from "./sample"

// A Studio AI team with three research projects, for the AI helper of 04B, 04F and 04G:
// 1. IGA-2026-495   "Dryer Field Study with an Odd Reading" (04B open)
// 2. IGA-2026-495-2 "Dryer Experiments with a Run Left Out" (04F open, testing cleared)
// 3. IGA-2026-495-3 "Dryer Rig with a Failed Trial" (04G open)
// Seeding never calls Anthropic: each written answer goes through the app's own checks.

export const ODD_READING = "IGA-2026-495"

export const RUN_LEFT_OUT = "IGA-2026-495-2"

export const FAILED_TRIAL = "IGA-2026-495-3"

const workspace = "Reading Studio Team 2026"

const afia: SeedPerson = {
  name: "Afia Owusua",
  email: "reading.lead@university.example",
  details: atKnust("student", "+233 24 495 4950"),
}

const yaw: SeedPerson = {
  name: "Yaw Dankwa",
  email: "reading.second@university.example",
  details: atKnust("student", "+233 24 495 4951"),
}

const reviewers: SigningRole[] = ["PL", "DE", "AN"]

// ---- The answers that differ from the usual ones ----

const withRow = (
  values: JsonObject,
  table: string,
  place: number,
  cells: JsonObject
): JsonObject => ({
  ...values,
  [table]: tableOf(values, table).map((row, index) =>
    index === place ? { ...row, ...cells } : row
  ),
})

const READINGS = readings.field.key

// INS-03 has 9 days left on the report date.
export const shortCalibration = withRow(
  sampleInstruments,
  instruments.field.key,
  2,
  { lastCal: "2026-06-29", interval: 180 }
)

const outlet = tableOf(sampleReadings, READINGS)[2]!

// MEA-05 is above what its instrument measures. MEA-09 to MEA-12 are of the kind of
// MEA-03, and MEA-12 is far from the others.
export const oddFieldReadings: JsonObject = {
  ...sampleReadings,
  [READINGS]: [
    ...tableOf(withRow(sampleReadings, READINGS, 4, { value: 36.5 }), READINGS),
    ...[68.9, 67.8, 68.1, 84].map((value) => ({ ...outlet, value })),
  ],
}

export const loosePreTest = withRow(
  withRow(samplePreTest, uncertainty.field.key, 3, { typeB: 0.8 }),
  checks.field.key,
  3,
  { actual: "58°C max guard" }
)

const levels = itemGridOf(sampleTestData[reached.key])

export const runLeftOut: JsonObject = {
  ...withRow(sampleTestData, log.key, 2, {
    status: EXCLUDED,
    why: "The moisture was too high for our target",
  }),
  [reached.key]: {
    ...levels,
    cells: {
      ...levels.cells,
      "FAC-01": { ...levels.cells["FAC-01"], "RUN-08": { [LEVEL]: 141 } },
    },
  },
}

export const fullPlantProof = withRow(sampleProof, boundaries.field.key, 1, {
  proves: "Run the full plant at 1,000 kg/hr for a week",
})

// ---- What an AI would say ----

type Written = {
  advice: WarningAdvice[]
  suggestions: (ScreenAiAnswer["suggestions"][number] & {
    item: null
    secondTable: null
  })[]
}

const noteOn = (
  kind: string,
  [table, row, cell]: readonly [table: string, row: string, cell: string],
  quote: string,
  why = ""
): Written["suggestions"][number] => ({
  kind,
  mode: "note",
  table,
  row,
  secondRow: null,
  // Asked for on a screen with grids. These notes are all in tables.
  item: null,
  secondTable: null,
  cells: [{ cell, value: null }],
  why,
  quote,
})

export const writtenAnswers = {
  [INSTRUMENT_LOG]: { advice: [], suggestions: [] },
  [FIELD_LOG]: {
    advice: [],
    suggestions: [
      noteOn(
        OUTSIDE_RANGE,
        [READINGS, "MEA-05", "value"],
        "(0–30 m/s)",
        "INS-02 goes up to 30 m/s."
      ),
    ],
  },
  [PRE_TEST]: {
    advice: [],
    suggestions: [
      noteOn(
        CHECK_MISSES_TARGET,
        [checks.field.key, "PRE-04", "actual"],
        "58°C max guard"
      ),
    ],
  },
  [RAW_TEST_DATA]: {
    advice: [],
    suggestions: [
      noteOn(
        LEFT_OUT_FOR_RESULT,
        [log.key, "RUN-03", "why"],
        "too high for our target"
      ),
    ],
  },
  [PROOF_AND_BOUNDARY]: {
    advice: [],
    suggestions: [
      noteOn(
        MORE_THAN_A_RIG,
        [boundaries.field.key, "BND-P02", "proves"],
        "Run the full plant"
      ),
    ],
  },
  [TRIAL_LOG]: {
    advice: [
      {
        key: "TRL-04 DEM-02",
        advice:
          "The feed was 38.5 kg/hr in this trial. Check whether mash bridged at the feeder.",
      },
    ],
    suggestions: [],
  },
} satisfies Record<string, Written>

export const writtenProvider = (answer: Written): AiProvider => ({
  model: "sample",
  ask: async ({ schema }) => ({
    answer: readAnswer(schema, JSON.stringify(answer)),
    tokens: { tokensIn: 0, tokensOut: 0 },
  }),
})

// Only while the project is open and nobody checked the screen yet.
async function checkOnce(
  database: Database,
  idOf: IdOf,
  requestId: string,
  toolId: keyof typeof writtenAnswers
): Promise<void> {
  const project = await sampleProject(database, requestId)

  if (project?.status !== "active") {
    return
  }

  const asked = await database
    .select({ id: aiRequests.id })
    .from(aiRequests)
    .where(
      and(eq(aiRequests.projectId, project.id), eq(aiRequests.toolId, toolId))
    )

  if (asked.length === 0) {
    await checkScreen({
      ctx: { database, actor: await idOf(afia.email) },
      input: { projectId: project.id, toolId },
      provider: writtenProvider(writtenAnswers[toolId]),
    })
  }
}

// ---- The three projects ----

export const fieldRecords = (by: SeedPerson): SeedScreens["records"] => [
  { by, toolId: INVESTIGATION_PLAN, values: samplePlan },
  { by, toolId: SOURCE_LOG, values: sampleSources },
  { by, toolId: INSTRUMENT_LOG, values: shortCalibration },
  {
    by,
    toolId: FIELD_LOG,
    values: oddFieldReadings,
    drawings: [{ field: "setupPhotos", picture: "field-setup" }],
  },
  { by, toolId: DATA_REPORT, values: sampleParameters },
]

const failedRigRecords = (by: SeedPerson): SeedScreens["records"] => [
  { by, toolId: PROOF_AND_BOUNDARY, values: fullPlantProof },
  {
    by,
    toolId: RIG_AND_BOM,
    values: sampleRig,
    drawings: [{ field: "schematic", picture: "bench-dryer-schematic" }],
  },
  {
    by,
    toolId: PRE_TRIAL,
    values: sampleInspection,
    drawings: [{ field: "rigPhotos", picture: "bench-dryer-inspection" }],
  },
  { by, toolId: TRIAL_LOG, values: sampleFailedTrials },
  { by, toolId: POC_EVAL, values: sampleFailedEval },
]

async function reachPhases(database: Database, idOf: IdOf): Promise<void> {
  await checkOnce(database, idOf, ODD_READING, INSTRUMENT_LOG)
  await checkOnce(database, idOf, ODD_READING, FIELD_LOG)

  await reachExperiments(database, idOf, {
    requestId: RUN_LEFT_OUT,
    by: afia,
    answers: { [PRE_TEST]: loosePreTest, [RAW_TEST_DATA]: runLeftOut },
  })
  await checkOnce(database, idOf, RUN_LEFT_OUT, PRE_TEST)
  await checkOnce(database, idOf, RUN_LEFT_OUT, RAW_TEST_DATA)

  await reachExperiments(database, idOf, { requestId: FAILED_TRIAL, by: afia })

  const tried = await handInPhases(database, idOf, {
    requestId: FAILED_TRIAL,
    serviceTrack: "AC-RD",
    leader: afia,
    supervisor: mensahBonsu,
    phases: [
      {
        workbook: "04F",
        roles: ["DE", "AN", "TE"],
        records: [],
        limits: [
          {
            limit: "max_poc_budget",
            value: "12500",
            reason: "What the department pays for the bench rig.",
          },
        ],
        submitted: Math.max(0, beforePlan(-2)),
        approved: Math.max(0, beforePlan(-4)),
      },
    ],
  })

  if (tried) {
    await fillScreens(
      database,
      {
        projectId: tried.projectId,
        requestId: FAILED_TRIAL,
        records: failedRigRecords(afia),
      },
      idOf
    )
    await checkOnce(database, idOf, FAILED_TRIAL, PROOF_AND_BOUNDARY)
    await checkOnce(database, idOf, FAILED_TRIAL, TRIAL_LOG)
  }
}

const projectOf = (
  requestId: string,
  name: string,
  problemStatement: string
): SeedProject => ({
  requestId,
  name,
  serviceTrack: "AC-RD",
  workspace,
  team: [
    { person: afia, role: "PL" },
    { person: yaw, role: "DE" },
  ],
  leaderAlso: ["DE", "AN", "TE"],
  details: {
    problemStatement,
    academicLevel: "final_year_capstone",
    defenceDate: "2027-05-28",
    durationWeeks: 20,
    output: "research",
  },
  teamKind: "university_course",
  group: "knustMechanical",
  supervisor: {
    name: mensahBonsu.name,
    email: mensahBonsu.email,
    phone: "+233 50 123 4567",
    title: "Senior Lecturer (Course PM)",
  },
  supervisorAccepted: mensahBonsu,
  proposedFrom: "2027-01-04",
  isAgreed: true,
  calendarDaysAgo: beforePlan(25),
  askedDaysAgo: beforePlan(26),
})

const firstApproved = (requestId: string): SeedReview => ({
  requestId,
  limits: [
    {
      by: mensahBonsu,
      limit: "capex_ceiling",
      value: "265000",
      reason: "The most the cooperative can finance.",
    },
  ],
  releasedBy: afia,
  submitted: {
    signatures: reviewers.map((role) => ({ by: afia, role })),
    by: afia,
    daysAgo: beforePlan(23),
  },
  approved: { by: mensahBonsu, daysAgo: beforePlan(21) },
})

const requestIds = [ODD_READING, RUN_LEFT_OUT, FAILED_TRIAL]

const screenPath = (requestId: string, toolId: string) =>
  `/projects/<the id of ${requestId}, from its tile>/tools/${toolId}`

export const readingAiSample: Sample = {
  people: [afia, yaw],
  workspaces: [
    { name: workspace, plan: "studio_ai", owner: afia, members: [yaw] },
  ],
  project: projectOf(
    ODD_READING,
    "Dryer Field Study with an Odd Reading",
    "Cassava processors near Techiman dry mash in the open for up to three days. Measure the sun, the air and the moisture on site, and find out which readings a dryer can be designed on."
  ),
  alsoProject: [
    projectOf(
      RUN_LEFT_OUT,
      "Dryer Experiments with a Run Left Out",
      "Nobody has measured whether a flash dryer on solar heat and biomass brings cassava mash evenly to 12% moisture. Test it on a pilot dryer at planned temperatures and feed rates."
    ),
    projectOf(
      FAILED_TRIAL,
      "Dryer Rig with a Failed Trial",
      "Show on a bench-top rig that solar heat and a biomass gasifier together dry cassava mash to 12% moisture, at steady and at peak feed."
    ),
  ],
  screens: requestIds.flatMap((requestId) =>
    screensAs({ requestId, by: afia }, benchmarkSample.screens)
  ),
  reviews: requestIds.map(firstApproved),
  nextScreens: [
    { requestId: ODD_READING, records: fieldRecords(afia) },
    ...[RUN_LEFT_OUT, FAILED_TRIAL].flatMap((requestId) =>
      screensAs({ requestId, by: afia }, benchmarkSample.nextScreens)
    ),
  ],
  more: reachPhases,
  previews: [
    {
      screen: "AI suggestions on Instrument & Cal Log (RDP-495)",
      loginAs: afia.email,
      path: screenPath(ODD_READING, INSTRUMENT_LOG),
      expect:
        'Top bar has Check with AI. Above the sheet is "AI suggestions, 1": Calibration runs out soon, "INS-03 has 9 days left. Its calibration runs out on 26 Dec 2026.", with Dismiss and no Accept. Last Cal Date of INS-03 on 1 Oct 2026 removes it at once. As supervisor.cl3@university.example it shows the box without buttons. Data Verification & Rpt has no button. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Field Measurement Log (RDP-495)",
      loginAs: afia.email,
      path: screenPath(ODD_READING, FIELD_LOG),
      expect:
        '"AI suggestions, 2": Far from the others, "MEA-12 is 84 °C. The 5 readings of this kind lie around 68.4 °C.", and Outside what it can measure on MEA-05, "INS-02 goes up to 30 m/s." The first goes with MEA-12 on Flagged — Outlier, and with 69 typed for it. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Pre-Test & Uncertainty (RDP-495)",
      loginAs: afia.email,
      path: screenPath(RUN_LEFT_OUT, PRE_TEST),
      expect:
        '"AI suggestions, 2": Not exact enough, "UNC-04 has a relative uncertainty of 4.16%. The limit is 3.5%. Its larger part is Type B, 0.8.", and Does not meet its target on PRE-04, "58°C max guard". Type B of UNC-04 on 0.4 removes the first at once. Hypothesis & DOE Plan and Analysis & NCR Report have no button. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Raw Test Data Log (RDP-495)",
      loginAs: afia.email,
      path: screenPath(RUN_LEFT_OUT, RAW_TEST_DATA),
      expect:
        '"AI suggestions, 2": Level not reached, "RUN-08 reached 141 °C for FAC-01. The plan says 150 °C.", and Left out for its result on RUN-03. The button of the first puts the focus in that cell of the grid Levels reached, also at 375px, and 149.9 there removes it. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Proof & Boundary (RDP-495)",
      loginAs: afia.email,
      path: screenPath(FAILED_TRIAL, PROOF_AND_BOUNDARY),
      expect:
        '"AI suggestions, 1": More than a rig can prove on BND-P02, with "Run the full plant" quoted. Without a key, on a developer\'s computer, Check with AI gives one such note again after it is dismissed and the text is changed but still says "full plant". Arch & PoC BOM, Pre-Trial Inspection and PoC Eval & RG-7 have no button. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Trial Execution Log (RDP-495)",
      loginAs: afia.email,
      path: screenPath(FAILED_TRIAL, TRIAL_LOG),
      expect:
        '"AI suggestions, 2": Trial failed, "TRL-04 does not meet DEM-02: 13.1 % WB, at most 12.5.", with the advice "The feed was 38.5 kg/hr in this trial. Check whether mash bridged at the feeder.", and Issue still open, "ISS-P02 is open." 12.4 for TRL-04 removes the first. Impact of ISS-P02 on Critical makes its advice "Switch the rig off. Repair it and inspect it again." Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
  ],
}
