import { eq } from "drizzle-orm"
import { itemGridOf } from "@imhogen/engine/fields/item-grid"

import type { Database } from "@/db"
import { aiRequests, type JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import type { SigningRole } from "@/lib/phase-signers"
import { BELIEVE_AND_PUGH, CONCEPT_SYNTHESIS } from "@/lib/tool-id"
import { sampleChoice, sampleSynthesis } from "@/samples/concept-choice"
import { sampleMatrix } from "@/samples/concepts"
import type { AnsweredSuggestion } from "@/lib/ai-check"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { checkScreen } from "@/server/ai-check/check-screen"

import {
  atKnust,
  firstPhase,
  limitsSetBy,
  mensahBonsu,
  secondPhase,
  type SeedPerson,
  type SeedScreens,
} from "../seed-data"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A Studio AI team in its second phase whose concepts and scores the AI questions: three
// notes wait on Concept Synthesis and five on Believe & Pugh. Seeding never calls the AI:
// the answers below pass through the app's real checks.

const maame: SeedPerson = {
  name: "Maame Serwah",
  email: "scores.lead@university.example",
  details: atKnust("student", "+233 24 485 4850"),
}

const kojo: SeedPerson = {
  name: "Kojo Danquah",
  email: "scores.second@university.example",
  details: atKnust("student", "+233 24 485 4851"),
}

const requestId = "IGA-2026-485"

const workspace = "Score Studio Team 2026"

const signers: SigningRole[] = ["PL", "DE", "AN"]

// SAFETY: the sample's own rows, each with its list of options.
const matrix = sampleMatrix.matrix as { options: { solution: string }[] }[]

const optionOf = (row: number, letter: string) => ({
  option: {
    letter,
    text: matrix[row - 1]!.options[letter.charCodeAt(0) - 65]!.solution,
  },
})

const path = itemGridOf(sampleSynthesis.path)

// C2 has a petrol engine and a brake that cuts the power of an electric motor.
const questionedSynthesis: JsonObject = {
  ...sampleSynthesis,
  concepts: tableOf(sampleSynthesis, "concepts").map((row, index) =>
    index === 2 ? { ...row, strength: "Works without electricity" } : row
  ),
  path: {
    ...path,
    cells: {
      ...path.cells,
      // By its place, as it has no ID before the first save.
      "#1": {
        ...path.cells["#1"],
        "MR-04": optionOf(4, "D"),
        "MR-07": optionOf(7, "A"),
      },
    },
  },
}

const believe = itemGridOf(sampleChoice.believe)

const pugh = itemGridOf(sampleChoice.pugh)

const questionedChoice: JsonObject = {
  ...sampleChoice,
  believe: {
    own: { ...believe.own, "2": { evidence: "We are sure that it works" } },
    cells: {
      ...believe.cells,
      C2: {
        ...believe.cells.C2,
        "4": { knowledge: 0.5, confidence: 0.5 },
        "8": { knowledge: 0.6, confidence: 0.55 },
      },
    },
  },
  pugh: {
    ...pugh,
    own: {
      ...pugh.own,
      "4": { ...pugh.own["4"], rationale: "C1 is easy to make" },
    },
  },
}

export const questionedScreens = (by: SeedPerson): SeedScreens["records"] =>
  secondPhase(by, questionedChoice).map((record) =>
    record.toolId === CONCEPT_SYNTHESIS
      ? { ...record, values: questionedSynthesis }
      : record
  )

const note = (
  at: Pick<AnsweredSuggestion, "kind" | "table" | "row" | "quote"> &
    Partial<AnsweredSuggestion>,
  cell: string
): AnsweredSuggestion => ({
  mode: "note",
  item: null,
  secondRow: null,
  secondTable: null,
  cells: [{ cell, value: null }],
  // The kind's own sentence then takes its place.
  why: "",
  ...at,
})

const synthesisNotes = [
  note(
    {
      kind: "do_not_work_together",
      table: "path",
      row: "MR-07",
      item: "C2",
      secondRow: "MR-04",
      why: "A contactor cuts the power of an electric motor. It does not stop a petrol engine.",
      quote: "Contactor Brake",
    },
    "option"
  ),
  note(
    {
      kind: "may_break_fixed_spec",
      table: "path",
      row: "MR-04",
      item: "C1",
      why: "DS-016 allows at most 1.5 kW.",
      quote: "Single 2.2 kW Motor",
    },
    "option"
  ),
  note(
    {
      kind: "not_what_was_chosen",
      table: "concepts",
      row: "C3",
      why: "The chosen drive has an inverter and a gearmotor, which need electricity.",
      quote: "Works without electricity",
    },
    "strength"
  ),
]

const choiceNotes = [
  note(
    {
      kind: "nothing_to_check",
      table: "believe",
      row: "criterion 2",
      quote: "We are sure",
    },
    "evidence"
  ),
  note(
    {
      kind: "evidence_for_something_else",
      table: "believe",
      row: "criterion 7",
      item: "C3",
      quote: "Contactor brake datasheet",
    },
    "confidence"
  ),
  note(
    {
      kind: "risk_still_open",
      table: "believe",
      row: "criterion 3",
      item: "C1",
      secondRow: "RSK-C4",
      secondTable: "risks",
      quote: "Mash bridging on 42° discharge chute",
    },
    "confidence"
  ),
  note(
    {
      kind: "score_not_explained",
      table: "pugh",
      row: "criterion 4",
      quote: "C1 is easy to make",
    },
    "rationale"
  ),
]

const writtenProvider = (
  suggestions: readonly AnsweredSuggestion[]
): AiProvider => ({
  model: "sample",
  ask: async ({ schema }) => ({
    answer: readAnswer(schema, JSON.stringify({ suggestions })),
    tokens: { tokensIn: 0, tokensOut: 0 },
  }),
})

// What the AI would ask about the two screens, through the app's own checks.
export async function questionConcepts(
  database: Database,
  { projectId, lead }: { projectId: string; lead: string }
): Promise<void> {
  for (const [toolId, suggestions] of [
    [CONCEPT_SYNTHESIS, synthesisNotes],
    [BELIEVE_AND_PUGH, choiceNotes],
  ] as const) {
    await checkScreen({
      ctx: { database, actor: lead },
      input: { projectId, toolId },
      provider: writtenProvider(suggestions),
    })
  }
}

// Runs once per seed. Whatever a person changed or dismissed since stays as it is.
async function writeNotes(database: Database, idOf: IdOf): Promise<void> {
  const project = await sampleProject(database, requestId)

  if (project?.status !== "active") {
    return
  }

  const asked = await database
    .select({ id: aiRequests.id })
    .from(aiRequests)
    .where(eq(aiRequests.projectId, project.id))

  if (asked.length === 0) {
    await questionConcepts(database, {
      projectId: project.id,
      lead: await idOf(maame.email),
    })
  }
}

const screenPath = (toolId: string) =>
  `/projects/<the id of ${requestId}, from its tile>/tools/${toolId}`

export const questionedScores: Sample = {
  people: [maame, kojo],
  workspaces: [
    { name: workspace, plan: "studio_ai", owner: maame, members: [kojo] },
  ],
  project: {
    requestId,
    name: "Cassava Grater with Questioned Scores",
    serviceTrack: "AC-PD",
    workspace,
    team: [
      { person: maame, role: "PL" },
      { person: kojo, role: "DE" },
    ],
    leaderAlso: ["AN"],
    details: {
      problemStatement:
        "Small gari processors peel and grate cassava by hand, which is slow and risks hand injury. Compare three cassava graters on what the team really knows about each.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "machine",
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
    calendarDaysAgo: 12,
    askedDaysAgo: 13,
  },
  screens: [{ requestId, records: firstPhase(maame, kojo) }],
  reviews: [
    {
      requestId,
      limits: limitsSetBy(mensahBonsu, "4800"),
      releasedBy: maame,
      submitted: {
        signatures: signers.map((role) => ({
          by: role === "DE" ? kojo : maame,
          role,
        })),
        by: maame,
        daysAgo: 9,
      },
      approved: { by: mensahBonsu, daysAgo: 7 },
    },
  ],
  nextScreens: [{ requestId, records: questionedScreens(maame) }],
  more: writeNotes,
  previews: [
    {
      screen: "AI suggestions on Concept Synthesis (RDP-485)",
      loginAs: maame.email,
      path: screenPath(CONCEPT_SYNTHESIS),
      expect:
        'Check with AI is in the top bar. Above the sheet is "AI suggestions, 3", each with Dismiss and no Accept: Do not work together ("C2, Protect Limbs & Stop Drums, Transmit Drive Torque"), May break a Fixed spec ("C1, Transmit Drive Torque", "DS-016 allows at most 1.5 kW.") and Not what was chosen (C3, Key Strength). Each Where puts the focus in its cell; at 375px the grid turns to the concept first. Another option for C2 in either row makes the first go, and DS-016 under Fixed Specs Not Met of C1 the second. As supervisor.cl3@university.example the box has no buttons. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Believe & Pugh (RDP-485)",
      loginAs: maame.email,
      path: screenPath(BELIEVE_AND_PUGH),
      expect:
        'Above the sheet is "AI suggestions, 5", each with Dismiss alone: Nothing to check ("Criterion 2, Evidence"), Evidence for something else ("C3, criterion 7, Confidence (C)"), Risk still open ("C1, criterion 3, Confidence (C), RSK-C4"), Score not explained ("Local Fabrication & Maintainability, Trade-Off Rationale") and Uncertain concept ("C2 averages 0.575: High uncertainty. Under 0.60: criteria 1, 3, 4, 6 and 8."). Changing the confidence of C3 on criterion 7, or its evidence, makes that note go, and so does closing RSK-C4 the note on C1. Once saved, K and C 0.50 for C2 on criterion 7 add 7 to the sentence of Uncertain concept, and with criterion 7 as it was, K 0.85 and C 0.80 on criterion 4 make it go. The table Result stays the same after a check and after every Dismiss. Without a key, dismissing Nothing to check and checking again gives no second one. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
  ],
}
