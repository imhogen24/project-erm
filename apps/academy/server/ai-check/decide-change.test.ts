import type { JsonObject } from "@imhogen/engine/db/schema"
import { isEngineError } from "@imhogen/engine/errors"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { getTool } from "@imhogen/engine/tools/registry"
import { and, asc, eq, like } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { aiSuggestions, auditLog, toolRecords } from "@/db/schema"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { reconcileScreenAi } from "@/lib/ai-warnings"
import { tableOf } from "@/lib/gate"
import { DESIGN_BRIEF, LIFE_PHASE_REQS, MASTER_SPEC } from "@/lib/tool-id"
import { sampleBrief } from "@/samples/brief"
import { sampleSpec } from "@/samples/spec"
import { createFakeAi } from "@/server/ai/fake"
import { screenContent } from "@/server/pdf/screen-pdf"
import { createMinutesWorld } from "@/server/minutes/testing"
import type { Team } from "@/server/phases/testing"
import { readShownScreen } from "@/server/phases/shown-screen"

import { checkScreen } from "./check-screen"
import { acceptScreenSuggestion } from "./decide-screen"
import { dismissScreenAi } from "./dismiss"
import type { ScreenAiAnswer } from "./schema"
import { boxOf } from "./testing-screens"

vi.setConfig({ testTimeout: 60_000 })

const world = createMinutesWorld()

const { database, ctx, save, edit } = world

const ai = createFakeAi()

type Suggested = ScreenAiAnswer["suggestions"][number]

const ofSpec = {
  table: "specifications",
  secondRow: null,
  why: "",
} as const

const unit: Suggested = {
  ...ofSpec,
  kind: "missing_unit",
  mode: "change",
  row: "DS-007",
  cells: [{ cell: "unit", value: "mm" }],
  quote: "<=1,150 mm",
}

const source: Suggested = {
  ...ofSpec,
  kind: "does_not_fit_source",
  mode: "change",
  row: "DS-012",
  cells: [{ cell: "sources", value: "SR-009" }],
  quote: "to <=78 dBA under load",
}

const tolerance: Suggested = {
  ...ofSpec,
  kind: "missing_tolerance",
  mode: "note",
  row: "DS-006",
  cells: [{ cell: "comparison", value: null }],
  quote: "1,200–1,450 rpm",
}

const DECIDED = "Someone already decided this suggestion."

const CHANGED = "This row was changed since."

const REMOVED = "This row was removed."

const ONLY_STUDENTS = "Only a student on the project can do this."

const STALE = "Someone else saved this screen. Reload to see their changes."

const NOT_OPEN = "This phase is not open."

const saved = { status: "saved" }

const refused = (message: string) => ({ status: "refused", message })

let team: Team

const rowsWith = (
  payload: JsonObject,
  id: string,
  cells: JsonObject
): JsonObject => ({
  ...payload,
  specifications: tableOf(payload, "specifications").map((row, index) =>
    index === Number(id.slice(-3)) - 1 ? { ...row, ...cells } : row
  ),
})

// DS-007 without its unit and DS-012 with another source, as in the sample.
const withGaps = (payload: JsonObject) =>
  rowsWith(rowsWith(payload, "DS-007", { unit: "" }), "DS-012", {
    sources: "SR-012",
  })

const withoutGaps = (payload: JsonObject) =>
  rowsWith(rowsWith(payload, "DS-007", { unit: "mm" }), "DS-012", {
    sources: "SR-009",
  })

beforeEach(async () => {
  team = await world.setUp()
  await world.setWorkspace(team.workspace, { plan: "studio_ai" })
  await world.complete(team)
  await edit(team, team.kwaku, MASTER_SPEC, withGaps)
})

afterAll(async () => {
  await database.pool.end()
})

// The box as the browser shows it for the saved answers.
async function shown(actor = team.kwaku, toolId: string = MASTER_SPEC) {
  const screen = { projectId: team.id, toolId }
  const { stored, ...rights } = await boxOf(ctx(actor), screen)
  const read = await readShownScreen({ ctx: ctx(actor), input: screen })
  const resolved = screenAiCheckOf(toolId)

  return {
    ...rights,
    waiting:
      read && resolved
        ? reconcileScreenAi({
            resolved,
            tool: getTool(toolId)!,
            values: read.values,
            around: read.around,
            stored,
          }).map((entry) => ({
            ...entry,
            stop: entry.entryKind === "proposal" ? entry.stop : undefined,
            why: entry.entryKind === "warning" ? "" : entry.why,
          }))
        : [],
  }
}

