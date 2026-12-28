import type { ActionContext } from "@imhogen/engine/context"
import { createFakeTransport } from "@imhogen/engine/email"

import type { Database } from "@/db"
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
import { planReviewsOf } from "@/server/test-plan/plan-state"
import { readTestPlan } from "@/server/test-plan/read-plan"
import { aroundScreen } from "@/server/phases/around-screen"
import { approvePlan, askForPlanApproval } from "@/server/test-plan/review-plan"
import { testingClearance } from "@/workbooks/04F/testing-clearance"

import { handInPhases } from "../hand-in-phases"
import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedScreens,
} from "../seed-data"
import {
  sampleAnalysis,
  sampleDoePlan,
  samplePreTest,
  sampleTestData,
} from "../seed-experiments"
import {
  sampleRequirements,
  sampleRiskAndDecision,
  sampleSubsystems,
  sampleTradeStudy,
} from "../seed-feasibility"
import { fillScreens } from "../seed-screens"
import type { IdOf } from "../seed-supervisors"
import { benchmarkSample, benchmarkScreens, literatureScreens } from "./rdp-433"
import type { Sample } from "./sample"

// A research team in its sixth phase, the sample of workbook 04F. Its first five phases
// have the answers of IGA-2026-435, submitted and approved. The supervisor approved its
// test plan, and its tests are done.

const abenaTetteh: SeedPerson = {
  name: "Abena Tetteh",
  email: "experiment.lead@university.example",
  details: atKnust("student", "+233 24 442 4420"),
}

const by = abenaTetteh

const requestId = "IGA-2026-442"

const workspace = "Dryer Experiment Team 2026"

const reviewers = ["PL", "DE", "AN"] as const

// As in the sheet: the plan was approved on the morning of the first tests.
const PLAN_ASKED = new Date("2026-12-15T10:00:00Z")

const PLAN_APPROVED = new Date("2026-12-16T08:00:00Z")

// Working days before the seed, for something that happened so many working days before
// the plan was approved. So the phases before it come before it, whenever this is seeded.
const beforePlan = (days: number) =>
  days + Math.max(0, workingDaysWaited(PLAN_APPROVED, new Date()))

const FIRST = { submitted: beforePlan(23), approved: beforePlan(21) }

type Records = SeedScreens["records"]

// The answers of the other teams, filled in by this one.
const asOurs = (records: Records): Records =>
  records.map((record) => ({ ...record, by }))

const oursOf = (teams: SeedScreens[] = []): SeedScreens[] =>
  teams.map(({ records }) => ({ requestId, records: asOurs(records) }))

