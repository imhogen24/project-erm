import type { EmailMessage } from "@imhogen/engine/email"
import { and, eq, like } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  auditLog,
  emailLog,
  meetingMinutes,
  meetingPeople,
  meetings,
  minutesAttendees,
  personProjectRoles,
  projects,
  type Role,
} from "@/db/schema"
import type { MeetingValues } from "@/lib/meetings/fields"
import { saveMinutes } from "@/server/minutes/save-minutes"
import { createMinutesWorld } from "@/server/minutes/testing"
import { refused, type Team } from "@/server/phases/testing"

import { cancelMeeting } from "./cancel-meeting"
import { confirmMeeting } from "./confirm-meeting"
import { readMeeting, readMeetings } from "./read-meetings"
import { changeMeeting, planMeeting } from "./save-meeting"
import { sendInvitationsAgain } from "./send-again"

vi.setConfig({ testTimeout: 40_000, hookTimeout: 60_000 })

const world = createMinutesWorld()

const { database, ctx } = world

let team: Team

const BEFORE = new Date("2026-12-10T08:00:00Z")

// 10:00 in Berlin on 18 December.
const START = new Date("2026-12-18T09:00:00Z")

const ONLY_PLANNERS = "Only the project leader or the supervisor can do this."

const CHANGED = "Someone else changed this meeting. Reload to see it."

const CANCELLED = "This meeting is cancelled."

const STARTED = "This meeting has started."

const REASON = "The test rig is not ready"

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

const seen = (meetingId: string, version = 2) => ({
  projectId: team.id,
  meetingId,
  version,
})

// A confirmed meeting, with nothing told or sent yet.
async function confirmed(
  change: Partial<MeetingValues> = {},
  planner = team.kwaku
) {
  const { id } = await planMeeting({
    ctx: ctx(planner),
    input: {
      projectId: team.id,
      dialogId: crypto.randomUUID(),
      values: valuesOf(change),
    },
    now: BEFORE,
  })

  await confirmMeeting({
    ctx: ctx(team.kwaku),
    input: seen(id, 1),
    now: BEFORE,
  })
  await world.quiet()

  return id
}

type When = { version?: number; now?: Date }

const change = (
  actor: string,
  meetingId: string,
  values: Partial<MeetingValues>,
  { version, now = BEFORE }: When = {}
) =>
  changeMeeting({
    ctx: ctx(actor),
    input: { ...seen(meetingId, version), values: valuesOf(values) },
    now,
  })

const cancel = (
  actor: string,
  meetingId: string,
  { version, now = BEFORE, reason = REASON }: When & { reason?: string } = {}
) =>
  cancelMeeting({
    ctx: ctx(actor),
    input: { ...seen(meetingId, version), reason },
    now,
  })

const sendAgain = (
  actor: string,
  meetingId: string,
  { version, now = BEFORE }: When = {}
) =>
  sendInvitationsAgain({
    ctx: ctx(actor),
    input: seen(meetingId, version),
    now,
  })

const open = (actor: string, meetingId: string, now = BEFORE) =>
  readMeeting({
    ctx: ctx(actor),
    input: { projectId: team.id, meetingId },
    now,
  })

const stored = async (meetingId: string) =>
  (await database.select().from(meetings).where(eq(meetings.id, meetingId)))[0]!

const draftOf = async (meetingId: string) =>
  (
    await database
      .select()
      .from(meetingMinutes)
      .where(eq(meetingMinutes.meetingId, meetingId))
  )[0]

const attending = async (meetingId: string) =>
  database
    .select()
    .from(minutesAttendees)
    .where(eq(minutesAttendees.minutesId, (await draftOf(meetingId))!.id))
    .orderBy(minutesAttendees.place)

const idsAttending = async (meetingId: string) =>
  (await attending(meetingId)).map(({ personId }) => personId)

const sequences = async (meetingId: string) =>
  Object.fromEntries(
    (
      await database
        .select()
        .from(meetingPeople)
        .where(eq(meetingPeople.meetingId, meetingId))
    ).map(({ personId, lastSequence }) => [personId, lastSequence])
  )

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

