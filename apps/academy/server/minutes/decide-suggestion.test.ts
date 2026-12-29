import type { JsonObject } from "@imhogen/engine/db/schema"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { aiSuggestions, personProjectRoles } from "@/db/schema"
import { minutesContent } from "@/server/pdf/minutes-pdf"
import type { Team } from "@/server/phases/testing"
import { closeProject } from "@/server/projects/close-project"

import {
  createSuggestionWorld,
  orderBy,
  punched,
  weigh,
} from "./testing-suggestions"

vi.setConfig({ testTimeout: 40_000 })

const world = createSuggestionWorld()

const {
  database,
  ctx,
  acceptOne,
  rejectOne,
  draft,
  propose,
  readOne,
  rowOf,
  rowsOf,
  storedOf,
  write,
} = world

const DECIDED = "Someone already decided this suggestion."

const CHANGED = "This row was changed since."

const ONLY_STUDENTS = "Only a student on the project can do this."

let team: Team

beforeEach(async () => {
  team = await world.setUp()
  await world.onPlan(team, "studio_ai")
})

afterAll(async () => {
  await database.pool.end()
})

const linesOf = async (minutesId: string, suggestionId: string) =>
  (await world.auditOf(team))
    .filter(
      ({ field }) =>
        field === `minutes.${minutesId}.suggestions.${suggestionId}`
    )
    .map(({ action, actorId, newValue }) => ({ action, actorId, newValue }))

const leave = (personId: string) =>
  database
    .delete(personProjectRoles)
    .where(
      and(
        eq(personProjectRoles.projectId, team.id),
        eq(personProjectRoles.personId, personId)
      )
    )

const setDueDate = async (id: string, dueDate: string) =>
  write(team, team.kwaku, id, {
    tasks: (await rowsOf(team, id, "tasks")).map((row) => ({
      ...row,
      dueDate,
    })),
  })

