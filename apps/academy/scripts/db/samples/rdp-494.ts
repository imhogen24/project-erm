import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { aiRequests } from "@/db/schema"
import {
  CRITERIA_AND_WEIGHTS,
  NORMALIZED_MCDA,
  REQS_AND_CONSTRAINTS,
  RISK_AND_GO_NO_GO,
  SENSITIVITY_AND_GAPS,
  SUBSYSTEMS_AND_TRL,
  TECH_REGISTRY,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { checkScreen } from "@/server/ai-check/check-screen"
import type { ScreenAiAnswer, WarningAdvice } from "@/server/ai-check/schema"
import { COUNTED_TWICE, NOT_COMPARABLE } from "@/workbooks/04D/ai-check"
import {
  DOES_NOT_SETTLE_GAP,
  NOT_ENGINEERED_PLAN,
} from "@/workbooks/04E/ai-check"

import { handInPhases, type HandedPhase } from "../hand-in-phases"
import { filledInBy, screensAs } from "../reach-experiments"
import { sampleRegistry } from "../seed-benchmark"
import {
  closeCriteria,
  closeSensitivity,
  criticalRisks,
  unreadySubsystems,
} from "../seed-choice"
import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
  type SeedReview,
  type SeedScreens,
} from "../seed-data"
import { sampleRequirements, sampleTradeStudy } from "../seed-feasibility"
import { sampleMcda } from "../seed-mcda"
import { fillScreens } from "../seed-screens"
import type { IdOf } from "../seed-supervisors"
import { benchmarkSample, benchmarkScreens, literatureScreens } from "./rdp-433"
import type { Sample } from "./sample"

// A Studio AI team with two research projects, and what the AI helper points out on five
// screens of 04D and 04E:
// 1. IGA-2026-494    a comparison whose winner hangs on the weights (04D open)
// 2. IGA-2026-494-2  a feasibility study with a part that is not ready (04E open)
// Seeding never calls Anthropic: each written answer goes through the app's own checks.

export const CLOSE_WINNER = "IGA-2026-494"

export const UNREADY_BURNER = "IGA-2026-494-2"

const workspace = "Choice Studio Team 2026"

const esi: SeedPerson = {
  name: "Esi Amoako",
  email: "choice.lead@university.example",
  details: atKnust("student", "+233 24 494 4940"),
}

const kwesi: SeedPerson = {
  name: "Kwesi Tawiah",
  email: "choice.second@university.example",
  details: atKnust("student", "+233 24 494 4941"),
}

const by = esi

const reviewers = ["PL", "DE", "AN"] as const

const signerOf = (role: string) => (role === "DE" ? kwesi : esi)

const projectOf = (
  requestId: string,
  name: string,
  problemStatement: string,
  days: { calendar: number; asked: number }
): SeedProject => ({
  requestId,
  name,
  serviceTrack: "AC-RD",
  workspace,
  team: [
    { person: esi, role: "PL" },
    { person: kwesi, role: "DE" },
  ],
  leaderAlso: ["AN", "TE"],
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
  calendarDaysAgo: days.calendar,
  askedDaysAgo: days.asked,
})

const firstReviewOf = (
  requestId: string,
  limits: SeedReview["limits"],
  days: { submitted: number; approved: number }
): SeedReview => ({
  requestId,
  limits,
  releasedBy: by,
  submitted: {
    signatures: reviewers.map((role) => ({ by: signerOf(role), role })),
    by,
    daysAgo: days.submitted,
  },
  approved: { by: mensahBonsu, daysAgo: days.approved },
})

// The phases between the first and the open one, the last of them approved 3 working days
// before the seed.
const investigated = (submitted: number, approved: number): HandedPhase => ({
  workbook: "04B",
  roles: ["DE", "AN", "TE"],
  // Filled in as the phase opened (nextScreens).
  records: [],
  submitted,
  approved,
})

const reviewed = (submitted: number, approved: number): HandedPhase => ({
  workbook: "04C",
  roles: reviewers,
  records: filledInBy(by, literatureScreens),
  submitted,
  approved,
})

const closeScreens: SeedScreens["records"] = [
  { by, toolId: CRITERIA_AND_WEIGHTS, values: closeCriteria },
  { by, toolId: TECH_REGISTRY, values: sampleRegistry },
  { by, toolId: NORMALIZED_MCDA, values: sampleMcda },
  {
    by,
    toolId: SENSITIVITY_AND_GAPS,
    values: closeSensitivity,
    drawings: [{ field: "radarMap", picture: "dryer-radar" }],
  },
]

const unreadyScreens: SeedScreens["records"] = [
  { by, toolId: REQS_AND_CONSTRAINTS, values: sampleRequirements },
  { by, toolId: SUBSYSTEMS_AND_TRL, values: unreadySubsystems },
  { by, toolId: TRADE_STUDY_AND_SUPPLY, values: sampleTradeStudy },
  { by, toolId: RISK_AND_GO_NO_GO, values: criticalRisks },
]