const addressesOf = async (...ids: string[]) =>
  (await Promise.all(ids.map(addressOf))).toSorted()

// What went out since the last look, with the calendar file unfolded.
function taken() {
  const emails = world.transport().sent.map((email: EmailMessage) => {
    const [file] = email.attachments!

    return {
      to: email.to,
      subject: email.subject,
      text: email.text,
      type: file!.contentType,
      file: file!.content.replaceAll("\r\n ", "").split("\r\n"),
    }
  })

  world.transport().sent.length = 0

  return emails
}

const receivers = (emails: readonly { to: string }[]) =>
  emails.map(({ to }) => to).toSorted()

// As the mailbox of one person is down.
async function failingFor<Result>(
  personId: string,
  run: () => Promise<Result>
): Promise<Result> {
  const transport = world.transport()
  const { send } = transport
  const address = await addressOf(personId)

  transport.send = (message, options) =>
    message.to === address
      ? Promise.reject(new Error("no connection"))
      : send(message, options)

  try {
    return await run()
  } finally {
    transport.send = send
  }
}

describe("changing a confirmed meeting", () => {
  it("goes through the steps with the right people and sequences", async () => {
    const mentor = await world.joinAs(team, "Mina", "Mentor")
    const all = [team.kwaku, team.esi, team.abena, team.lecturer]
    const id = await confirmed()

    expect(await sequences(id)).toEqual(
      Object.fromEntries(all.map((person) => [person, 0]))
    )

    await change(team.kwaku, id, { start: "14:00", end: "15:00" })

    const updates = taken()

    expect(receivers(updates)).toEqual(await addressesOf(...all))

    for (const email of updates) {
      expect(email.subject).toBe(
        "Changed: P1 specification review, 18 Dec 2026"
      )
      expect(email.type).toBe("text/calendar; method=REQUEST; charset=UTF-8")
      expect(email.file).toEqual(
        expect.arrayContaining([
          "METHOD:REQUEST",
          `UID:${id}@academy.imhogen`,
          "SEQUENCE:1",
          "DTSTART:20261218T130000Z",
          "STATUS:CONFIRMED",
        ])
      )
      expect(
        email.file.filter((line) => line.startsWith("ATTENDEE"))
      ).toHaveLength(1)
      expect(email.file.join()).toContain(`mailto:${email.to}`)
    }

    const later = { start: "14:00", end: "15:00", people: [...all, mentor] }

    await change(team.kwaku, id, later, { version: 3 })

    const invitations = taken()

    expect(receivers(invitations)).toEqual(await addressesOf(mentor))
    expect(invitations[0]!.subject).toBe(
      "Meeting: P1 specification review, 18 Dec 2026"
    )
    expect(invitations[0]!.file).toContain("SEQUENCE:2")
    expect(await sequences(id)).toEqual({
      ...Object.fromEntries(all.map((person) => [person, 1])),
      [mentor]: 2,
    })

    await cancel(team.kwaku, id, { version: 4 })

    const cancellations = taken()

    expect(receivers(cancellations)).toEqual(await addressesOf(...all, mentor))

    for (const email of cancellations) {
      expect(email.subject).toBe(
        "Cancelled: P1 specification review, 18 Dec 2026"
      )
      expect(email.text).toContain(REASON)
      expect(email.type).toBe("text/calendar; method=CANCEL; charset=UTF-8")
      expect(email.file).toEqual(
        expect.arrayContaining([
          "METHOD:CANCEL",
          "STATUS:CANCELLED",
          `UID:${id}@academy.imhogen`,
          "SEQUENCE:3",
        ])
      )
    }
  })

  it("sends only a person taken off a cancellation, with what they know", async () => {
    const id = await confirmed()

    await change(team.kwaku, id, {
      people: [team.kwaku, team.esi, team.lecturer],
    })

    const emails = taken()

    expect(receivers(emails)).toEqual(await addressesOf(team.abena))
    expect(emails[0]).toMatchObject({
      subject: "Cancelled: P1 specification review, 18 Dec 2026",
      type: "text/calendar; method=CANCEL; charset=UTF-8",
    })
    expect(emails[0]!.text).toContain(
      "You are no longer invited to this meeting."
    )
    expect(emails[0]!.file).toEqual(
      expect.arrayContaining(["METHOD:CANCEL", "SEQUENCE:1"])
    )

    // Moved at the same time: the new link and time are not theirs to read.
    await change(
      team.kwaku,
      id,
      {
        title: "Secret review",
        link: "https://meet.example/new",
        people: [team.kwaku, team.lecturer],
      },
      { version: 3 }
    )

    const toEsi = taken().find(({ subject }) => subject.startsWith("Cancelled"))

    expect(toEsi!.to).toBe(await addressOf(team.esi))
    expect(JSON.stringify(toEsi)).not.toMatch(/Secret|example\/new/)
  })

  it("tells the bell of each, but whoever pressed the button", async () => {
    const mentor = await world.joinAs(team, "Mina", "Mentor")
    const id = await confirmed()

    await change(team.kwaku, id, {
      title: "Moved review",
      people: [team.kwaku, team.esi, team.lecturer, mentor],
    })

    const titles = async (person: string) =>
      (await world.bellOf(person)).map(({ title }) => title)

    expect(await titles(team.esi)).toEqual(["Meeting changed: Moved review"])
    expect(await titles(mentor)).toEqual(["Meeting confirmed: Moved review"])
    expect(await titles(team.abena)).toEqual([
      "You are no longer invited: P1 specification review",
    ])
    expect(await titles(team.kwaku)).toEqual([])
    // Yet it is in the leader's calendar too.
    expect(receivers(taken())).toContain(await addressOf(team.kwaku))
  })

  it("does nothing when nothing changed", async () => {
    const id = await confirmed()

    await change(team.kwaku, id, {})

    expect(taken()).toEqual([])
    expect(await stored(id)).toMatchObject({ version: 2, sequence: 0 })
  })

  it("keeps the phase and the kind, also once the phase is approved", async () => {
    const id = await confirmed()

    await world.setPhase(team, "02A", "approved")
    await world.setPhase(team, "02B", "open")

    const { change: offered } = await open(team.kwaku, id)

    expect(offered).toMatchObject({
      fixed: { belongsTo: "P1, Brief and specifications" },
      values: { belongsTo: "02A", form: "MIN_TECH_REVIEW" },
    })

    await change(team.kwaku, id, {
      title: "Renamed",
      belongsTo: "02B",
      form: "MIN_DISCOVERY",
    })
    expect(await stored(id)).toMatchObject({
      title: "Renamed",
      workbook: "02A",
      form: "MIN_TECH_REVIEW",
    })
  })

  it("lets the new leader change it once the planner left, who gets a cancellation", async () => {
    const id = await confirmed()

    await leave(team.kwaku)
    await takeRole(team.esi, "PL")

    const { change: offered } = await open(team.esi, id)

    await changeMeeting({
      ctx: ctx(team.esi),
      input: { ...seen(id), values: offered!.values },
      now: BEFORE,
    })

    const emails = taken()

    expect(receivers(emails)).toEqual(await addressesOf(team.kwaku))
    expect(emails[0]!.subject).toMatch(/^Cancelled: /)
    // They cannot open the meeting, nor is there a bell of the project for them.
    expect(emails[0]!.text).not.toContain(`/meetings/${id}`)
    expect(await world.bellOf(team.kwaku)).toEqual([])
    expect(Object.keys(await sequences(id))).not.toContain(team.kwaku)
  })
})

