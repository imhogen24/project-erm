import { systemActor } from "@imhogen/engine/system"
import { and, asc, eq, like } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  emailLog,
  notifications,
  phaseReminders,
  projects,
  supervisorContacts,
} from "@/db/schema"
import { SUPERVISORS_PATH } from "@/lib/groups"
import { refused } from "@/server/phases/testing"
import {
  acceptInvitation,
  declineInvitation,
} from "@/server/projects/answer-invitation"
import { closeProject } from "@/server/projects/close-project"
import { inviteObserver, inviteSupervisor } from "@/server/projects/invite"
import { EFUA, LECTURER, NOW } from "@/server/projects/testing"

import { removeContact } from "./change-contacts"
import { recheckSupervisor } from "./confirmed-supervisor"
import { followUpWaits, type WaitsSummary } from "./follow-up-waits"
import {
  createReplacementWorld,
  typed,
  WHY,
  WRITTEN,
  type ReplacingTeam,
} from "./testing"

const world = createReplacementWorld()

const { database, ctx } = world

let team: ReplacingTeam

beforeEach(async () => {
  // The supervisor accepted on 10 December 2026.
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

const AKUA = "department.contact@university.example"

const AMA = "ops@imhogen.example"

const LEADER = "student.lead@university.example"

// A contact with no account.
const OFFICE = "office@university.example"

const YAA = {
  name: "Ing. Yaa Boakye",
  email: "yaa.boakye@millworks.example",
  title: "Production engineer",
}

const NOTHING: WaitsSummary = {
  supervisorsReminded: 0,
  teamsTold: 0,
  contactsReminded: 0,
  sentToImhogen: 0,
  chosenReminded: 0,
  unanswered: 0,
  failed: [],
}

const SUPERVISOR_REMINDED = { ...NOTHING, supervisorsReminded: 1 }

const CONTACT_REMINDED = { ...NOTHING, contactsReminded: 1 }

const MOVED = { ...NOTHING, sentToImhogen: 1 }

const CHOSEN_REMINDED = { ...NOTHING, chosenReminded: 1 }

const UNANSWERED = { ...NOTHING, unanswered: 1 }

const DECIDE = "Decide about another supervisor for Peeler"

const REMINDER = "Reminder: decide about another supervisor for Peeler"

const INVITED = "Reminder: you are invited to supervise Peeler"

const NO_ANSWER = `No answer from ${EFUA.name} about Peeler`

// A day of January 2027. The 4th is a Monday.
const jan = (day: number, time = "08:30") =>
  new Date(`2027-01-${String(day).padStart(2, "0")}T${time}:00Z`)

const run = (day: number, time = "09:00") =>
  followUpWaits({
    ctx: { database, transport: world.transport() },
    now: jan(day, time),
  })

const phasePage = () => `/projects/${team.id}/phases/02A`

const teamPage = () => `/projects/${team.id}/team`

const told = async (personId: string, kind: string) =>
  (await world.bellOf(personId)).filter((line) => line.kind === kind)

const mailsTo = (to: string, subject: string) =>
  world.sent().filter(([who, what]) => who === to && what === subject)

const open = async () => (await world.replacementsOf(team)).at(-1)!

const addContact = (email: string) =>
  database.insert(supervisorContacts).values({
    groupId: team.mechanical,
    name: "The office",
    email,
    position: "department_contact",
    howChecked: "Called the office",
    addedBy: team.ama,
  })

async function dropContact(email = AKUA, now = NOW) {
  const [contact] = await database
    .select({ id: supervisorContacts.id })
    .from(supervisorContacts)
    .where(eq(supervisorContacts.email, email))

  await removeContact({
    ctx: ctx(team.ama),
    input: { contactId: contact!.id },
    now,
  })
}

const close = (now = jan(4)) =>
  closeProject({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, reason: "The team stopped." },
    now,
  })

const becomesStudent = (personId: string) =>
  database.pool.query(
    "UPDATE person_profiles SET persona = 'student' WHERE person_id = $1",
    [personId]
  )

const recheck = (now: Date) =>
  recheckSupervisor({
    ctx: { database, transport: world.transport() },
    input: { projectId: team.id },
    now,
  })

const logLines = async () =>
  (await world.replacementLines()).map(({ action, actorId, reason }) => [
    action,
    actorId,
    reason,
  ])

describe("a phase submitted on Mon 4 Jan", () => {
  beforeEach(async () => {
    await world.submitted(team, jan(4))
    await world.quiet()
  })

  it("goes through its days as the issue lists them", async () => {
    expect(await run(5)).toEqual(NOTHING)
    expect(await run(6, "08:00")).toEqual(NOTHING)
    expect(await run(6)).toEqual(SUPERVISOR_REMINDED)
    expect(await run(6, "10:00")).toEqual(NOTHING)
    expect(await run(8)).toEqual(SUPERVISOR_REMINDED)
    expect(await run(9)).toEqual(NOTHING)
    expect(await run(11, "08:00")).toEqual(NOTHING)

    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect(await world.bellOf(student)).toEqual([])
    }

    expect(await run(11)).toEqual({ ...NOTHING, teamsTold: 1 })
    expect(await run(11, "10:00")).toEqual(NOTHING)
    expect(await run(20)).toEqual(NOTHING)

    expect(await world.bellOf(team.lecturer)).toEqual(
      [2, 4].map((days) => ({
        kind: "phase_reminder",
        title: `P1 of Peeler has waited ${days} working days`,
        text: null,
        path: phasePage(),
      }))
    )

    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect(await world.bellOf(student)).toEqual([
        {
          kind: "supervisor_silent",
          title: "P1 of Peeler has waited 5 working days",
          text: "You can ask for a replacement of the supervisor",
          path: teamPage(),
        },
      ])
    }

    expect(world.sent()).toEqual([
      [LECTURER.email, "P1 of Peeler has waited 2 working days"],
      [LECTURER.email, "P1 of Peeler has waited 4 working days"],
      [LEADER, "P1 of Peeler has waited 5 working days"],
    ])
    expect(world.transport().sent.map(({ text }) => text)).toEqual([
      expect.stringContaining(phasePage()),
      expect.stringContaining(phasePage()),
      expect.stringContaining(teamPage()),
    ])
  })

  it("gets one reminder, and the line to the students, when the first run ever is on Mon 11 Jan", async () => {
    expect(await run(11)).toEqual({
      ...NOTHING,
      supervisorsReminded: 1,
      teamsTold: 1,
    })
    expect(await run(11, "10:00")).toEqual(NOTHING)
    expect(await run(12)).toEqual(NOTHING)
    expect(await told(team.lecturer, "phase_reminder")).toHaveLength(1)
    expect(await told(team.esi, "supervisor_silent")).toHaveLength(1)
  })

  it("skips a reminder that never went", async () => {
    expect(await run(8)).toEqual(SUPERVISOR_REMINDED)
    expect(await run(8, "10:00")).toEqual(NOTHING)
  })

  it("starts at zero with no reminder sent for a new supervisor", async () => {
    await run(8)
    await world.replace(team, team.akua, typed(EFUA), { now: jan(8, "10:00") })
    await world.accept(team.id, team.efua, jan(8, "11:00"))

    expect(await run(11)).toEqual(NOTHING)
    expect(await run(12)).toEqual(SUPERVISOR_REMINDED)
    expect(await run(14)).toEqual(SUPERVISOR_REMINDED)
    expect(await run(15)).toEqual({ ...NOTHING, teamsTold: 1 })
    expect(await told(team.efua, "phase_reminder")).toHaveLength(2)
    expect(
      mailsTo(EFUA.email, "P1 of Peeler has waited 2 working days")
    ).toHaveLength(1)
  })

  it("starts at zero with no reminder sent when it is submitted again", async () => {
    await run(8)
    await world.sendBack(
      team,
      team.lecturer,
      "Compare a motor",
      jan(8, "10:00")
    )
    // Decided, so what the bell said of it no longer waits.
    expect(await world.unreadOf(team.lecturer)).toEqual([])
    expect(await run(11)).toEqual(NOTHING)

    await world.submitAgain(team, jan(11, "10:00"))

    expect(await run(12)).toEqual(NOTHING)
    expect(await run(13)).toEqual(SUPERVISOR_REMINDED)
    expect(
      mailsTo(LECTURER.email, "P1 of Peeler has waited 2 working days")
    ).toHaveLength(1)
    expect(await database.select().from(phaseReminders)).toHaveLength(2)
  })

  it("no longer waits once the version before a change was put back", async () => {
    await world.approve(team, team.lecturer, { now: jan(4, "10:00") })
    await world.ask(team, team.kwaku, { now: jan(4, "10:10") })
    await world.reopen(team, team.lecturer, jan(4, "10:20"))
    await world.submitAgain(team, jan(4, "10:30"))

    expect(await run(6)).toEqual(SUPERVISOR_REMINDED)

    await world.putBack(team, team.lecturer, { now: jan(7) })

    // The reminder is about a phase that needs nobody now.
    expect(
      (await world.unreadOf(team.lecturer)).filter(
        ({ kind }) => kind === "phase_reminder"
      )
    ).toEqual([])
    expect(await run(11)).toEqual(NOTHING)
  })

  it("does not tell the students while a replacement is open, and does once it was withdrawn", async () => {
    await run(8)
    await world.askTeam(team, team.esi, {}, jan(8, "10:00"))

    // Asked on Friday, so its own days have only begun.
    expect(await run(11)).toEqual(NOTHING)

    await world.takeBack(team, team.esi, { now: jan(11, "10:00") })

    expect(await run(11, "11:00")).toEqual({ ...NOTHING, teamsTold: 1 })
  })

  it("does not tell the students they can ask when their own days began again with a refusal", async () => {
    await run(8)
    await world.askTeam(
      team,
      team.esi,
      { reason: "no_answer" },
      jan(11, "08:45")
    )
    await world.refuse(team, team.akua, "She is back.", {
      now: jan(11, "08:50"),
    })

    expect(await run(11)).toEqual(NOTHING)
    expect(await run(15)).toEqual(NOTHING)
    expect(await run(18)).toEqual({ ...NOTHING, teamsTold: 1 })
  })

  it("is nobody's to be told about while the new supervisor has not accepted", async () => {
    await world.replace(team, team.akua, typed(EFUA), { now: jan(8, "10:00") })
    await world.quiet()

    expect(await run(11)).toEqual(NOTHING)
    expect(world.sent()).toEqual([])
  })

  it("is left alone on a closed project, after 2 and after 5 working days", async () => {
    await close()
    await world.quiet()

    expect(await world.phaseState(team)).toBe("in_review")
    expect(await run(6)).toEqual(NOTHING)
    expect(await run(11)).toEqual(NOTHING)
    expect(world.sent()).toEqual([])
    expect(
      (await database.pool.query("SELECT 1 FROM notifications")).rows
    ).toEqual([])
  })

  it("is left alone when the project closes while the run waits for it", async () => {
    let running: Promise<WaitsSummary> | undefined

    await database.transaction(async (transaction) => {
      await transaction
        .update(projects)
        .set({ status: "closed" })
        .where(eq(projects.id, team.id))

      running = run(11)

      // Until the run has listed the phase and waits for the project.
      await vi.waitFor(async () => {
        const { rows } = await database.pool.query(
          "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
        )

        expect(rows).toHaveLength(1)
      })
    })

    expect(await running).toEqual(NOTHING)
    expect(world.sent()).toEqual([])
  })

  it("sends each reminder once when two runs work at once", async () => {
    const runs = await Promise.all([run(11), run(11)])

    expect(runs.map((each) => each.supervisorsReminded).toSorted()).toEqual([
      0, 1,
    ])
    expect(runs.map(({ teamsTold }) => teamsTold).toSorted()).toEqual([0, 1])
    expect(await told(team.lecturer, "phase_reminder")).toHaveLength(1)
    expect(await told(team.esi, "supervisor_silent")).toHaveLength(1)
    expect(world.sent()).toHaveLength(2)
  })
})