type Written = ScreenAiAnswer & { advice: WarningAdvice[] }

const noteOn = (
  note: {
    kind: string
    table: string
    row: string
    why: string
    quote: string
  },
  cells: readonly string[],
  secondRow: string | null = null
): Written["suggestions"][number] => ({
  ...note,
  mode: "note",
  secondRow,
  cells: cells.map((cell) => ({ cell, value: null })),
})

const closeAnswers: readonly (readonly [string, Written])[] = [
  [
    CRITERIA_AND_WEIGHTS,
    {
      advice: [],
      suggestions: [
        noteOn(
          {
            kind: COUNTED_TWICE,
            table: "criteria",
            row: "CRT-05",
            why: "Both are the price of the dryer with its installation, so the price weighs double.",
            quote: "Cost to Buy and Install",
          },
          ["name"],
          "CRT-04"
        ),
      ],
    },
  ],
  [
    TECH_REGISTRY,
    {
      advice: [],
      suggestions: [
        noteOn(
          {
            kind: NOT_COMPARABLE,
            table: "alternatives",
            row: "ALT-04",
            why: "BND-01 leaves out batch dryers under 200 kg/hr.",
            quote: "(Batch)",
          },
          ["technology"]
        ),
      ],
    },
  ],
  [SENSITIVITY_AND_GAPS, { advice: [], suggestions: [] }],
]

const unreadyAnswers: readonly (readonly [string, Written])[] = [
  [
    SUBSYSTEMS_AND_TRL,
    {
      advice: [],
      suggestions: [
        noteOn(
          {
            kind: DOES_NOT_SETTLE_GAP,
            table: "gaps",
            row: "GAP-F02",
            why: "A brochure does not say how much torque the feeder needs with your own mash.",
            quote: "Ask the supplier for a brochure",
          },
          ["activity", "uncertainty"]
        ),
      ],
    },
  ],
  [
    RISK_AND_GO_NO_GO,
    {
      advice: [
        {
          key: "RSK-01",
          advice:
            "Say which part keeps wet peel out of the burner, and test it in P6.",
        },
      ],
      suggestions: [
        noteOn(
          {
            kind: NOT_ENGINEERED_PLAN,
            table: "risks",
            row: "RSK-03",
            why: "Watching the hopper does not stop the mash from bridging. Name a part, a test or a limit.",
            quote: "Operators will watch the hopper",
          },
          ["mitigation"]
        ),
      ],
    },
  ],
]

const saying = (answer: Written): AiProvider => ({
  model: "sample",
  ask: async ({ schema }) => ({
    answer: readAnswer(schema, JSON.stringify(answer)),
    tokens: { tokensIn: 0, tokensOut: 0 },
  }),
})

// Hands in the earlier phases, fills in the open one and checks its screens. Each screen
// is checked once, so whatever a person decided since stays.
async function reach(
  database: Database,
  idOf: IdOf,
  {
    requestId,
    phases,
    records,
    open,
    answers,
  }: {
    requestId: string
    phases: readonly HandedPhase[]
    records: SeedScreens["records"]
    open: "04D" | "04E"
    answers: readonly (readonly [string, Written])[]
  }
): Promise<void> {
  const reached = await handInPhases(database, idOf, {
    requestId,
    serviceTrack: "AC-RD",
    leader: esi,
    team: [kwesi],
    supervisor: mensahBonsu,
    phases,
  })

  if (!reached) {
    return
  }

  const { projectId } = reached

  await fillScreens(database, { projectId, requestId, records }, idOf)
  await reached.tickOnce(open, ["REL-01", "REL-02", "REL-03", "REL-04"])

  const ctx = { database, actor: await idOf(esi.email) }

  for (const [toolId, answer] of answers) {
    const asked = await database
      .select({ id: aiRequests.id })
      .from(aiRequests)
      .where(
        and(eq(aiRequests.projectId, projectId), eq(aiRequests.toolId, toolId))
      )

    if (asked.length === 0) {
      await checkScreen({
        ctx,
        input: { projectId, toolId },
        provider: saying(answer),
      })
    }
  }
}

async function reachBoth(database: Database, idOf: IdOf): Promise<void> {
  await reach(database, idOf, {
    requestId: CLOSE_WINNER,
    phases: [investigated(9, 7), reviewed(5, 3)],
    records: closeScreens,
    open: "04D",
    answers: closeAnswers,
  })

  await reach(database, idOf, {
    requestId: UNREADY_BURNER,
    phases: [
      investigated(14, 12),
      reviewed(9, 7),
      {
        workbook: "04D",
        roles: reviewers,
        records: filledInBy(by, benchmarkScreens),
        submitted: 5,
        approved: 3,
      },
    ],
    records: unreadyScreens,
    open: "04E",
    answers: unreadyAnswers,
  })
}