describe("the draft minutes of a meeting that changes", () => {
  it("follow it, and keep what somebody typed over", async () => {
    const id = await confirmed()
    const { id: minutesId } = (await draftOf(id))!

    await world.write(team, team.esi, minutesId, { title: "Our own title" })
    await change(team.kwaku, id, {
      title: "Moved review",
      date: "2026-12-19",
      start: "14:00",
      end: "15:30",
      timeZone: "Africa/Accra",
    })

    expect(await draftOf(id)).toMatchObject({
      title: "Our own title",
      date: "2026-12-19",
      startsAt: "14:00",
      endsAt: "15:30",
      timeZone: "Africa/Accra",
    })

    // The title is no longer the meeting's, so it stays the next time too.
    await change(
      team.kwaku,
      id,
      { title: "Our title", date: "2026-12-20" },
      { version: 3 }
    )
    expect(await draftOf(id)).toMatchObject({
      title: "Our own title",
      date: "2026-12-20",
    })
  })

  it("gain who is added, and lose who is taken off unless something is written of them", async () => {
    const mentor = await world.joinAs(team, "Mina", "Mentor")
    const other = await world.joinAs(team, "Kojo", "CoSupervisor")

    const id = await confirmed({
      people: [team.kwaku, team.esi, team.abena, team.lecturer, other],
    })

    const { id: minutesId } = (await draftOf(id))!
    const { values } = await world.valuesNow(team, team.esi, minutesId)

    await world.write(team, team.esi, minutesId, {
      // SAFETY: the attendance is a list of rows.
      attendance: (values.attendance as { name: string }[]).map((row) =>
        row.name === team.lecturer
          ? { ...row, notes: "Joins late" }
          : row.name === other
            ? { ...row, attendance: "Present" }
            : row
      ),
    })
    await change(team.kwaku, id, { people: [team.kwaku, team.esi, mentor] })

    const rows = await attending(id)

    expect(rows.map(({ personId }) => personId).toSorted()).toEqual(
      [team.kwaku, team.esi, team.lecturer, other, mentor].toSorted()
    )
    expect(rows.map(({ place }) => place)).toEqual([0, 1, 2, 3, 4])
    expect(rows.find(({ personId }) => personId === mentor)).toMatchObject({
      name: "Mina",
      isFromTeam: false,
      attendance: null,
    })

    // Invited again, the lecturer is in it once.
    await change(
      team.kwaku,
      id,
      { people: [team.kwaku, team.esi, team.lecturer, mentor] },
      { version: 3 }
    )
    expect(
      (await idsAttending(id)).filter((each) => each === team.lecturer)
    ).toHaveLength(1)
  })

  it("updates the draft when swapping two people with the same name and role", async () => {
    const first = await world.joinAs(team, "Kofi Mensah", "Mentor")
    const second = await world.joinAs(team, "Kofi Mensah", "Mentor")

    const id = await confirmed({
      people: [team.kwaku, team.esi, team.lecturer, first],
    })

    expect(await idsAttending(id)).toContain(first)

    await change(team.kwaku, id, {
      people: [team.kwaku, team.esi, team.lecturer, second],
    })

    const ids = await idsAttending(id)

    expect(ids).toContain(second)
    expect(ids).not.toContain(first)

    // The draft is still untouched relative to the meeting, so cancelling takes it too.
    await cancel(team.kwaku, id, { version: 3 })
    expect(await draftOf(id)).toBeUndefined()
  })

  it("refuse the save of somebody who had them open", async () => {
    const id = await confirmed()
    const { id: minutesId } = (await draftOf(id))!
    const old = await world.valuesNow(team, team.esi, minutesId)

    await change(team.kwaku, id, { start: "14:00", end: "15:00" })

    const late = saveMinutes({
      ctx: ctx(team.esi),
      input: {
        projectId: team.id,
        minutesId,
        values: { ...old.values, title: "Typed late" },
        expectedSavedAt: old.savedAt,
      },
    })

    expect(await refused(late)).toMatch(/Reload/)
    expect(await draftOf(id)).toMatchObject({
      title: "P1 specification review",
      startsAt: "14:00",
    })
  })

  it("stay as they are once final, and are not made again once deleted", async () => {
    const id = await confirmed()

    await database
      .update(meetingMinutes)
      .set({
        state: "finalized",
        finalizedBy: team.kwaku,
        finalizedAt: BEFORE,
      })
      .where(eq(meetingMinutes.meetingId, id))
    await change(team.kwaku, id, {
      title: "Renamed",
      people: [team.kwaku, team.esi],
    })
    expect((await draftOf(id))!.title).toBe("P1 specification review")
    expect(await idsAttending(id)).toHaveLength(4)

    const other = await confirmed()

    await world.remove(team, team.kwaku, (await draftOf(other))!.id)
    await change(team.kwaku, other, { title: "Renamed" })
    expect(await draftOf(other)).toBeUndefined()
  })
})

