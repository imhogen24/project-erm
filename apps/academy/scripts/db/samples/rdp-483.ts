import { currentRecordId } from "@imhogen/engine/records/screen"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { aiRequests, type JsonObject } from "@/db/schema"
import type { AnsweredSuggestion } from "@/lib/ai-check"
import type { SigningRole } from "@/lib/phase-signers"
import {
  DATA_REPORT,
  EVIDENCE_AND_PRIOR_ART,
  FIELD_LOG,
  INSTRUMENT_LOG,
  INVESTIGATION_PLAN,
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  SEARCH_STRATEGY,
  SOURCE_LOG,
  SOURCE_SCREENING,
  STAKEHOLDER_CONTEXT,
  SYNTHESIS_AND_GAPS,
} from "@/lib/tool-id"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { checkScreen } from "@/server/ai-check/check-screen"

import { handInPhases } from "../hand-in-phases"
import {
  checkedEvidence,
  checkedScreening,
  checkedSearch,
  checkedSources,
  fieldAnswers,
  literatureAnswers,
  type Answers,
} from "../seed-checked-evidence"
import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
  type SeedReview,
  type SeedScreens,
} from "../seed-data"
import { sampleSynthesis } from "../seed-evidence"
import { sampleParameters, sampleReadings } from "../seed-field-readings"
import { sampleClarifications, sampleInquiry } from "../seed-inquiry"
import {
  sampleInstruments,
  samplePlan,
  sampleSources,
} from "../seed-investigation"
import { seedReleasesAfter } from "../seed-next-releases"
import { sampleContext, sampleProblems } from "../seed-problem"
import { fillScreens } from "../seed-screens"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// Two research projects of a Studio AI team with suggestions that wait: one in its second
// phase and one in its third. Seeding never calls the AI: the answers below pass through
// the app's real checks, and what the app finds itself comes with them.

const abla: SeedPerson = {
  name: "Abla Senyo",
  email: "evidence.lead@university.example",
  details: atKnust("student", "+233 24 483 4830"),
}

// Kwabena Ofori is the name of another sample's student.
const kwabena: SeedPerson = {
  name: "Kwabena Adu",
  email: "evidence.second@university.example",
  details: atKnust("student", "+233 24 483 4831"),
}

const FIELD_STUDY = "IGA-2026-483"

const LITERATURE = "IGA-2026-483-2"

const workspace = "Evidence Studio Team 2026"

const firstSigners: SigningRole[] = ["PL", "DE", "AN"]

const saying = (suggestions: AnsweredSuggestion[]): AiProvider => ({
  model: "sample",
  ask: async ({ schema }) => ({
    answer: readAnswer(schema, JSON.stringify({ suggestions })),
    tokens: { tokensIn: 0, tokensOut: 0 },
  }),
})

// Each screen once. Whatever a person decided since stays.
async function checkScreens(
  database: Database,
  idOf: IdOf,
  { requestId, answers }: { requestId: string; answers: Answers }
): Promise<void> {
  const project = await sampleProject(database, requestId)

  if (project?.status !== "active") {
    return
  }

  const ctx = { database, actor: await idOf(abla.email) }

  for (const [toolId, suggestions] of answers) {
    const asked = await database
      .select({ id: aiRequests.id })
      .from(aiRequests)
      .where(
        and(eq(aiRequests.projectId, project.id), eq(aiRequests.toolId, toolId))
      )

    if (
      asked.length === 0 &&
      (await currentRecordId(database, project.id, toolId))
    ) {
      await checkScreen({
        ctx,
        input: { projectId: project.id, toolId },
        provider: saying(suggestions),
      })
    }
  }
}

const by = abla

const firstPhase: SeedScreens["records"] = [
  { by, toolId: PROBLEM_FILTER, values: sampleProblems },
  {
    by,
    toolId: STAKEHOLDER_CONTEXT,
    values: sampleContext,
    drawings: [{ field: "contextDiagram", picture: "research-context" }],
  },
  { by, toolId: RESEARCH_AIMS, values: sampleInquiry },
  { by, toolId: RESEARCH_BRIEF, values: sampleClarifications },
]

const secondPhase = (sources: JsonObject): SeedScreens["records"] => [
  { by, toolId: INVESTIGATION_PLAN, values: samplePlan },
  { by, toolId: SOURCE_LOG, values: sources },
  { by, toolId: INSTRUMENT_LOG, values: sampleInstruments },
  {
    by,
    toolId: FIELD_LOG,
    values: sampleReadings,
    drawings: [{ field: "setupPhotos", picture: "field-setup" }],
  },
  { by, toolId: DATA_REPORT, values: sampleParameters },
]

const thirdPhase: SeedScreens["records"] = [
  { by, toolId: SEARCH_STRATEGY, values: checkedSearch },
  { by, toolId: SOURCE_SCREENING, values: checkedScreening },
  {
    by,
    toolId: EVIDENCE_AND_PRIOR_ART,
    values: checkedEvidence,
    drawings: [{ field: "prismaDiagram", picture: "prisma-flow" }],
  },
  { by, toolId: SYNTHESIS_AND_GAPS, values: sampleSynthesis },
]

