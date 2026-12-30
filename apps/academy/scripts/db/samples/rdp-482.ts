import { currentRecordId } from "@imhogen/engine/records/screen"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { aiRequests, type JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  GEMBA_AND_ISSUES,
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  SCOPE_AND_SIPOC,
  STAKEHOLDER_CONTEXT,
} from "@/lib/tool-id"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { checkScreen } from "@/server/ai-check/check-screen"
import type { ScreenAiAnswer } from "@/server/ai-check/schema"
import {
  BROKEN_HANDOVER,
  TEXTBOOK_WORDING,
} from "@/workbooks/03A/scope-and-gemba-ai"
import { CANNOT_BE_TESTED } from "@/workbooks/04A/ai-check"
import { DESIGN_IN_SCOPE } from "@/workbooks/scope-ai"

import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
  type SeedScreens,
} from "../seed-data"
import { sampleClarifications, sampleInquiry } from "../seed-inquiry"
import { sampleContext, sampleProblems } from "../seed-problem"
import { sampleGemba, sampleScope } from "../seed-process"
import { mappingRecords } from "../seed-process-phases"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A Studio AI team with two projects whose first phase has suggestions about what the
// project is about:
// 1. IGA-2026-482   "Gari Line with a Checked Scope" (03A open: P1.1 2, P1.2 1)
// 2. IGA-2026-482-2 "Cassava Drying Study with a Checked Problem" (04A open: P1.1 1,
//    P1.2 1, P1.3 2)
// Seeding never calls the AI: the answers written here go through the app's own checks.

export const CHECKED_SCOPE = "IGA-2026-482"

export const CHECKED_PROBLEM = "IGA-2026-482-2"

const workspace = "Framing Studio Team 2026"

const akosua: SeedPerson = {
  name: "Akosua Baidoo",
  email: "framing.lead@university.example",
  details: atKnust("student", "+233 24 482 4820"),
}

const kwesi: SeedPerson = {
  name: "Kwesi Arthur",
  email: "framing.second@university.example",
  details: atKnust("student", "+233 24 482 4821"),
}

// The answers with other cells in one row, by its place from 1 on, as in its ID.
const withRow = (
  values: JsonObject,
  table: string,
  place: number,
  cells: JsonObject
): JsonObject => ({
  ...values,
  [table]: tableOf(values, table).map((row, index) =>
    index === place - 1 ? { ...row, ...cells } : row
  ),
})

// The usual answers with the mistakes the suggestions are about, by screen.
export const framedAnswers = {
  [SCOPE_AND_SIPOC]: withRow(
    withRow(sampleScope, "boundaries", 2, {
      scopeNote: "Includes the design of a new peeling drum",
    }),
    "sipoc",
    4,
    { input: "Dried cassava chips" }
  ),
  [GEMBA_AND_ISSUES]: withRow(sampleGemba, "observations", 3, {
    finding: "Machines should be maintained regularly to reduce downtime.",
  }),
  [PROBLEM_FILTER]: withRow(sampleProblems, "problems", 1, {
    need: "Install a flash dryer so that moisture falls from 45% WB to <=10% WB in <15 s.",
  }),
  [STAKEHOLDER_CONTEXT]: withRow(sampleContext, "boundaries", 3, {
    included: "Detailed CAD of the full dryer plant",
  }),
  [RESEARCH_AIMS]: withRow(
    withRow(sampleInquiry, "objectives", 3, { problems: "PRB-04" }),
    "questions",
    1,
    { hypothesis: "A higher air velocity is better for drying." }
  ),
} satisfies Record<string, JsonObject>

export type FramedScreen = keyof typeof framedAnswers

type Suggested = ScreenAiAnswer["suggestions"][number]

const noteOn = (
  kind: string,
  [table, row, cell]: [table: string, row: string, cell: string],
  said: { why: string; quote: string; secondRow?: string }
): Suggested => ({
  kind,
  mode: "note",
  table,
  row,
  secondRow: null,
  cells: [{ cell, value: null }],
  ...said,
})

