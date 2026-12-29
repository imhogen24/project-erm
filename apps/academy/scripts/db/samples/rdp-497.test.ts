import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import "@/lib/tools"

import { people, projects, toolRecords, workspaces } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { sectionsOf } from "@/lib/chapter-problems"
import { openProject } from "@/server/projects/with-project"
import { readDraftSuggestions } from "@/server/thesis/draft/read-draft-suggestions"
import { readChapterReview } from "@/server/thesis/read-review"

import { withSamples } from "../all-samples"
import { mensahBonsu } from "../seed-data"
import { seed } from "../seed-users"
import {
  DRAFTED_PROJECT,
  draftedChaptersSample,
  draftsLead,
} from "./rdp-497"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([draftedChaptersSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function personByEmail(email: string) {
  const [found] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, email))

  return found!.id
}

async function readCh08(email: string) {
  const [project] = await database
    .select()
    .from(projects)
    .where(eq(projects.requestId, DRAFTED_PROJECT))

  const actor = await personByEmail(email)

  const opened = await openProject({
    ctx: { database, actor },
    input: { projectId: project!.id },
  })

  const records = await database
    .select()
    .from(toolRecords)
    .where(eq(toolRecords.projectId, project!.id))

  const ch08 = records.find(({ toolId }) => toolId === "02G-CH-08")

  const { box } = await readDraftSuggestions({
    database,
    actor,
    opened,
    toolId: "02G-CH-08",
    recordId: ch08!.id,
    payload: ch08!.payload,
    phaseState: "open",
  })

  return { project: project!, opened, records, box }
}

describe("Cassava Peeler with Drafted Chapters (RDP-497)", () => {
  it("seeds Studio AI without an end date, CH-07 with 1 accepted draft, CH-08 with 2 waiting, and CH-09/10 unstarted", async () => {
    const { project, opened, records, box } = await readCh08(draftsLead.email)

    expect(project).toMatchObject({
      name: "Cassava Peeler with Drafted Chapters",
      serviceTrack: "AC-PD",
      status: "active",
    })

    const [workspace] = await database
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, opened.details.workspaceId))

    expect(workspace).toMatchObject({
      name: "Thesis Studio Team 2026",
      plan: "studio_ai",
      planEndsOn: null,
    })

    const supId = await personByEmail(mensahBonsu.email)

    const ch07Review = await readChapterReview({
      ctx: { database, actor: supId },
      input: { projectId: project.id, toolId: "02G-CH-07" },
    })

    const ch06Review = await readChapterReview({
      ctx: { database, actor: supId },
      input: { projectId: project.id, toolId: "02G-CH-06" },
    })

    expect(ch07Review?.draftedSections).toBe(1)
    expect(ch06Review?.draftedSections).toBe(0)

    const ch07Record = records.find(({ toolId }) => toolId === "02G-CH-07")

    expect(sectionsOf(ch07Record?.payload)[1]).toMatchObject({
      heading: "Master bill of materials",
      text: expect.stringContaining("57.6 kg against the 65 kg maximum"),
    })

    expect(records.find(({ toolId }) => toolId === "02G-CH-08")).toBeDefined()
    expect(records.find(({ toolId }) => toolId === "02G-CH-09")).toBeUndefined()
    expect(records.find(({ toolId }) => toolId === "02G-CH-10")).toBeUndefined()

    expect(box?.mayDecide).toBe(true)
    expect(box?.suggestions).toMatchObject([
      {
        title: "New section",
        heading: "Tests against the specification",
        paragraphs: [
          "Peeling efficiency was 94.2%, against a target of at least 92%. (P6.3 TST-01; P1.6 DS-022)",
          "The grater handled 168 kg/hr, against a target of at least 150 kg/hr. (P6.3 TST-02; P1.6 DS-001)",
        ],
        picks: [{ code: "02F-P6.3:tests" }],
        stop: undefined,
      },
      {
        title: "Text for a section",
        heading: "Emergency stop",
        paragraphs: [
          "After the emergency stop the drum came to rest in 2.3 s. The specification allows at most 3 s. (P6.3 TST-04; P1.6 DS-010)",
        ],
        picks: [],
        stop: undefined,
      },
    ])
    expect(box?.suggestions[0]?.sources.map(({ name }) => name)).toEqual([
      "P6.3 TST-01",
      "P1.6 DS-022",
      "P6.3 TST-02",
      "P1.6 DS-001",
    ])
    expect(box?.suggestions[1]?.sources.map(({ name }) => name)).toEqual([
      "P6.3 TST-04",
      "P1.6 DS-010",
    ])

    // Opened sources have no duplicate ID prefix and no double full stops.
    const allSources = box!.suggestions.flatMap(({ sources }) => sources)

    expect(allSources[0]?.text).toMatch(/^Test \/ Performance Metric:/)
    expect(allSources[0]?.text).not.toContain("Test ID: TST-01")
    expect(allSources[1]?.text).not.toContain("Spec ID: DS-022")

    for (const source of allSources) {
      expect(source.text).not.toContain("..")
    }
  })

  it("shows waiting sections without buttons to the supervisor and stays idempotent on re-seed", async () => {
    const first = await readCh08(mensahBonsu.email)

    expect(first.box?.mayDecide).toBe(false)
    expect(first.box?.suggestions).toHaveLength(2)

    await seed(testDatabaseUrl(), all)

    const again = await readCh08(mensahBonsu.email)

    expect(again.box).toEqual(first.box)
  })
})