async function check(
  suggestions: Suggested[],
  toolId: string = MASTER_SPEC
): Promise<number> {
  ai.answers({ suggestions })

  const { count } = await checkScreen({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, toolId },
    provider: ai.provider,
  })

  return count
}

const one = async (title: string, toolId: string = MASTER_SPEC) => {
  const found = (await shown(team.kwaku, toolId)).waiting.find(
    (each) => each.title === title
  )

  if (!found) {
    throw new Error(`Nothing called ${title} waits`)
  }

  return found
}

const at = (suggestionId: string, toolId: string = MASTER_SPEC) => ({
  projectId: team.id,
  toolId,
  suggestionId,
})

// What the box says after a decision.
const answered = (decided: Promise<unknown>) =>
  decided.then(
    () => saved,
    (error: Error) => {
      if (!isEngineError(error)) {
        throw error
      }

      return refused(error.message)
    }
  )

const accept = async (id: string, actor = team.kwaku, toolId?: string) =>
  answered(
    acceptScreenSuggestion({
      ctx: ctx(actor),
      input: {
        ...at(id, toolId),
        expectedUpdatedAt: (await recordOf(toolId)).updatedAt,
      },
    })
  )

const reject = (id: string, actor = team.kwaku, toolId?: string) =>
  answered(dismissScreenAi({ ctx: ctx(actor), input: at(id, toolId) }))

const titles = async (actor?: string, toolId?: string) =>
  (await shown(actor, toolId)).waiting.map(({ title }) => title)

const recordOf = async (toolId: string = MASTER_SPEC) => {
  const [record] = await database
    .select()
    .from(toolRecords)
    .where(
      eq(toolRecords.id, (await currentRecordId(database, team.id, toolId))!)
    )

  return record!
}

const specRow = async (id: string) =>
  tableOf((await recordOf()).payload, "specifications").find(
    (row) => row.id === id
  )

const linesOf = async (id: string) =>
  (
    await database
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.projectId, team.id),
          like(auditLog.field, `suggestions.${id}`)
        )
      )
      .orderBy(asc(auditLog.createdAt))
  ).map(({ recordId, action, actorId, oldValue, newValue }) => ({
    recordId,
    action,
    actorId,
    oldValue,
    newValue,
  }))

const storedOf = async (id: string) => {
  const [found] = await database
    .select()
    .from(aiSuggestions)
    .where(eq(aiSuggestions.id, id))

  return found!
}

// The notes "Not traced" of the app, whatever became of them.
const notesOfApp = async () =>
  database
    .select()
    .from(aiSuggestions)
    .where(
      and(
        eq(aiSuggestions.recordId, (await recordOf()).id),
        eq(aiSuggestions.source, "app"),
        eq(aiSuggestions.kind, "not_traced")
      )
    )

