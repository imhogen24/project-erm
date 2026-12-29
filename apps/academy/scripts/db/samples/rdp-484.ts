import { and, eq, ne } from "drizzle-orm"

import type { Database } from "@/db"
import { aiRequests, toolRecords, type JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import type { SigningRole } from "@/lib/phase-signers"
import { FUNCTION_STRUCTURE, MORPH_MATRIX, TRANSFORMATION } from "@/lib/tool-id"
import {
  sampleFunctions,
  sampleMatrix,
  sampleTransformation,
} from "@/samples/concepts"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { checkScreenWithAi } from "@/server/screen-ai/check-screen"
import type { ScreenAiAnswer } from "@/server/screen-ai/schema"

import {
  atKnust,
  firstPhase,
  limitsSetBy,
  mensahBonsu,
  type SeedPerson,
  type SeedScreens,
} from "../seed-data"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A Studio AI team in its second phase (02B Concept Synthesis) whose Function Structure
// and Morph Matrix each hold three waiting AI suggestions: changes, notes and additions.
// Seeding never calls the AI: the answers below pass through the app's real checks.

const adwoa: SeedPerson = {
  name: "Adwoa Mensima",
  email: "solutions.lead@university.example",
  details: atKnust("student", "+233 24 484 4840"),
}

const kwaku: SeedPerson = {
  name: "Kwaku Adom",
  email: "solutions.second@university.example",
  details: atKnust("student", "+233 24 484 4841"),
}

const requestId = "IGA-2026-484"

const workspace = "Solution Studio Team 2026"

const signers: SigningRole[] = ["PL", "DE", "AN"]

// Sample P3b: FID-08 renamed to "Grater Drum", FID-11 keeps "Instant", EFID-06 omitted.
const seededFunctions: JsonObject = {
  functions: tableOf(sampleFunctions, "functions").map((row, index) =>
    index === 7 ? { ...row, name: "Grater Drum" } : row
  ),
  evokedFunctions: tableOf(sampleFunctions, "evokedFunctions").slice(0, 5),
}

// Sample P4.1: MR-03 has only two options, MR-06 option D is "Steep Smooth Steel Slide",
// MR-07 option D is "Painted Warning Sign".
const seededMatrix: JsonObject = {
  matrix: tableOf(sampleMatrix, "matrix").map((row, index) => {
    if (index === 2) {
      return {
        ...row,
        options: [
          { solution: "Manual Lever SS304 Chute Gate (35°)" },
          { solution: "Manual Scoop Transfer" },
        ],
      }
    }

    if (index === 5) {
      const options = Array.isArray(row.options) ? [...row.options] : []

      options[3] = { solution: "Steep Smooth Steel Slide" }

      return { ...row, options }
    }

    if (index === 6) {
      const options = Array.isArray(row.options) ? [...row.options] : []

      options[3] = { solution: "Painted Warning Sign" }

      return { ...row, options }
    }

    return row
  }),
}

const functionStructureAnswer: ScreenAiAnswer = {
  suggestions: [
    {
      sort: "change",
      kind: "not_a_function",
      table: "functions",
      row: "FID-08",
      column: "name",
      cells: [{ key: "name", value: "Shear Cassava Flesh" }],
      options: null,
      why: "Grater Drum names a part rather than what must be done.",
      quote: "Grater Drum",
    },
    {
      sort: "note",
      kind: "missing_number",
      table: "functions",
      row: "FID-11",
      column: "target",
      cells: null,
      options: null,
      why: "Enter a response time in milliseconds instead of a word.",
      quote: "Instant",
    },
    {
      sort: "addition",
      kind: "missing_evoked",
      table: "evokedFunctions",
      row: null,
      column: null,
      cells: [
        { key: "name", value: "Dampen Frame Vibration" },
        { key: "parents", value: "FID-13, FID-14" },
        { key: "category", value: "Ergonomics" },
        { key: "parameter", value: "Noise / Vib" },
        { key: "organNeed", value: "Rubber pads under the frame" },
      ],
      options: null,
      why: "Turning drums shake the frame, and no function takes that up.",
      quote: "SHS 304 Frame",
    },
  ],
}

const morphMatrixAnswer: ScreenAiAnswer = {
  suggestions: [
    {
      sort: "addition",
      kind: "another_way",
      table: "matrix",
      row: "MR-03",
      column: "options",
      cells: [{ key: "solution", value: "Hinged tray that is tipped by hand" }],
      options: null,
      why: "A tray that tips lets the tubers slide into the grater without a drive.",
      quote: "Transfer Peeled Tubers",
    },
    {
      sort: "note",
      kind: "same_way_twice",
      table: "matrix",
      row: "MR-06",
      column: "options",
      cells: null,
      options: ["Polished SS304 42° Gravity Chute", "Steep Smooth Steel Slide"],
      why: "Both options use a smooth sloped slide to move mash by gravity.",
      quote: "Steep Smooth Steel Slide",
    },
    {
      sort: "note",
      kind: "wrong_function",
      table: "matrix",
      row: "MR-07",
      column: "options",
      cells: null,
      options: ["Painted Warning Sign"],
      why: "A painted sign warns an operator, but cannot protect limbs or stop the drums.",
      quote: "Painted Warning Sign",
    },
  ],
}

const writtenProvider = (answer: ScreenAiAnswer): AiProvider => ({
  model: "sample",
  ask: async ({ schema }) => ({
    answer: readAnswer(schema, JSON.stringify(answer)),
    tokens: { tokensIn: 0, tokensOut: 0 },
  }),
})

// The first three screens of the second phase, for the seed and for the browser tests.
export const suggestedScreens: SeedScreens["records"] = [
  {
    by: adwoa,
    toolId: TRANSFORMATION,
    values: sampleTransformation,
    drawings: [{ field: "processDiagram", picture: "transformation-process" }],
  },
  {
    by: adwoa,
    toolId: FUNCTION_STRUCTURE,
    values: seededFunctions,
    drawings: [{ field: "blockDiagram", picture: "function-structure" }],
  },
  { by: kwaku, toolId: MORPH_MATRIX, values: seededMatrix },
]

// What the AI would say of the two screens, through the app's own checks.
export async function suggestSolutions(
  database: Database,
  { projectId, lead }: { projectId: string; lead: string }
): Promise<void> {
  const ctx = { database, actor: lead }

  for (const [toolId, answer] of [
    [FUNCTION_STRUCTURE, functionStructureAnswer],
    [MORPH_MATRIX, morphMatrixAnswer],
  ] as const) {
    const [record] = await database
      .select({ updatedAt: toolRecords.updatedAt })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, projectId),
          eq(toolRecords.toolId, toolId),
          eq(toolRecords.cycle, 1),
          ne(toolRecords.state, "void")
        )
      )

    if (!record) {
      continue
    }

    await checkScreenWithAi({
      ctx,
      input: {
        projectId,
        toolId,
        expectedUpdatedAt: record.updatedAt,
      },
      provider: writtenProvider(answer),
    })
  }
}