async function reachBoth(database: Database, idOf: IdOf): Promise<void> {
  await seedReleasesAfter(database, idOf, {
    requestId: FIELD_STUDY,
    releasedBy: abla,
  })
  await checkScreens(database, idOf, {
    requestId: FIELD_STUDY,
    answers: fieldAnswers,
  })

  const reached = await handInPhases(database, idOf, {
    requestId: LITERATURE,
    serviceTrack: "AC-RD",
    leader: abla,
    supervisor: mensahBonsu,
    phases: [
      // Filled in as the phase opened (nextScreens).
      {
        workbook: "04B",
        roles: ["DE", "AN", "TE"],
        records: [],
        submitted: 5,
        approved: 3,
      },
    ],
  })

  if (!reached) {
    return
  }

  await fillScreens(
    database,
    {
      projectId: reached.projectId,
      requestId: LITERATURE,
      records: thirdPhase,
    },
    idOf
  )
  await checkScreens(database, idOf, {
    requestId: LITERATURE,
    answers: literatureAnswers,
  })
}

const projectOf = (
  about: Pick<
    SeedProject,
    "requestId" | "name" | "calendarDaysAgo" | "askedDaysAgo"
  >,
  problemStatement: string
): SeedProject => ({
  ...about,
  serviceTrack: "AC-RD",
  workspace,
  team: [
    { person: abla, role: "PL" },
    { person: kwabena, role: "DE" },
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
})

const approvedFirst = (
  requestId: string,
  submitted: number,
  approved: number
): SeedReview => ({
  requestId,
  limits: [],
  releasedBy: abla,
  submitted: {
    signatures: firstSigners.map((role) => ({ by: abla, role })),
    by: abla,
    daysAgo: submitted,
  },
  approved: { by: mensahBonsu, daysAgo: approved },
})

const screen = (requestId: string, toolId: string) =>
  `/projects/<the id of ${requestId}, from its tile>/tools/${toolId}`

export const checkedEvidenceSample: Sample = {
  people: [abla, kwabena],
  workspaces: [
    { name: workspace, plan: "studio_ai", owner: abla, members: [kwabena] },
  ],
  project: projectOf(
    {
      requestId: FIELD_STUDY,
      name: "Dryer Field Study with Checked Sources",
      calendarDaysAgo: 5,
      askedDaysAgo: 6,
    },
    "Nobody has measured what sun and palm kernel shells can really give a cassava dryer, and old records are taken for facts. Measure it on the campus rig, and check every record before it is used."
  ),
  alsoProject: [
    projectOf(
      {
        requestId: LITERATURE,
        name: "Dryer Literature with a Source Twice",
        calendarDaysAgo: 11,
        askedDaysAgo: 12,
      },
      "Teams repeat drying tests that others have published, because nobody has put the findings together. Find what is known about flash drying with sun and biomass, and what is still missing."
    ),
  ],
  screens: [FIELD_STUDY, LITERATURE].map((requestId) => ({
    requestId,
    records: firstPhase,
  })),
  reviews: [approvedFirst(FIELD_STUDY, 4, 2), approvedFirst(LITERATURE, 9, 7)],
  nextScreens: [
    { requestId: FIELD_STUDY, records: secondPhase(checkedSources) },
    { requestId: LITERATURE, records: secondPhase(sampleSources) },
  ],
  more: reachBoth,
  previews: [
    {
      screen: "AI suggestions on Investigation Plan (RDP-483)",
      loginAs: abla.email,
      path: screen(FIELD_STUDY, INVESTIGATION_PLAN),
      expect:
        'Check with AI in the top bar, and above the sheet "AI suggestions, 2": Does not fit its source on INV-01, with RQ-02, GAP-02 over RQ-01, GAP-01, and Missing unit on INV-05, a note with only Dismiss. Accept on INV-01 puts RQ-02 and GAP-02 in the sheet. With RQ-02 taken out of every objective, another check adds "No objective answers: RQ-02.", which goes once an objective names it again. P2.3, P2.4 and P2.5 have no button. As supervisor.cl3@university.example the box has no buttons. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Source & Gap Log (RDP-483)",
      loginAs: abla.email,
      path: screen(FIELD_STUDY, SOURCE_LOG),
      expect:
        '"AI suggestions, 2": Estimate as a fact on LIM-01, from Measured Fact to Stakeholder Est., and Not proven on SRC-04, a note. Accept on LIM-01 changes its class and nothing else in the row. Verified? of SRC-04 on No takes its note away. Without a key, a limitation with "very cheap" gives one change and one note. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Search & Keywords (RDP-483)",
      loginAs: abla.email,
      path: screen(LITERATURE, SEARCH_STRATEGY),
      expect:
        '"AI suggestions, 1": More search words on QRY-06, with "solar collector" and "palm kernel shell" added. Accept puts the longer search string in the sheet and leaves its status on Planned. With its status on Executed first, the entry says "This row was changed since." and can only be rejected. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Source Screening Log (RDP-483)",
      loginAs: abla.email,
      path: screen(LITERATURE, SOURCE_SCREENING),
      expect:
        '"AI suggestions, 1": The same source twice, "LIT-01 and LIT-11 have the same identifier: 10.1016/j.jfe.2021.", without a quote. Removing LIT-11 makes it go once the screen is saved. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Evidence & Prior Art (RDP-483)",
      loginAs: abla.email,
      path: screen(LITERATURE, EVIDENCE_AND_PRIOR_ART),
      expect:
        '"AI suggestions, 2", each with Dismiss and no Accept: No number in the finding on EVD-05, and Legal opinion on PAT-02, which goes once PAT-02 is marked Blocked (Legal Claim). Synthesis & Gaps has no button. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
  ],
}