describe("what waits on a screen", () => {
  it("says what it is, where, the new and the present value, why, and the words", async () => {
    await check([tolerance, unit, source])

    const { waiting, mayDecide, mayAsk, sentText } = await shown()

    expect(waiting).toMatchObject([
      {
        title: "Missing tolerance",
        entryKind: "note",
        whereLabel: "DS-006, Comparison",
        place: {
          type: "rowCell",
          field: "specifications",
          rowId: "DS-006",
          column: "comparison",
        },
        why: "Give a range, or say at least or at most.",
        quote: "1,200–1,450 rpm",
      },
      {
        title: "Missing unit",
        entryKind: "proposal",
        whereLabel: "DS-007, Unit",
        gives: [{ label: "Unit", text: "mm", was: "" }],
      },
      {
        title: "Does not fit its source",
        whereLabel: "DS-012, Source Req",
        gives: [{ label: "Source Req", text: "SR-009", was: "SR-012" }],
      },
      {
        title: "Not traced",
        entryKind: "note",
        whereLabel: "Master design specification",
        place: { type: "table", field: "specifications" },
        quote: "",
      },
    ])
    expect(waiting.at(-1)?.why).toContain("17 requirements")
    expect(waiting.every(({ stop }) => stop === undefined)).toBe(true)
    expect(mayDecide).toBe(true)
    expect(mayAsk).toBe(true)
    expect(sentText).toBe(
      "This screen, Life Phase Reqs, System Reqs and Env & Reg Reqs are sent to Anthropic, an AI service."
    )
  })

  it("names both rows of one about two", async () => {
    await check([{ ...tolerance, secondRow: "DS-007" }])

    const { whereLabel, place } = await one("Missing tolerance")

    expect(whereLabel).toBe("DS-006, Comparison, DS-007")
    expect(place).toMatchObject({ type: "rowCell", rowId: "DS-006" })

    // Changing the second row takes the note away too.
    await edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      rowsWith(payload, "DS-007", { comparison: "Exactly" })
    )
    expect(await titles()).not.toContain("Missing tolerance")
  })

  it("shows to those who follow the work, and to nobody else", async () => {
    await check([unit])

    const helper = await world.joinAs(team, "Dr. Yaw Boadu", "CoSupervisor")
    const mentor = await world.joinAs(team, "Efua Mentor", "Mentor")
    const observer = await world.joinAs(team, "Ama Observer", "Observer")

    for (const actor of [team.lecturer, helper, mentor]) {
      const seen = await shown(actor)

      expect(seen.waiting).toHaveLength(2)
      expect(seen.mayDecide).toBe(false)
      expect(seen.mayAsk).toBe(false)
    }

    expect(await shown(observer)).toMatchObject({ waiting: [], maySee: false })
    await expect(shown(team.yaw)).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
  })

  it("has a button only with the plan, the rules and an AI, and can be decided without the plan", async () => {
    await check([unit])

    // Life Phase Analysis has no rules.
    expect(await shown(team.kwaku, "02A-P1.2")).toMatchObject({
      waiting: [],
      maySee: false,
      mayAsk: false,
    })

    for (const plan of ["academy_free", "capstone_pro"] as const) {
      await world.setWorkspace(team.workspace, { plan })
      expect((await shown()).mayAsk).toBe(false)
    }

    expect(await accept((await one("Missing unit")).id)).toEqual(saved)

    await world.setWorkspace(team.workspace, { plan: "studio_ai" })
    expect((await shown()).mayAsk).toBe(true)

    vi.stubEnv("VERCEL_ENV", "production")
    vi.stubEnv("ANTHROPIC_API_KEY", "")

    try {
      expect((await shown()).mayAsk).toBe(false)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it("loses a note once its cell was changed or its row removed", async () => {
    await check([tolerance])
    await edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      rowsWith(payload, "DS-006", { method: "Laser tachometer" })
    )
    expect(await titles()).toContain("Missing tolerance")

    await edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      rowsWith(payload, "DS-006", { comparison: "At least" })
    )
    expect(await titles()).not.toContain("Missing tolerance")

    await check(
      [
        {
          ...tolerance,
          kind: "vague_word",
          table: "requirements",
          row: "LP-003",
          cells: [{ cell: "statement", value: null }],
          quote: "uniform grated mash particle size",
        },
      ],
      LIFE_PHASE_REQS
    )
    expect(await titles(team.kwaku, LIFE_PHASE_REQS)).toEqual(["Vague word"])
    await edit(team, team.kwaku, LIFE_PHASE_REQS, (payload) => ({
      ...payload,
      requirements: tableOf(payload, "requirements").filter(
        ({ id }) => id !== "LP-003"
      ),
    }))
    expect(await titles(team.kwaku, LIFE_PHASE_REQS)).toEqual([])
  })

  it("is nothing in the PDF and the answers of the screen", async () => {
    const before = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId: (await recordOf()).id },
    })

    const { payload } = await recordOf()

    await check([tolerance, unit, source])

    const after = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId: (await recordOf()).id },
    })

    expect(JSON.stringify(after.content)).toBe(JSON.stringify(before.content))
    expect((await recordOf()).payload).toEqual(payload)
  })
})

