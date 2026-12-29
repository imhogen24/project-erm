import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { and, eq } from "drizzle-orm"

import {
  auditLog,
  meetingMinutes,
  meetingPeople,
  meetings,
  minutesAttendees,
  personProjectRoles,
  projects,
  type Role,
} from "@/db/schema"
import type { MeetingValues } from "@/lib/meetings/fields"
import { createMinutesWorld } from "@/server/minutes/testing"
import { refused, type Team } from "@/server/phases/testing"

import { hasMeetingsPage } from "./access"
import { confirmMeeting } from "./confirm-meeting"
import { readMeeting, readMeetings } from "./read-meetings"
import { changeMeeting, deleteMeeting, planMeeting } from "./save-meeting"

vi.setConfig({ testTimeout: 40_000, hookTimeout: 60_000 })

const world = createMinutesWorld()

const { database, ctx } = world

let team: Team

const BEFORE = new Date("2026-12-10T08:00:00Z")

const AFTER = new Date("2026-12-19T08:00:00Z")

const ONLY_PLANNERS = "Only the project leader or the supervisor can do this."

const CHANGED = "Someone else changed this meeting. Reload to see it."

const LEFT = "Someone here is no longer on the project. Change the people."

beforeEach(async () => {
  team = await world.setUp()
  await world.setWorkspace(team.workspace, {
    plan: "capstone_pro",
    planEndsOn: null,
  })
  await world.quiet()
})

afterAll(async () => {
  await database.pool.end()
})

const valuesOf = (change: Partial<MeetingValues> = {}): MeetingValues => ({
  title: "P1 specification review",
  belongsTo: "02A",
  form: "MIN_TECH_REVIEW",
  date: "2026-12-18",
  start: "10:00",
  end: "11:00",
  timeZone: "Europe/Berlin",
  where: "online",
  link: "https://meet.example/p1-review",
  place: "",
  agenda: "Check every number.",
  people: [team.kwaku, team.esi, team.abena, team.lecturer],
  ...change,
})

async function plan(
  actor: string,
  change: Partial<MeetingValues> = {},
  dialogId: string = crypto.randomUUID()
) {
  const { id } = await planMeeting({
    ctx: ctx(actor),
    input: { projectId: team.id, dialogId, values: valuesOf(change) },
    now: BEFORE,
  })

  return id
}

const seen = (meetingId: string, version = 1) => ({
  projectId: team.id,
  meetingId,
  version,
})

const confirm = (
  actor: string,
  meetingId: string,
  { version = 1, now = BEFORE }: { version?: number; now?: Date } = {}
) => confirmMeeting({ ctx: ctx(actor), input: seen(meetingId, version), now })

const change = (
  actor: string,
  meetingId: string,
  values: Partial<MeetingValues>,
  version = 1
) =>
  changeMeeting({
    ctx: ctx(actor),
    input: { ...seen(meetingId, version), values: valuesOf(values) },
    now: BEFORE,
  })

const list = (actor: string, now = BEFORE) =>
  readMeetings({ ctx: ctx(actor), input: { projectId: team.id }, now })

const open = (actor: string, meetingId: string, now = BEFORE) =>
  readMeeting({
    ctx: ctx(actor),
    input: { projectId: team.id, meetingId },
    now,
  })

const stored = async (meetingId: string) =>
  (await database.select().from(meetings).where(eq(meetings.id, meetingId)))[0]

const minutesOf = (meetingId: string) =>
  database
    .select()
    .from(meetingMinutes)
    .where(eq(meetingMinutes.meetingId, meetingId))

const attendeesOf = async (meetingId: string) =>
  database
    .select()
    .from(minutesAttendees)
    .where(eq(minutesAttendees.minutesId, (await minutesOf(meetingId))[0]!.id))
    .orderBy(minutesAttendees.place)

const leave = (personId: string) =>
  database
    .delete(personProjectRoles)
    .where(
      and(
        eq(personProjectRoles.projectId, team.id),
        eq(personProjectRoles.personId, personId)
      )
    )

const takeRole = (personId: string, role: Role) =>
  database
    .insert(personProjectRoles)
    .values({ projectId: team.id, personId, role })

const addressOf = async (personId: string) =>
  (await world.emailOf(personId)).email

