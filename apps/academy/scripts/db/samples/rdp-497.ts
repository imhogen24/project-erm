import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"
import { z } from "zod"

import type { Database } from "@/db"
import { aiRequests, aiSuggestions } from "@/db/schema"
import { toolIdOf } from "@/lib/tool-id"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { changeRoles } from "@/server/projects/change-people"
import { acceptDraftSection } from "@/server/thesis/draft/decide-draft"
import { draftChapter } from "@/server/thesis/draft/draft-chapter"

import { handInPhases } from "../hand-in-phases"
import { completeProductPhases } from "../peeler-answers"
import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { fillScreens } from "../seed-screens"
import { sampleProject, type IdOf } from "../seed-supervisors"
import { shortChapters } from "../short-chapters"
import type { Sample } from "./sample"

// A Studio AI team in its last phase (P7 Thesis and closing) whose first six phases hold
// complete approved answers. CH-01 to CH-07 have short text, CH-07 also has one accepted
// drafted section, CH-08 has an empty "Emergency stop" section with two drafted sections
// waiting, and CH-09 and CH-10 are not started. Seeding never calls the real AI.

export const DRAFTED_PROJECT = "IGA-2026-497"

export const draftsLead: SeedPerson = {
  name: "Abena Asante",
  email: "drafts.lead@university.example",
  details: atKnust("student", "+233 24 497 4970"),
}

export const draftsSecond: SeedPerson = {
  name: "Kofi Adjei",
  email: "drafts.second@university.example",
  details: atKnust("student", "+233 24 497 4971"),
}

const workspace = "Thesis Studio Team 2026"

const DRAFT_DAYS: Parameters<typeof completeProductPhases>[1] = {
  "02A": [30, 28],
  "02B": [25, 23],
  "02C": [20, 18],
  "02D": [16, 14],
  "02E": [12, 10],
  "02F": [9, 7],
}

const sentMaterial = z.object({
  parts: z.array(
    z.object({
      code: z.string(),
      rows: z.array(
        z.object({
          key: z.string(),
          name: z.string(),
          says: z.array(z.tuple([z.string(), z.string()])),
        })
      ),
    })
  ),
})

function keysByName(text: string): Map<string, string> {
  const parsed = sentMaterial.parse(JSON.parse(text))

  return new Map(
    parsed.parts.flatMap(({ rows }) =>
      rows.map(({ key, name }) => [name, key] as const)
    )
  )
}

const ch07Provider: AiProvider = {
  model: "sample",
  async ask({ text, schema }) {
    const keys = keysByName(text)

    const keyOf = (name: string) => {
      const found = keys.get(name)

      if (!found) {
        throw new Error(`Missing sample row ${name}`)
      }

      return found
    }

    const answer = {
      sections: [
        {
          heading: "Master bill of materials",
          paragraphs: [
            {
              text: "The costed parts list covers 18 parts with a total dry mass of 57.6 kg against the 65 kg maximum, and a total cost of GHS 4,125 within the GHS 4,200 budget cap.",
              sources: [
                keyOf("P6.1 Parts"),
                keyOf("P6.1 Total mass"),
                keyOf("P6.1 Maximum dry mass"),
                keyOf("P6.1 Total cost"),
                keyOf("P6.1 Budget cap"),
              ],
            },
          ],
          parts: ["02E-P6.1:parts"],
        },
      ],
    }

    return {
      answer: readAnswer(schema, JSON.stringify(answer)),
      tokens: { tokensIn: 0, tokensOut: 0 },
    }
  },
}

const ch08Provider: AiProvider = {
  model: "sample",
  async ask({ text, schema }) {
    const keyOf = (name: string) => {
      const found = keysByName(text).get(name)

      if (!found) {
        throw new Error(`Missing sample row ${name}`)
      }

      return found
    }

    const answer = {
      sections: [
        {
          heading: "Tests against the specification",
          paragraphs: [
            {
              text: "Peeling efficiency was 94.2%, against a target of at least 92%.",
              sources: [keyOf("P6.3 TST-01"), keyOf("P1.6 DS-022")],
            },
            {
              text: "The grater handled 168 kg/hr, against a target of at least 150 kg/hr.",
              sources: [keyOf("P6.3 TST-02"), keyOf("P1.6 DS-001")],
            },
          ],
          parts: ["02F-P6.3:tests"],
        },
        {
          heading: "Emergency stop",
          paragraphs: [
            {
              text: "After the emergency stop the drum came to rest in 2.3 s. The specification allows at most 3 s.",
              sources: [keyOf("P6.3 TST-04"), keyOf("P1.6 DS-010")],
            },
          ],
          parts: [],
        },
      ],
    }

    return {
      answer: readAnswer(schema, JSON.stringify(answer)),
      tokens: { tokensIn: 0, tokensOut: 0 },
    }
  },
}

