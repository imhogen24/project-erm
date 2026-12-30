import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import type { Database } from "@/db"
import { aiRequests } from "@/db/schema"
import { PARTS_COLUMN } from "@/lib/offered-work"
import { SLIDES_TABLE } from "@/lib/slides"
import { MASTER_SPEC, toolIdOf } from "@/lib/tool-id"
import { approvedWorkIn } from "@/server/ai/practice"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { changeRoles } from "@/server/projects/change-people"
import { draftSlides } from "@/server/thesis/slides/draft-slides"
import type { AiSlides } from "@/server/thesis/slides/slides-schema"

import { handInPhases } from "../hand-in-phases"
import { completeProductPhases } from "../peeler-answers"
import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { fillScreens } from "../seed-screens"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A Studio AI team in its last phase (P7 Thesis and closing) whose first six phases hold
// complete approved answers. Defence slides has two slides of the team's own and two that
// AI drafted and that wait. Seeding never calls the real AI.

export const SLIDES_PROJECT = "IGA-2026-498"

export const DEFENCE_SLIDES = toolIdOf("02G", "SLIDES")

export const slidesLead: SeedPerson = {
  name: "Yaa Boatemaa",
  email: "slides.lead@university.example",
  details: atKnust("student", "+233 24 498 4980"),
}

export const slidesSecond: SeedPerson = {
  name: "Kwesi Ofori",
  email: "slides.second@university.example",
  details: atKnust("student", "+233 24 498 4981"),
}

const workspace = "Slide Studio Team 2026"

const SLIDE_DAYS: Parameters<typeof completeProductPhases>[1] = {
  "02A": [30, 28],
  "02B": [25, 23],
  "02C": [20, 18],
  "02D": [16, 14],
  "02E": [12, 10],
  "02F": [9, 7],
}

// The two slides as the AI would answer them, for what was sent.
function sampleSlides(text: string): AiSlides {
  const rows = (approvedWorkIn(text)?.parts ?? []).flatMap((part) => part.rows)

  const keysOf = (...names: string[]) =>
    names.map((name) => {
      const row = rows.find((each) => each.name === name)

      if (!row) {
        throw new Error(`Missing sample row ${name}`)
      }

      return row.key
    })

  return {
    slides: [
      {
        heading: "The prototype met its targets",
        points: [
          {
            text: "Peeling efficiency 94.2%, target at least 92%",
            sources: keysOf("P6.3 TST-01", "P1.6 DS-022"),
          },
          {
            text: "Throughput 168 kg/hr, target at least 150 kg/hr",
            sources: keysOf("P6.3 TST-02", "P1.6 DS-001"),
          },
        ],
        part: "02F-P6.3:tests",
        say: {
          text: "Both tests were run on the finished prototype.",
          sources: keysOf("P6.3 TST-01", "P6.3 TST-02"),
        },
      },
      {
        heading: "The emergency stop works",
        points: [
          {
            text: "Drum at rest in 2.3 s, at most 3 s allowed",
            sources: keysOf("P6.3 TST-04", "P1.6 DS-010"),
          },
        ],
        part: "",
        say: { text: "", sources: [] },
      },
    ],
  }
}

export const sampleSlidesAi: AiProvider = {
  model: "sample",
  ask: ({ text, schema }) =>
    Promise.resolve({
      answer: readAnswer(schema, JSON.stringify(sampleSlides(text))),
      tokens: { tokensIn: 0, tokensOut: 0 },
    }),
}