// Hands in the phases before the sixth and has each approved, as the app does it, then
// fills in the test plan, has it approved, and fills in the screens after it. Each step
// runs only on what the one before it left, so what somebody changed by hand stays as it
// is.
async function reachExperiments(database: Database, idOf: IdOf): Promise<void> {
  const reached = await handInPhases(database, idOf, {
    requestId,
    serviceTrack: "AC-RD",
    leader: abenaTetteh,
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
        records: asOurs(literatureScreens),
        submitted: beforePlan(13),
        approved: beforePlan(11),
      },
      {
        workbook: "04D",
        roles: reviewers,
        records: asOurs(benchmarkScreens),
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
      values: samplePreTest,
      drawings: [{ field: "rigPhoto", picture: "dryer-test-rig" }],
    },
  ])

  const around = await aroundScreen(database, {
    projectId,
    toolId: RAW_TEST_DATA,
  })

  if (testingClearance(around).isCleared) {
    await fill([
      { by, toolId: RAW_TEST_DATA, values: sampleTestData },
      {
        by,
        toolId: ANALYSIS_AND_NCR,
        values: sampleAnalysis,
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

export const experimentSample: Sample = {
  people: [abenaTetteh],
  workspaces: [
    {
      name: workspace,
      plan: "academy_free",
      owner: abenaTetteh,
      members: [],
    },
  ],
  project: {
    requestId,
    name: "Cassava Flash Dryer Experiments",
    serviceTrack: "AC-RD",
    workspace,
    team: [{ person: abenaTetteh, role: "PL" }],
    leaderAlso: ["DE", "AN", "TE"],
    details: {
      problemStatement:
        "A hybrid of solar heat and a biomass gasifier looks feasible for drying cassava mash at 1,000 kg/hr, but nobody has measured whether it dries evenly to 12% moisture without cooking the starch. Test it on a pilot dryer before a prototype is built.",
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
  },
  screens: oursOf(benchmarkSample.screens),
  reviews: [
    {
      requestId,
      limits: [
        {
          by: mensahBonsu,
          limit: "capex_ceiling",
          value: "265000",
          reason: "The most the cooperative can finance.",
        },
      ],
      releasedBy: by,
      submitted: {
        signatures: reviewers.map((role) => ({ by, role })),
        by,
        daysAgo: FIRST.submitted,
      },
      approved: { by: mensahBonsu, daysAgo: FIRST.approved },
    },
  ],
  nextScreens: oursOf(benchmarkSample.nextScreens),
  more: reachExperiments,
  previews: [
    {
      screen: "Hypothesis & DOE Plan (RDP-442)",
      loginAs: abenaTetteh.email,
      path: `/projects/<the id of ${requestId}, from its tile>/tools/04F-P6.1`,
      expect:
        'Experiments in the menu holds Checks and sign-off, Hypothesis & DOE Plan, Pre-Test & Uncertainty, Raw Test Data Log and Analysis & NCR Report. The box Test plan says "Approved", decided by Dr. K. Mensah-Bonsu on 16 Dec 2026. FAC-01 to FAC-03, VAR-01 to VAR-04, CAL-01 and CAL-02, EXP-01 to EXP-04 and RUN-01 to RUN-10 with Std Order 3, 7, 1, 5, 9, 2, 8, 4, 6 and 10, then the grid Factor levels and Planned runs 10, Total replicates 22, Factor combinations covered 8 of 8 and Center points 2. The feed rate of RUN-01 on 975 shows "Other (- 0 -)" at once, and on 900 "Use 800, 975 or 1150."; saved, the plan is "Changed after approval" and testing is on hold, and with 1150 back it is Approved again. RUN-03 removed is refused with "RUN-03 has test data. Keep it, and mark it Excluded on P6.3." Check light, dark, the keyboard alone and 375px, where each run is a card. Reset the database afterwards.',
    },
    {
      screen: "Pre-Test & Uncertainty (RDP-443)",
      loginAs: abenaTetteh.email,
      path: `/projects/<the id of ${requestId}>/tools/04F-P6.2`,
      expect:
        'PRE-01 to PRE-05, each Cleared, then Checks cleared 5 of 5, Test plan Approved and Testing "Cleared for testing". UNC-01 to UNC-05 with Rel. Unc 2.53, 1.85, 2.55, 2.53 and 3.24, each Pass, then Highest relative uncertainty 3.24% and Limit 3.5%. The drawing of the test rig opens large and again with Edit. Cleared? of PRE-03 on No shows Hold, 4 of 5 and "Hold test execution" at once. Checked On of PRE-02 on 30 Sep 2026 says "INS-03 was not calibrated on this day." Both numbers of a quantity on 0 say "One of the two must be more than 0." Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Raw Test Data Log (RDP-443)",
      loginAs: abenaTetteh.email,
      path: `/projects/<the id of ${requestId}>/tools/04F-P6.3`,
      expect:
        '"Cleared for testing" at the top, RUN-01 to RUN-10 on Valid, Valid runs 10 of 10, then the grids Levels reached, Measurements and Worked-out responses, each ending in Average and Highest: temperature 140.12, final moisture 12.19, highest gelatinization 4.8, water evaporated 330.33 and specific energy 4.117. RUN-01 has 367.845 and 4.336, which change at once with its final moisture. An initial moisture of 43.1 says under Valid "Initial Wet Mash Moisture is 43.1. A valid run needs 41.5 to 42.5." With PRE-03 on No on P6.2 everything here is text, with Test Date still 16 Dec 2026 and Start Time 09:00 AM, and the top says "Hold test execution. Not cleared: PRE-03." Check light, dark, the keyboard alone and 375px, where each run is a card. Reset the database afterwards.',
    },
    {
      screen: "Analysis & NCR Report (RDP-444)",
      loginAs: abenaTetteh.email,
      path: `/projects/<the id of ${requestId}>/tools/04F-P6.4`,
      expect:
        'EXP-01 to EXP-04, each Supported: found 11.70 % WB, 4.80 %, 4.01 MJ/kg H2O and 0.10 % WB. Hypotheses supported 4 of 4 and Outcome "Idea supported". Main effects has nine rows; FAC-01 on VAR-02 is 13.55, 11.85, 11.00 and -2.55. The plots open large and again with Edit. The question is on Yes over NCR-01 to NCR-03, all Closed, then NCRs closed 3 of 3, and five lines Passed. The question on No says "The log below has a deviation." NCR-01 on In Review shows 2 of 3 and its line Failed. With RUN-06, RUN-08 and RUN-09 Excluded on P6.3, EXP-01 has No verdict and "EXP-01 needs at least 2 valid runs." is under the table. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "The checks of the experiments (RDP-444)",
      loginAs: abenaTetteh.email,
      path: `/projects/<the id of ${requestId}>/phases/04F`,
      expect:
        'P6 Experiments, Open, RG-6. Four screens. CHK-01 to CHK-07 Passed: "4 hypotheses, 10 runs, 22 replicates", "Approved", "5 of 5", "3.24%", "10 of 10 valid", "4 of 4 supported" and "3 of 3". REL-01 to REL-04 on Yes. Sign three times, as DE, AN and TE, and Submit for review works. With the final moisture of RUN-08 on 12.3 on P6.3 the box Result says "Tests disprove the idea" and "Refuted: EXP-01", CHK-06 still passes with "Refuted: EXP-01. Idea disproved.", and the phase can be submitted. As supervisor.cl3@university.example it then has Send back, Open thesis only and Approve. After Open thesis only with a reason P7 says Skipped and P8 is open; Approve instead opens P7. Either way Linked projects is Blocked. Reset the database afterwards.',
    },
    {
      screen: "The experiments, as the supervisor (RDP-443)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${requestId}>/tools/04F-P6.1`,
      expect:
        'The four screens as text, with comments and nothing to type in. When the student changes a target, the box Test plan says "Changed after approval"; asked again, Cassava Flash Dryer Experiments is in the box Test plans of /reviews, and Review opens P6.1 with Approve test plan and Ask for changes above it. Ask for changes with no text says "Say what needs changing." Minimum DOE runs 8, Minimum replicates per run 2 and Maximum relative uncertainty 3.5% are on the page Limits; on 3 the last one makes CHK-04 say "Over 3%: UNC-05." Reset the database afterwards.',
    },
  ],
}