describe("a replacement that waits for a contact, asked on Mon 4 Jan", () => {
  beforeEach(async () => {
    await world.askTeam(team, team.esi, {}, jan(4))
    await world.quiet()
  })

  it("is reminded of twice, then goes to IMHOGEN, each with its log line", async () => {
    expect(await run(5)).toEqual(NOTHING)
    expect(await run(6, "08:00")).toEqual(NOTHING)
    expect(await run(6)).toEqual(CONTACT_REMINDED)
    expect(await run(6, "10:00")).toEqual(NOTHING)
    expect(await run(8)).toEqual(CONTACT_REMINDED)
    expect(await run(9)).toEqual(NOTHING)
    expect(await world.bellOf(team.ama)).toEqual([])
    expect(await run(11)).toEqual(MOVED)
    expect(await run(11, "10:00")).toEqual(NOTHING)

    expect(await world.bellOf(team.akua)).toEqual(
      [2, 4].map((days) => ({
        kind: "replacement_reminder",
        title: REMINDER,
        text: `It has waited ${days} working days`,
        path: SUPERVISORS_PATH,
      }))
    )
    expect(await world.bellOf(team.ama)).toEqual([
      {
        kind: "replacement_moved",
        title: DECIDE,
        text: "No answer in 5 working days",
        path: SUPERVISORS_PATH,
      },
    ])
    expect(world.sent()).toEqual([
      [AKUA, REMINDER],
      [AKUA, REMINDER],
      [AMA, DECIDE],
    ])
    expect(world.transport().sent[2]!.text).toContain(
      "It came to IMHOGEN because: No answer in 5 working days."
    )
    expect((await logLines()).slice(1)).toEqual([
      ["replacement_reminded", systemActor, null],
      ["replacement_reminded", systemActor, null],
      ["replacement_moved", systemActor, "No answer in 5 working days"],
    ])

    // Its days go on from when it was asked.
    const seen = await world.waitingList(team.ama, jan(11))

    expect(seen).toMatchObject({
      count: 1,
      toReplace: [
        {
          waited: "5 working days",
          waitsFor: "imhogen",
          imhogenReason: "no_answer",
        },
      ],
    })
  })

  it("goes to IMHOGEN with one line when the first run ever comes after 5 working days", async () => {
    expect(await run(11)).toEqual(MOVED)
    expect(await world.bellOf(team.akua)).toEqual([])
  })

  it("can still be decided by the contact once it is with IMHOGEN, who is not reminded any more", async () => {
    await run(11)
    await world.quiet()

    expect(await run(13)).toEqual(NOTHING)
    expect(await run(15)).toEqual(NOTHING)
    expect(await run(18)).toEqual(NOTHING)
    expect((await world.waitingList(team.akua)).toReplace).toHaveLength(1)

    await world.replace(team, team.akua, typed(EFUA), { now: jan(18) })
    await world.decline(team, team.efua, jan(18, "10:00"))

    // It never goes back to waiting for the contact.
    expect(await open()).toMatchObject({
      status: "choosing",
      waitsFor: "imhogen",
      imhogenReason: "no_answer",
    })
    expect(await run(20)).toEqual(NOTHING)
    expect(await run(25)).toEqual(NOTHING)
    expect(await told(team.akua, "replacement_reminder")).toEqual([])
  })

  it("goes to IMHOGEN with the next run when its only contact was removed", async () => {
    await dropContact()

    expect(await run(4)).toEqual(MOVED)
    expect(await open()).toMatchObject({
      waitsFor: "imhogen",
      imhogenReason: "no_contact",
    })
    expect(await told(team.ama, "replacement_moved")).toMatchObject([
      { text: "No contact" },
    ])
  })

  it("goes there too when the only contact left is on the team, or is the supervisor", async () => {
    await addContact(LECTURER.email)
    await dropContact()

    expect(await run(4)).toEqual(MOVED)
    expect((await open()).imhogenReason).toBe("contact_on_team")
  })

  it("starts its days and its count again when the student rule changes its reason", async () => {
    await run(6)
    await becomesStudent(team.lecturer)
    await recheck(jan(7))

    expect(await open()).toMatchObject({
      reason: "cannot_supervise",
      remindersSent: 0,
      waitingSince: jan(7),
    })
    expect(await run(8)).toEqual(NOTHING)
    expect(await run(11)).toEqual(CONTACT_REMINDED)
    expect(mailsTo(AKUA, REMINDER)).toHaveLength(2)
  })

  it.each([
    ["withdrawn", () => world.takeBack(team, team.esi, { now: jan(5) })],
    [
      "refused",
      () => world.refuse(team, team.akua, "Not now", { now: jan(5) }),
    ],
    ["ended with its project", () => close(jan(5))],
  ])("is left alone once it was %s", async (_how, end) => {
    await end()
    await world.quiet()

    expect(await run(6)).toEqual(NOTHING)
    expect(await run(11)).toEqual(NOTHING)
    expect(world.sent()).toEqual([])
  })

  it("is reminded of once, and sent to IMHOGEN once, when two runs work at once", async () => {
    const reminded = await Promise.all([run(6), run(6)])
    const moved = await Promise.all([run(11), run(11)])

    expect(
      reminded.map(({ contactsReminded }) => contactsReminded).toSorted()
    ).toEqual([0, 1])
    expect(moved.map(({ sentToImhogen }) => sentToImhogen).toSorted()).toEqual([
      0, 1,
    ])
    expect(world.sent()).toEqual([
      [AKUA, REMINDER],
      [AMA, DECIDE],
    ])
  })
})