describe("cancelling", () => {
  it("keeps who, when and why, and takes the untouched minutes with it", async () => {
    const id = await confirmed()

    await cancel(team.lecturer, id, { reason: `  ${REASON} ` })

    expect(await stored(id)).toMatchObject({
      state: "cancelled",
      version: 3,
      sequence: 1,
      cancelledBy: team.lecturer,
      cancelledAt: BEFORE,
      cancelReason: REASON,
    })
    expect(await draftOf(id)).toBeUndefined()

    const shown = await open(team.kwaku, id)

    expect(shown).toMatchObject({
      status: "cancelled",
      cancelled: { reason: REASON, on: "10 Dec 2026" },
      minutes: null,
      may: { confirm: false, delete: false, cancel: false, sendAgain: false },
      change: undefined,
    })
    expect(shown.people.every(({ invitation }) => !invitation)).toBe(true)
    expect(
      (await open(team.kwaku, id, new Date("2027-01-01T00:00:00Z"))).status
    ).toBe("cancelled")
    expect(await world.bellOf(team.esi)).toMatchObject([
      { title: "Meeting cancelled: P1 specification review" },
    ])
    expect(await world.bellOf(team.lecturer)).toEqual([])
  })

  it("also takes the minutes of a meeting that was moved before", async () => {
    const id = await confirmed()

    await change(team.kwaku, id, {
      start: "14:00",
      end: "15:00",
      people: [team.kwaku, team.esi],
    })
    await cancel(team.kwaku, id, { version: 3 })
    expect(await draftOf(id)).toBeUndefined()
  })

  it("leaves minutes that somebody wrote in", async () => {
    const attendanceNow = async (minutesId: string) =>
      // SAFETY: the attendance is a list of rows.
      (await world.valuesNow(team, team.esi, minutesId)).values.attendance as {
        name: string
      }[]

    const touches = [
      () => ({ tasks: [{ action: "Order bearings", status: "Open" }] }),
      () => ({ title: "Our own title" }),
      () => ({ noteTaker: team.esi }),
      async (minutesId: string) => ({
        attendance: [
          ...(await attendanceNow(minutesId)),
          { name: "Mr. Owusu", role: "Welder" },
        ],
      }),
    ]

    for (const touch of touches) {
      const id = await confirmed()
      const { id: minutesId } = (await draftOf(id))!

      await world.write(team, team.esi, minutesId, await touch(minutesId))
      await cancel(team.kwaku, id)
      expect((await draftOf(id))?.id).toBe(minutesId)
    }
  })

  it("needs a reason that fits", async () => {
    const id = await confirmed()

    for (const [reason, message] of [
      ["  ", "Give a reason."],
      ["x".repeat(501), "Use at most 500 characters."],
    ] as const) {
      await expect(cancel(team.kwaku, id, { reason })).rejects.toMatchObject({
        cause: { issues: [{ path: ["reason"], message }] },
      })
    }

    expect((await stored(id)).state).toBe("confirmed")
  })

  it("works after the plan ended and on a closed project, where nothing else does", async () => {
    const ended = await confirmed()
    const closed = await confirmed()

    await world.setWorkspace(team.workspace, { planEndsOn: "2020-01-01" })
    expect(await open(team.kwaku, ended)).toMatchObject({
      may: { cancel: true, sendAgain: false },
      change: undefined,
    })
    expect(
      await refused(change(team.kwaku, ended, { title: "New" }))
    ).toContain("the meeting calendar")
    expect(await refused(sendAgain(team.kwaku, ended))).toContain(
      "the meeting calendar"
    )
    await cancel(team.kwaku, ended)
    // The project is under way, so the untouched minutes go.
    expect(await draftOf(ended)).toBeUndefined()

    await world.setWorkspace(team.workspace, { planEndsOn: null })
    await database
      .update(projects)
      .set({ status: "closed" })
      .where(eq(projects.id, team.id))
    world.transport().sent.length = 0
    expect(await open(team.kwaku, closed)).toMatchObject({
      may: { cancel: true, sendAgain: false },
      change: undefined,
    })

    for (const step of [
      () => change(team.kwaku, closed, { title: "New" }),
      () => sendAgain(team.kwaku, closed),
    ]) {
      await expect(step()).rejects.toMatchObject({ code: "INVALID_STATE" })
    }

    await cancel(team.kwaku, closed)
    expect((await stored(closed)).state).toBe("cancelled")
    expect(taken()).toHaveLength(4)
    // Nothing else changes on a closed project.
    expect(await draftOf(closed)).toBeDefined()
  })
})

