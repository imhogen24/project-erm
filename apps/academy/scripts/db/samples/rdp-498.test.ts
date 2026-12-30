import { readPdf } from "@imhogen/engine/testing/read-pdf"
import { readPictures } from "@imhogen/engine/pdf/pictures"
import { renderSlides, type SlidePage } from "@imhogen/engine/pdf/slides-pdf"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import "@/lib/tools"

import { people, projects, toolRecords } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { slidesOf } from "@/lib/slides"
import { fonts } from "@/server/pdf/fonts"
import { slidesPdf } from "@/server/pdf/slides-pdf"
import { openProject } from "@/server/projects/with-project"
import { approvedWorkOf } from "@/server/thesis/approved-work"
import { readDraftSuggestions } from "@/server/thesis/draft/read-draft-suggestions"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { closingLines, NEW_LINE_PROJECT } from "./rdp-452"
import { closingResearch } from "./rdp-457"
import {
  DEFENCE_SLIDES,
  SLIDES_PROJECT,
  slidesLead,
  slidesSample,
} from "./rdp-498"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([slidesSample, closingLines, closingResearch])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const projectOf = async (requestId: string) =>
  (
    await database
      .select()
      .from(projects)
      .where(eq(projects.requestId, requestId))
  )[0]!

async function read() {
  const [who] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, slidesLead.email))

  const project = await projectOf(SLIDES_PROJECT)
  const ctx = { database, actor: who!.id }

  const [record] = (
    await database
      .select()
      .from(toolRecords)
      .where(eq(toolRecords.projectId, project.id))
  ).filter(({ toolId }) => toolId === DEFENCE_SLIDES)

  const { box } = await readDraftSuggestions({
    database,
    actor: ctx.actor,
    opened: await openProject({ ctx, input: { projectId: project.id } }),
    toolId: DEFENCE_SLIDES,
    recordId: record!.id,
    payload: record!.payload,
    isPhaseOpen: true,
  })

  return { ctx, project, record: record!, box }
}

describe("Cassava Peeler with Drafted Slides (RDP-498)", () => {
  it("has two slides of its own and two that wait, also after another seed", async () => {
    const { ctx, project, record, box } = await read()

    expect(slidesOf(record.payload)).toMatchObject([
      {
        heading: "What the machine must do",
        points: [expect.any(String), expect.any(String)],
        part: "02A-P1.6:specifications",
      },
      { heading: "The machine", picture: { image: expect.any(String) } },
    ])
    expect(box?.suggestions).toMatchObject([
      {
        heading: "The prototype met its targets",
        picks: [{ code: "02F-P6.3:tests" }],
        stop: undefined,
      },
      { heading: "The emergency stop works", stop: undefined },
    ])

    const pages = await readPdf(
      (await slidesPdf({ ctx, input: { projectId: project.id } })).content
    )

    expect(pages).toHaveLength(3)
    expect(pages[1]!.text).toMatch(/The first \d+ of 23 rows\./)
    expect(pages[2]!.pictures).toBe(1)

    await seed(testDatabaseUrl(), all)
    expect((await read()).box).toEqual(box)
  })

  // Every part of approved work there is, with the widest and the longest tables.
  it.each([SLIDES_PROJECT, NEW_LINE_PROJECT, "IGA-2026-457"])(
    "shows each approved part of %s on one page",
    async (requestId) => {
      const project = await projectOf(requestId)
      const work = await approvedWorkOf(database, project)
      const slides: SlidePage[] = []

      for (const { sections } of work.flatMap(({ parts }) => parts)) {
        slides.push({
          heading: "A part",
          points: ["Its first point", "Its second point"],
          section: (
            await readPictures(database, project.id, sections.slice(0, 1))
          )[0],
          sources: "P6.3 TST-01",
        })
      }

      const pages = await readPdf(
        await renderSlides(
          {
            title: project.name,
            subject: "",
            first: { title: project.name, facts: [], state: "Draft" },
            slides,
            foot: project.name,
          },
          { fonts }
        )
      )

      expect(slides.length).toBeGreaterThan(30)
      expect(pages).toHaveLength(slides.length + 1)

      for (const { height, pieces } of pages) {
        expect(Math.round(height)).toBe(595)

        for (const { left, width, foot } of pieces) {
          expect(left).toBeGreaterThanOrEqual(39)
          expect(left + width).toBeLessThanOrEqual(803)
          expect(foot).toBeGreaterThan(20)
        }
      }
    }
  )
})
