import { createFakeTransport } from "@imhogen/engine/email"

import type { Database } from "@/db"
import {
  DOE_PLAN,
  REQS_AND_CONSTRAINTS,
  RISK_AND_GO_NO_GO,
  SUBSYSTEMS_AND_TRL,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"
import { planReviewsOf } from "@/server/test-plan/plan-state"
import { readTestPlan } from "@/server/test-plan/read-plan"
import { askForPlanApproval } from "@/server/test-plan/review-plan"

import { handInPhases } from "../hand-in-phases"
import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedScreens,
} from "../seed-data"
import { sampleDoePlan } from "../seed-experiments"
import {
  sampleRequirements,
  sampleRiskAndDecision,
  sampleSubsystems,
  sampleTradeStudy,
} from "../seed-feasibility"
import { fillScreens } from "../seed-screens"
import { workingDaysBefore, type IdOf } from "../seed-supervisors"
import { benchmarkSample, benchmarkScreens, literatureScreens } from "./rdp-433"
import type { Sample } from "./sample"

// A research team in its sixth phase, the sample of workbook 04F. Its first five phases
// have the answers of IGA-2026-435, submitted and approved, and its test plan waits for
// the supervisor.

const abenaTetteh: SeedPerson = {
  name: "Abena Tetteh",
  email: "experiment.lead@university.example",
  details: atKnust("student", "+233 24 442 4420"),
}

const by = abenaTetteh

const requestId = "IGA-2026-442"

const workspace = "Dryer Experiment Team 2026"

const reviewers = ["PL", "DE", "AN"] as const

// Working days before the seed.
const FIRST = { submitted: 24, approved: 22 }

type Records = SeedScreens["records"]

// The answers of the other teams, filled in by this one.
const asOurs = (records: Records): Records =>
  records.map((record) => ({ ...record, by }))

const oursOf = (teams: SeedScreens[] = []): SeedScreens[] =>
  teams.map(({ records }) => ({ requestId, records: asOurs(records) }))

// Hands in the phases before the sixth and has each approved, as the app does it, then
// fills in the test plan and asks for its approval. Each step runs only on what the one
// before it left, so what somebody changed by hand stays as it is.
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
        submitted: 19,
        approved: 17,
      },
      {
        workbook: "04C",
        roles: reviewers,
        records: asOurs(literatureScreens),
        submitted: 14,
        approved: 12,
      },
      {
        workbook: "04D",
        roles: reviewers,
        records: asOurs(benchmarkScreens),
        submitted: 9,
        approved: 7,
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
        submitted: 5,
        approved: 3,
      },
    ],
  })

  if (!reached) {
    return
  }

  const { projectId } = reached

  await fillScreens(
    database,
    {
      projectId,
      requestId,
      records: [{ by, toolId: DOE_PLAN, values: sampleDoePlan }],
    },
    idOf
  )

  // Seeding never sends a real email.
  const ctx = {
    database,
    actor: await idOf(by.email),
    transport: createFakeTransport(),
  }

  const { state, isComplete, may } = await readTestPlan({
    ctx,
    input: { projectId },
  })

  // Never again once it was, so what somebody decided or took back by hand stays.
  const wasAsked = (await planReviewsOf(database, projectId)).length > 0

  if (state === "not_asked" && !wasAsked && isComplete && may.ask) {
    await askForPlanApproval({
      ctx,
      input: { projectId },
      now: workingDaysBefore(1, new Date()),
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
    calendarDaysAgo: 26,
    askedDaysAgo: 27,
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
        'Experiments in the menu holds Checks and sign-off, Hypothesis & DOE Plan and a sample. The box Test plan says "Waits for the supervisor", asked by Abena Tetteh. FAC-01 to FAC-03, VAR-01 to VAR-04, CAL-01 and CAL-02, EXP-01 to EXP-04 and RUN-01 to RUN-10 with Std Order 3, 7, 1, 5, 9, 2, 8, 4, 6 and 10, then the grid Factor levels and Planned runs 10, Total replicates 22, Factor combinations covered 8 of 8 and Center points 2. The feed rate of RUN-01 on 975 shows "Other (- 0 -)" at once, and on 900 "Use 800, 975 or 1150."; the save takes the request back. A new run takes its levels before it is saved. CAL-02 on Ratio shows only Divide and By. Check light, dark, the keyboard alone and 375px, where each run is a card. Reset the database afterwards.',
    },
    {
      screen: "The checks of the experiments (RDP-442)",
      loginAs: abenaTetteh.email,
      path: `/projects/<the id of ${requestId}>/phases/04F`,
      expect:
        'P6 Experiments, Open, RG-6. CHK-01 Passed with "4 hypotheses, 10 runs, 22 replicates"; CHK-02 Failed with "The test plan waits for the supervisor." REL-01 Approved DOE Matrix & Run Plan (D073) on No.',
    },
    {
      screen: "Approving a test plan, as the supervisor (RDP-442)",
      loginAs: mensahBonsu.email,
      path: "/reviews",
      expect:
        'The box Test plans has Cassava Flash Dryer Experiments, asked by Abena Tetteh; Inbox has "Review the test plan". Review opens P6.1 as text with Approve test plan and Ask for changes above it. Ask for changes with no text says "Say what needs changing." Approve test plan turns the box to Approved, CHK-02 passes, and the student has it in the bell. When the student changes a target, it says "Changed after approval", and with the old target back Approved. Minimum DOE runs 8 and Minimum replicates per run 2 are on the page Limits. Reset the database afterwards.',
    },
  ],
}
