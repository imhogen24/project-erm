import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { personProjectRoles, projectCalendars } from "@/db/schema"
import type { CalendarForm } from "@/lib/project-fields"
import { recheckSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { calendarsOf, datesOf } from "./calendar-rows"
import {
  agreeCalendar,
  proposeCalendar,
  reopenCalendar,
  saveCalendar,
  sendBackCalendar,
} from "./change-calendar"
import { readCalendars } from "./read-calendar"
import { createWorld, EFUA, NOW, START, type People } from "./testing"

const world = createWorld()

const { database, ctx } = world

const NOT_READY = "Your supervisor must accept and be confirmed first."

const CHANGED = "The calendar changed. Reload the page."

let who: People

let id: string

beforeEach(async () => {
  who = await world.setUp()
  id = await world.start(who.kwaku, who.workspace)
})

afterAll(async () => {
  await database.pool.end()
})

const save = async (form: CalendarForm, actor = who.kwaku) =>
  saveCalendar({
    ctx: ctx(actor),
    input: { projectId: id, seen: await world.seenOf(id), form },
  })

const propose = async (form?: CalendarForm) =>
  proposeCalendar({
    ctx: ctx(who.kwaku),
    input: {
      projectId: id,
      seen: await world.seenOf(id),
      form: form ?? (await world.calendarForm(id)),
    },
    now: NOW,
  })

const sendBack = async (reason: string, actor = who.lecturer) =>
  sendBackCalendar({
    ctx: ctx(actor),
    input: { projectId: id, seen: (await world.seenOf(id))!, reason },
    now: NOW,
  })

const statusOf = async () => (await world.openCalendar(id))?.status

async function withSupervisor() {
  await world.inviteLecturer(id, who.kwaku)
  await world.accept(id, who.lecturer)
}

describe("a draft", () => {
  it("is saved with whatever it has, and each change is logged", async () => {
    await save({ startDate: START, dates: { 2: "2027-02-01" } })

    const open = (await world.openCalendar(id))!

    expect(open).toMatchObject({ status: "draft", startDate: START })
    expect(await datesOf(database, open.id)).toEqual(
      new Map([[2, "2027-02-01"]])
    )

    await save({ startDate: START, dates: { 2: "2027-02-02" } })
    expect((await world.auditLines(id)).at(-1)).toMatchObject({
      field: "calendar.P2",
      oldValue: "2027-02-01",
      newValue: "2027-02-02",
    })
    // One open calendar, saved twice.
    expect(await database.select().from(projectCalendars)).toHaveLength(1)

    await save({ startDate: "", dates: {} })
    expect((await world.openCalendar(id))!.startDate).toBeNull()
  })

  it("starts before the defence", async () => {
    for (const startDate of ["2027-04-15", "2027-05-01"]) {
      await expect(save({ startDate, dates: {} })).rejects.toMatchObject({
        message: "The start date must be before the defence on 15 Apr 2027.",
      })
    }

    await save({ startDate: "2027-04-14", dates: {} })
  })

  it("is the leader's to save", async () => {
    await world.join(id, who.kwaku, who.esi)

    await expect(
      save({ startDate: START, dates: {} }, who.esi)
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
  })

  it("is refused once someone saved another", async () => {
    await expect(
      saveCalendar({
        ctx: ctx(who.kwaku),
        input: {
          projectId: id,
          seen: { calendarId: id, revision: 1 },
          form: { startDate: START, dates: {} },
        },
      })
    ).rejects.toMatchObject({ message: CHANGED })

    await save({ startDate: START, dates: {} })

    const seen = await world.seenOf(id)

    await save({ startDate: "2027-01-05", dates: {} })

    for (const old of [seen, undefined]) {
      await expect(
        saveCalendar({
          ctx: ctx(who.kwaku),
          input: {
            projectId: id,
            seen: old,
            form: { startDate: START, dates: {} },
          },
        })
      ).rejects.toMatchObject({ message: CHANGED })
    }
  })
})

describe("proposing", () => {
  it("needs every date, each after the one before", async () => {
    await withSupervisor()

    const { startDate, dates } = await world.calendarForm(id)

    const issues = async (form: CalendarForm) => {
      const [result] = await Promise.allSettled([propose(form)])

      return result.status === "rejected" ? result.reason.cause.issues : []
    }

    expect(
      await issues({ startDate, dates: { ...dates, 2: "" } })
    ).toMatchObject([{ path: ["P2"], message: "Pick a target date for P2." }])
    expect(
      await issues({ startDate, dates: { ...dates, 2: dates[1]! } })
    ).toMatchObject([{ path: ["P2"], message: "P2 must end after P1." }])
    expect(
      await issues({ startDate, dates: { ...dates, 1: START } })
    ).toMatchObject([{ message: "P1 must end after the start date." }])
    expect(await issues({ startDate: "", dates: {} })).toHaveLength(8)
    expect(await statusOf()).toBeUndefined()
  })

  it("needs a supervisor who accepted and is confirmed", async () => {
    await expect(propose()).rejects.toMatchObject({ message: NOT_READY })

    await world.inviteLecturer(id, who.kwaku)
    await expect(propose()).rejects.toMatchObject({ message: NOT_READY })

    // Accepted, and waiting for a contact.
    const efua = await world.addPerson(EFUA.name, EFUA.email, "lecturer")

    await world.inviteLecturer(id, who.kwaku, EFUA)
    await world.accept(id, efua)
    await expect(propose()).rejects.toMatchObject({ message: NOT_READY })
    expect(await statusOf()).toBeUndefined()
  })

  it("tells the supervisor, by bell and email", async () => {
    await withSupervisor()
    await world.quiet()
    await propose()

    expect(await statusOf()).toBe("proposed")
    expect(await world.bellOf(who.lecturer)).toEqual([
      {
        kind: "calendar_proposed",
        title: "Kwaku Boateng proposed the calendar of Peeler",
        text: null,
        path: `/projects/${id}/calendar`,
      },
    ])
    expect(world.sent()).toEqual([
      ["supervisor.cl3@university.example", "Agree the calendar of Peeler"],
    ])
    expect(await world.bellOf(who.kwaku)).toEqual([])
  })

  it("lets nobody type in it until the leader presses Change", async () => {
    await withSupervisor()
    await propose()
    await expect(save({ startDate: START, dates: {} })).rejects.toMatchObject({
      message: CHANGED,
    })
    await reopenCalendar({
      ctx: ctx(who.kwaku),
      input: { projectId: id, seen: (await world.seenOf(id))! },
    })
    expect(await statusOf()).toBe("draft")
    await save({ startDate: START, dates: {} })
  })

  it("may go on with a warning, such as a phase after the defence", async () => {
    await withSupervisor()

    const { startDate, dates } = await world.calendarForm(id)

    await propose({ startDate, dates: { ...dates, 7: "2027-04-26" } })
    expect(await statusOf()).toBe("proposed")
  })
})

describe("the supervisor's answer", () => {
  beforeEach(async () => {
    await withSupervisor()
    await propose()
    await world.quiet()
  })

  it("sends it back with a reason, which the leader gets", async () => {
    await expect(sendBack("  ")).rejects.toMatchObject({
      message: "Say what needs changing.",
    })
    await sendBack("P3 is too short")

    expect(await world.openCalendar(id)).toMatchObject({
      status: "sent_back",
      reason: "P3 is too short",
      answeredBy: who.lecturer,
    })

    const title = "The calendar of Peeler was sent back"

    expect(await world.bellOf(who.kwaku)).toMatchObject([
      { kind: "calendar_sent_back", title, text: "P3 is too short" },
    ])
    expect(world.sent()).toEqual([["student.lead@university.example", title]])

    // The reason stays until it is proposed again.
    await save(await world.calendarForm(id))
    expect(await world.openCalendar(id)).toMatchObject({
      status: "sent_back",
      reason: "P3 is too short",
    })
    await propose()
    expect(await world.openCalendar(id)).toMatchObject({
      status: "proposed",
      reason: null,
    })
  })

  it("agrees it, which makes the project ready and tells the students", async () => {
    await world.join(id, who.kwaku, who.esi)
    await world.quiet()
    await world.agree(id, who.lecturer)

    expect(await world.detailsOf(id)).toMatchObject({
      readyAt: NOW,
      firstReadyAt: NOW,
    })

    const title = "Peeler is ready to start"

    for (const student of [who.kwaku, who.esi]) {
      expect(await world.bellOf(student)).toEqual([
        { kind: "project_ready", title, text: null, path: `/projects/${id}` },
      ])
    }

    expect(await world.bellOf(who.lecturer)).toEqual([])
    expect(world.sent()).toEqual([["student.lead@university.example", title]])
  })

  it("is only for the calendar on their page", async () => {
    const seen = (await world.seenOf(id))!

    await reopenCalendar({
      ctx: ctx(who.kwaku),
      input: { projectId: id, seen },
    })
    await propose()

    const input = { projectId: id, seen }

    await expect(
      agreeCalendar({ ctx: ctx(who.lecturer), input })
    ).rejects.toMatchObject({ message: CHANGED })
    await expect(
      sendBackCalendar({
        ctx: ctx(who.lecturer),
        input: { ...input, reason: "Too short" },
      })
    ).rejects.toMatchObject({ message: CHANGED })
    expect(await statusOf()).toBe("proposed")
  })

  it("is only for the confirmed supervisor", async () => {
    const message = "You are not confirmed as the supervisor yet."

    await expect(world.agree(id, who.kwaku)).rejects.toMatchObject({ message })
    await expect(sendBack("No", who.kwaku)).rejects.toMatchObject({ message })
    await expect(world.agree(id, who.ama)).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
  })

  it("is refused from a supervisor who became a student", async () => {
    const other = await world.start(who.esi, await world.addWorkspace(who.esi))

    await database
      .insert(personProjectRoles)
      .values({ projectId: other, personId: who.lecturer, role: "DE" })

    await expect(world.agree(id, who.lecturer)).rejects.toMatchObject({
      message: "You are not confirmed as the supervisor yet.",
    })
    expect(await statusOf()).toBe("proposed")

    // The next check refuses their request, and their place ends with it.
    await recheckSupervisor({
      ctx: { database, transport: world.transport() },
      input: { projectId: id },
    })
    expect(await world.requestsOf(id)).toMatchObject([{ status: "refused" }])
    expect(await world.rolesOf(id, who.lecturer)).toEqual([])
    expect(await statusOf()).toBe("draft")
    expect(await world.bellOf(who.lecturer)).toMatchObject([
      { kind: "supervision_ended", title: "You no longer supervise Peeler" },
    ])
  })
})

describe("changing an agreed calendar", () => {
  beforeEach(async () => {
    await withSupervisor()
    await propose()
    await world.agree(id, who.lecturer)
    await world.quiet()
  })

  it("keeps it in force until the new one is agreed, and keeps the old one", async () => {
    const { agreed: first } = await calendarsOf(database, id)

    await reopenCalendar({
      ctx: ctx(who.kwaku),
      input: {
        projectId: id,
        seen: { calendarId: first!.id, revision: first!.revision },
      },
    })

    const form = await world.calendarForm(id)
    const open = (await world.openCalendar(id))!

    // The new one starts on the dates in force.
    expect(open).toMatchObject({ status: "draft", startDate: START })
    expect(await datesOf(database, open.id)).toEqual(
      await datesOf(database, first!.id)
    )

    await propose({ ...form, dates: { ...form.dates, 1: "2027-01-20" } })
    expect((await calendarsOf(database, id)).agreed).toEqual(first)

    await world.quiet()
    await world.agree(id, who.lecturer)

    const { agreed } = await calendarsOf(database, id)

    expect((await datesOf(database, agreed!.id)).get(1)).toBe("2027-01-20")
    expect(
      (await database.select().from(projectCalendars)).map(
        ({ status }) => status
      )
    ).toEqual(expect.arrayContaining(["replaced", "agreed"]))
    expect(await world.bellOf(who.kwaku)).toMatchObject([
      {
        kind: "calendar_agreed",
        title: "The new calendar of Peeler is agreed",
      },
    ])
    expect(world.sent()).toEqual([])
  })

  it("stays agreed when the supervisor's place ends", async () => {
    const { agreed } = await calendarsOf(database, id)

    await database
      .insert(personProjectRoles)
      .values({ projectId: id, personId: who.lecturer, role: "TE" })
    await recheckSupervisor({
      ctx: { database, transport: world.transport() },
      input: { projectId: id },
    })
    expect(await world.requestsOf(id)).toMatchObject([{ status: "refused" }])
    expect(await calendarsOf(database, id)).toEqual({ agreed })
  })
})

describe("who may do what with the calendar", () => {
  const mayOf = async (actor: string) =>
    (await readCalendars({ ctx: ctx(actor), input: { projectId: id } })).may

  it("follows the role and the calendar", async () => {
    const efua = await world.addPerson(EFUA.name, EFUA.email, "lecturer")

    await world.inviteLecturer(id, who.kwaku, EFUA)
    await world.accept(id, efua)

    const none = { change: false, decide: false }

    // Accepted, not confirmed: only reads.
    expect(await mayOf(efua)).toEqual(none)

    await withSupervisor()
    expect(await mayOf(who.lecturer)).toEqual(none)
    await propose()
    expect(await mayOf(who.lecturer)).toEqual({ change: false, decide: true })
    expect(await mayOf(who.kwaku)).toEqual({ change: true, decide: false })

    await database
      .delete(personProjectRoles)
      .where(eq(personProjectRoles.role, "SUP"))
    await expect(mayOf(who.lecturer)).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
  })
})