describe("planning", () => {
  it("keeps the answers, and always invites whoever plans", async () => {
    const id = await plan(team.lecturer, {
      people: [team.kwaku, team.esi],
      where: "in_person",
      place: "Mechanical lab 2",
    })

    expect(await stored(id)).toMatchObject({
      state: "planned",
      version: 1,
      sequence: 0,
      workbook: "02A",
      timeZone: "Europe/Berlin",
      link: null,
      place: "Mechanical lab 2",
      plannedBy: team.lecturer,
    })
    expect((await open(team.kwaku, id)).people.map((each) => each.id)).toEqual([
      team.kwaku,
      team.esi,
      team.lecturer,
    ])
    // Nobody is invited before it is confirmed.
    expect(world.sent()).toEqual([])
    expect(await world.bellOf(team.kwaku)).toEqual([])
  })

  it("makes one meeting of a dialog that is sent twice at the same moment", async () => {
    const dialogId = crypto.randomUUID()

    const made = await Promise.all([
      plan(team.kwaku, {}, dialogId),
      plan(team.kwaku, {}, dialogId),
    ])

    expect(made[0]).toBe(made[1])
    expect((await list(team.kwaku)).upcoming).toHaveLength(1)
    // What the second one says would be lost without a word.
    expect(
      await refused(plan(team.kwaku, { title: "Another" }, dialogId))
    ).toBe("This meeting is planned already. Reload to see it.")
  })

  it("answers with the meeting when its dialog is sent again after the start", async () => {
    const dialogId = crypto.randomUUID()
    const id = await plan(team.kwaku, {}, dialogId)

    const again = (values: MeetingValues, dialog: string) =>
      planMeeting({
        ctx: ctx(team.kwaku),
        input: { projectId: team.id, dialogId: dialog, values },
        now: AFTER,
      })

    expect(await again(valuesOf(), dialogId)).toEqual({ id })
    expect(await refused(again(valuesOf({ title: "Another" }), dialogId))).toBe(
      "This meeting is planned already. Reload to see it."
    )
    // A new one still has to start later.
    expect(await refused(again(valuesOf(), crypto.randomUUID()))).toBe(
      "The start has passed. Pick a later time."
    )
  })

  it("saves nothing that is wrong", async () => {
    const observer = await world.joinAs(team, "Odette", "Observer")

    const wrong: [Partial<MeetingValues>, string][] = [
      [{ end: "09:00" }, "The end must be after the start."],
      [{ date: "2026-12-09" }, "The start has passed. Pick a later time."],
      [{ link: "meet.example" }, "Enter a link that starts with https://"],
      [{ people: [team.kwaku] }, "Pick at least two people."],
      [
        { form: "MIN_KICKOFF", people: [team.kwaku, team.esi] },
        "A kick-off needs every student. Change the people.",
      ],
      [{ people: [team.kwaku, observer] }, LEFT],
      [{ people: [team.kwaku, team.yaw] }, LEFT],
      [
        { belongsTo: "02B" },
        "This phase takes no new minutes. Change what the meeting belongs to.",
      ],
      [
        { belongsTo: "setup" },
        "This phase takes no new minutes. Change what the meeting belongs to.",
      ],
    ]

    for (const [values, message] of wrong) {
      expect(await refused(plan(team.kwaku, values))).toBe(message)
    }

    const mentor = await world.joinAs(team, "Mina", "Mentor")

    expect(
      await refused(plan(team.lecturer, { people: [team.lecturer, mentor] }))
    ).toBe("Pick at least one student.")
    expect((await list(team.kwaku)).upcoming).toEqual([])
  })
})