// What each screen was "answered".
export const framedSuggestions: Readonly<Record<FramedScreen, Suggested[]>> = {
  [SCOPE_AND_SIPOC]: [
    noteOn(DESIGN_IN_SCOPE, ["boundaries", "BND-02", "scopeNote"], {
      why: "A new drum is designed in a project of its own. This one improves the line as it runs.",
      quote: "design of a new peeling drum",
    }),
    noteOn(BROKEN_HANDOVER, ["sipoc", "SIP-04", "input"], {
      secondRow: "SIP-03",
      why: "SIP-03 puts out peeled roots, and SIP-04 takes in dried chips.",
      quote: "Peeled roots + wet peel waste",
    }),
  ],
  [GEMBA_AND_ISSUES]: [
    noteOn(TEXTBOOK_WORDING, ["observations", "OBS-03", "finding"], {
      why: "This holds in any workshop. Write what was seen at the grater, with a time or a count.",
      quote: "should be maintained regularly",
    }),
  ],
  [PROBLEM_FILTER]: [
    {
      kind: "solution_not_problem",
      mode: "change",
      table: "problems",
      row: "PRB-01",
      secondRow: null,
      cells: [
        {
          cell: "need",
          value: "Moisture must fall from 45% WB to <=10% WB in <15 s.",
        },
      ],
      why: "A flash dryer is one answer. The need is how far and how fast the moisture must fall.",
      quote: "Install a flash dryer",
    },
  ],
  [STAKEHOLDER_CONTEXT]: [
    noteOn(DESIGN_IN_SCOPE, ["boundaries", "BND-03", "included"], {
      why: "Drawing the whole plant belongs in a linked design project. This study needs its rig alone.",
      quote: "Detailed CAD of the full dryer plant",
    }),
  ],
  [RESEARCH_AIMS]: [
    {
      kind: "does_not_fit_source",
      mode: "change",
      table: "objectives",
      row: "OBJ-03",
      secondRow: null,
      cells: [{ cell: "problems", value: "PRB-03" }],
      why: "OBJ-03 is about starch that gelatinizes. PRB-03 is the problem of scorched flour.",
      quote: "Flash-dried flour scorches",
    },
    noteOn(CANNOT_BE_TESTED, ["questions", "RQ-01", "hypothesis"], {
      why: '"Better" cannot be measured. Say how much the drying time falls, and between which velocities.',
      quote: "is better for drying",
    }),
  ],
}

const saying = (suggestions: Suggested[]): AiProvider => ({
  model: "sample",
  ask: async ({ schema }) => ({
    answer: readAnswer(schema, JSON.stringify({ suggestions })),
    tokens: { tokensIn: 0, tokensOut: 0 },
  }),
})

const framedScreens = [
  SCOPE_AND_SIPOC,
  GEMBA_AND_ISSUES,
  PROBLEM_FILTER,
  STAKEHOLDER_CONTEXT,
  RESEARCH_AIMS,
] as const satisfies FramedScreen[]

// Checks each of these screens the project has answers on, once. Whatever a person decided
// since stays.
export async function checkFraming(
  database: Database,
  { projectId, lead }: { projectId: string; lead: string }
): Promise<void> {
  for (const toolId of framedScreens) {
    const asked = await database
      .select({ id: aiRequests.id })
      .from(aiRequests)
      .where(
        and(eq(aiRequests.projectId, projectId), eq(aiRequests.toolId, toolId))
      )

    if (
      asked.length === 0 &&
      (await currentRecordId(database, projectId, toolId))
    ) {
      await checkScreen({
        ctx: { database, actor: lead },
        input: { projectId, toolId },
        provider: saying(framedSuggestions[toolId]),
      })
    }
  }
}

async function checkBoth(database: Database, idOf: IdOf): Promise<void> {
  const lead = await idOf(akosua.email)

  for (const requestId of [CHECKED_SCOPE, CHECKED_PROBLEM]) {
    const project = await sampleProject(database, requestId)

    if (project?.status === "active") {
      await checkFraming(database, { projectId: project.id, lead })
    }
  }
}

const shared = {
  workspace,
  team: [
    { person: akosua, role: "PL" },
    { person: kwesi, role: "DE" },
  ],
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
  calendarDaysAgo: 3,
  askedDaysAgo: 4,
} satisfies Partial<SeedProject>

const scopeRecords = mappingRecords(akosua).map((record) => ({
  ...record,
  values:
    record.toolId === SCOPE_AND_SIPOC || record.toolId === GEMBA_AND_ISSUES
      ? framedAnswers[record.toolId]
      : record.values,
}))