// Runs once per seed. Whatever a person changed or decided since stays as it is.
async function writeSuggestions(database: Database, idOf: IdOf): Promise<void> {
  const project = await sampleProject(database, requestId)

  if (project?.status !== "active") {
    return
  }

  const projectId = project.id

  const asked = await database
    .select({ id: aiRequests.id })
    .from(aiRequests)
    .where(eq(aiRequests.projectId, projectId))

  if (asked.length > 0) {
    return
  }

  await suggestSolutions(database, {
    projectId,
    lead: await idOf(adwoa.email),
  })
}

const screenPath = (toolId: string) =>
  `/projects/<the id of ${requestId}, from its tile>/tools/${toolId}`

export const suggestedSolutions: Sample = {
  people: [adwoa, kwaku],
  workspaces: [
    { name: workspace, plan: "studio_ai", owner: adwoa, members: [kwaku] },
  ],
  project: {
    requestId,
    name: "Cassava Grater with Suggested Solutions",
    serviceTrack: "AC-PD",
    workspace,
    team: [
      { person: adwoa, role: "PL" },
      { person: kwaku, role: "DE" },
    ],
    leaderAlso: ["AN"],
    details: {
      problemStatement:
        "Small gari processors peel and grate cassava by hand, which is slow and risks hand injury. Design a compact cassava peeler and grater with interchangeable working principles and safe washdown.",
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
  screens: [{ requestId, records: firstPhase(adwoa, kwaku) }],
  reviews: [
    {
      requestId,
      limits: limitsSetBy(mensahBonsu, "4800"),
      releasedBy: adwoa,
      submitted: {
        signatures: signers.map((role) => ({
          by: role === "DE" ? kwaku : adwoa,
          role,
        })),
        by: adwoa,
        daysAgo: 9,
      },
      approved: { by: mensahBonsu, daysAgo: 7 },
    },
  ],
  nextScreens: [
    {
      requestId,
      records: suggestedScreens,
    },
  ],
  more: writeSuggestions,
  previews: [
    {
      screen: "AI suggestions on Function Structure (RDP-484)",
      loginAs: adwoa.email,
      path: screenPath(FUNCTION_STRUCTURE),
      expect:
        'Check with AI is in the top bar (and not on TrfP & Operators or Organ & Topology). Above the sheet is "AI suggestions, 3": Not a function on FID-08 changing "Grater Drum" to "Shear Cassava Flesh" (with Was), Missing number on FID-11 Target Value "Instant" (Dismiss only), and Missing evoked function for Evoked functions adding "Dampen Frame Vibration" with parents FID-13, FID-14 and Unit / Target reading "Not given". Accept on FID-08 renames it at once; Accept on the evoked function adds EFID-06 with Unit and Target empty and updates Evoked Ref on FID-13 and FID-14. Clicking each Where button focuses that cell or the Evoked functions table, also at 375px. As supervisor.cl3@university.example the box shows without buttons and there is no Check with AI. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Morph Matrix (RDP-484)",
      loginAs: adwoa.email,
      path: screenPath(MORPH_MATRIX),
      expect:
        'Check with AI is in the top bar. Above the sheet is "AI suggestions, 3": Another way on MR-03 Options showing "Option C: Hinged tray that is tipped by hand" (tinted, without Was), Same way twice on MR-06 Options A and D ("Polished SS304 42° Gravity Chute" and "Steep Smooth Steel Slide"), and Does not do this function on MR-07 Option D ("Painted Warning Sign"). Accept on MR-03 puts option C in the sheet at once and Coverage says "3 or more", and typing afterwards saves cleanly. Changing MR-03\'s name makes its suggestion say "This row was changed since." with only Reject; typing the same option makes it say "This is there already." Editing option D of MR-07 makes its note go; removing option B of MR-06 keeps its note with letters updated to A and C. Check with AI without a key gives a practice option for a row with fewer than three options, and after rejecting it checking again says "Nothing to point out." As supervisor.cl3@university.example the box shows without buttons. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
  ],
}