describe("reminders over several waits", () => {
  it("each contact gets four emails over two waits, also one without an account", async () => {
    await addContact(OFFICE)
    await world.askTeam(team, team.esi, {}, jan(4))
    await run(6)
    await run(8)
    await world.replace(team, team.akua, typed(EFUA), { now: jan(8, "10:00") })
    await world.decline(team, team.efua, jan(8, "11:00"))

    expect(await run(11)).toEqual(NOTHING)
    expect(await run(12)).toEqual(CONTACT_REMINDED)
    expect(await run(14)).toEqual(CONTACT_REMINDED)

    expect(mailsTo(AKUA, REMINDER)).toHaveLength(4)
    expect(mailsTo(OFFICE, REMINDER)).toHaveLength(4)
    expect(await told(team.akua, "replacement_reminder")).toHaveLength(4)

    const keys = await database
      .select({ key: emailLog.key })
      .from(emailLog)
      .where(eq(emailLog.kind, "replacement_reminder"))

    // Made of ids, days and numbers only.
    expect(keys.every(({ key }) => !key.includes("@"))).toBe(true)
  })

  it("a second chosen person who does not answer sends the email again", async () => {
    await world.replace(team, team.akua, typed(EFUA), { now: jan(4) })

    expect(await run(11)).toEqual(UNANSWERED)

    await world.replace(team, team.akua, typed(YAA, { isOnStaff: true }), {
      now: jan(11, "10:00"),
    })

    expect(await run(18)).toEqual(UNANSWERED)
    expect(mailsTo(AKUA, NO_ANSWER)).toHaveLength(1)
    expect(
      mailsTo(AKUA, `No answer from ${YAA.name} about Peeler`)
    ).toHaveLength(1)
  })
})