describe("sending again", () => {
  it("sends only the one that failed, as the update it was", async () => {
    const id = await confirmed()

    await failingFor(team.esi, () =>
      change(team.kwaku, id, { title: "Moved review" })
    )
    taken()
    await world.quiet()

    const shown = await open(team.kwaku, id)

    const stateOf = Object.fromEntries(
      shown.people.map((person) => [person.id, person.invitation])
    )

    expect(stateOf).toEqual({
      [team.kwaku]: "sent",
      [team.esi]: "not_sent",
      [team.abena]: "sent",
      [team.lecturer]: "sent",
    })
    expect(shown.may.sendAgain).toBe(true)

    // Others joined since, so the meeting is ahead of what is meant for Esi.
    const mentor = await world.joinAs(team, "Mina", "Mentor")

    await change(
      team.kwaku,
      id,
      {
        title: "Moved review",
        people: [team.kwaku, team.esi, team.abena, team.lecturer, mentor],
      },
      { version: 3 }
    )
    taken()
    await world.quiet()

    expect(
      await failingFor(team.esi, () =>
        sendAgain(team.kwaku, id, { version: 4 })
      )
    ).toEqual({ notSent: 1 })
    expect(await sendAgain(team.kwaku, id, { version: 4 })).toEqual({
      notSent: 0,
    })

    const emails = taken()

    expect(receivers(emails)).toEqual(await addressesOf(team.esi))
    expect(emails[0]!.subject).toMatch(/^Changed: Moved review/)
    expect(emails[0]!.file).toContain("SEQUENCE:1")
    expect((await open(team.kwaku, id)).may.sendAgain).toBe(false)
    expect(await world.bellOf(team.esi)).toEqual([])

    await sendAgain(team.kwaku, id, { version: 4 })
    expect(taken()).toEqual([])
  })

  it("sends one that came back a second time, and nobody who left", async () => {
    const id = await confirmed()

    await database
      .update(emailLog)
      .set({ status: "bounced" })
      .where(like(emailLog.key, `meeting-${id}-%`))
    await leave(team.abena)
    await sendAgain(team.kwaku, id)

    const emails = taken()

    expect(receivers(emails)).toEqual(
      await addressesOf(team.kwaku, team.esi, team.lecturer)
    )
    expect(emails[0]!.subject).toMatch(/^Meeting: /)

    const shown = await open(team.kwaku, id)

    expect(
      shown.people.filter(({ invitation }) => invitation === "not_sent")
    ).toMatchObject([{ id: team.abena }])
    expect(shown.may.sendAgain).toBe(false)
  })
})