const screenPath = (requestId: string, toolId: string) =>
  `/projects/<the id of ${requestId}, from its tile>/tools/${toolId}`

export const choiceAiSample: Sample = {
  people: [esi, kwesi],
  workspaces: [
    { name: workspace, plan: "studio_ai", owner: esi, members: [kwesi] },
  ],
  project: projectOf(
    CLOSE_WINNER,
    "Dryer Comparison with a Close Winner",
    "Small cassava processors can choose between diesel, biomass, solar, hybrid and electric dryers. Compare them at one throughput and one moisture range, for a cooperative that looks at the price first.",
    { calendar: 16, asked: 17 }
  ),
  alsoProject: [
    projectOf(
      UNREADY_BURNER,
      "Dryer Study with an Unready Burner",
      "A hybrid of solar heat and a biomass gasifier came out first for drying cassava mash. Find out whether a cooperative in Ghana can have it built, while its burner has only run in a laboratory.",
      { calendar: 21, asked: 22 }
    ),
  ],
  screens: [CLOSE_WINNER, UNREADY_BURNER].flatMap((requestId) =>
    screensAs({ requestId, by }, benchmarkSample.screens)
  ),
  reviews: [
    firstReviewOf(CLOSE_WINNER, [], { submitted: 14, approved: 12 }),
    firstReviewOf(
      UNREADY_BURNER,
      [
        {
          by: mensahBonsu,
          limit: "capex_ceiling",
          value: "265000",
          reason: "The most the cooperative can finance.",
        },
      ],
      { submitted: 19, approved: 17 }
    ),
  ],
  nextScreens: [CLOSE_WINNER, UNREADY_BURNER].flatMap((requestId) =>
    screensAs({ requestId, by }, benchmarkSample.nextScreens)
  ),
  more: reachBoth,
  previews: [
    {
      screen: "AI suggestions on Criteria & Weights (RDP-494)",
      loginAs: esi.email,
      path: screenPath(CLOSE_WINNER, CRITERIA_AND_WEIGHTS),
      expect:
        'Check with AI is in the top bar, and not on Normalized MCDA & Chart. Above the sheet is "AI suggestions, 1": Counted twice on "CRT-05, Criterion Name, CRT-04", with the quote "Cost to Buy and Install", Dismiss and no Accept. Another name for CRT-04 or CRT-05 makes it go. As supervisor.cl3@university.example the box has no buttons. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Tech & Market Registry (RDP-494)",
      loginAs: esi.email,
      path: screenPath(CLOSE_WINNER, TECH_REGISTRY),
      expect:
        'Shows "AI suggestions, 2": Not measured like the others on ALT-05 ("ALT-05 rests on Vendor Spec, and is scored beside measured data.") and Not comparable on ALT-04 ("BND-01 leaves out batch dryers under 200 kg/hr."). ALT-05 on No under Included? makes the first go at once. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Sensitivity & Gaps (RDP-494)",
      loginAs: esi.email,
      path: screenPath(CLOSE_WINNER, SENSITIVITY_AND_GAPS),
      expect:
        'Shows "AI suggestions, 1": The winner hangs on the weights, "8 changes of 10% that you did not test give another winner. The clearest: 10% from CRT-03 to CRT-04, and ALT-04 wins." Below it is still Robust winner, and CHK-04 on the phase page is Passed. A fourth scenario with more on CRT-04 and less on CRT-03 makes it 7 changes, the clearest from CRT-06 to CRT-04; then the result is Sensitive to weights and CHK-04 is Failed. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Subsystems & TRL (RDP-494)",
      loginAs: esi.email,
      path: screenPath(UNREADY_BURNER, SUBSYSTEMS_AND_TRL),
      expect:
        'Check with AI is in the top bar, and not on Req & Constraints or Trade Study & Supply. Shows "AI suggestions, 2": Not ready, and no test planned on SUB-02 ("SUB-02 is at TRL 4, and its path is COTS Verified.") and Does not settle the gap on GAP-F02 ("Ask the supplier for a brochure"). SUB-02 on P6 Exp Test makes the first go at once. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Risk & Go-No-Go (RDP-494)",
      loginAs: esi.email,
      path: screenPath(UNREADY_BURNER, RISK_AND_GO_NO_GO),
      expect:
        'Shows "AI suggestions, 2": Critical risk open on RSK-01 ("RSK-01 is a critical risk: its status is Open Critical.") with the advice of the AI "Say which part keeps wet peel out of the burner, and test it in P6.", and Not an engineered plan on RSK-03 ("Operators will watch the hopper"). As supervisor.cl3@university.example the box has no buttons. Reset the database afterwards.',
    },
  ],
}