async function seedDraftedChapters(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const project = await sampleProject(database, DRAFTED_PROJECT)

  if (project?.status !== "active") {
    return
  }

  const leaderId = await idOf(draftsLead.email)
  const memberId = await idOf(draftsSecond.email)
  const held = await rolesOn(database, memberId, project.id)

  if (!held.includes("TE")) {
    await changeRoles({
      ctx: { database, actor: leaderId, transport: createFakeTransport() },
      input: { projectId: project.id, personId: memberId, roles: ["CA", "TE"] },
    })
  }

  const reached = await handInPhases(database, idOf, {
    requestId: DRAFTED_PROJECT,
    serviceTrack: "AC-PD",
    leader: draftsLead,
    team: [draftsSecond],
    supervisor: mensahBonsu,
    phases: completeProductPhases(draftsLead, DRAFT_DAYS),
  })

  if (!reached) {
    return
  }

  const existing = await database
    .select({ id: aiRequests.id })
    .from(aiRequests)
    .where(eq(aiRequests.projectId, reached.projectId))

  if (existing.length > 0) {
    return
  }

  const firstSeven = shortChapters(
    draftsLead,
    "A guarded cassava peeler and grater"
  ).slice(0, 7)

  await fillScreens(
    database,
    {
      projectId: reached.projectId,
      requestId: DRAFTED_PROJECT,
      records: [
        ...firstSeven,
        {
          by: draftsLead,
          toolId: toolIdOf("02G", "CH-08"),
          values: {
            sections: [{ heading: "Emergency stop" }],
          },
        },
      ],
    },
    idOf
  )

  const ctx = { database, actor: leaderId }
  const ch07 = toolIdOf("02G", "CH-07")
  const ch08 = toolIdOf("02G", "CH-08")

  await draftChapter({
    ctx,
    input: { projectId: reached.projectId, toolId: ch07 },
    provider: ch07Provider,
  })

  const [ch07Suggestion] = await database
    .select({ id: aiSuggestions.id })
    .from(aiSuggestions)
    .innerJoin(aiRequests, eq(aiRequests.id, aiSuggestions.requestId))
    .where(eq(aiRequests.projectId, reached.projectId))

  if (ch07Suggestion) {
    await acceptDraftSection({
      ctx,
      input: {
        projectId: reached.projectId,
        toolId: ch07,
        suggestionId: ch07Suggestion.id,
      },
    })
  }

  await draftChapter({
    ctx,
    input: { projectId: reached.projectId, toolId: ch08 },
    provider: ch08Provider,
  })
}

const ch08Path = `/projects/<the id of ${DRAFTED_PROJECT}, from its tile>/tools/02G-CH-08`

const ch07Path = `/projects/<the id of ${DRAFTED_PROJECT}, from its tile>/tools/02G-CH-07`

export const draftedChaptersSample: Sample = {
  people: [draftsLead, draftsSecond],
  workspaces: [
    {
      name: workspace,
      plan: "studio_ai",
      owner: draftsLead,
      members: [draftsSecond],
    },
  ],
  project: {
    requestId: DRAFTED_PROJECT,
    name: "Cassava Peeler with Drafted Chapters",
    serviceTrack: "AC-PD",
    workspace,
    team: [
      { person: draftsLead, role: "PL" },
      { person: draftsSecond, role: "CA" },
    ],
    leaderAlso: ["DE", "AN"],
    details: {
      problemStatement:
        "Small cassava mills peel roots by hand and grate them on unguarded drums. Deliver a tested, guarded peeler and grater with a thesis drafted from approved work.",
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
    calendarDaysAgo: 32,
    askedDaysAgo: 33,
  },
  more: seedDraftedChapters,
  previews: [
    {
      screen: "Drafted sections of a thesis chapter (RDP-497)",
      loginAs: draftsLead.email,
      path: ch08Path,
      expect:
        'Top bar has Draft with AI beside Import data; its dialog says "The approved work of P6 Prototype and tests is sent to Anthropic, an AI service." Above the sheet is "AI suggestions, 2": New section "Tests against the specification" with two paragraphs ending in (P6.3 TST-01; P1.6 DS-022) and (P6.3 TST-02; P1.6 DS-001) and pick P6.3 tests; and Text for a section "Emergency stop" with its paragraph ending in (P6.3 TST-04; P1.6 DS-010). Opening Sources shows each row\'s content and links to its screen. Accept on the first adds the section with its pick at once; Accept on the second fills Emergency stop without adding a row; typing afterwards saves; Export PDF prints both sections and the tests table (neither before accepting). CH-07 shows "Drafted with AI: 1 section" in Review; CH-06 shows no such item. On CH-09, Draft with AI gives two practice sections; rejecting both and asking again says "Nothing to add." CH-01 and CH-10 have no Draft with AI button. Check light, dark, keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Drafted sections as supervisor (RDP-497)",
      loginAs: mensahBonsu.email,
      path: ch08Path,
      expect:
        '"AI suggestions, 2" shows without Accept or Reject, and there is no Draft with AI button.',
    },
    {
      screen: "Review of a drafted chapter as supervisor (RDP-497)",
      loginAs: mensahBonsu.email,
      path: ch07Path,
      expect: 'Review shows "Drafted with AI: 1 section".',
    },
  ],
}