describe("accepting", () => {
  it("adds a new row with the next ID, in the student's name", async () => {
    const id = await draft(team)
    const [task] = await propose(team, id, weigh, punched)

    await acceptOne(team, team.esi, id, task!.id)

    expect(await rowOf(team, id, "tasks", "ACT-02")).toEqual({
      id: "ACT-02",
      action: "Weigh the drum",
      assignee: team.esi,
      dueDate: "2026-12-18",
      status: "Open",
    })
    expect(await rowsOf(team, id, "tasks")).toHaveLength(2)
    expect(
      (await readOne(team, team.kwaku, id)).suggestions.map(
        ({ title }) => title
      )
    ).toEqual(["New decision"])
    expect(await storedOf(id, task!.id)).toMatchObject({
      state: "accepted",
      decidedBy: team.esi,
      acceptedRow: "ACT-02",
    })
    expect(await linesOf(id, task!.id)).toEqual([
      {
        action: "updated",
        actorId: team.esi,
        newValue: { state: "accepted", row: "ACT-02" },
      },
    ])
    // Beside the ordinary line of the save.
    expect(
      (await world.auditOf(team)).filter(
        ({ field, actorId }) =>
          field === `minutes.${id}.tasks` && actorId === team.esi
      )
    ).toHaveLength(1)
  })

  it("fills in the cells of a change and leaves the others", async () => {
    const id = await draft(team)
    const [change] = await propose(team, id, orderBy)

    await acceptOne(team, team.kwaku, id, change!.id)
    expect(await rowsOf(team, id, "tasks")).toEqual([
      {
        id: "ACT-01",
        action: "Order the drum bearing",
        assignee: team.kwaku,
        priority: "High",
        status: "Open",
        dueDate: "2026-12-21",
      },
    ])
    expect(await storedOf(id, change!.id)).toMatchObject({
      acceptedRow: "ACT-01",
    })
  })

  it("makes one row when two students accept at once", async () => {
    const id = await draft(team)
    const [task] = await propose(team, id, weigh)
    const savedAt = await world.savedAtOfDraft(team, id)

    const both = await Promise.allSettled(
      [team.kwaku, team.esi].map((actor) =>
        acceptOne(team, actor, id, task!.id, savedAt)
      )
    )

    expect(both.map(({ status }) => status).toSorted()).toEqual([
      "fulfilled",
      "rejected",
    ])
    expect(both).toContainEqual({
      status: "rejected",
      reason: expect.objectContaining({ message: DECIDED }),
    })
    expect(await rowsOf(team, id, "tasks")).toHaveLength(2)
  })

  it("is refused on an older copy, and changes nothing", async () => {
    const id = await draft(team)
    const [task] = await propose(team, id, weigh)
    const old = await world.savedAtOfDraft(team, id)

    await write(team, team.esi, id, { title: "Another title" })
    await expect(
      acceptOne(team, team.kwaku, id, task!.id, old)
    ).rejects.toThrow(
      "Someone else saved these minutes. Reload to see their changes."
    )
    expect(await rowsOf(team, id, "tasks")).toHaveLength(1)
    expect(await storedOf(id, task!.id)).toMatchObject({ state: "pending" })
  })

  it("is refused once the row says something else, or is gone", async () => {
    const id = await draft(team)
    const [change] = await propose(team, id, orderBy)

    await setDueDate(id, "2026-12-19")
    await expect(acceptOne(team, team.kwaku, id, change!.id)).rejects.toThrow(
      CHANGED
    )
    expect(await rowOf(team, id, "tasks", "ACT-01")).toMatchObject({
      dueDate: "2026-12-19",
    })

    await write(team, team.kwaku, id, { tasks: [] })
    await expect(acceptOne(team, team.kwaku, id, change!.id)).rejects.toThrow(
      "This row was removed."
    )
    await rejectOne(team, team.kwaku, id, change!.id)
  })

  it("leaves out a person who left, and says so before", async () => {
    const id = await draft(team)

    const [task, toEsi] = await propose(team, id, weigh, {
      ...orderBy,
      person: "P2",
      date: null,
    })

    await leave(team.esi)

    const { suggestions } = await readOne(team, team.kwaku, id)

    expect(suggestions[0]!.cells).toContainEqual({ label: "Assignee", now: "" })
    expect(suggestions[1]!.namesGone).toBe(true)
    await acceptOne(team, team.kwaku, id, task!.id)
    expect(await rowOf(team, id, "tasks", "ACT-02")).not.toHaveProperty(
      "assignee"
    )

    await expect(acceptOne(team, team.kwaku, id, toEsi!.id)).rejects.toThrow(
      "The person or record it names is gone."
    )
    expect(await rowOf(team, id, "tasks", "ACT-01")).toMatchObject({
      assignee: team.kwaku,
    })
  })

  it("links a record, and leaves it out once it is gone", async () => {
    const id = await draft(team)
    const [linked] = await propose(team, id, { ...weigh, record: "G-1.3" })

    expect(linked!.cells).toContainEqual({
      label: "Linked Record ID",
      now: "G-1.3",
    })

    const [stored] = await database
      .select()
      .from(aiSuggestions)
      .where(eq(aiSuggestions.id, linked!.id))

    const [gone] = await database
      .insert(aiSuggestions)
      .values({
        requestId: stored!.requestId,
        minutesId: id,
        place: 1,
        tableKey: "tasks",
        cells: {
          action: "Paint the frame",
          link: '["row","02A-P1.6","specifications","DS-999"]',
        },
        held: {},
        quote: "Paint it",
      })
      .returning()

    await acceptOne(team, team.kwaku, id, linked!.id)
    await acceptOne(team, team.kwaku, id, gone!.id)
    expect(await rowOf(team, id, "tasks", "ACT-02")).toMatchObject({
      link: '["check","02A","G-1.3"]',
    })
    expect(await rowOf(team, id, "tasks", "ACT-03")).not.toHaveProperty("link")
  })

  it("keeps the supervisor's sign-offs of a defense", async () => {
    const id = await world.completeDraft(team, {
      form: "MIN_SUPERVISOR_DEFENSE",
    })

    // SAFETY: the questions of a defense are a table.
    const questionsOf = async () =>
      (await readOne(team, team.kwaku, id)).values.questions as JsonObject[]

    await write(team, team.lecturer, id, {
      questions: (await questionsOf()).map((row) => ({
        ...row,
        signOff: "Approved",
      })),
    })

    const [task] = await propose(team, id, weigh)

    await acceptOne(team, team.kwaku, id, task!.id)
    expect(await questionsOf()).toMatchObject([
      { id: "DEF-01", signOff: "Approved" },
    ])
    expect(await rowsOf(team, id, "tasks")).toMatchObject([
      { id: "ACT-01", action: "Weigh the drum" },
    ])
  })
})

describe("rejecting", () => {
  it("takes it off the list, and changes nothing in the minutes", async () => {
    const id = await draft(team)
    const [task] = await propose(team, id, weigh)
    const { values, savedAt } = await readOne(team, team.kwaku, id)

    await rejectOne(team, team.abena, id, task!.id)
    expect(await readOne(team, team.kwaku, id)).toMatchObject({
      values,
      savedAt,
      suggestions: [],
    })
    expect(await linesOf(id, task!.id)).toEqual([
      { action: "updated", actorId: team.abena, newValue: "rejected" },
    ])
    await expect(rejectOne(team, team.esi, id, task!.id)).rejects.toThrow(
      DECIDED
    )
    await expect(acceptOne(team, team.esi, id, task!.id)).rejects.toThrow(
      DECIDED
    )
  })
})

