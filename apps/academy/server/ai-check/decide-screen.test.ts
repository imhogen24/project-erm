import { and, eq, ne } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  aiRequests,
  aiSuggestions,
  toolRecords,
  workspaces,
  type JsonObject,
} from "@/db/schema"
import {
  MOST_SCREEN_CHECKS_IN_A_DAY,
  screenCheckMessages,
} from "@/lib/ai-check"
import { tableOf } from "@/lib/gate"
import {
  screenSuggestionMessages,
  screenTextIn,
} from "@/lib/ai-suggestions-shown"
import { FUNCTION_STRUCTURE, MORPH_MATRIX, TRANSFORMATION } from "@/lib/tool-id"
import { sampleMatrix } from "@/samples/concepts"
import { createFakeAi } from "@/server/ai/fake"
import { aiMessages, MOST_IN_A_DAY, startRequest } from "@/server/ai/requests"
import { createReviewWorld, refused, type Team } from "@/server/phases/testing"
import { NOW } from "@/server/projects/testing"

import { checkScreen } from "./check-screen"
import { acceptScreenSuggestion } from "./decide-screen"
import { readWaitingScreenSuggestions } from "./shown"

vi.setConfig({ testTimeout: 30_000, hookTimeout: 60_000 })

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

const newOption = {
  mode: "addition",
  kind: "another_way",
  table: "matrix",
  row: "MR-03",
  cells: [{ cell: "options", value: "Hinged tray that is tipped by hand" }],
  secondRow: null,
  why: "A tray that tips needs no drive.",
  quote: "Transfer Peeled Tubers",
}

const newFunction = {
  mode: "addition",
  kind: "missing_evoked",
  table: "evokedFunctions",
  row: null,
  cells: [
    { cell: "name", value: "Isolate Drum Vibration" },
    { cell: "parents", value: "FID-13, FID-14" },
    { cell: "category", value: "Ergonomics" },
    { cell: "parameter", value: "Noise / Vib" },
    { cell: "organNeed", value: "Rubber pads under the frame" },
  ],
  secondRow: null,
  why: "Turning drums shake the frame.",
  quote: "SHS 304 Frame",
}

async function recordOf(toolId: string) {
  const [record] = await database
    .select()
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, team.id),
        eq(toolRecords.toolId, toolId),
        ne(toolRecords.state, "void")
      )
    )

  return record!
}

async function check(toolId: string, suggestion: JsonObject) {
  const ai = createFakeAi()

  ai.answers({ suggestions: [suggestion] })

  await checkScreen({
    ctx: ctx(team.kwaku),
    input: {
      projectId: team.id,
      toolId,
      expectedUpdatedAt: (await recordOf(toolId)).updatedAt,
    },
    provider: ai.provider,
    now: NOW,
  })

  const [waiting] = await readWaitingScreenSuggestions({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, toolId },
  })

  return { ai, suggestion: waiting! }
}

const accept = async (toolId: string, suggestionId: string) =>
  acceptScreenSuggestion({
    ctx: ctx(team.kwaku),
    input: {
      projectId: team.id,
      toolId,
      suggestionId,
      expectedUpdatedAt: (await recordOf(toolId)).updatedAt,
    },
    now: NOW,
  })

// Saves the rows of one table as a student typed them, by the row's ID.
async function type(
  toolId: string,
  table: string,
  change: (rows: JsonObject[]) => JsonObject[]
) {
  const { payload } = await recordOf(toolId)

  const tables =
    toolId === MORPH_MATRIX ? ["matrix"] : ["functions", "evokedFunctions"]

  await world.save(
    team,
    team.kwaku,
    toolId,
    Object.fromEntries(
      tables.map((key) => {
        const rows = tableOf(payload, key)

        return [key, key === table ? change(rows) : rows]
      })
    )
  )
}

const inRow =
  (id: string, cells: JsonObject) =>
  (rows: JsonObject[]): JsonObject[] =>
    rows.map((row) => (row.id === id ? { ...row, ...cells } : row))

const without = (id: string) => (rows: JsonObject[]) =>
  rows.filter((row) => row.id !== id)

const TWO_WAYS = {
  options: [
    { solution: "Manual Lever SS304 Chute Gate (35°)" },
    { solution: "Manual Scoop Transfer" },
  ],
}

beforeEach(async () => {
  team = await world.setUp()

  const { workspaceId } = await world.detailsOf(team.id)

  await database
    .update(workspaces)
    .set({ plan: "studio_ai" })
    .where(eq(workspaces.id, workspaceId))
  await world.submitted(team)
  await world.approve(team, team.lecturer)
  await world.fillConcepts(team)
  await type(MORPH_MATRIX, "matrix", inRow("MR-03", TWO_WAYS))
})

afterAll(() => database.pool.end())

describe("what the server sends to the AI", () => {
  it.each([
    [FUNCTION_STRUCTURE, newFunction],
    [MORPH_MATRIX, newOption],
  ])(
    "%s: no weight, person, project or workspace",
    async (toolId, suggestion) => {
      const { ai } = await check(toolId, suggestion)
      const { text } = ai.sent[0]!

      const { workspaceId } = await world.detailsOf(team.id)

      const [workspace] = await database
        .select({ name: workspaces.name })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))

      // It did read the screen.
      expect(text).toContain("Transfer Peeled Tubers")

      for (const name of [
        "Kwaku",
        "Boateng",
        "Esi",
        "Mensah-Bonsu",
        "Weight",
        "weight",
        "Peeler",
        "IGA-",
        workspace!.name,
      ]) {
        expect(text).not.toContain(name)
      }
    }
  )
})

