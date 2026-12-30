import { withoutLastNumbers } from "@imhogen/engine/records/kept-ids"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { people, projects, toolRecords } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { tableOf } from "@/lib/gate"
import {
  GEMBA_AND_ISSUES,
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  SCOPE_AND_SIPOC,
  STAKEHOLDER_CONTEXT,
} from "@/lib/tool-id"
import "@/lib/tools"
import { practiceHelper } from "@/server/ai/practice"
import { checkScreen } from "@/server/ai-check/check-screen"
import { acceptScreenSuggestion } from "@/server/ai-check/decide-screen"
import { boxOf, waitingOn } from "@/server/ai-check/testing-screens"
import { saveScreen } from "@/server/phases/save-screen"
import { problemsOfQuestions } from "@/workbooks/04A/traces"

import { withSamples } from "../all-samples"
import { mensahBonsu } from "../seed-data"
import { seed } from "../seed-users"
import { CHECKED_PROBLEM, CHECKED_SCOPE, framingSample } from "./rdp-482"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 180_000 })

const database = createTestDatabase()

const all = withSamples([framingSample])

const lead = "framing.lead@university.example"

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function screenOf(requestId: string, toolId: string) {
  const [project] = await database
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.requestId, requestId))

  return { projectId: project!.id, toolId }
}

async function as(email = lead) {
  const [person] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, email))

  return { database, actor: person!.id }
}

async function savedOn(requestId: string, toolId: string) {
  const { projectId } = await screenOf(requestId, toolId)
  const recordId = await currentRecordId(database, projectId, toolId)

  const [record] = await database
    .select({ payload: toolRecords.payload, updatedAt: toolRecords.updatedAt })
    .from(toolRecords)
    .where(eq(toolRecords.id, recordId!))

  return record!
}

const waiting: [requestId: string, toolId: string, found: object[]][] = [
  [
    CHECKED_SCOPE,
    SCOPE_AND_SIPOC,
    [
      {
        title: "Machine or plant design in the scope",
        entryKind: "note",
        place: { rowId: "BND-02", column: "scopeNote" },
        quote: "design of a new peeling drum",
      },
      {
        title: "Broken handover",
        entryKind: "note",
        place: {
          rowId: "SIP-04",
          column: "input",
          secondRow: { rowId: "SIP-03" },
        },
      },
    ],
  ],
  [
    CHECKED_SCOPE,
    GEMBA_AND_ISSUES,
    [
      {
        title: "Textbook wording",
        entryKind: "note",
        place: { rowId: "OBS-03", column: "finding" },
      },
    ],
  ],
  [
    CHECKED_PROBLEM,
    PROBLEM_FILTER,
    [{ title: "Solution, not problem", entryKind: "proposal" }],
  ],
  [
    CHECKED_PROBLEM,
    STAKEHOLDER_CONTEXT,
    [
      {
        title: "Machine or plant design in the scope",
        entryKind: "note",
        place: { rowId: "BND-03", column: "included" },
      },
    ],
  ],
  [
    CHECKED_PROBLEM,
    RESEARCH_AIMS,
    [
      { title: "Does not fit its source", entryKind: "proposal" },
      { title: "Cannot be tested", entryKind: "note" },
    ],
  ],
]

describe("the sample of a checked scope and a checked problem", () => {
  it.each(waiting)(
    "%s, %s has what waits",
    async (requestId, toolId, found) => {
      const screen = await screenOf(requestId, toolId)
      const box = await boxOf(await as(), screen)
      const { kinds } = screenAiCheckOf(toolId)!
      const fallbacks = Object.values(kinds).map(({ fallback }) => fallback)

      expect(box).toMatchObject({ mayAsk: true, maySee: true, mayDecide: true })
      expect(box.stored).toMatchObject(found)

      // Each written Why passes the app's own checks.
      const reasons = box.stored.flatMap((entry) =>
        entry.entryKind === "warning" ? [] : [entry.why]
      )

      expect(reasons).toHaveLength(found.length)
      expect(reasons.filter((why) => fallbacks.includes(why))).toEqual([])

      expect(await boxOf(await as(mensahBonsu.email), screen)).toMatchObject({
        mayAsk: false,
        maySee: true,
        mayDecide: false,
        stored: found,
      })
    }
  )

  it("stays the same when it is seeded again", async () => {
    const screen = await screenOf(CHECKED_PROBLEM, RESEARCH_AIMS)
    const before = await boxOf(await as(), screen)

    await seed(testDatabaseUrl(), all)
    expect(await boxOf(await as(), screen)).toEqual(before)
  })
})

