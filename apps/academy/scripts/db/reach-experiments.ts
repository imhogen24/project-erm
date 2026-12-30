import type { ActionContext } from "@imhogen/engine/context"
import { createFakeTransport } from "@imhogen/engine/email"

import type { Database } from "@/db"
import type { JsonObject } from "@/db/schema"
import {
  ANALYSIS_AND_NCR,
  DOE_PLAN,
  PRE_TEST,
  RAW_TEST_DATA,
  REQS_AND_CONSTRAINTS,
  RISK_AND_GO_NO_GO,
  SUBSYSTEMS_AND_TRL,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"
import { workingDaysWaited } from "@/lib/working-days"
import { aroundScreen } from "@/server/phases/around-screen"
import { planReviewsOf } from "@/server/test-plan/plan-state"
import { readTestPlan } from "@/server/test-plan/read-plan"
import { approvePlan, askForPlanApproval } from "@/server/test-plan/review-plan"
import { testingClearance } from "@/workbooks/04F/testing-clearance"

import { handInPhases } from "./hand-in-phases"
import { benchmarkScreens, literatureScreens } from "./samples/rdp-433"
import { mensahBonsu, type SeedPerson, type SeedScreens } from "./seed-data"
import {
  refutingAnalysis,
  refutingTestData,
  sampleAnalysis,
  sampleDoePlan,
  samplePreTest,
  sampleTestData,
} from "./seed-experiments"
import {
  sampleRequirements,
  sampleRiskAndDecision,
  sampleSubsystems,
  sampleTradeStudy,
} from "./seed-feasibility"
import { fillScreens } from "./seed-screens"
import type { IdOf } from "./seed-supervisors"

// How a sample research team comes to its sixth phase with its tests done, for every
// sample that has done them.

const reviewers = ["PL", "DE", "AN"] as const

// As in the sheet: the plan was approved on the morning of the first tests.
const PLAN_ASKED = new Date("2026-12-15T10:00:00Z")

const PLAN_APPROVED = new Date("2026-12-16T08:00:00Z")

// Working days before the seed, for something that happened so many working days before
// the plan was approved. So the phases before it come before it, whenever this is seeded.
export const beforePlan = (days: number) =>
  days + Math.max(0, workingDaysWaited(PLAN_APPROVED, new Date()))

type Records = SeedScreens["records"]

// The answers of other teams, filled in by this person.
export const filledInBy = (by: SeedPerson, records: Records): Records =>
  records.map((record) => ({ ...record, by }))

// The first two phases of another team, filled in by this person for their own project.
export const screensAs = (
  { requestId, by }: { requestId: string; by: SeedPerson },
  teams: SeedScreens[] = []
): SeedScreens[] =>
  teams.map(({ records }) => ({ requestId, records: filledInBy(by, records) }))

// Hands in the phases before the sixth and has each approved, as the app does it, then
// fills in the test plan, has it approved, and fills in the screens after it. Each step
// runs only on what the one before it left, so what somebody changed by hand stays as it
// is.
export async function reachExperiments(
  database: Database,
  idOf: IdOf,
  {
    requestId,
    name,
    by,
    team,
    isDisproved = false,
    answers = {},
  }: {
    requestId: string
    // As handInPhases takes it: only for a project that is no sample.
    name?: string
    by: SeedPerson
    // Who signs beside the leader, for a leader who does not hold every role.
    team?: readonly SeedPerson[]
    // Whether the tests refute the hypothesis the idea depends on.
    isDisproved?: boolean
    // Other answers than the usual ones of P6.2 and P6.3, by the ID of the screen.
    answers?: Readonly<Record<string, JsonObject>>
  }
): Promise<void> {
  const reached = await handInPhases(database, idOf, {
    requestId,
    name,
    serviceTrack: "AC-RD",
    leader: by,
    team,
    supervisor: mensahBonsu,
    phases: [
      // Filled in as the phase opened (nextScreens).
      {
        workbook: "04B",
        roles: ["DE", "AN", "TE"],
        records: [],
        submitted: beforePlan(18),
        approved: beforePlan(16),
      },
      {
        workbook: "04C",
        roles: reviewers,
        records: filledInBy(by, literatureScreens),
        submitted: beforePlan(13),
        approved: beforePlan(11),
      },
      {
        workbook: "04D",
        roles: reviewers,
        records: filledInBy(by, benchmarkScreens),
        submitted: beforePlan(8),
        approved: beforePlan(6),
      },
      {
        workbook: "04E",
        roles: reviewers,
        records: [
          { by, toolId: REQS_AND_CONSTRAINTS, values: sampleRequirements },
          { by, toolId: SUBSYSTEMS_AND_TRL, values: sampleSubsystems },
          { by, toolId: TRADE_STUDY_AND_SUPPLY, values: sampleTradeStudy },
          { by, toolId: RISK_AND_GO_NO_GO, values: sampleRiskAndDecision },
        ],
        submitted: beforePlan(4),
        approved: beforePlan(2),
      },
    ],
  })

  if (!reached) {
    return
  }

  const { projectId } = reached

  const fill = (records: Records) =>
    fillScreens(database, { projectId, requestId, records }, idOf)

  await fill([{ by, toolId: DOE_PLAN, values: sampleDoePlan }])

  // Seeding never sends a real email.
  const as = async ({ email }: SeedPerson) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  await passPlan(database, projectId, await as(by), await as(mensahBonsu))

  const { testPlan } = await aroundScreen(database, {
    projectId,
    toolId: PRE_TEST,
  })

  // Somebody changed the plan by hand before the tests were filled in.
  if (testPlan !== "approved") {
    return
  }

  await fill([
    {
      by,
      toolId: PRE_TEST,
      values: answers[PRE_TEST] ?? samplePreTest,
      drawings: [{ field: "rigPhoto", picture: "dryer-test-rig" }],
    },
  ])

  const around = await aroundScreen(database, {
    projectId,
    toolId: RAW_TEST_DATA,
  })

  if (testingClearance(around).isCleared) {
    await fill([
      {
        by,
        toolId: RAW_TEST_DATA,
        values:
          answers[RAW_TEST_DATA] ??
          (isDisproved ? refutingTestData : sampleTestData),
      },
      {
        by,
        toolId: ANALYSIS_AND_NCR,
        values: isDisproved ? refutingAnalysis : sampleAnalysis,
        drawings: [{ field: "plots", picture: "dryer-main-effects" }],
      },
    ])
    await reached.tickOnce("04F", ["REL-01", "REL-02", "REL-03", "REL-04"])
  }
}

// Asks for the approval of the plan and gives it, each only while nobody did anything
// about it by hand.
async function passPlan(
  database: Database,
  projectId: string,
  team: ActionContext,
  lecturer: ActionContext
) {
  const read = () => readTestPlan({ ctx: team, input: { projectId } })
  const { state, isComplete, may } = await read()
  const asked = await planReviewsOf(database, projectId)

  if (state === "not_asked" && asked.length === 0 && isComplete && may.ask) {
    await askForPlanApproval({
      ctx: team,
      input: { projectId },
      now: PLAN_ASKED,
    })
  }

  const { state: now, hash } = await read()

  // Only the request the seed made. A later one is somebody's own.
  if (
    now === "waiting" &&
    hash &&
    (await planReviewsOf(database, projectId)).length === 1
  ) {
    await approvePlan({
      ctx: lecturer,
      input: { projectId, hash },
      now: PLAN_APPROVED,
    })
  }
}