describe("accepting a change", () => {
  it("puts the value in the answers there are now, in the student's name", async () => {
    await check([unit, source])
    // Typed after the AI read it, in another cell.
    await edit(team, team.esi, MASTER_SPEC, (payload) =>
      rowsWith(payload, "DS-007", { method: "Steel rule" })
    )

    const { id } = await one("Missing unit")

    expect(await accept(id, team.esi)).toEqual(saved)
    expect(await specRow("DS-007")).toMatchObject({
      unit: "mm",
      method: "Steel rule",
    })
    expect(await storedOf(id)).toMatchObject({
      state: "accepted",
      decidedBy: team.esi,
      acceptedRow: "DS-007",
    })
    expect(await linesOf(id)).toEqual([
      {
        recordId: (await recordOf()).id,
        action: "updated",
        actorId: team.esi,
        oldValue: "pending",
        newValue: {
          state: "accepted",
          row: "DS-007",
          mode: "change",
          kind: "missing_unit",
          suggestedBy: "ai",
        },
      },
    ])
    expect(await titles()).toEqual(["Does not fit its source", "Not traced"])
  })

  it("makes the app's own note follow", async () => {
    await check([source])
    expect((await one("Not traced")).why).toContain("17 requirements")
    expect(await accept((await one("Does not fit its source")).id)).toEqual(
      saved
    )
    expect((await one("Not traced")).why).toContain("16 requirements")
  })

  it("fills a field outside the tables", async () => {
    await save(team, team.kwaku, DESIGN_BRIEF, {
      ...sampleBrief,
      gapIdentified: "The cooperative needs a motorised drum grater.",
    })
    await check(
      [
        {
          kind: "solution_not_problem",
          mode: "change",
          table: null,
          row: null,
          secondRow: null,
          cells: [{ cell: "gapIdentified", value: "Hand grating is slow." }],
          why: "",
          quote: "needs a motorised drum grater",
        },
      ],
      DESIGN_BRIEF
    )

    const { id, whereLabel, place } = await one(
      "Solution, not problem",
      DESIGN_BRIEF
    )

    expect(whereLabel).toBe("Gap identified")
    expect(place).toEqual({ type: "table", field: "gapIdentified" })
    expect(await accept(id, team.kwaku, DESIGN_BRIEF)).toEqual(saved)

    const { payload } = await recordOf(DESIGN_BRIEF)

    expect(payload.gapIdentified).toBe("Hand grating is slow.")
    expect(payload.problemStatement).toBe(sampleBrief.problemStatement)
  })

  it("is refused once the cell holds something else, or the row is gone", async () => {
    await check([unit, source])

    const { id } = await one("Missing unit")
    const other = await one("Does not fit its source")

    await edit(team, team.esi, MASTER_SPEC, (payload) =>
      rowsWith(payload, "DS-007", { unit: "cm" })
    )
    expect((await one("Missing unit")).stop).toBe(CHANGED)
    expect(await accept(id)).toEqual(refused(CHANGED))
    expect(await specRow("DS-007")).toMatchObject({ unit: "cm" })

    await edit(team, team.esi, MASTER_SPEC, (payload) => ({
      ...payload,
      specifications: tableOf(payload, "specifications").filter(
        (row) => row.id !== "DS-012"
      ),
    }))
    expect((await one("Does not fit its source")).stop).toBe(REMOVED)
    expect(await accept(other.id)).toEqual(refused(REMOVED))

    // Both can still be rejected.
    expect(await reject(id)).toEqual(saved)
    expect(await reject(other.id)).toEqual(saved)
    expect(await titles()).toEqual(["Not traced"])
  })

  it("keeps a change about two rows, for the first", async () => {
    await check([{ ...unit, secondRow: "DS-008" }])

    const { id, whereLabel, stop } = await one("Missing unit")

    expect(whereLabel).toBe("DS-007, Unit, DS-008")
    expect(stop).toBeUndefined()
    expect(await accept(id)).toEqual(saved)
    expect(await specRow("DS-007")).toMatchObject({ unit: "mm" })
  })

  it("is refused once the row it names is gone", async () => {
    await check([source])
    await edit(team, team.kwaku, "02A-P1.4", (payload) => ({
      ...payload,
      requirements: tableOf(payload, "requirements").filter(
        ({ id }) => id !== "SR-009"
      ),
    }))
    expect(await accept((await one("Does not fit its source")).id)).toEqual(
      refused("The row it names was removed.")
    )
  })

  it("changes the sheet once when two students accept at once", async () => {
    await check([unit])

    const { id } = await one("Missing unit")
    const all = await Promise.all([accept(id), accept(id, team.esi)])

    expect(all).toContainEqual(saved)
    expect(all).toContainEqual(refused(DECIDED))
    expect(await specRow("DS-007")).toMatchObject({ unit: "mm" })
    expect(await linesOf(id)).toHaveLength(1)
  })

  it("takes no value from the browser", async () => {
    await check([unit])

    const { id } = await one("Missing unit")

    const forged = {
      ...at(id),
      expectedUpdatedAt: (await recordOf()).updatedAt,
      cells: { unit: "furlong" },
      value: "furlong",
      values: { specifications: [] },
    }

    expect(
      await answered(
        acceptScreenSuggestion({ ctx: ctx(team.kwaku), input: forged })
      )
    ).toEqual(saved)
    expect(await specRow("DS-007")).toMatchObject({ unit: "mm" })
    expect(tableOf((await recordOf()).payload, "specifications")).toHaveLength(
      tableOf(sampleSpec, "specifications").length
    )
  })

  it("clears the signatures of the phase, and rejecting does not", async () => {
    await edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      rowsWith(withoutGaps(payload), "DS-012", { sources: "SR-009, SR-012" })
    )
    await check([source, tolerance])
    await world.signAll(team)

    const counts = async () =>
      (await world.view(team, team.kwaku)).signOffs
        .filter(({ key }) => ["PL", "DE", "AN"].includes(key))
        .every(
          ({ decision, isChanged }) => decision === "Approved" && !isChanged
        )

    await reject((await one("Missing tolerance")).id)
    expect(await counts()).toBe(true)
    await accept((await one("Does not fit its source")).id)
    expect(await counts()).toBe(false)
  })

  it("has nothing to put in for a note", async () => {
    await check([tolerance])
    expect(await accept((await one("Missing tolerance")).id)).toMatchObject({
      status: "refused",
    })
    expect(await accept((await one("Not traced")).id)).toMatchObject({
      status: "refused",
    })
  })
})