describe("who may do what", () => {
  it("lets only the leader and the confirmed supervisor plan, change, confirm and delete", async () => {
    const id = await plan(team.kwaku)
    const mentor = await world.joinAs(team, "Mina", "Mentor")
    const co = await world.joinAs(team, "Coby", "CoSupervisor")
    const observer = await world.joinAs(team, "Odette", "Observer")

    for (const actor of [team.esi, mentor, co, observer]) {
      expect(await refused(plan(actor))).toBe(ONLY_PLANNERS)
      expect(await refused(change(actor, id, {}))).toBe(ONLY_PLANNERS)
      expect(await refused(confirm(actor, id))).toBe(ONLY_PLANNERS)
      expect(
        await refused(deleteMeeting({ ctx: ctx(actor), input: seen(id) }))
      ).toBe(ONLY_PLANNERS)
      expect((await list(actor)).plan).toBeUndefined()
    }

    for (const actor of [team.esi, mentor, co]) {
      expect(await open(actor, id)).toMatchObject({
        link: "https://meet.example/p1-review",
        may: { confirm: false, delete: false },
        change: undefined,
      })
    }

    // As if the project did not exist.
    expect(await refused(plan(team.yaw))).toBe(await refused(list(team.yaw)))
    expect(await refused(open(team.yaw, id))).not.toBe(ONLY_PLANNERS)

    expect((await list(team.lecturer)).plan).toBeDefined()
    expect(await open(team.lecturer, id)).toMatchObject({
      may: { confirm: true, delete: true },
    })
  })

  it("shows an observer confirmed meetings only, without the link", async () => {
    const observer = await world.joinAs(team, "Odette", "Observer")
    const planned = await plan(team.kwaku, { title: "Planned one" })
    const confirmed = await plan(team.kwaku)

    await confirm(team.kwaku, confirmed)

    expect((await list(observer)).upcoming.map(({ id }) => id)).toEqual([
      confirmed,
    ])
    expect(await refused(open(observer, planned))).toBe("Page not found")

    const shown = await open(observer, confirmed)

    expect(shown).toMatchObject({ where: "Online", minutes: undefined })
    expect(JSON.stringify(shown)).not.toContain("meet.example")
  })

  it("shows a supervisor who is not confirmed the link of a meeting they are invited to", async () => {
    const invited = await plan(team.kwaku)

    const without = await plan(team.kwaku, {
      people: [team.kwaku, team.esi],
    })

    const planned = await plan(team.kwaku)

    await confirm(team.kwaku, invited)
    await confirm(team.kwaku, without)
    await database.execute(
      `UPDATE supervisor_requests SET status = 'waiting', waits_for = 'contact', decided_by = NULL, decided_at = NULL WHERE project_id = '${team.id}'`
    )

    expect((await open(team.lecturer, invited)).link).toBe(
      "https://meet.example/p1-review"
    )
    expect((await open(team.lecturer, without)).link).toBeUndefined()
    expect(await refused(open(team.lecturer, planned))).toBe("Page not found")
    expect(await refused(plan(team.lecturer))).toBe(ONLY_PLANNERS)
    // They can still be invited.
    expect(
      (await list(team.kwaku)).plan?.invitable.map(({ id }) => id)
    ).toContain(team.lecturer)
  })

  it("offers whoever helps from outside, not ticked, and never an observer", async () => {
    const mentor = await world.joinAs(team, "Mina", "Mentor")
    const co = await world.joinAs(team, "Coby", "CoSupervisor")
    const observer = await world.joinAs(team, "Odette", "Observer")
    const options = (await list(team.kwaku)).plan!
    const offered = options.invitable.map(({ id }) => id)

    expect(offered).toEqual(expect.arrayContaining([mentor, co]))
    expect(offered).not.toContain(observer)
    expect(options.people.toSorted()).toEqual(
      [team.kwaku, team.esi, team.abena, team.lecturer].toSorted()
    )
    expect(options.places).toEqual([
      {
        value: "02A",
        label: "P1, Brief and specifications",
        usual: "MIN_DISCOVERY",
      },
    ])
  })
})

