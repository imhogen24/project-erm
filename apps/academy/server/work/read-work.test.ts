import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  auditLog,
  notifications,
  projectPhases,
  toolRecords,
} from "@/db/schema"
import { leadingRoles } from "@/lib/leading-roles"
import { cycleCounts, type WorkRow } from "@/lib/project-work"
import { DESIGN_BRIEF, MASTER_SPEC, TEST_VS_SPEC } from "@/lib/tool-id"
import { createFinalWorld } from "@/server/minutes/testing-final"
import { refused, type Team } from "@/server/phases/testing"
import { at } from "@/server/phases/testing-marks"
import { proposeCalendar } from "@/server/projects/change-calendar"
import { closeProject } from "@/server/projects/close-project"
import { mayHaveWork } from "@/server/projects/project-people"
import { NOW } from "@/server/projects/testing"
import { openProject } from "@/server/projects/with-project"

import { readProjectWork } from "./read-work"

vi.setConfig({ testTimeout: 40_000 })

const world = createFinalWorld()

const { database, ctx, completeDraft, finalize, task, parked } = world

let team: Team

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

// Long after every date of the calendar.
const LATER = "2028-01-01"

const read = (actor = team.kwaku, today = "2027-01-05", projectId = team.id) =>
  readProjectWork({
    ctx: ctx(actor),
    input: { projectId },
    now: new Date(`${today}T23:30:00Z`),
  })

const of = (rows: readonly WorkRow[], workbook: string, kind?: string) =>
  rows.filter(
    (row) =>
      row.phase?.workbook === workbook &&
      (kind === undefined ? row.kind !== "task" : row.kind === kind)
  )

const by = (rows: readonly WorkRow[], key: string) =>
  rows.find((row) => row.key === key)

const tasksOf = (rows: readonly WorkRow[]) =>
  rows.filter(({ kind }) => kind === "task")

describe("the work of a project whose first phase has not opened", () => {
  it("is all to come, without a date", async () => {
    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })

    const id = await world.start(team.kwaku, team.workspace, { title: "New" })
    const { rows, semester } = await read(team.kwaku, LATER, id)

    expect(semester).toBeUndefined()
    expect(of(rows, "02A")).toHaveLength(9)
    expect(rows.filter(({ kind }) => kind === "signOff")).toHaveLength(7)

    for (const row of rows) {
      expect(row).toMatchObject({
        state: { of: "phase", state: "not_open" },
        progress: "neither",
        isLate: false,
      })
      expect(row.due).toBeUndefined()
      expect(row.missing).toBeUndefined()
      expect(row.path === undefined).toBe(row.kind === "screen")
    }
  })
})