describe("a chosen person who does not answer, invited on Mon 4 Jan", () => {
  beforeEach(async () => {
    await world.replace(team, team.akua, typed(EFUA), { now: jan(4) })
    await world.quiet()
  })

  it("cannot be chosen again, as their invitation is still open", async () => {
    await run(11)
    expect(
      await refused(
        world.replace(team, team.akua, typed(EFUA), { now: jan(12) })
      )
    ).toBe("This person was already invited and can still accept.")
  })

  it.each(["accepts", "declines", "is replaced"])(
    "has nothing about it unread once they answer, or somebody else is chosen: %s",
    async (what) => {
      await run(6)
      await run(8)

      const { id } = await world.invitationOf(team.id, EFUA.email)
      const answer = { ctx: ctx(team.efua), input: { invitationId: id } }

      const unread = async () =>
        (
          await database
            .select({ kind: notifications.kind, readAt: notifications.readAt })
            .from(notifications)
            .where(eq(notifications.personId, team.efua))
        ).filter(
          ({ kind, readAt }) =>
            ["invitation_reminder", "project_invited"].includes(kind) && !readAt
        ).length

      expect(await unread()).toBe(2)

      if (what === "accepts") {
        await acceptInvitation(answer)
      } else if (what === "declines") {
        await declineInvitation(answer)
      } else {
        await world.replace(team, team.akua, typed(YAA, { isOnStaff: true }), {
          now: jan(9),
        })
      }

      expect(await unread()).toBe(0)
    }
  )

  const seenEverywhere = async (now: Date) => {
    const { toReplace, count } = await world.waitingList(team.akua, now)
    const [onTeams] = await world.teamsOf(team.akua, { now })
    const { replacement } = await world.seenBy(team, team.esi, now)

    return { toReplace, count, onTeams, replacement }
  }

  it("is reminded twice, and then their replacement is back on the list", async () => {
    expect(await run(5)).toEqual(NOTHING)
    expect(await run(6)).toEqual(CHOSEN_REMINDED)
    expect(await run(6, "10:00")).toEqual(NOTHING)
    expect(await run(8)).toEqual(CHOSEN_REMINDED)
    expect((await seenEverywhere(jan(8))).count).toBe(0)
    expect(await run(11)).toEqual(UNANSWERED)
    expect(await run(11, "10:00")).toEqual(NOTHING)

    expect(await world.bellOf(team.efua)).toEqual(
      [2, 4].map((days) => ({
        kind: "invitation_reminder",
        title: INVITED,
        text: `The invitation has waited ${days} working days`,
        path: "/invitations",
      }))
    )
    expect(await world.bellOf(team.akua)).toEqual([
      {
        kind: "replacement_unanswered",
        title: NO_ANSWER,
        text: "Choose someone else",
        path: SUPERVISORS_PATH,
      },
    ])
    expect(world.sent()).toEqual([
      [EFUA.email, INVITED],
      [EFUA.email, INVITED],
      [AKUA, NO_ANSWER],
    ])
    expect(world.transport().sent[0]!.text).toContain("/invitations")
    expect(await logLines()).toEqual([
      ["replacement_unanswered", systemActor, null],
    ])

    const seen = await seenEverywhere(jan(11))

    // Nothing to withdraw.
    expect(seen.replacement.asked).toBeUndefined()
    const unanswered = { kind: "unanswered", name: EFUA.name }

    expect(seen).toMatchObject({
      count: 1,
      toReplace: [
        {
          why: unanswered,
          supervisor: undefined,
          mayRefuse: false,
          waited: "Today",
          replace: { isChoosingAgain: true },
        },
      ],
      onTeams: {
        status: unanswered,
        // They may still accept.
        supervisor: { name: EFUA.name },
        replace: { isChoosingAgain: true },
      },
      replacement: {
        choosing: { ...unanswered, waitsFor: "contact" },
        maySuggest: true,
      },
    })
  })

  it("may still accept, which completes the replacement", async () => {
    await run(11)
    await world.accept(team.id, team.efua, jan(12))

    expect(await open()).toMatchObject({ status: "done", isUnanswered: false })
    expect(await world.rolesOf(team.id, team.efua)).toEqual(["SUP"])

    const { toReplace, count, onTeams, replacement } = await seenEverywhere(
      jan(12)
    )

    expect([toReplace, count]).toEqual([[], 0])
    expect(onTeams!.status).toEqual({ kind: "in_place" })
    expect(replacement.choosing).toBeUndefined()
    // It no longer waits for the contact.
    expect(
      (await world.unreadOf(team.akua)).filter(
        ({ path }) => path === SUPERVISORS_PATH
      )
    ).toEqual([])
    expect(await run(20)).toEqual(NOTHING)
  })

  it("may still decline, and the row says that instead", async () => {
    await run(11)
    await world.decline(team, team.efua, jan(12))

    const { toReplace, onTeams } = await seenEverywhere(jan(12))

    expect(toReplace).toMatchObject([
      { why: { kind: "declined", name: EFUA.name }, waited: "Today" },
    ])
    expect(onTeams!.status.kind).toBe("declined")
    expect(await open()).toMatchObject({
      remindersSent: 0,
      isUnanswered: false,
    })
  })

  it("may turn out to be a student, and the row says that instead", async () => {
    await run(11)
    await becomesStudent(team.efua)

    expect(await refused(world.accept(team.id, team.efua, jan(12)))).toContain(
      "matches a student"
    )
    expect((await seenEverywhere(jan(12))).toReplace).toMatchObject([
      { why: { kind: "refused", name: EFUA.name } },
    ])
  })

  it("loses the invitation when somebody else is chosen", async () => {
    await run(11)
    await world.replace(team, team.akua, typed(YAA, { isOnStaff: true }), {
      now: jan(12),
    })

    expect((await world.invitationOf(team.id, EFUA.email)).status).toBe(
      "withdrawn"
    )
    expect(await open()).toMatchObject({
      status: "invited",
      isUnanswered: false,
      remindersSent: 0,
    })
    expect(await refused(world.accept(team.id, team.efua, jan(12)))).not.toBe(
      "it was not refused"
    )
  })

  it("leaves the students to suggest someone, not to withdraw, and the leader invites nobody", async () => {
    await run(11)

    expect(await refused(world.takeBack(team, team.esi))).toBe(
      "A new supervisor was already chosen."
    )
    expect(
      await refused(
        inviteSupervisor({
          ctx: ctx(team.kwaku),
          input: { projectId: team.id, ...YAA },
          now: jan(12),
        })
      )
    ).toBe("The first phase is open, so the supervisor cannot be changed here.")

    await world.suggest(team, team.esi, YAA, jan(12))

    const { may, replacement } = await world.seenBy(team, team.kwaku, jan(12))

    expect(may.changeSupervisor).toBe(false)
    expect(replacement.choosing!.suggested).toEqual({
      name: YAA.name,
      email: YAA.email,
    })
  })

  it("then waits for the contact with days of its own, and goes to IMHOGEN", async () => {
    await run(11)
    await world.quiet()

    expect(await run(12)).toEqual(NOTHING)
    expect(await run(13)).toEqual(CONTACT_REMINDED)
    expect(await run(15)).toEqual(CONTACT_REMINDED)
    expect(await run(18)).toEqual(MOVED)
    // Still what happened with the chosen person.
    expect((await seenEverywhere(jan(18))).toReplace).toMatchObject([
      { why: { kind: "unanswered" }, waitsFor: "imhogen" },
    ])
  })

  it("is left alone once they answered, or the project closed", async () => {
    await close(jan(5))
    await world.quiet()

    expect(await run(6)).toEqual(NOTHING)
    expect(await run(11)).toEqual(NOTHING)
    expect(world.sent()).toEqual([])
  })

  it("is reminded once, and put back once, when two runs work at once", async () => {
    const reminded = await Promise.all([run(6), run(6)])
    const back = await Promise.all([run(11), run(11)])

    expect(
      reminded.map(({ chosenReminded }) => chosenReminded).toSorted()
    ).toEqual([0, 1])
    expect(back.map(({ unanswered }) => unanswered).toSorted()).toEqual([0, 1])
    expect(world.sent()).toEqual([
      [EFUA.email, INVITED],
      [AKUA, NO_ANSWER],
    ])
  })

  it("is staff's to choose again when no contact is left, and they hear why", async () => {
    await dropContact()

    // It waits for the chosen person, whoever chooses after them.
    expect(await run(4)).toEqual(NOTHING)
    expect(await run(11)).toEqual(UNANSWERED)
    expect(await world.bellOf(team.ama)).toMatchObject([
      {
        kind: "replacement_unanswered",
        title: NO_ANSWER,
        text: "Choose someone else. No contact",
      },
    ])
    expect(await world.waitingList(team.ama, jan(11))).toMatchObject({
      count: 1,
      toReplace: [{ waitsFor: "imhogen", imhogenReason: "no_contact" }],
    })
    expect(await told(team.akua, "replacement_unanswered")).toEqual([])
  })

  it("who declines after the last contact was removed leaves it to staff, who hear of it", async () => {
    await dropContact()
    await world.decline(team, team.efua, jan(5))

    expect(await world.bellOf(team.ama)).toMatchObject([
      { kind: "replacement_moved", title: DECIDE, text: "No contact" },
    ])
    expect(mailsTo(AMA, DECIDE)).toHaveLength(1)
  })
})