describe("the plan and the project", () => {
  it("has no page on Academy Free without a meeting", async () => {
    await world.setWorkspace(team.workspace, { plan: "academy_free" })

    expect(await hasMeetingsPage(database, team.id)).toBe(false)
    expect(await refused(list(team.kwaku))).toBe("Page not found")
    expect(await refused(plan(team.kwaku))).toContain("the meeting calendar")
  })

  it("keeps meetings readable once the plan ended, and only lets them be deleted", async () => {
    const id = await plan(team.kwaku)

    await world.setWorkspace(team.workspace, { planEndsOn: "2020-01-01" })

    expect(await hasMeetingsPage(database, team.id)).toBe(true)
    expect(await list(team.kwaku)).toMatchObject({
      upcoming: [{ id }],
      plan: undefined,
    })
    expect(await open(team.kwaku, id)).toMatchObject({
      may: { confirm: false, delete: true },
      change: undefined,
    })

    for (const step of [
      () => plan(team.kwaku),
      () => change(team.kwaku, id, {}),
      () => confirm(team.kwaku, id),
    ]) {
      expect(await refused(step())).toContain("the meeting calendar")
    }

    await deleteMeeting({ ctx: ctx(team.kwaku), input: seen(id) })
    expect(await hasMeetingsPage(database, team.id)).toBe(false)
  })

  it("changes nothing on a project that is closed or finished", async () => {
    const id = await plan(team.kwaku)

    for (const status of ["closed", "completed"] as const) {
      await database
        .update(projects)
        .set({ status })
        .where(eq(projects.id, team.id))

      for (const step of [
        () => plan(team.kwaku),
        () => change(team.kwaku, id, {}),
        () => confirm(team.kwaku, id),
        () => deleteMeeting({ ctx: ctx(team.kwaku), input: seen(id) }),
      ]) {
        await expect(step()).rejects.toMatchObject({ code: "INVALID_STATE" })
      }

      expect(await open(team.kwaku, id)).toMatchObject({
        may: { confirm: false, delete: false },
        change: undefined,
      })
    }

    expect((await stored(id))?.state).toBe("planned")
  })
})

