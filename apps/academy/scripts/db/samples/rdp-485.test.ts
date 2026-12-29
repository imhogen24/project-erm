import { and, asc, eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import {
  aiRequests,
  aiSuggestions,
  projectLimits,
  projectPhases,
  projects,
  toolRecords,
  workspaces,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { BELIEVE_AND_PUGH, CONCEPT_SYNTHESIS } from "@/lib/tool-id"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { questionedScores } from "./rdp-485"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([questionedScores])

const sampleId = async () => {
  const [project] = await database
    .select()
    .from(projects)
    .where(eq(projects.requestId, "IGA-2026-485"))

  expect(project!.name).toBe("Cassava Grater with Questioned Scores")

  return project!.id
}

describe("RDP-485 sample project: Cassava Grater with Questioned Scores", () => {
  beforeAll(async () => {
    await resetTestData(database)
    await restoreSystemPerson(database)
    await seed(testDatabaseUrl(), all)
  })

  afterAll(async () => {
    await resetTestData(database)
    await restoreSystemPerson(database)
  })

  it("is on Studio AI without a last day, with its first phase approved at 4800", async () => {
    const id = await sampleId()

    const [workspace] = await database
      .select()
      .from(workspaces)
      .where(eq(workspaces.name, "Score Studio Team 2026"))

    expect(workspace).toMatchObject({ plan: "studio_ai", planEndsOn: null })

    const [budget] = await database
      .select()
      .from(projectLimits)
      .where(
        and(
          eq(projectLimits.projectId, id),
          eq(projectLimits.limit, "budget_cap")
        )
      )

    expect(budget!.value).toBe(4800)

    const phases = await database
      .select()
      .from(projectPhases)
      .where(eq(projectPhases.projectId, id))

    const stateOf = (workbook: string) =>
      phases.find((phase) => phase.workbook === workbook)?.state

    expect(stateOf("02A")).toBe("approved")
    expect(stateOf("02B")).toBe("open")
  })

  it("has three and five notes waiting, and no second set after another start", async () => {
    await seed(testDatabaseUrl(), all)

    const id = await sampleId()

    const waitingOn = async (toolId: string) =>
      database
        .select({
          kind: aiSuggestions.kind,
          mode: aiSuggestions.mode,
          reason: aiSuggestions.reason,
          quote: aiSuggestions.quote,
          rowId: aiSuggestions.rowId,
          itemId: aiSuggestions.itemId,
          secondRowId: aiSuggestions.secondRowId,
        })
        .from(aiSuggestions)
        .innerJoin(toolRecords, eq(toolRecords.id, aiSuggestions.recordId))
        .innerJoin(aiRequests, eq(aiRequests.id, aiSuggestions.requestId))
        .where(
          and(
            eq(toolRecords.projectId, id),
            eq(toolRecords.toolId, toolId),
            eq(aiSuggestions.state, "pending")
          )
        )
        .orderBy(asc(aiRequests.askedAt), asc(aiSuggestions.place))

    const note = { mode: "note", itemId: null, secondRowId: null }

    expect(await waitingOn(CONCEPT_SYNTHESIS)).toEqual([
      {
        ...note,
        kind: "do_not_work_together",
        rowId: "MR-07",
        itemId: "C2",
        secondRowId: "MR-04",
        reason:
          "A contactor cuts the power of an electric motor. It does not stop a petrol engine.",
        quote: "Contactor Brake",
      },
      {
        ...note,
        kind: "may_break_fixed_spec",
        rowId: "MR-04",
        itemId: "C1",
        reason: "DS-016 allows at most 1.5 kW.",
        quote: "Single 2.2 kW Motor",
      },
      {
        ...note,
        kind: "not_what_was_chosen",
        rowId: "C3",
        reason:
          "The chosen drive has an inverter and a gearmotor, which need electricity.",
        quote: "Works without electricity",
      },
    ])
    expect(await waitingOn(BELIEVE_AND_PUGH)).toEqual([
      {
        ...note,
        kind: "nothing_to_check",
        rowId: "2",
        itemId: "",
        reason: "Name a test, a source, a price or a person who was asked.",
        quote: "We are sure",
      },
      {
        ...note,
        kind: "evidence_for_something_else",
        rowId: "7",
        itemId: "C3",
        reason: "The evidence is about something this concept does not use.",
        quote: "Contactor brake datasheet",
      },
      {
        ...note,
        kind: "risk_still_open",
        rowId: "3",
        itemId: "C1",
        secondRowId: "RSK-C4",
        reason: "An open risk speaks against this confidence.",
        quote: "Mash bridging on 42° discharge chute",
      },
      {
        ...note,
        kind: "score_not_explained",
        rowId: "4",
        itemId: "",
        reason: "Say why the highest and the lowest score differ.",
        quote: "C1 is easy to make",
      },
      {
        ...note,
        kind: "uncertain_concept",
        rowId: null,
        reason:
          "C2 averages 0.575: High uncertainty. Under 0.60: criteria 1, 3, 4, 6 and 8.",
        quote: "",
      },
    ])
  })
})