describe("the work of an open phase", () => {
  it("says of a new one that no screen was started", async () => {
    const { rows } = await read()

    expect(by(rows, MASTER_SPEC)).toMatchObject({
      name: "P1.6 Master Design Spec",
      path: `/projects/${team.id}/tools/${MASTER_SPEC}`,
      who: "PL, DE",
      state: { of: "screen", state: "notStarted" },
      progress: "toDo",
    })
    expect(by(rows, "AG-1")).toMatchObject({
      name: "AG-1 Check, sign and submit",
      path: `/projects/${team.id}/phases/02A`,
      who: "PL, DE, AN",
      state: { of: "phase", state: "open" },
      progress: "toDo",
    })
    // P7 has one row that either of two roles signs.
    expect(by(rows, "AG-7")?.who).toBe("PL, DE or TE, CA")
  })

  it("counts what is missing as the phase's page does, and follows an answer", async () => {
    await world.complete(team)

    const full = (await read()).rows

    expect(of(full, "02A", "screen")).toHaveLength(8)
    expect(
      of(full, "02A", "screen").every(
        ({ progress, missing }) =>
          progress === "finished" && missing?.wrong === 0
      )
    ).toBe(true)
    expect(by(full, "AG-1")?.progress).toBe("toDo")

    await world.edit(team, team.kwaku, DESIGN_BRIEF, (payload) => ({
      ...payload,
      primaryObjective: "",
    }))

    const { rows } = await read()
    const { screens } = await world.view(team, team.kwaku)

    expect(by(rows, DESIGN_BRIEF)).toMatchObject({
      progress: "toDo",
      missing: { state: "draft", wrong: 1 },
    })
    expect(
      of(rows, "02A", "screen").map(({ key, missing }) => [
        key,
        missing?.wrong,
        missing?.state,
      ])
    ).toEqual(screens.map(({ toolId, wrong, state }) => [toolId, wrong, state]))
  })

  it("is late from the day after its date, until it is submitted", async () => {
    await world.complete(team)

    const { rows, semester } = await read()
    const due = by(rows, "AG-1")!.due!

    expect(by((await read(team.kwaku, due)).rows, "AG-1")?.isLate).toBe(false)

    const late = await read(team.kwaku, LATER)

    expect(by(late.rows, "AG-1")?.isLate).toBe(true)
    expect(by(late.rows, "AG-2")?.isLate).toBe(false)
    expect(cycleCounts(late.rows, semester!, 1)).toEqual({
      phases: ["P1 (AG-1)"],
      planned: 9,
      finished: 8,
      late: 1,
    })

    await world.signAll(team)
    await world.submit(team, team.kwaku)

    const submitted = (await read(team.kwaku, LATER)).rows

    expect(cycleCounts(submitted, semester!, 1)).toMatchObject({
      finished: 9,
      late: 0,
    })
    expect(by(submitted, MASTER_SPEC)).toMatchObject({
      state: { of: "screen", state: "submitted" },
      progress: "finished",
    })
    expect(by(submitted, MASTER_SPEC)?.missing).toBeUndefined()
    expect(by(submitted, "AG-1")?.state).toEqual({
      of: "phase",
      state: "in_review",
    })
  })

  it("is to do again and late once it is sent back", async () => {
    await world.submitted(team)
    await world.sendBack(team, team.lecturer)

    expect(by((await read(team.kwaku, LATER)).rows, "AG-1")).toMatchObject({
      state: { of: "phase", state: "sent_back" },
      progress: "toDo",
      isLate: true,
    })
  })

  it("is never late in a phase that is open for a change, sent back or not", async () => {
    await world.submitted(team)
    await world.approve(team, team.lecturer)
    expect(by((await read()).rows, MASTER_SPEC)?.state).toEqual({
      of: "screen",
      state: "locked",
    })
    await world.ask(team, team.kwaku, { now: at(1) })
    await world.reopen(team, team.lecturer, at(2))

    const changing = (await read(team.kwaku, LATER)).rows

    expect(by(changing, "AG-1")).toMatchObject({
      state: { of: "phase", state: "open_for_change" },
      progress: "toDo",
      isLate: false,
    })
    // The phase after it was never approved.
    expect(by(changing, "AG-2")?.isLate).toBe(true)

    await world.tickAll(team, team.kwaku, "02A")
    await world.signAll(team)
    await world.submit(team, team.kwaku, at(3))
    await world.sendBack(team, team.lecturer)
    expect(by((await read(team.kwaku, LATER)).rows, "AG-1")).toMatchObject({
      state: { of: "phase", state: "sent_back" },
      isLate: false,
    })
  })
})

describe("a changed route", () => {
  it("shows the new route, and tells nothing of an old draft", async () => {
    await world.complete(team)
    await world.changeRoute(team, "existing_process", "AC-PR-A")

    const changed = await read(team.kwaku, LATER)

    expect(changed.semester).toBeUndefined()
    expect(of(changed.rows, "02A")).toEqual([])
    expect(of(changed.rows, "03A")).toHaveLength(5)

    // Back again, the drafts are there and their phase has not opened.
    await world.changeRoute(team, "machine", "AC-PD")

    const { rows } = await read(team.kwaku, LATER)
    const kept = await world.records(team)

    expect(kept.length).toBeGreaterThan(0)
    expect(of(rows, "02A", "screen")).toHaveLength(8)

    for (const row of of(rows, "02A", "screen")) {
      expect(row).toMatchObject({
        state: { of: "phase", state: "not_open" },
        progress: "neither",
      })
      expect(row.path).toBeUndefined()
      expect(row.missing).toBeUndefined()
    }
  })
})

describe("the calendar", () => {
  it("counts as it was agreed while new dates are only proposed", async () => {
    const before = await read()

    await proposeCalendar({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        seen: undefined,
        form: await world.calendarForm(team.id, "2027-01-11"),
      },
      now: NOW,
    })
    expect(await world.openCalendar(team.id)).toMatchObject({
      status: "proposed",
      startDate: "2027-01-11",
    })
    expect(await read()).toEqual(before)
    expect(before.semester?.start).toBe("2027-01-04")
  })
})

describe("a closed project", () => {
  it("stays readable, and nothing in it is late", async () => {
    const minutes = await completeDraft(team, { tasks: [task(team.esi)] })

    await finalize(team, team.kwaku, minutes)
    expect((await read(team.kwaku, LATER)).rows.some((row) => row.isLate)).toBe(
      true
    )
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The semester ended" },
      now: NOW,
    })

    const { rows } = await read(team.kwaku, LATER)

    expect(by(rows, "AG-1")?.progress).toBe("toDo")
    expect(rows.some((row) => row.isLate)).toBe(false)
  })
})