describe("who is told, and who is not", () => {
  it("somebody chosen who has no account gets only the email, which leads to sign-up", async () => {
    await world.replace(team, team.akua, typed(YAA, { isOnStaff: true }), {
      now: jan(4),
    })
    await world.quiet()

    expect(await run(6)).toEqual(CHOSEN_REMINDED)
    expect(world.sent()).toEqual([[YAA.email, INVITED]])
    expect(world.transport().sent[0]!.text).toContain("/sign-up?as=lecturer")
    expect(
      (await database.pool.query("SELECT 1 FROM notifications")).rows
    ).toEqual([])
  })

  it("an observer hears nothing, and neither does another group's contact", async () => {
    await inviteObserver({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        ...(await world.emailOf(team.yaw)),
        kind: "observer",
      },
      now: NOW,
    })
    await world.accept(team.id, team.yaw)
    await database.insert(supervisorContacts).values({
      groupId: team.association,
      name: "Kofi Asante",
      email: "association.contact@university.example",
      position: "association_admin",
      howChecked: "Called",
      addedBy: team.ama,
    })
    await world.submitted(team, jan(4))
    await world.quiet()
    await run(11)
    await world.askTeam(team, team.esi, {}, jan(11, "10:00"))
    await run(13)
    await run(18)

    expect(await world.bellOf(team.yaw)).toEqual([])
    expect(await world.bellOf(team.kofi)).toEqual([])
  })

  it("nobody reads what was typed under What happened or Why, anywhere", async () => {
    const written: unknown[] = []

    const spies = (["log", "info", "warn", "error"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...args) => {
        written.push(args)
      })
    )

    const summaries: WaitsSummary[] = []

    const go = async (...days: number[]) => {
      for (const day of days) {
        summaries.push(await run(day))
      }
    }

    await world.submitted(team, jan(4))
    await world.askTeam(team, team.esi, {}, jan(4))
    await go(6, 8, 11)
    await world.stop(team, team.lecturer, WHY, jan(11, "10:00"))
    await world.replace(team, team.akua, typed(EFUA, { details: WRITTEN }), {
      now: jan(11, "11:00"),
    })
    await go(13, 15, 18)

    const bell = await database.pool.query(
      "SELECT title, text FROM notifications"
    )

    for (const spy of spies) {
      spy.mockRestore()
    }

    const everything = JSON.stringify([
      written,
      summaries,
      bell.rows,
      world.transport().sent,
      await world.replacementLines(),
    ])

    expect(everything).toContain(NO_ANSWER)
    expect(everything).not.toContain(WRITTEN)
    expect(everything).not.toContain(WHY)
    // The summaries hold numbers and ids only.
    expect(JSON.stringify(summaries)).not.toMatch(/Peeler|@|Dr\./)
  })
})