describe("confirming", () => {
  it("starts draft minutes with the meeting and exactly the invited people", async () => {
    const mentor = await world.joinAs(team, "Mina", "Mentor")

    const id = await plan(team.kwaku, {
      people: [mentor, team.lecturer, team.esi, team.kwaku],
    })

    await confirm(team.kwaku, id)

    expect(await stored(id)).toMatchObject({
      state: "confirmed",
      version: 2,
      sequence: 0,
      confirmedBy: team.kwaku,
      facilitatorId: team.kwaku,
      noteTakerId: team.kwaku,
    })
    expect(await minutesOf(id)).toMatchObject([
      {
        state: "draft",
        workbook: "02A",
        form: "MIN_TECH_REVIEW",
        title: "P1 specification review",
        date: "2026-12-18",
        startsAt: "10:00",
        endsAt: "11:00",
        timeZone: "Europe/Berlin",
        facilitatorId: team.kwaku,
        noteTakerId: team.kwaku,
      },
    ])

    const attendees = await attendeesOf(id)

    expect(
      attendees.map(({ personId, isFromTeam, attendance }) => [
        personId,
        isFromTeam,
        attendance,
      ])
    ).toEqual(
      expect.arrayContaining([
        [team.kwaku, true, null],
        [team.esi, true, null],
        [team.lecturer, true, null],
        [mentor, false, null],
      ])
    )
    expect(attendees).toHaveLength(4)
    expect(attendees[0]!.personId).toBe(team.kwaku)

    const shown = await open(team.esi, id)

    expect(shown.status).toBe("confirmed")
    expect(shown.minutes).toMatchObject({ state: "draft" })
    expect((await open(team.esi, id, AFTER)).status).toBe("took_place")

    await world.remove(team, team.kwaku, shown.minutes!.id)
    expect((await open(team.esi, id)).minutes).toBeNull()
  })

  it("sends each person one email with only their own address", async () => {
    const id = await plan(team.kwaku)

    await confirm(team.kwaku, id)

    const emails = world.transport().sent
    const invited = [team.kwaku, team.esi, team.abena, team.lecturer]
    const addresses = await Promise.all(invited.map(addressOf))

    expect(emails.map(({ to }) => to).toSorted()).toEqual(addresses.toSorted())

    for (const email of emails) {
      expect(email.cc ?? []).toEqual([])
      expect(email.subject).toBe(
        "Meeting: P1 specification review, 18 Dec 2026"
      )
      expect(email.attachments).toHaveLength(1)

      const [file] = email.attachments!
      const text = file!.content.replaceAll("\r\n ", "")

      expect(file!.filename).toBe("invite.ics")
      expect(text).toContain(`UID:${id}@academy.imhogen`)
      expect(text).toContain("SEQUENCE:0")
      // 10:00 in Berlin.
      expect(text).toContain("DTSTART:20261218T090000Z")
      expect(text).toContain("DTEND:20261218T100000Z")
      expect(text).toContain("RSVP=FALSE")
      expect(text).toContain(`mailto:${email.to}`)
      expect(email.text).toContain("18 Dec 2026, 10:00 - 11:00 (Europe/Berlin)")
      expect(email.text).toContain("https://meet.example/p1-review")
      expect(email.text).toContain(`/projects/${team.id}/meetings/${id}`)

      for (const other of addresses.filter((each) => each !== email.to)) {
        expect(`${text}${email.text}${email.html}`).not.toContain(other)
      }
    }

    const people = await database
      .select()
      .from(meetingPeople)
      .where(eq(meetingPeople.meetingId, id))

    expect(people.map(({ lastSequence }) => lastSequence)).toEqual([0, 0, 0, 0])
  })

  it("tells everyone invited in the bell, but whoever confirmed", async () => {
    const id = await plan(team.kwaku, { people: [team.kwaku, team.esi] })

    await confirm(team.kwaku, id)

    expect(await world.bellOf(team.esi)).toMatchObject([
      {
        kind: "meeting",
        title: "Meeting confirmed: P1 specification review",
        path: `/projects/${team.id}/meetings/${id}`,
      },
    ])
    expect(await world.bellOf(team.kwaku)).toEqual([])
    expect(await world.bellOf(team.abena)).toEqual([])
  })

  it("makes one set of minutes and one email each when it is pressed twice", async () => {
    const id = await plan(team.kwaku)

    const answers = await Promise.all([
      refused(confirm(team.kwaku, id)),
      refused(confirm(team.lecturer, id)),
    ])

    expect(answers.toSorted()).toEqual([CHANGED, "it was not refused"])
    expect(await minutesOf(id)).toHaveLength(1)
    expect(world.sent()).toHaveLength(4)
  })

  it("stays confirmed when an email fails", async () => {
    const id = await plan(team.kwaku)

    await confirmMeeting({
      ctx: {
        ...ctx(team.kwaku),
        transport: {
          name: "broken",
          send: () => Promise.reject(new Error("no connection")),
        },
      },
      input: seen(id),
      now: BEFORE,
    })

    expect((await stored(id))?.state).toBe("confirmed")
    expect(await minutesOf(id)).toHaveLength(1)

    const people = await database
      .select()
      .from(meetingPeople)
      .where(eq(meetingPeople.meetingId, id))

    expect(people.map(({ lastSequence }) => lastSequence)).toEqual([
      null,
      null,
      null,
      null,
    ])
  })

  it("changes nothing when the minutes cannot be made", async () => {
    const id = await plan(team.kwaku)

    // As a fault would: the database refuses the draft.
    await database.execute(
      `ALTER TABLE meeting_minutes ADD CONSTRAINT no_minutes CHECK (project_id <> '${team.id}')`
    )

    try {
      await expect(confirm(team.kwaku, id)).rejects.toThrow()
    } finally {
      await database.execute(
        "ALTER TABLE meeting_minutes DROP CONSTRAINT no_minutes"
      )
    }

    expect(await stored(id)).toMatchObject({ state: "planned", version: 1 })
    expect(world.sent()).toEqual([])
    expect(await world.bellOf(team.esi)).toEqual([])
  })

  it("leaves out a leader who is not invited", async () => {
    const id = await plan(team.lecturer, {
      people: [team.lecturer, team.esi, team.abena],
    })

    await confirm(team.kwaku, id)

    expect(world.sent().map(([to]) => to)).not.toContain(
      await addressOf(team.kwaku)
    )
    expect(world.sent()).toHaveLength(3)
    expect(
      (await attendeesOf(id)).map(({ personId }) => personId)
    ).not.toContain(team.kwaku)

    const [minutes] = await minutesOf(id)

    expect([team.esi, team.abena]).toContain(minutes!.noteTakerId)
    expect(minutes!.facilitatorId).toBe(minutes!.noteTakerId)
  })

  it("has a student take the notes when the supervisor confirms", async () => {
    const id = await plan(team.lecturer, {
      people: [team.lecturer, team.esi],
    })

    await confirm(team.lecturer, id)
    expect(await minutesOf(id)).toMatchObject([
      { facilitatorId: team.lecturer, noteTakerId: team.esi },
    ])
  })

  it("waits for the new leader to take off a planner who left", async () => {
    const id = await plan(team.kwaku)

    await leave(team.kwaku)
    await takeRole(team.esi, "PL")

    expect(await refused(confirm(team.esi, id))).toBe(LEFT)

    const { change: offered } = await open(team.esi, id)

    expect(offered!.values.people).not.toContain(team.kwaku)
    await change(team.esi, id, { people: offered!.values.people })
    await confirm(team.esi, id, { version: 2 })

    expect(
      (await open(team.esi, id)).people.map((each) => each.id).toSorted()
    ).toEqual([team.esi, team.abena, team.lecturer].toSorted())
  })

  it("is refused once the start passed, a student joined a kick-off, or the phase is done", async () => {
    const id = await plan(team.kwaku, { form: "MIN_KICKOFF" })

    expect(
      await refused(
        confirm(team.kwaku, id, { now: new Date("2026-12-18T09:00:00Z") })
      )
    ).toBe("The start has passed. Pick a later time.")

    await takeRole(team.yaw, "TE")
    expect(await refused(confirm(team.kwaku, id))).toBe(
      "A kick-off needs every student. Change the people."
    )
    await leave(team.yaw)

    await world.setPhase(team, "02A", "approved")
    await world.setPhase(team, "02B", "open")
    expect(await refused(confirm(team.kwaku, id))).toBe(
      "This phase takes no new minutes. Change what the meeting belongs to."
    )
    expect((await open(team.kwaku, id)).change?.values.belongsTo).toBe("")

    await change(team.kwaku, id, { form: "MIN_KICKOFF", belongsTo: "02B" })
    await confirm(team.kwaku, id, { version: 2 })
    expect(await minutesOf(id)).toMatchObject([{ workbook: "02B" }])
  })
})

