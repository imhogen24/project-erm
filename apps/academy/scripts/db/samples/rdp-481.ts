import { currentRecordId } from "@imhogen/engine/records/screen"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { aiRequests, type JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  DESIGN_BRIEF,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  SYSTEM_REQS,
} from "@/lib/tool-id"
import { sampleBrief } from "@/samples/brief"
import { sampleSpec } from "@/samples/spec"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { checkScreen } from "@/server/ai-check/check-screen"
import type { ScreenAiAnswer } from "@/server/ai-check/schema"

import {
  atKnust,
  firstPhase,
  mensahBonsu,
  type SeedPerson,
  type SeedScreens,
} from "../seed-data"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A team on Studio AI whose requirements and specification have suggestions that wait.
// They were never asked of an AI: the answers are written here, and go through the app's
// checks. What the app finds itself comes with them.

const esiQuansah: SeedPerson = {
  name: "Esi Quansah",
  email: "spec.lead@university.example",
  details: atKnust("student", "+233 24 481 4810"),
}

const yawTetteh: SeedPerson = {
  name: "Yaw Tetteh",
  email: "spec.second@university.example",
  details: atKnust("student", "+233 24 481 4811"),
}

const requestId = "IGA-2026-481"

const workspace = "Grater Spec Team 2026"

const withCells = (id: string, cells: JsonObject) => {
  // The app gives the IDs in the order of the rows.
  const place = Number(id.slice(-3)) - 1

  return (row: JsonObject, index: number) =>
    index === place ? { ...row, ...cells } : row
}

const answers = new Map<string, JsonObject>([
  [
    DESIGN_BRIEF,
    {
      ...sampleBrief,
      gapIdentified:
        "The cooperative needs a motorised drum grater, because hand grating is too slow for its harvest.",
    },
  ],
  [
    MASTER_SPEC,
    {
      ...sampleSpec,
      specifications: tableOf(sampleSpec, "specifications")
        .map(withCells("DS-007", { unit: "" }))
        .map(withCells("DS-012", { sources: "SR-012" })),
    },
  ],
])

const records: SeedScreens["records"] = firstPhase(esiQuansah, yawTetteh).map(
  ({ values, ...record }) => ({
    ...record,
    values: answers.get(record.toolId) ?? values,
  })
)

type Suggested = ScreenAiAnswer["suggestions"][number]

const inSpec = {
  table: "specifications",
  secondRow: null,
} as const

// What each screen was "answered". System Reqs has only what the app finds itself.
const written: readonly [toolId: string, suggestions: Suggested[]][] = [
  [
    DESIGN_BRIEF,
    [
      {
        kind: "solution_not_problem",
        mode: "change",
        table: null,
        row: null,
        secondRow: null,
        cells: [
          {
            cell: "gapIdentified",
            value: "Hand grating is too slow for the cooperative's harvest.",
          },
        ],
        why: "A drum grater is one answer. The gap is what is missing without it.",
        quote: "needs a motorised drum grater",
      },
    ],
  ],
  [
    LIFE_PHASE_REQS,
    [
      {
        kind: "vague_word",
        mode: "note",
        table: "requirements",
        row: "LP-003",
        secondRow: null,
        cells: [{ cell: "statement", value: null }],
        why: '"Uniform" cannot be measured. Give a size or a range, with its unit.',
        quote: "uniform grated mash particle size",
      },
    ],
  ],
  [SYSTEM_REQS, []],
  [
    MASTER_SPEC,
    [
      {
        ...inSpec,
        kind: "missing_tolerance",
        mode: "note",
        row: "DS-006",
        cells: [{ cell: "comparison", value: null }],
        why: "No rotor turns at exactly one speed. The requirement it comes from gives a range.",
        quote: "1,200–1,450 rpm",
      },
      {
        ...inSpec,
        kind: "missing_unit",
        mode: "change",
        row: "DS-007",
        cells: [{ cell: "unit", value: "mm" }],
        why: "The requirement it comes from gives this height in mm.",
        quote: "<=1,150 mm",
      },
      {
        ...inSpec,
        kind: "does_not_fit_source",
        mode: "change",
        row: "DS-012",
        cells: [{ cell: "sources", value: "SR-009" }],
        why: "SR-012 is about the footprint and the mass. SR-009 limits the noise.",
        quote: "to <=78 dBA under load",
      },
    ],
  ],
]

const saying = (suggestions: Suggested[]): AiProvider => ({
  model: "sample",
  ask: async ({ schema }) => ({
    answer: readAnswer(schema, JSON.stringify({ suggestions })),
    tokens: { tokensIn: 0, tokensOut: 0 },
  }),
})

// Each screen once. Whatever a person decided since stays.
async function checkScreens(database: Database, idOf: IdOf): Promise<void> {
  const project = await sampleProject(database, requestId)

  if (project?.status !== "active") {
    return
  }

  const ctx = { database, actor: await idOf(esiQuansah.email) }

  for (const [toolId, suggestions] of written) {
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

const screen = (toolId: string) =>
  `/projects/<the id of IGA-2026-481, from its tile>/tools/${toolId}`

export const checkedGrater: Sample = {
  people: [esiQuansah, yawTetteh],
  workspaces: [
    {
      name: workspace,
      plan: "studio_ai",
      owner: esiQuansah,
      members: [yawTetteh],
    },
  ],
  project: {
    requestId,
    name: "Cassava Grater with Checked Specifications",
    serviceTrack: "AC-PD",
    workspace,
    team: [
      { person: esiQuansah, role: "PL" },
      { person: yawTetteh, role: "DE" },
    ],
    leaderAlso: ["AN"],
    details: {
      problemStatement:
        "A cooperative of gari makers grates its cassava by hand, which is too slow for its harvest, so tubers rot before they are pressed. Design a grater the cooperative can run and wash itself.",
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
    calendarDaysAgo: 3,
    askedDaysAgo: 4,
  },
  screens: [{ requestId, records }],
  more: checkScreens,
  previews: [
    {
      screen: "Suggestions on the design specification (RDP-481)",
      loginAs: esiQuansah.email,
      path: screen(MASTER_SPEC),
      expect:
        'Above the sheet, "AI suggestions, 4": Missing tolerance on DS-006, Missing unit on DS-007, Does not fit its source on DS-012, and Not traced, which names 17 requirements. The underlined place puts the focus in that cell. Accept on DS-007 puts mm in the sheet, and Accept on DS-012 puts SR-009 there; the last note then says 16. A unit typed for DS-007 by hand first makes its entry say "This row was changed since.", with only Reject. Another Comparison for DS-006 takes its note away. Check with AI, before Import data, names the four screens that are sent. Without a key a parameter with "a very strong frame" gives a change and a note. As supervisor.cl3@university.example the box has no buttons and there is no Check with AI. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Suggestions on the brief and the requirements (RDP-481)",
      loginAs: esiQuansah.email,
      path: screen(LIFE_PHASE_REQS),
      expect:
        '"AI suggestions, 1": Vague word on LP-003, a note with only Dismiss, which goes once the statement is changed. P1.4 System Reqs has Not covered, "No requirement for: Information, Living.", without a quote, and P1.1 Design Brief has Solution, not problem on Gap Identified, with the new text over the present one. P1.2 Life Phase Analysis has no box and no button.',
    },
  ],
}