describe("the tasks", () => {
  it("are those of finished minutes, never of a draft or a decision", async () => {
    const id = await completeDraft(team, {
      title: "Review",
      decisions: [{ decision: "Keep the length", why: "It fits the door" }],
      parked: [parked(team.abena)],
      tasks: [task(team.esi)],
    })

    await completeDraft(team, { title: "Draft", tasks: [task(team.esi)] })
    expect(tasksOf((await read()).rows)).toEqual([])
    await finalize(team, team.kwaku, id)

    const found = tasksOf((await read(team.esi, "2026-12-23")).rows)

    expect(found.map(({ task: each }) => each)).toEqual([
      { id: "PRK-01", minutes: "Review" },
      { id: "ACT-01", minutes: "Review" },
    ])
    expect(found[0]).toMatchObject({ isMine: false, isLate: true })
    expect(found[1]).toMatchObject({
      name: "Run a 30-min thermal check",
      path: `/projects/${team.id}?minutes=${id}`,
      phase: { number: 1, state: "open" },
      who: "Esi Mansah (DE)",
      isMine: true,
      state: { of: "task", status: "Open" },
      progress: "toDo",
      due: "2026-12-23",
      isLate: false,
    })

    await world.setStatus(team, team.esi, id, "ACT-01", "Resolved")
    expect(
      tasksOf((await read(team.esi, LATER)).rows).find(
        (row) => row.task?.id === "ACT-01"
      )
    ).toMatchObject({ progress: "finished", isLate: false })
  })

  it("leave out those of minutes that a changed route hid", async () => {
    const id = await completeDraft(team, { tasks: [task(team.esi)] })

    await finalize(team, team.kwaku, id)
    expect(tasksOf((await read()).rows)).toHaveLength(1)
    await world.changeRoute(team, "existing_process", "AC-PR-A")
    expect(tasksOf((await read()).rows)).toEqual([])
  })
})

describe("whose work it is", () => {
  const mine = async (actor: string) => {
    const { rows } = await read(actor)

    return rows.flatMap((row) =>
      row.isMine && row.phase?.number === 1 ? [row.task?.id ?? row.key] : []
    )
  }

  it("follows the roles of a student and the name on a task", async () => {
    const id = await completeDraft(team, {
      tasks: [task(team.abena), task(team.lecturer)],
    })

    await finalize(team, team.kwaku, id)

    // The analyst of the team, and its supervisor, who has only tasks.
    expect((await mine(team.abena)).toSorted()).toEqual([
      "02A-P1.4",
      "02A-P1.5",
      "ACT-01",
      "AG-1",
    ])
    expect(await mine(team.lecturer)).toEqual(["ACT-02"])
  })

  it("is everyone's where nobody is named to lead, but for the supervisor", async () => {
    const { "02F": leaders } = leadingRoles

    // Every screen of the route has somebody who leads it, so one is taken off here.
    leadingRoles["02F"] = Object.fromEntries(
      Object.entries(leaders!).filter(([number]) => number !== "P6.3")
    )

    const tests = async (actor: string) =>
      by((await read(actor)).rows, TEST_VS_SPEC)

    try {
      expect(await tests(team.abena)).toMatchObject({ who: "-", isMine: true })
      expect(await tests(team.lecturer)).toMatchObject({ isMine: false })
    } finally {
      leadingRoles["02F"] = leaders
    }

    expect(await tests(team.abena)).toMatchObject({ who: "TE, DE" })
  })
})

describe("who reads it", () => {
  it("is everyone with a role on the project, and nobody else", async () => {
    const observer = await world.joinAs(team, "Kofi Asante", "Observer")
    const mentor = await world.joinAs(team, "Akua Mensah", "Mentor")
    const { rows } = await read()

    for (const [actor, isExpected] of [
      [team.lecturer, true],
      [team.esi, true],
      [observer, false],
      [mentor, false],
    ] as const) {
      const seen = await read(actor)

      expect(seen.rows).toHaveLength(rows.length)

      const { roles } = await openProject({
        ctx: ctx(actor),
        input: { projectId: team.id },
      })

      expect(mayHaveWork(roles)).toBe(isExpected)
    }

    expect(await refused(read(team.ama))).toBe("Page not found")
    expect(await refused(read(team.kwaku, LATER, "no-id"))).toBe(
      "Page not found"
    )
  })

  it("writes nothing", async () => {
    await world.complete(team)

    const everything = async () => ({
      audit: (await database.select().from(auditLog)).length,
      bell: (await database.select().from(notifications)).length,
      records: await database
        .select()
        .from(toolRecords)
        .where(eq(toolRecords.projectId, team.id))
        .orderBy(toolRecords.id),
      phases: await database
        .select()
        .from(projectPhases)
        .where(eq(projectPhases.projectId, team.id)),
    })

    const before = await everything()

    await read()
    expect(await everything()).toEqual(before)
  })
})