async function seedSlides(database: Database, idOf: IdOf): Promise<void> {
  const project = await sampleProject(database, SLIDES_PROJECT)

  if (project?.status !== "active") {
    return
  }

  const leaderId = await idOf(slidesLead.email)
  const memberId = await idOf(slidesSecond.email)

  if (!(await rolesOn(database, memberId, project.id)).includes("TE")) {
    await changeRoles({
      ctx: { database, actor: leaderId, transport: createFakeTransport() },
      input: { projectId: project.id, personId: memberId, roles: ["CA", "TE"] },
    })
  }

  const reached = await handInPhases(database, idOf, {
    requestId: SLIDES_PROJECT,
    serviceTrack: "AC-PD",
    leader: slidesLead,
    team: [slidesSecond],
    supervisor: mensahBonsu,
    phases: completeProductPhases(slidesLead, SLIDE_DAYS),
  })

  if (!reached) {
    return
  }

  const { projectId } = reached

  const asked = await database
    .select({ id: aiRequests.id })
    .from(aiRequests)
    .where(eq(aiRequests.projectId, projectId))

  if (asked.length > 0) {
    return
  }

  await fillScreens(
    database,
    {
      projectId,
      requestId: SLIDES_PROJECT,
      records: [
        {
          by: slidesLead,
          toolId: DEFENCE_SLIDES,
          values: {
            [SLIDES_TABLE]: [
              {
                heading: "What the machine must do",
                points:
                  "Peel and grate cassava for a small mill\nKeep hands away from the drum at all times",
                [PARTS_COLUMN]: `${MASTER_SPEC}:specifications`,
                sources: "P1.6",
                say: "We agreed these targets with the mill before we drew anything.",
              },
              {
                heading: "The machine",
                points: "One operator feeds it from the front",
                say: "This is the prototype as we built it in the workshop.",
              },
            ],
          },
          drawings: [
            {
              field: SLIDES_TABLE,
              cell: { row: 1, column: "picture" },
              picture: "prototype-build",
            },
          ],
        },
      ],
    },
    idOf
  )

  await draftSlides({
    ctx: { database, actor: leaderId },
    input: { projectId, toolId: DEFENCE_SLIDES },
    provider: sampleSlidesAi,
  })
}

const path = `/projects/<the id of ${SLIDES_PROJECT}, from its tile>/tools/${DEFENCE_SLIDES}`

export const slidesSample: Sample = {
  people: [slidesLead, slidesSecond],
  workspaces: [
    {
      name: workspace,
      plan: "studio_ai",
      owner: slidesLead,
      members: [slidesSecond],
    },
  ],
  project: {
    requestId: SLIDES_PROJECT,
    name: "Cassava Peeler with Drafted Slides",
    serviceTrack: "AC-PD",
    workspace,
    team: [
      { person: slidesLead, role: "PL" },
      { person: slidesSecond, role: "CA" },
    ],
    leaderAlso: ["DE", "AN"],
    details: {
      problemStatement:
        "Small cassava mills peel roots by hand and grate them on unguarded drums. Deliver a tested, guarded peeler and grater, and defend it before the department.",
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
  more: seedSlides,
  previews: [
    {
      screen: "Defence slides (RDP-498)",
      loginAs: slidesLead.email,
      path,
      expect:
        'Defence slides is last at the left under Thesis and closing, after the other screens and before the folder Chapters. The sheet has two slides, "What the machine must do" with the specifications of P1.6 and "The machine" with a picture. Above it is "AI suggestions, 2": New slide "The prototype met its targets" with two points, the tests of P6.3 and What to say, and New slide "The emergency stop works" with one point. Accept on the first adds a third slide with its points, pick and Sources "P6.3 TST-01, TST-02; P1.6 DS-001, DS-022" at once; it can be moved up and edited. Download slides then gives a PDF of four landscape pages, the first page and three slides, numbered, without a watermark as Studio AI has clean PDFs; the slide with the specifications says how many of its rows it shows. What to say is only in Export PDF. Draft with AI says "The approved work of all phases is sent to Anthropic, an AI service."; without a key it gives two practice slides, and "Nothing to add." once both were rejected. The phase page, its Completeness check and the page Work say nothing of the screen. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Defence slides as supervisor (RDP-498)",
      loginAs: mensahBonsu.email,
      path,
      expect:
        'The two slides are text, "AI suggestions, 2" shows without Accept or Reject, Download slides is there, and there is no Draft with AI.',
    },
  ],
}