describe("an item that fails", () => {
  it("is reported by its id while the others go on, and is tried again the next hour", async () => {
    const other = await world.anotherTeam(team, { ...EFUA, id: team.efua })

    await world.submitted(team, jan(4))
    await world.askTeam(team, team.esi, {}, jan(4))
    // Its supervisor is chosen anew, and waits to answer.
    await world.replace(other, team.ama, typed(YAA), { now: jan(4) })
    await world.quiet()

    const logged = vi.spyOn(console, "error").mockImplementation(() => {})
    const [submission] = await world.submissions(team)
    const replacement = await open()

    await database.pool.query(
      `ALTER TABLE phase_reminders ADD CONSTRAINT refused_here CHECK (after_days <> 2) NOT VALID`
    )

    let summary: WaitsSummary

    try {
      summary = await run(6)
    } finally {
      await database.pool.query(
        "ALTER TABLE phase_reminders DROP CONSTRAINT refused_here"
      )
    }

    const lines = logged.mock.calls

    logged.mockRestore()

    expect(summary).toEqual({
      ...NOTHING,
      contactsReminded: 1,
      chosenReminded: 1,
      failed: [submission!.id],
    })
    // The kind of error, and nothing it quotes.
    expect(lines).toEqual([
      [`Phase submission ${submission!.id} failed: 23514`],
    ])
    expect((await open()).id).toBe(replacement.id)
    expect(await told(team.lecturer, "phase_reminder")).toEqual([])

    expect(await run(6, "10:00")).toEqual(SUPERVISOR_REMINDED)
  })

  it("keeps what it saved when the email fails", async () => {
    await world.submitted(team, jan(4))
    await world.quiet()

    expect(
      await followUpWaits({
        ctx: {
          database,
          transport: {
            name: "broken",
            send: () => Promise.reject(new Error("no connection")),
          },
        },
        now: jan(6, "09:00"),
      })
    ).toEqual(SUPERVISOR_REMINDED)
    expect(await told(team.lecturer, "phase_reminder")).toHaveLength(1)
  })
})

describe("the keys of the emails", () => {
  it("name the submission, the request and the days, or the invitation and the number", async () => {
    await world.submitted(team, jan(4))
    await run(6)

    const [submission] = await world.submissions(team)
    const [request] = await world.requestsOf(team.id)

    await world.replace(team, team.akua, typed(EFUA), { now: jan(6, "10:00") })
    await run(8)

    const { id } = await world.invitationOf(team.id, EFUA.email)

    const keys = await database
      .select({ key: emailLog.key })
      .from(emailLog)
      .where(and(like(emailLog.kind, "%_reminder")))
      .orderBy(asc(emailLog.createdAt))

    expect(keys.map(({ key }) => key)).toEqual([
      `phase_reminder-${submission!.id}-${request!.id}-2-${team.lecturer}`,
      `invitation_reminder-${id}-1`,
    ])
    expect(
      await database
        .select({ kind: notifications.kind })
        .from(notifications)
        .where(eq(notifications.kind, "invitation_reminder"))
    ).toHaveLength(1)
  })
})