describe("deciding and checking on it", () => {
  async function accept(toolId: string) {
    const screen = await screenOf(CHECKED_PROBLEM, toolId)
    const ctx = await as()

    const change = (await waitingOn(ctx, screen)).find(
      ({ mode }) => mode === "change"
    )

    return acceptScreenSuggestion({
      ctx,
      input: {
        ...screen,
        suggestionId: change!.id,
        expectedUpdatedAt: (await savedOn(CHECKED_PROBLEM, toolId)).updatedAt,
      },
    })
  }

  it("puts the new need in the sheet, and leaves Bias Removed? and Status", async () => {
    await accept(PROBLEM_FILTER)

    const row = tableOf(
      (await savedOn(CHECKED_PROBLEM, PROBLEM_FILTER)).payload,
      "problems"
    ).find(({ id }) => id === "PRB-01")

    expect(row).toMatchObject({
      need: "Moisture must fall from 45% WB to <=10% WB in <15 s.",
      biasRemoved: "Yes",
      status: "Verified",
    })
  })

  it("links OBJ-03 to PRB-03, and its question follows", async () => {
    const traced = async () => {
      const aims = (await savedOn(CHECKED_PROBLEM, RESEARCH_AIMS)).payload
      const problems = (await savedOn(CHECKED_PROBLEM, PROBLEM_FILTER)).payload

      const at = tableOf(aims, "questions").findIndex(
        ({ id }) => id === "RQ-03"
      )

      return problemsOfQuestions(aims, { [PROBLEM_FILTER]: problems })[at]
    }

    expect(await traced()).toEqual(["PRB-04"])
    await accept(RESEARCH_AIMS)
    expect(await traced()).toEqual(["PRB-03"])
  })

  // What the practice helper leaves of "very fast" in one cell.
  async function practised(
    requestId: string,
    toolId: typeof GEMBA_AND_ISSUES | typeof PROBLEM_FILTER,
    { table, id, column }: { table: string; id: string; column: string }
  ) {
    const ctx = await as()
    const screen = await screenOf(requestId, toolId)
    const { payload, updatedAt } = await savedOn(requestId, toolId)

    await saveScreen({
      ctx,
      input: {
        ...screen,
        expectedUpdatedAt: updatedAt,
        values: {
          ...withoutLastNumbers(toolId, payload),
          [table]: tableOf(payload, table).map((row) =>
            row.id === id ? { ...row, [column]: "It runs very fast" } : row
          ),
        },
      },
    })
    await checkScreen({ ctx, input: screen, provider: practiceHelper })

    return (await waitingOn(ctx, screen))
      .filter(({ kind, rowId }) => kind === "vague_word" && rowId === id)
      .map(({ mode }) => mode)
      .toSorted()
  }

  it("gives one note for vague words in a finding, and a change as well in a need", async () => {
    expect(
      await practised(CHECKED_SCOPE, GEMBA_AND_ISSUES, {
        table: "observations",
        id: "OBS-01",
        column: "finding",
      })
    ).toEqual(["note"])
    expect(
      await practised(CHECKED_PROBLEM, PROBLEM_FILTER, {
        table: "problems",
        id: "PRB-02",
        column: "need",
      })
    ).toEqual(["change", "note"])
  })
})