describe("two people at once", () => {
  it("refuses a change, a confirmation and a deletion on an older version", async () => {
    const id = await plan(team.kwaku)

    await change(team.lecturer, id, { title: "Renamed" })

    expect(await refused(change(team.kwaku, id, { title: "Mine" }))).toBe(
      CHANGED
    )
    expect(await refused(confirm(team.kwaku, id))).toBe(CHANGED)
    expect(
      await refused(deleteMeeting({ ctx: ctx(team.kwaku), input: seen(id) }))
    ).toBe(CHANGED)
    expect(await stored(id)).toMatchObject({ title: "Renamed", version: 2 })
  })

  it("changes and deletes nothing once it is confirmed", async () => {
    const id = await plan(team.kwaku)

    await confirm(team.kwaku, id)

    expect(await refused(change(team.kwaku, id, {}, 2))).toBe(CHANGED)
    expect(
      await refused(deleteMeeting({ ctx: ctx(team.kwaku), input: seen(id, 2) }))
    ).toBe(CHANGED)
  })

  it("refuses the meeting of another project", async () => {
    const id = await plan(team.kwaku)
    const other = await world.start(team.kwaku, team.workspace)

    await expect(
      readMeeting({
        ctx: ctx(team.kwaku),
        input: { projectId: other, meetingId: id },
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })
})

it("keeps the meeting of a phase that a change of route took away", async () => {
  const id = await plan(team.kwaku)

  await confirm(team.kwaku, id)
  await database.execute(
    `DELETE FROM project_phases WHERE project_id = '${team.id}'`
  )

  expect((await list(team.kwaku)).upcoming).toMatchObject([{ id }])
  expect(await open(team.kwaku, id)).toMatchObject({
    belongsTo: "P1, Brief and specifications",
    minutes: undefined,
  })
})

it("writes every step in the audit log", async () => {
  const id = await plan(team.kwaku)
  const gone = await plan(team.kwaku)

  await change(team.kwaku, id, { title: "Renamed" })
  await confirm(team.kwaku, id, { version: 2 })
  await deleteMeeting({ ctx: ctx(team.kwaku), input: seen(gone) })

  const linesOf = (meetingId: string) =>
    database
      .select()
      .from(auditLog)
      .where(eq(auditLog.field, `meetings.${meetingId}`))
      .orderBy(auditLog.createdAt)

  expect(await linesOf(id)).toMatchObject([
    { action: "created", oldValue: null, newValue: { state: "planned" } },
    { action: "updated", newValue: { title: "Renamed" } },
    {
      action: "transitioned",
      oldValue: { state: "planned" },
      newValue: { state: "confirmed" },
    },
  ])
  expect(await linesOf(gone)).toMatchObject([
    { action: "created" },
    { action: "updated", oldValue: { state: "planned" }, newValue: null },
  ])
  expect(await stored(gone)).toBeUndefined()
})