describe("who decides, and when", () => {
  it("is a student only. The supervisor and helpers read them", async () => {
    const id = await draft(team)
    const [task] = await propose(team, id, weigh)
    const observer = await world.joinAs(team, "Ama Observer", "Observer")
    const mentor = await world.joinAs(team, "Yaw Mentor", "Mentor")

    for (const actor of [team.lecturer, mentor, observer]) {
      await expect(acceptOne(team, actor, id, task!.id)).rejects.toThrow(
        ONLY_STUDENTS
      )
      await expect(rejectOne(team, actor, id, task!.id)).rejects.toThrow(
        ONLY_STUDENTS
      )
    }

    for (const actor of [team.lecturer, mentor]) {
      expect((await readOne(team, actor, id)).suggestions).toHaveLength(1)
    }

    await expect(readOne(team, observer, id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    })

    for (const decide of [acceptOne, rejectOne]) {
      await expect(decide(team, team.akua, id, task!.id)).rejects.toMatchObject(
        { code: "NOT_FOUND" }
      )
    }

    // One of other minutes is not there.
    const other = await draft(team)

    await expect(
      rejectOne(team, team.kwaku, other, task!.id)
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
    expect(await storedOf(id, task!.id)).toMatchObject({ state: "pending" })
  })

  it("goes on when the plan ends, and stops when the project closes", async () => {
    const id = await draft(team)
    const [task, decision] = await propose(team, id, weigh, punched)

    await world.onPlan(team, "academy_free")
    await acceptOne(team, team.kwaku, id, task!.id)

    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The team stopped." },
    })

    for (const decide of [acceptOne, rejectOne]) {
      await expect(decide(team, team.kwaku, id, decision!.id)).rejects.toThrow(
        "This project is closed."
      )
    }
  })
})

describe("the end of a draft", () => {
  it("lapses what waits as it is finalized, and shows none after", async () => {
    const id = await world.completeDraft(team)
    const [task, decision] = await propose(team, id, weigh, punched)

    await rejectOne(team, team.kwaku, id, decision!.id)
    await world.finalize(team, team.lecturer, id)

    expect((await readOne(team, team.kwaku, id)).suggestions).toEqual([])
    expect(await storedOf(id, task!.id)).toMatchObject({
      state: "lapsed",
      decidedBy: team.lecturer,
    })
    expect(await storedOf(id, decision!.id)).toMatchObject({
      state: "rejected",
    })
    expect(await linesOf(id, task!.id)).toEqual([
      { action: "updated", actorId: team.lecturer, newValue: "lapsed" },
    ])
    await expect(acceptOne(team, team.kwaku, id, task!.id)).rejects.toThrow(
      "These minutes are final now."
    )
  })

  it("has none of them in the PDF, as a draft or once final", async () => {
    const id = await world.completeDraft(team)

    const printed = async () =>
      JSON.stringify(
        await minutesContent({ ctx: ctx(team.esi), input: { minutesId: id } })
      )

    await propose(team, id, weigh)
    expect(await printed()).not.toContain("Weigh the drum")
    await world.finalize(team, team.kwaku, id)
    expect(await printed()).not.toContain("Weigh the drum")
  })

  it("deletes them with it, decided or not", async () => {
    const id = await draft(team)
    const [task, decision] = await propose(team, id, weigh, punched)

    await rejectOne(team, team.kwaku, id, decision!.id)
    await world.remove(team, team.kwaku, id)
    expect(await storedOf(id, task!.id)).toBeUndefined()
    expect(await storedOf(id, decision!.id)).toBeUndefined()
  })
})

describe("what the database keeps", () => {
  const set = (id: string, change: string) =>
    database.pool.query(`UPDATE ai_suggestions SET ${change} WHERE id = $1`, [
      id,
    ])

  it("is a decision, for good", async () => {
    const id = await draft(team)
    const [task] = await propose(team, id, weigh)

    await rejectOne(team, team.kwaku, id, task!.id)

    const before = await storedOf(id, task!.id)

    for (const change of [
      "state = 'pending', decided_by = NULL, decided_at = NULL",
      "state = 'accepted', accepted_row = 'ACT-02'",
      "quote = 'Other'",
    ]) {
      await expect(set(task!.id, change)).rejects.toThrow(
        "a suggestion that was decided cannot be changed"
      )
    }

    expect(await storedOf(id, task!.id)).toEqual(before)
  })

  it("is what a waiting one proposes", async () => {
    const id = await draft(team)
    const [task] = await propose(team, id, weigh)

    await expect(
      set(task!.id, `cells = '{"action": "Other"}'`)
    ).rejects.toThrow("what a suggestion proposes cannot be changed")
  })
})