const problemRecords: SeedScreens["records"] = [
  {
    by: akosua,
    toolId: PROBLEM_FILTER,
    values: framedAnswers[PROBLEM_FILTER],
  },
  {
    by: akosua,
    toolId: STAKEHOLDER_CONTEXT,
    values: framedAnswers[STAKEHOLDER_CONTEXT],
    drawings: [{ field: "contextDiagram", picture: "research-context" }],
  },
  { by: akosua, toolId: RESEARCH_AIMS, values: framedAnswers[RESEARCH_AIMS] },
  { by: akosua, toolId: RESEARCH_BRIEF, values: sampleClarifications },
]

const screenPath = (requestId: string, toolId: string) =>
  `/projects/<the id of ${requestId}, from its tile>/tools/${toolId}`

export const framingSample: Sample = {
  people: [akosua, kwesi],
  workspaces: [
    { name: workspace, plan: "studio_ai", owner: akosua, members: [kwesi] },
  ],
  project: {
    ...shared,
    requestId: CHECKED_SCOPE,
    name: "Gari Line with a Checked Scope",
    serviceTrack: "AC-PR-A",
    leaderAlso: ["AN", "CA", "TE"],
    details: {
      problemStatement:
        "A gari line near Techiman loses hours each shift between peeling and pressing. Map how it really runs, and find where the time goes, before anything on it is changed.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "existing_process",
    },
  },
  alsoProject: [
    {
      ...shared,
      requestId: CHECKED_PROBLEM,
      name: "Cassava Drying Study with a Checked Problem",
      serviceTrack: "AC-RD",
      leaderAlso: ["AN"],
      details: {
        problemStatement:
          "Cassava mash that dries in the sun grows mould in the rainy season, and drying with diesel costs small mills too much. Find out what it takes to dry it safely within seconds.",
        academicLevel: "final_year_capstone",
        defenceDate: "2027-05-28",
        durationWeeks: 20,
        output: "research",
      },
    },
  ],
  screens: [
    { requestId: CHECKED_SCOPE, records: scopeRecords },
    { requestId: CHECKED_PROBLEM, records: problemRecords },
  ],
  more: checkBoth,
  previews: [
    {
      screen: "AI suggestions on Scope & SIPOC (RDP-482)",
      loginAs: akosua.email,
      path: screenPath(CHECKED_SCOPE, SCOPE_AND_SIPOC),
      expect:
        '"AI suggestions, 2", each a note with only Dismiss: Machine or plant design in the scope on the scope note of BND-02, and Broken handover on "SIP-04, Input, SIP-03", with the words "Peeled roots + wet peel waste". "Peeled clean roots" as the input of SIP-04 takes the second away, and so does another output of SIP-03. Check with AI is in the head of the screen, and Stakeholder Review has neither the button nor a box. As supervisor.cl3@university.example the box has no buttons. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Gemba & Issues Log (RDP-482)",
      loginAs: akosua.email,
      path: screenPath(CHECKED_SCOPE, GEMBA_AND_ISSUES),
      expect:
        '"AI suggestions, 1": Textbook wording on the finding of OBS-03, a note, which goes once another finding is typed there. Without a key a finding with "very fast" gives one note and no change.',
    },
    {
      screen: "AI suggestions on Problem & Bias Filter (RDP-482)",
      loginAs: akosua.email,
      path: screenPath(CHECKED_PROBLEM, PROBLEM_FILTER),
      expect:
        '"AI suggestions, 1": Solution, not problem on the need of PRB-01, with the new text over the present one. Accept puts "Moisture must fall from 45% WB to <=10% WB in <15 s." in the sheet and leaves Bias Removed? and Status as they are. Without a key a need with "very fast" gives a change and a note. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Stakeholder & Context (RDP-482)",
      loginAs: akosua.email,
      path: screenPath(CHECKED_PROBLEM, STAKEHOLDER_CONTEXT),
      expect:
        '"AI suggestions, 1": Machine or plant design in the scope on what BND-03 includes, a note. The dialog of Check with AI says that the stakeholders are not sent.',
    },
    {
      screen: "AI suggestions on Aims, Questions & Hypotheses (RDP-482)",
      loginAs: akosua.email,
      path: screenPath(CHECKED_PROBLEM, RESEARCH_AIMS),
      expect:
        '"AI suggestions, 2": Does not fit its source on OBJ-03, which changes its Linked Problem from PRB-04 to PRB-03, and Cannot be tested on the hypothesis of RQ-01, a note. After Accept, RQ-03 traces to PRB-03 at once. Research Brief has no Check with AI. Reset the database afterwards.',
    },
  ],
}