describe("accepting an addition that no longer fits, on the server", () => {
  const { alreadyThere, rowChanged, rowRemoved } = screenSuggestionMessages

  it.each([
    [
      "the row has another name",
      inRow("MR-03", { name: "Move Peeled Tubers" }),
      rowChanged,
    ],
    [
      "the row has other functions",
      inRow("MR-03", { functions: "FID-01" }),
      rowChanged,
    ],
    ["the row is gone", without("MR-03"), rowRemoved],
    [
      "somebody typed the option",
      inRow("MR-03", {
        options: [
          ...TWO_WAYS.options,
          { solution: "hinged  tray that is tipped by hand." },
        ],
      }),
      alreadyThere,
    ],
  ])("a new option: %s", async (_, change, message) => {
    const { suggestion } = await check(MORPH_MATRIX, newOption)

    await type(MORPH_MATRIX, "matrix", change)

    const before = await recordOf(MORPH_MATRIX)

    expect(await refused(accept(MORPH_MATRIX, suggestion.id))).toBe(message)
    expect((await recordOf(MORPH_MATRIX)).payload).toEqual(before.payload)
  })

  it.each([
    [
      "a parent has another name",
      "functions",
      inRow("FID-14", { name: "Carry Machine Frame" }),
      rowChanged,
    ],
    ["a parent is gone", "functions", without("FID-14"), rowRemoved],
    [
      "somebody wrote the row",
      "evokedFunctions",
      inRow("EFID-01", { name: "isolate drum vibration" }),
      alreadyThere,
    ],
  ])("a new row: %s", async (_, table, change, message) => {
    const { suggestion } = await check(FUNCTION_STRUCTURE, newFunction)

    await type(FUNCTION_STRUCTURE, table, change)
    expect(await refused(accept(FUNCTION_STRUCTURE, suggestion.id))).toBe(
      message
    )
  })
})

it("gives a new row the next ID, never one that was used", async () => {
  const { suggestion } = await check(FUNCTION_STRUCTURE, newFunction)
  const { payload } = await recordOf(FUNCTION_STRUCTURE)
  const last = screenTextIn(tableOf(payload, "evokedFunctions").at(-1)!, "id")
  const next = `EFID-${String(Number(last.slice(5)) + 1).padStart(2, "0")}`

  await type(FUNCTION_STRUCTURE, "evokedFunctions", without(last))
  await accept(FUNCTION_STRUCTURE, suggestion.id)

  const after = await recordOf(FUNCTION_STRUCTURE)
  const added = tableOf(after.payload, "evokedFunctions").at(-1)!

  expect(added).toMatchObject({ id: next, name: "Isolate Drum Vibration" })
  expect([screenTextIn(added, "unit"), screenTextIn(added, "target")]).toEqual([
    "",
    "",
  ])
})

it("counts the checks of screens and the minutes apart", async () => {
  const ask = (purpose: "minutes" | "screen_check", times: number) =>
    database.insert(aiRequests).values(
      Array.from({ length: times }, () => ({
        projectId: team.id,
        purpose,
        toolId: purpose === "minutes" ? null : MORPH_MATRIX,
        askedBy: team.kwaku,
        askedAt: NOW,
        state: "done" as const,
        model: "fake",
      }))
    )

  const minutes = () =>
    refused(
      database.transaction((transaction) =>
        startRequest(transaction, {
          projectId: team.id,
          purpose: "minutes",
          // Refused before it is looked at.
          minutesId: crypto.randomUUID(),
          askedBy: team.kwaku,
          model: "fake",
          now: NOW,
        })
      )
    )

  // All the minutes may ask for, and the screen can still be checked.
  await ask("minutes", MOST_IN_A_DAY)
  expect((await check(MORPH_MATRIX, newOption)).suggestion).toBeDefined()
  expect(await minutes()).toBe(aiMessages.tooMany)

  // One was just asked.
  await ask("screen_check", MOST_SCREEN_CHECKS_IN_A_DAY - 1)
  expect(await refused(check(MORPH_MATRIX, newOption))).toBe(
    screenCheckMessages.tooMany
  )
})

it("lapses what waits when the approved version is put back", async () => {
  // As it was, since the concepts of the sample pick from these options.
  await type(
    MORPH_MATRIX,
    "matrix",
    inRow("MR-03", {
      options: tableOf(sampleMatrix, "matrix")[2]!.options!,
    })
  )
  await world.signAll(team, "02B")
  await world.submit(team, team.kwaku, NOW, "02B")
  await world.approve(team, team.lecturer, { workbook: "02B" })
  await world.ask(team, team.kwaku, {
    workbook: "02B",
    screens: [TRANSFORMATION, MORPH_MATRIX],
  })
  await world.reopen(team, team.lecturer)

  await type(MORPH_MATRIX, "matrix", inRow("MR-03", TWO_WAYS))

  const { suggestion } = await check(MORPH_MATRIX, newOption)

  await world.putBack(team, team.lecturer)

  const [stored] = await database
    .select({ state: aiSuggestions.state })
    .from(aiSuggestions)
    .where(eq(aiSuggestions.id, suggestion.id))

  expect(stored).toEqual({ state: "lapsed" })
})