describe("who, and when", () => {
  it("lets only the leader and the confirmed supervisor do it, and see how it went", async () => {
    const id = await confirmed()
    const mentor = await world.joinAs(team, "Mina", "Mentor")
    const co = await world.joinAs(team, "Coby", "CoSupervisor")
    const observer = await world.joinAs(team, "Odette", "Observer")

    await database.delete(emailLog).where(like(emailLog.key, `meeting-${id}-%`))

    for (const actor of [team.esi, mentor, co, observer]) {
      expect(await refused(change(actor, id, { title: "Mine" }))).toBe(
        ONLY_PLANNERS
      )
      expect(await refused(cancel(actor, id))).toBe(ONLY_PLANNERS)
      expect(await refused(sendAgain(actor, id))).toBe(ONLY_PLANNERS)

      const shown = await open(actor, id)

      expect(shown).toMatchObject({
        may: { cancel: false, sendAgain: false },
        change: undefined,
      })
      expect(shown.people.every(({ invitation }) => !invitation)).toBe(true)
    }

    expect(await open(team.lecturer, id)).toMatchObject({
      may: { cancel: true, sendAgain: true },
    })

    await cancel(team.lecturer, id)

    const read = await open(observer, id)

    expect(read).toMatchObject({ status: "cancelled", link: undefined })
    expect(JSON.stringify(read)).not.toContain("meet.example")
  })

  it("does nothing once it has started", async () => {
    const id = await confirmed()

    for (const step of [
      () => change(team.kwaku, id, { date: "2026-12-20" }, { now: START }),
      () => cancel(team.kwaku, id, { now: START }),
      () => sendAgain(team.kwaku, id, { now: START }),
    ]) {
      expect(await refused(step())).toBe(STARTED)
    }

    expect(await open(team.kwaku, id, START)).toMatchObject({
      may: { cancel: false, sendAgain: false },
      change: undefined,
    })
  })

  it("does nothing once it is cancelled, or somebody else changed it", async () => {
    const id = await confirmed()

    await change(team.lecturer, id, { title: "Renamed" })

    for (const step of [
      () => change(team.kwaku, id, { title: "Mine" }),
      () => cancel(team.kwaku, id),
      () => sendAgain(team.kwaku, id),
    ]) {
      expect(await refused(step())).toBe(CHANGED)
    }

    await cancel(team.lecturer, id, { version: 3 })

    for (const version of [3, 4]) {
      for (const step of [
        () => change(team.kwaku, id, { title: "Mine" }, { version }),
        () => cancel(team.kwaku, id, { version }),
        () => sendAgain(team.kwaku, id, { version }),
      ]) {
        expect(await refused(step())).toBe(CANCELLED)
      }
    }
  })

  it("lets one of two people through at the same moment", async () => {
    const id = await confirmed()

    const answers = await Promise.all([
      refused(change(team.kwaku, id, { title: "Mine" })),
      refused(change(team.lecturer, id, { title: "Theirs" })),
    ])

    expect(answers.toSorted()).toEqual([CHANGED, "it was not refused"])
    expect(await stored(id)).toMatchObject({ version: 3, sequence: 1 })
  })

  it("keeps a cancelled one in its place in the list", async () => {
    const id = await confirmed()

    await confirmed({ title: "Later", date: "2026-12-19" })
    await cancel(team.kwaku, id)

    const { upcoming } = await readMeetings({
      ctx: ctx(team.esi),
      input: { projectId: team.id },
      now: BEFORE,
    })

    expect(upcoming.map(({ title, status }) => [title, status])).toEqual([
      ["P1 specification review", "cancelled"],
      ["Later", "confirmed"],
    ])
  })

  it("writes the change, the cancellation and the minutes in the audit log", async () => {
    const id = await confirmed()
    const { id: minutesId } = (await draftOf(id))!

    await change(team.kwaku, id, { title: "Renamed" })
    await cancel(team.kwaku, id, { version: 3 })

    const linesOf = (field: string) =>
      database
        .select()
        .from(auditLog)
        .where(eq(auditLog.field, field))
        .orderBy(auditLog.createdAt)

    expect((await linesOf(`meetings.${id}`)).slice(-2)).toMatchObject([
      { action: "updated", newValue: { title: "Renamed" } },
      {
        action: "transitioned",
        oldValue: { state: "confirmed" },
        newValue: { state: "cancelled", cancelReason: REASON },
      },
    ])
    expect(await linesOf(`minutes.${minutesId}.title`)).toMatchObject([
      {},
      { oldValue: "P1 specification review", newValue: "Renamed" },
    ])
    expect((await linesOf(`minutes.${minutesId}`)).at(-1)).toMatchObject({
      oldValue: { title: "Renamed" },
      newValue: null,
    })
  })
})