describe("who decides, and when", () => {
  it("only a student of this very project", async () => {
    await check([unit])

    const { id } = await one("Missing unit")
    const observer = await world.joinAs(team, "Ama Observer", "Observer")

    for (const decide of [accept, reject]) {
      expect(await decide(id, team.lecturer)).toEqual(refused(ONLY_STUDENTS))
      expect(await decide(id, observer)).toEqual(refused(ONLY_STUDENTS))
      expect(await decide(id, team.yaw)).toEqual(refused("Page not found"))
      // One of another screen is not there either.
      expect(await decide(id, team.kwaku, LIFE_PHASE_REQS)).toEqual(
        refused("This suggestion is not there.")
      )
    }

    expect(await storedOf(id)).toMatchObject({ state: "pending" })
    expect(await specRow("DS-007")).not.toHaveProperty("unit", "mm")
  })

  it("once, and a note that was dismissed does not come back", async () => {
    await check([tolerance])

    const { id } = await one("Missing tolerance")
    const traced = await one("Not traced")

    expect(await reject(id)).toEqual(saved)
    expect(await reject(id)).toEqual(refused(DECIDED))
    expect(await accept(id)).toEqual(refused(DECIDED))
    expect(await linesOf(id)).toMatchObject([
      { actorId: team.kwaku, newValue: "rejected" },
    ])

    // The note names more now than when it was stored, and the student read that.
    await edit(team, team.kwaku, "02A-P1.4", (payload) => ({
      ...payload,
      requirements: [
        ...tableOf(payload, "requirements"),
        {
          systemElement: "Living Input",
          statement: "Keep insects out of the hopper.",
          priority: "S",
        },
      ],
    }))
    expect((await one("Not traced")).why).toContain("18 requirements")
    expect(await reject(traced.id)).toEqual(saved)
    expect(await titles()).not.toContain("Not traced")

    // What it named more is dismissed in a line of its own, with its line in the log.
    const added = (await notesOfApp()).filter(
      ({ id: each }) => each !== traced.id
    )

    expect(added).toMatchObject([{ state: "rejected", decidedBy: team.kwaku }])
    expect(await linesOf(added[0]!.id)).toEqual([
      {
        recordId: (await recordOf()).id,
        action: "updated",
        actorId: team.kwaku,
        oldValue: null,
        newValue: "rejected",
      },
    ])

    await check([])
    expect(
      (await shown()).waiting.filter(({ why }) =>
        why.includes("No specification comes from")
      )
    ).toEqual([])
  })

  it("dismisses and rejects nothing from a page older than what is stored", async () => {
    await check([tolerance, unit])

    const before = (await recordOf()).updatedAt
    const note = await one("Missing tolerance")
    const change = await one("Missing unit")

    await edit(team, team.esi, MASTER_SPEC, (payload) =>
      rowsWith(payload, "DS-001", { method: "Weigh the tubers" })
    )

    const now = (await recordOf()).updatedAt

    const from = (id: string, expectedUpdatedAt: Date | null) =>
      answered(
        dismissScreenAi({
          ctx: ctx(team.kwaku),
          input: { ...at(id), expectedUpdatedAt },
        })
      )

    for (const { id } of [note, change]) {
      expect(await from(id, before)).toEqual(refused(STALE))
      expect(await from(id, null)).toEqual(refused(STALE))
      expect(await storedOf(id)).toMatchObject({ state: "pending" })
      expect(await from(id, now)).toEqual(saved)
    }
  })

  it("dismisses what the app says now, not only what it said when it was stored", async () => {
    await check([])

    const before = await one("Not traced")

    // DS-012 gave SR-012 its trace.
    await edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      rowsWith(payload, "DS-012", { sources: "SR-009" })
    )
    await edit(team, team.kwaku, "02A-P1.4", (payload) => ({
      ...payload,
      requirements: [
        ...tableOf(payload, "requirements"),
        {
          systemElement: "Living Input",
          statement: "Keep insects out of the hopper.",
          priority: "S",
        },
      ],
    }))
    expect((await one("Not traced")).why).toContain("17 requirements")

    // A second check finds more than the first stored, and still says it once.
    expect(await check([])).toBe(1)
    expect(await titles()).toEqual(["Not traced"])

    const { id } = await one("Not traced")

    expect(id).not.toBe(before.id)
    await reject(id)
    expect(await titles()).toEqual([])
    expect(await check([])).toBe(0)
  })

  it("only while the phase is open: submitting lapses what waits", async () => {
    await check([unit])

    const { id } = await one("Missing unit")

    // The unit is missing, so it is typed first. The entry is then only to be rejected.
    await edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      rowsWith(payload, "DS-007", { unit: "mm" })
    )
    await edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      rowsWith(payload, "DS-012", { sources: "SR-009, SR-012" })
    )
    await world.signAll(team)

    const pending = (await shown()).waiting.length

    expect(pending).toBeGreaterThan(0)
    await world.submit(team, team.kwaku)
    expect(await shown()).toMatchObject({ waiting: [], mayDecide: false })
    expect(await shown(team.lecturer)).toMatchObject({
      waiting: [],
      maySee: false,
    })
    expect(await accept(id)).toEqual(refused(NOT_OPEN))
    expect(await reject(id)).toEqual(refused(NOT_OPEN))
    expect(await storedOf(id)).toMatchObject({
      state: "lapsed",
      decidedBy: team.kwaku,
    })
    expect(await linesOf(id)).toEqual([
      {
        recordId: (await recordOf()).id,
        action: "updated",
        actorId: team.kwaku,
        oldValue: "pending",
        newValue: "lapsed",
      },
    ])

    await world.sendBack(team, team.lecturer)
    expect((await shown()).waiting).toEqual([])
    expect((await shown()).mayAsk).toBe(true)
  })

  it("putting an earlier version back lapses what waits", async () => {
    await edit(team, team.kwaku, MASTER_SPEC, withoutGaps)
    await world.signAll(team)
    await world.submit(team, team.kwaku)
    await world.approve(team, team.lecturer)
    await world.ask(team, team.kwaku)
    await world.reopen(team, team.lecturer)
    await edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      rowsWith(payload, "DS-007", { unit: "" })
    )
    await check([unit])

    const { id } = await one("Missing unit")

    await world.putBack(team, team.lecturer)
    expect(await storedOf(id)).toMatchObject({
      state: "lapsed",
      decidedBy: team.lecturer,
    })
    expect(await linesOf(id)).toHaveLength(1)
  })
})
